// app-store.ts - Single source of truth for settings and keeper data (zustand)

import { create } from "zustand";

import { incrementCounter } from "../utils/diagnostics";
import {
  areSettingsCompatible,
  areSettingsEqual,
  fillMissingSettings,
  KeepObj,
  KeeperSettings,
  mergeKeeperText,
  parseKeeperText,
  serializeKeeperData,
  upsertSiteTag,
} from "../utils/keeper";
import {
  deleteKeeperBackup,
  getLastKeeperChangeAt,
  getLastKeeperExportAt,
  KeeperBackup,
  listKeeperBackups,
  readKeeperBackup,
  recordKeeperExport,
} from "../utils/keeper-backup";
import {
  clearPendingLegacy,
  deletePendingLegacyFile,
  evaluateLegacySweep,
  getPendingLegacyText,
  LegacySweep,
} from "../utils/legacy-keeper";
import { createSiteObj } from "../utils/site-tag";
import {
  GeneratorFields,
  KeeperState,
  KeeperStatus,
  loadGeneratorSettings,
  loadKeeperState,
  loadThemePreference,
  saveSettings,
  saveThemePreference,
  StoredThemePreference,
  writeKeeper,
} from "../utils/storage";

export type GeneratorSettings = GeneratorFields;
export type SettingField = keyof GeneratorSettings;

export type StoreSiteTagOutcome =
  | { kind: "created" }
  | { kind: "updated" }
  | { kind: "unchanged" }
  | { kind: "conflict" }
  | { kind: "blocked"; status: KeeperStatus };

/** A keeper entry handed to the Generator for editing. */
export interface KeeperEditRequest {
  tag: string;
  settings: KeeperSettings;
}

export interface LoadedPayload {
  settings: GeneratorSettings;
  themePreference: StoredThemePreference;
  keeperState: KeeperState;
  sweep: LegacySweep;
}

interface AppState {
  loaded: boolean;
  settings: GeneratorSettings;
  // Snapshot of the persisted settings, used by the UI to detect unsaved changes
  savedSettings: GeneratorSettings;
  keeperData: Map<string, KeepObj>;
  keeperStatus: KeeperStatus;
  legacySweep: LegacySweep;
  /** Durable backups the app wrote itself, newest first. */
  backups: KeeperBackup[];
  /** When the user last asked for an export; null when never. */
  lastExportAt: number | null;
  /** When keeper content last changed; null when never recorded. */
  lastChangeAt: number | null;
  themePreference: StoredThemePreference;
  /** Entry the Keeper screen asked the Generator to open; cleared once consumed. */
  pendingEdit: KeeperEditRequest | null;

  initialize: () => Promise<void>;
  applyLoadedPayload: (payload: LoadedPayload) => void;
  retryKeeperLoad: () => Promise<void>;
  refreshAfterBlockedWrite: () => Promise<void>;
  setSetting: <K extends SettingField>(field: K, value: GeneratorSettings[K]) => void;
  applyGeneratorSettings: (settings: GeneratorSettings) => void;
  persistSettings: () => Promise<void>;
  storeSiteTag: (siteTag: string, settings: KeeperSettings) => StoreSiteTagOutcome;
  updateSavedSettings: (siteTag: string) => Promise<boolean>;
  requestKeeperEdit: (tag: string) => boolean;
  consumePendingEdit: () => KeeperEditRequest | null;
  removeKeeperEntry: (tag: string) => Promise<KeepObj | null>;
  restoreKeeperEntry: (keepObj: KeepObj) => Promise<boolean>;
  importKeeperText: (keeperText: string) => Promise<boolean>;
  discardKeeper: () => Promise<boolean>;
  recoverFromLegacy: () => Promise<string[]>;
  keepKeeperOnly: () => Promise<void>;
  refreshBackups: () => Promise<void>;
  noteExported: () => Promise<void>;
  restoreFromBackup: (uri: string) => Promise<boolean>;
  removeBackup: (uri: string) => Promise<boolean>;
  setThemePreference: (preference: StoredThemePreference) => void;
}

const DEFAULT_GENERATOR_SETTINGS: GeneratorSettings = {
  digits: true,
  punctuation: true,
  mixedCase: true,
  noSpecial: false,
  digitsOnly: false,
  passwordLength: 8,
};

export function generatorSettingsToCodes(settings: GeneratorSettings): KeeperSettings {
  return {
    digits: settings.digits,
    punctuation: settings.punctuation,
    mixedCase: settings.mixedCase,
    special: !settings.noSpecial,
    digitsOnly: settings.digitsOnly,
    length: settings.passwordLength,
  };
}

/**
 * The inverse of `generatorSettingsToCodes`, with the stored entry winning only where it
 * pins a value. A null field is "any", so the current generator value stays instead of
 * being reset to a default the user never chose.
 */
