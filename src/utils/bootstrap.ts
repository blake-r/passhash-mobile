// bootstrap.ts - Ordered application startup.
//
// Load order matters: keeper status must be known before any write can happen,
// and the Qt migration must finish before the store is committed. Running these
// as independent effects (the previous layout) left a window where a write could
// race ahead of the load and bypass the keeper guard.

import { useAppStore } from "../state/app-store";

import { incrementCounter, loadCounters } from "./diagnostics";
import { findMissingTags } from "./keeper";
import { writeKeeperBackup } from "./keeper-backup";
import { evaluateLegacySweep } from "./legacy-keeper";
import { checkQtMigrationAvailable, deleteLegacyQtSettings, performQtMigration } from "./QtSettingsMigration";
import {
  applyMigratedSettings,
  isFirstLaunch,
  loadGeneratorSettings,
  loadKeeperState,
  loadThemePreference,
  writeKeeper,
} from "./storage";

import type { KeeperState } from "./storage";

/**
 * Upgrades plaintext keeper to ciphertext at a known point in startup instead of
 * on the first unrelated write, so the pre-encryption copy can be backed up
 * before the only readable form of the data becomes a device key.
 *
 * The backup is best effort: encryption proceeds when it fails, because leaving
 * passwords readable by any process with storage access is the worse outcome.
 */
async function encryptLegacyKeeper(state: KeeperState): Promise<KeeperState> {
  if (state.status !== "legacy-plaintext" || state.text.length === 0) {
    return state;
  }
  const backup = await writeKeeperBackup("pre-encryption", state.text);
  incrementCounter(backup ? "keeper.migrate.backupWritten" : "keeper.migrate.backupFailed");
  const written = await writeKeeper(state.text, "migrate");
  if (!written.ok) {
    return state;
  }
  incrementCounter("keeper.migrate.encrypted");
  return loadKeeperState();
}

export async function bootstrapApp(): Promise<void> {
  await loadCounters();

  const settings = await loadGeneratorSettings();
  const themePreference = await loadThemePreference();

  let keeperState = await loadKeeperState();

  const firstLaunch = await isFirstLaunch();
  if (firstLaunch && (await checkQtMigrationAvailable())) {
    const result = await performQtMigration();
    if (result.success && result.migratedSettings) {
      await applyMigratedSettings(result.migratedSettings);
      keeperState = await loadKeeperState();

      // Delete the plaintext legacy file only after its entries are readable
      // through the encrypted store.
      const legacyText = result.migratedSettings["Keeper.data"] ?? "";
      if (legacyText.length > 0 && keeperState.status === "ok") {
        const missing = findMissingTags(keeperState.text, legacyText);
        if (missing.length === 0) {
          await deleteLegacyQtSettings();
        }
      }
    }
  }

  keeperState = await encryptLegacyKeeper(keeperState);

  const sweep = await evaluateLegacySweep(keeperState);
  useAppStore.getState().applyLoadedPayload({ settings, themePreference, keeperState, sweep });
  await useAppStore.getState().refreshBackups();
}
