// bootstrap.ts - Ordered application startup.
//
// Load order matters: keeper status must be known before any write can happen,
// and the Qt migration must finish before the store is committed. Running these
// as independent effects (the previous layout) left a window where a write could
// race ahead of the load and bypass the keeper guard.

import { useAppStore } from "../state/app-store";

import { loadCounters } from "./diagnostics";
import { findMissingTags } from "./keeper";
import { evaluateLegacySweep } from "./legacy-keeper";
import { checkQtMigrationAvailable, deleteLegacyQtSettings, performQtMigration } from "./QtSettingsMigration";
import {
  applyMigratedSettings,
  isFirstLaunch,
  loadGeneratorSettings,
  loadKeeperState,
  loadThemePreference,
} from "./storage";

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

  const sweep = await evaluateLegacySweep(keeperState);
  useAppStore.getState().applyLoadedPayload({ settings, themePreference, keeperState, sweep });
  await useAppStore.getState().refreshQuarantine();
}