export function keeperSettingsToGenerator(stored: KeeperSettings, fallback: GeneratorSettings): GeneratorSettings {
  return {
    digits: stored.digits ?? fallback.digits,
    punctuation: stored.punctuation ?? fallback.punctuation,
    mixedCase: stored.mixedCase ?? fallback.mixedCase,
    noSpecial: stored.special === null || stored.special === undefined ? fallback.noSpecial : !stored.special,
    digitsOnly: stored.digitsOnly ?? fallback.digitsOnly,
    passwordLength: stored.length ?? fallback.passwordLength,
  };
}

function isReadable(status: KeeperStatus): boolean {
  return status === "ok" || status === "legacy-plaintext";
}

async function persistKeeperMap(keeperData: Map<string, KeepObj>): Promise<boolean> {
  const result = await writeKeeper(serializeKeeperData(keeperData), "generate");
  if (!result.ok) {
    await useAppStore.getState().refreshAfterBlockedWrite();
  }
  return result.ok;
}

export const useAppStore = create<AppState>((set, get) => ({
  loaded: false,
  settings: { ...DEFAULT_GENERATOR_SETTINGS },
  savedSettings: { ...DEFAULT_GENERATOR_SETTINGS },
  keeperData: new Map<string, KeepObj>(),
  keeperStatus: "ok",
  legacySweep: { kind: "none" },
  backups: [],
  lastExportAt: null,
  lastChangeAt: null,
  themePreference: "system",
  pendingEdit: null,

  initialize: async (): Promise<void> => {
    const stored = await loadGeneratorSettings();
    const themePreference = await loadThemePreference();
    const keeperState = await loadKeeperState();
    const settings = stored as GeneratorSettings;
    set({
      loaded: true,
      settings,
      savedSettings: { ...settings },
      keeperData: parseKeeperText(keeperState.text),
      keeperStatus: keeperState.status,
      themePreference,
    });
    await get().refreshBackups();
  },

  applyLoadedPayload: ({ settings, themePreference, keeperState, sweep }): void => {
    set({
      loaded: true,
      settings,
      savedSettings: { ...settings },
      keeperData: parseKeeperText(keeperState.text),
      keeperStatus: keeperState.status,
      legacySweep: sweep,
      themePreference,
    });
  },

  retryKeeperLoad: async (): Promise<void> => {
    const keeperState = await loadKeeperState();
    const sweep = await evaluateLegacySweep(keeperState);
    set({
      keeperData: parseKeeperText(keeperState.text),
      keeperStatus: keeperState.status,
      legacySweep: sweep,
    });
  },

  refreshAfterBlockedWrite: async (): Promise<void> => {
    const keeperState = await loadKeeperState();
    set({ keeperData: parseKeeperText(keeperState.text), keeperStatus: keeperState.status });
  },

  setThemePreference: (preference): void => {
    set({ themePreference: preference });
    saveThemePreference(preference);
  },

  setSetting: (field, value): void => {
    set((state) => ({ settings: { ...state.settings, [field]: value } }));
  },

  applyGeneratorSettings: (settings): void => {
    set({ settings: { ...settings } });
  },

  persistSettings: async (): Promise<void> => {
    const { settings } = get();
    await saveSettings(settings);
    set({ savedSettings: { ...settings } });
  },

  storeSiteTag: (siteTag, siteSettings): StoreSiteTagOutcome => {
    const state = get();
    if (!isReadable(state.keeperStatus)) {
      incrementCounter("keeper.write.blockedByStatus");
      return { kind: "blocked", status: state.keeperStatus };
    }

    // Keeper is keyed by the base tag: the version suffix is a counter for the
    // same site, so "bank:2" must find and protect the entry stored as "bank".
    const existing = state.keeperData.get(createSiteObj(siteTag).tag);
    if (!existing) {
      const next = upsertSiteTag(state.keeperData, siteTag, siteSettings);
      set({ keeperData: next });
      void persistKeeperMap(next);
      return { kind: "created" };
    }

    if (!areSettingsCompatible(existing.settings, siteSettings)) {
      // Never overwrite stored intent silently; the UI offers an explicit update.
      return { kind: "conflict" };
    }

    const merged = fillMissingSettings(existing.settings, siteSettings);
    if (areSettingsEqual(existing.settings, merged)) {
      return { kind: "unchanged" };
    }

    const next = upsertSiteTag(state.keeperData, siteTag, merged);
    set({ keeperData: next });
    void persistKeeperMap(next);
    return { kind: "updated" };
  },

  updateSavedSettings: async (siteTag): Promise<boolean> => {
    const state = get();
    if (!isReadable(state.keeperStatus)) {
      incrementCounter("keeper.write.blockedByStatus");
      return false;
    }
    const next = upsertSiteTag(state.keeperData, siteTag, generatorSettingsToCodes(state.settings));
    const result = await writeKeeper(serializeKeeperData(next), "overwrite");
    if (!result.ok) {
      return false;
    }
    set({ keeperData: next });
    return true;
  },

  requestKeeperEdit: (tag): boolean => {
    const keepObj = get().keeperData.get(createSiteObj(tag).tag);
    if (!keepObj) {
      return false;
    }
    set({ pendingEdit: { tag: createSiteObj(tag).tag, settings: keepObj.settings } });
    return true;
  },

  consumePendingEdit: (): KeeperEditRequest | null => {
    const request = get().pendingEdit;
    if (request) {
      set({ pendingEdit: null });
    }
    return request;
  },

  removeKeeperEntry: async (tag): Promise<KeepObj | null> => {
    const state = get();
    if (!isReadable(state.keeperStatus)) {
      incrementCounter("keeper.write.blockedByStatus");
      return null;
    }
    const key = createSiteObj(tag).tag;
    const removed = state.keeperData.get(key);
    if (!removed) {
      return null;
    }
    const next = new Map(state.keeperData);
    next.delete(key);
    const result = await writeKeeper(serializeKeeperData(next), "overwrite");
    if (!result.ok) {
      await get().refreshAfterBlockedWrite();
      return null;
    }
    incrementCounter("keeper.entry.deleted");
    set({ keeperData: next });
    await get().refreshBackups();
    return removed;
  },

  restoreKeeperEntry: async (keepObj): Promise<boolean> => {
    const state = get();
    if (!isReadable(state.keeperStatus)) {
      incrementCounter("keeper.write.blockedByStatus");
      return false;
    }
    const next = new Map(state.keeperData);
    next.set(keepObj.tag, keepObj);
    const result = await writeKeeper(serializeKeeperData(next), "overwrite");
    if (!result.ok) {
      await get().refreshAfterBlockedWrite();
      return false;
    }
    incrementCounter("keeper.entry.restored");
    set({ keeperData: next });
    await get().refreshBackups();
    return true;
  },

  importKeeperText: async (keeperText): Promise<boolean> => {
    const result = await writeKeeper(keeperText, "import");
    if (!result.ok) {
      return false;
    }
    set({ keeperData: parseKeeperText(keeperText), keeperStatus: "ok", legacySweep: { kind: "none" } });
    clearPendingLegacy();
    await get().refreshBackups();
    return true;
  },

  discardKeeper: async (): Promise<boolean> => {
    const result = await writeKeeper("", "discard");
    if (!result.ok) {
      return false;
    }
    set({ keeperData: new Map<string, KeepObj>(), keeperStatus: "ok", legacySweep: { kind: "none" } });
    await get().refreshBackups();
    return true;
  },

  recoverFromLegacy: async (): Promise<string[]> => {
    const legacyText = getPendingLegacyText();
    if (!legacyText) {
      return [];
    }
    const baseText = serializeKeeperData(get().keeperData);
    const merged = mergeKeeperText(baseText, legacyText);
    const result = await writeKeeper(merged.text, "recover");
    if (!result.ok) {
      return [];
    }
    incrementCounter("keeper.recover.legacyFile");
    set({
      keeperData: parseKeeperText(merged.text),
      keeperStatus: "ok",
      legacySweep: { kind: "none" },
    });
    await get().refreshBackups();
    await deletePendingLegacyFile();
    return merged.addedTags;
  },

  keepKeeperOnly: async (): Promise<void> => {
    await deletePendingLegacyFile();
    set({ legacySweep: { kind: "none" } });
  },

  refreshBackups: async (): Promise<void> => {
    const [backups, lastExportAt, lastChangeAt] = await Promise.all([
      listKeeperBackups(),
      getLastKeeperExportAt(),
      getLastKeeperChangeAt(),
    ]);
    set({ backups, lastExportAt, lastChangeAt });
  },

  noteExported: async (): Promise<void> => {
    await recordKeeperExport();
    set({ lastExportAt: await getLastKeeperExportAt() });
  },

  restoreFromBackup: async (uri): Promise<boolean> => {
    const text = await readKeeperBackup(uri);
    if (text === null || text.length === 0) {
      return false;
    }
    const restored = await get().importKeeperText(text);
    if (restored) {
      incrementCounter("keeper.backup.restored");
    }
    return restored;
  },

  removeBackup: async (uri): Promise<boolean> => {
    const removed = await deleteKeeperBackup(uri);
    if (removed) {
      incrementCounter("keeper.backup.deleted");
      await get().refreshBackups();
    }
    return removed;
  },
}));
