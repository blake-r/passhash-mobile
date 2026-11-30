// legacy-keeper.ts - Launch-time sweep of the Qt-era plaintext settings file.
//
// The Qt config file holds keeper entries in plaintext. It is deleted once its
// content is provably present in keeper, and it is offered as a recovery source
// when keeper itself cannot be read. Nothing is ever deleted while it holds data
// that no other readable source has.

import { incrementCounter } from "./diagnostics";
import { findMissingTags, parseKeeperText } from "./keeper";
import { checkQtMigrationAvailable, deleteLegacyQtSettings, performQtMigration } from "./QtSettingsMigration";

import type { KeeperState } from "./storage";

export type LegacySweep =
  | { kind: "none" }
  | { kind: "extras"; extraTags: string[] }
  | { kind: "recover"; tags: string[] };

let pendingLegacyText = "";

export function getPendingLegacyText(): string {
  return pendingLegacyText;
}

export function clearPendingLegacy(): void {
  pendingLegacyText = "";
}

export async function deletePendingLegacyFile(): Promise<boolean> {
  const deleted = await deleteLegacyQtSettings();
  if (deleted) {
    clearPendingLegacy();
  }
  return deleted;
}

/**
 * Decides what to do with the legacy file for the given keeper state.
 * Never deletes before the caller has committed readable keeper data.
 */
export async function evaluateLegacySweep(state: KeeperState): Promise<LegacySweep> {
  incrementCounter("keeper.sweep.checked");
  clearPendingLegacy();

  if (!(await checkQtMigrationAvailable())) {
    return { kind: "none" };
  }

  const result = await performQtMigration();
  const legacyText = result.migratedSettings?.["Keeper.data"] ?? "";

  if (!legacyText) {
    // No keeper entries in the legacy file; once keeper is readable the file is
    // pure leftover plaintext and can go.
    if (state.status === "ok") {
      await deleteLegacyQtSettings();
    }
    return { kind: "none" };
  }

  pendingLegacyText = legacyText;

  if (state.status === "key-lost") {
    return { kind: "recover", tags: Array.from(parseKeeperText(legacyText).keys()) };
  }

  if (state.status !== "ok" && state.status !== "legacy-plaintext") {
    // key-unavailable: touch nothing, retry later.
    return { kind: "none" };
  }

  const extraTags = findMissingTags(state.text, legacyText);
  if (extraTags.length === 0) {
    await deleteLegacyQtSettings();
    return { kind: "none" };
  }

  return { kind: "extras", extraTags };
}
