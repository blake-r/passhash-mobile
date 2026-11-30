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
  listQuarantine,
  loadGeneratorSettings,
  loadKeeperState,
  loadThemePreference,
  QuarantineEntry,
  restoreQuarantine as restoreQuarantineStorage,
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
  quarantine: QuarantineEntry[];
  themePreference: StoredThemePreference;

  initialize: () => Promise<void>;
  applyLoadedPayload: (payload: LoadedPayload) => void;
  retryKeeperLoad: () => Promise<void>;
  refreshAfterBlockedWrite: () => Promise<void>;
  setSetting: <K extends SettingField>(field: K, value: GeneratorSettings[K]) => void;
  persistSettings: () => Promise<void>;
  storeSiteTag: (siteTag: string, settings: KeeperSettings) => StoreSiteTagOutcome;
  updateSavedSettings: (siteTag: string) => Promise<boolean>;
  importKeeperText: (keeperText: string) => Promise<boolean>;
  discardKeeper: () => Promise<boolean>;
  recoverFromLegacy: () => Promise<string[]>;
  keepKeeperOnly: () => Promise<void>;
  restoreQuarantineEntry: (id: string) => Promise<boolean>;
  refreshQuarantine: () => Promise<void>;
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
  quarantine: [],
  themePreference: "system",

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
      quarantine: await listQuarantine(),
      themePreference,
    });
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

  importKeeperText: async (keeperText): Promise<boolean> => {
    const result = await writeKeeper(keeperText, "import");
    if (!result.ok) {
      return false;
    }
    set({ keeperData: parseKeeperText(keeperText), keeperStatus: "ok", legacySweep: { kind: "none" } });
    clearPendingLegacy();
    await get().refreshQuarantine();
    return true;
  },

  discardKeeper: async (): Promise<boolean> => {
    const result = await writeKeeper("", "discard");
    if (!result.ok) {
      return false;
    }
    set({ keeperData: new Map<string, KeepObj>(), keeperStatus: "ok", legacySweep: { kind: "none" } });
    await get().refreshQuarantine();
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
      quarantine: await listQuarantine(),
    });
    await deletePendingLegacyFile();
    return merged.addedTags;
  },

  keepKeeperOnly: async (): Promise<void> => {
    await deletePendingLegacyFile();
    set({ legacySweep: { kind: "none" } });
  },

  restoreQuarantineEntry: async (id): Promise<boolean> => {
    const restored = await restoreQuarantineStorage(id);
    if (!restored) {
      return false;
    }
    const keeperState = await loadKeeperState();
    set({
      keeperData: parseKeeperText(keeperState.text),
      keeperStatus: keeperState.status,
      quarantine: await listQuarantine(),
      legacySweep: { kind: "none" },
    });
    return true;
  },

  refreshQuarantine: async (): Promise<void> => {
    set({ quarantine: await listQuarantine() });
  },
}));
