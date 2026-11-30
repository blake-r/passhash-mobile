// storage.ts - AsyncStorage wrapper for settings compatibility
// Compatible with QtQuick Settings format for seamless migration
//
// Keeper data has exactly one writer here (`writeKeeper`) so that every path -
// Generate, import, recovery, discard, Qt migration - passes the same guard and
// the same quarantine step. Screens never touch the encrypted value directly.

import AsyncStorage from "@react-native-async-storage/async-storage";

import { incrementCounter } from "./diagnostics";
import {
  decryptKeeperData,
  encryptKeeperData,
  isEncryptedEnvelope,
  isEncryptionAvailable,
  KeeperDecryptError,
} from "./secure-storage";

const SETTINGS_KEYS = {
  // Requirements category
  DIGITS: "Requirements.digits",
  PUNCTUATION: "Requirements.punctuation",
  MIXED_CASE: "Requirements.mixedCase",
  // Restrictions category
  NO_SPECIAL: "Restrictions.noSpecial",
  DIGITS_ONLY: "Restrictions.digitsOnly",
  PASSWORD_LENGTH: "Restrictions.passwordLength",
  // Keeper category
  KEEPER_DATA: "Keeper.data",
};

export const KEEPER_DATA_STORAGE_KEY = SETTINGS_KEYS.KEEPER_DATA;

export interface GeneratorFields {
  digits: boolean;
  punctuation: boolean;
  mixedCase: boolean;
  noSpecial: boolean;
  digitsOnly: boolean;
  passwordLength: number;
}

export type AppSettings = GeneratorFields & { keeperData: string };

const DEFAULT_GENERATOR_SETTINGS: GeneratorFields = {
  digits: true,
  punctuation: true,
  mixedCase: true,
  noSpecial: false,
  digitsOnly: false,
  passwordLength: 8,
};

const FIELD_TO_STORAGE_KEY: Record<keyof GeneratorFields, string> = {
  digits: SETTINGS_KEYS.DIGITS,
  punctuation: SETTINGS_KEYS.PUNCTUATION,
  mixedCase: SETTINGS_KEYS.MIXED_CASE,
  noSpecial: SETTINGS_KEYS.NO_SPECIAL,
  digitsOnly: SETTINGS_KEYS.DIGITS_ONLY,
  passwordLength: SETTINGS_KEYS.PASSWORD_LENGTH,
};

// Qt settings keys back to settings fields (used by Qt migration)
const QT_KEY_TO_FIELD: Record<string, keyof GeneratorFields> = Object.fromEntries(
  (Object.entries(FIELD_TO_STORAGE_KEY) as [keyof GeneratorFields, string][]).map(([field, qtKey]) => [qtKey, field]),
);

function serializeSetting(value: boolean | number): string {
  return typeof value === "string" ? value : value.toString();
}

function deserializeSetting(field: keyof GeneratorFields, value: string): boolean | number {
  if (field === "passwordLength") {
    return parseInt(value, 10);
  }
  return value === "true";
}

export async function loadGeneratorSettings(): Promise<GeneratorFields> {
  try {
    const values = await AsyncStorage.multiGet(Object.values(FIELD_TO_STORAGE_KEY));
    const settings: GeneratorFields = { ...DEFAULT_GENERATOR_SETTINGS };

    values.forEach(([key, value]): void => {
      if (value === null) {
        return;
      }
      const field = QT_KEY_TO_FIELD[key];
      if (field !== undefined) {
        (settings as Record<keyof GeneratorFields, boolean | number>)[field] = deserializeSetting(field, value);
      }
    });

    return settings;
  } catch (error) {
    console.error("Error loading settings:", error);
    return { ...DEFAULT_GENERATOR_SETTINGS };
  }
}

/** Whole settings map including the raw keeper value; keeper writes go through `writeKeeper`. */
export async function loadSettings(): Promise<AppSettings> {
  const settings = await loadGeneratorSettings();
  let keeperData = "";
  try {
    keeperData = (await AsyncStorage.getItem(SETTINGS_KEYS.KEEPER_DATA)) ?? "";
  } catch (error) {
    console.error("Error loading keeper data:", error);
  }
  return { ...settings, keeperData };
}

export async function saveSetting(key: keyof GeneratorFields, value: boolean | number): Promise<void> {
  try {
    await AsyncStorage.setItem(FIELD_TO_STORAGE_KEY[key], serializeSetting(value));
  } catch (error) {
    console.error("Error saving setting:", error);
  }
}

export async function saveSettings(settings: Partial<GeneratorFields>): Promise<void> {
  try {
    const items = (Object.entries(settings) as [keyof GeneratorFields, boolean | number][]).map(
      ([field, value]): [string, string] => [FIELD_TO_STORAGE_KEY[field], serializeSetting(value)],
    );
    await AsyncStorage.multiSet(items);
  } catch (error) {
    console.error("Error saving settings:", error);
  }
}

export async function clearSettings(): Promise<void> {
  try {
    await AsyncStorage.multiRemove(Object.values(SETTINGS_KEYS));
    await AsyncStorage.multiRemove(quarantineKeys());
    keeperStatus = "ok";
    quarantineCache = [];
  } catch (error) {
    console.error("Error clearing settings:", error);
  }
}

/**
 * Apply migrated settings from Qt to AsyncStorage.
 * The keeper payload goes through `writeKeeper` like every other writer.
 */
export async function applyMigratedSettings(migratedSettings: {
  "Requirements.digits"?: boolean;
  "Requirements.punctuation"?: boolean;
  "Requirements.mixedCase"?: boolean;
  "Restrictions.noSpecial"?: boolean;
  "Restrictions.digitsOnly"?: boolean;
  "Restrictions.passwordLength"?: number;
  "Keeper.data"?: string;
}): Promise<void> {
  try {
    const items: [string, string][] = [];

    for (const [qtKey, value] of Object.entries(migratedSettings) as [string, boolean | number | string][]) {
      if (qtKey === SETTINGS_KEYS.KEEPER_DATA) {
        continue;
      }
      const field = QT_KEY_TO_FIELD[qtKey];
      if (field === undefined) {
        continue;
      }
      items.push([qtKey, serializeSetting(value as boolean | number)]);
    }

    if (items.length > 0) {
      await AsyncStorage.multiSet(items);
      console.log(`Applied ${items.length} migrated settings from Qt`);
    }

    const keeperText = migratedSettings["Keeper.data"];
    if (typeof keeperText === "string" && keeperText.length > 0) {
      await writeKeeper(keeperText, "migrate");
    }
  } catch (error) {
    console.error("Error applying migrated settings:", error);
  }
}

/**
 * Check if this is the first launch of the React Native app.
 * Returns true if no React Native settings have been saved yet.
 */
export async function isFirstLaunch(): Promise<boolean> {
  try {
    const values = await AsyncStorage.multiGet(Object.values(SETTINGS_KEYS));
    // If all values are null, this is the first launch
    return values.every(([, value]) => value === null);
  } catch (error) {
    console.error("Error checking first launch:", error);
    return true; // Assume first launch on error
  }
}

// ---------------------------------------------------------------------------
// Theme preference
// ---------------------------------------------------------------------------

const THEME_PREFERENCE_KEY = "UI.themePreference";

export type StoredThemePreference = "system" | "dark" | "light";

export async function loadThemePreference(): Promise<StoredThemePreference> {
  try {
    const value = await AsyncStorage.getItem(THEME_PREFERENCE_KEY);
    if (value === "dark" || value === "light" || value === "system") {
      return value;
    }
    return "system";
  } catch (error) {
    console.error("Error loading theme preference:", error);
    return "system";
  }
}

export async function saveThemePreference(value: StoredThemePreference): Promise<void> {
  try {
    await AsyncStorage.setItem(THEME_PREFERENCE_KEY, value);
  } catch (error) {
    console.error("Error saving theme preference:", error);
  }
}

// ---------------------------------------------------------------------------
// Keeper state machine
// ---------------------------------------------------------------------------

/**
 * `ok`               - readable (encrypted on device, plaintext on web)
 * `legacy-plaintext` - readable plaintext that must be re-encrypted on next write
 * `key-unavailable`   - secure storage could not be read right now (locked device)
 * `key-lost`          - ciphertext present but its key is gone or unusable
 */
export type KeeperStatus = "ok" | "legacy-plaintext" | "key-unavailable" | "key-lost";

export type KeeperFailureDetail = "missing-key" | "corrupt";

export interface KeeperState {
  status: KeeperStatus;
  /** Decrypted keeper text; empty when the stored value cannot be read. */
  text: string;
}

let keeperStatus: KeeperStatus = "ok";

export function getKeeperStatus(): KeeperStatus {
  return keeperStatus;
}

/** Statuses in which ordinary writes may proceed without an explicit recovery intent. */
function isWritable(status: KeeperStatus): boolean {
  return status === "ok" || status === "legacy-plaintext";
}

export async function loadKeeperState(): Promise<KeeperState> {
  let raw: string | null = null;
  try {
    raw = await AsyncStorage.getItem(SETTINGS_KEYS.KEEPER_DATA);
  } catch (error) {
    console.error("Error reading keeper data:", error);
    raw = null;
  }

  if (!raw) {
    keeperStatus = "ok";
    incrementCounter("keeper.load.ok");
    return { status: "ok", text: "" };
  }

  if (!isEncryptedEnvelope(raw)) {
    const status: KeeperStatus = isEncryptionAvailable() ? "legacy-plaintext" : "ok";
    keeperStatus = status;
    incrementCounter(status === "legacy-plaintext" ? "keeper.load.legacyPlaintext" : "keeper.load.ok");
    return { status, text: raw };
  }

  try {
    const text = await decryptKeeperData(raw);
    keeperStatus = "ok";
    incrementCounter("keeper.load.ok");
    return { status: "ok", text };
  } catch (error) {
    const reason = error instanceof KeeperDecryptError ? error.reason : undefined;
    if (reason === "key-unavailable") {
      keeperStatus = "key-unavailable";
      incrementCounter("keeper.load.keyUnavailable");
      return { status: "key-unavailable", text: "" };
    }
    console.error("Error decrypting keeper data:", error);
    keeperStatus = "key-lost";
    incrementCounter("keeper.load.keyLost");
    return { status: "key-lost", text: "" };
  }
}

// ---------------------------------------------------------------------------
// Quarantine ring - ciphertext snapshots taken before destructive writes
// ---------------------------------------------------------------------------

const QUARANTINE_PREFIX = "@PasswordHasher:Keeper.quarantine.";
const QUARANTINE_SLOTS = 3;

export type KeeperWriteIntent = "generate" | "import" | "recover" | "discard" | "migrate" | "overwrite";

/** Intents that replace existing data and therefore quarantine it first. */
const DESTRUCTIVE_INTENTS: readonly KeeperWriteIntent[] = ["import", "recover", "discard", "migrate", "overwrite"];

/** Intents allowed while the current data cannot be read. */
const RECOVERY_INTENTS: readonly KeeperWriteIntent[] = ["import", "recover", "discard"];

export interface QuarantineEntry {
  id: string;
  intent: KeeperWriteIntent;
  createdAt: number;
  envelope: string;
}

let quarantineCache: QuarantineEntry[] = [];

function quarantineKeys(): string[] {
  return Array.from({ length: QUARANTINE_SLOTS }, (_, index) => `${QUARANTINE_PREFIX}${index}`);
}

async function readQuarantineSlots(): Promise<QuarantineEntry[]> {
  try {
    const values = await AsyncStorage.multiGet(quarantineKeys());
    return values
      .map(([, value]) => {
        if (!value) {
          return null;
        }
        try {
          const parsed = JSON.parse(value) as QuarantineEntry;
          return parsed && typeof parsed.envelope === "string" ? parsed : null;
        } catch {
          return null;
        }
      })
      .filter((entry): entry is QuarantineEntry => entry !== null);
  } catch (error) {
    console.error("Error reading quarantine slots:", error);
    return [];
  }
}

async function writeQuarantineSlots(entries: QuarantineEntry[]): Promise<void> {
  const pairs: [string, string][] = [];
  const emptyKeys: string[] = [];
  quarantineKeys().forEach((key, index) => {
    if (entries[index]) {
      pairs.push([key, JSON.stringify(entries[index])]);
    } else {
      emptyKeys.push(key);
    }
  });
  if (pairs.length > 0) {
    await AsyncStorage.multiSet(pairs);
  }
  if (emptyKeys.length > 0) {
    await AsyncStorage.multiRemove(emptyKeys);
  }
  quarantineCache = entries.slice(0, QUARANTINE_SLOTS);
}

export async function listQuarantine(): Promise<QuarantineEntry[]> {
  quarantineCache = await readQuarantineSlots();
  return quarantineCache;
}

export function getCachedQuarantine(): QuarantineEntry[] {
  return quarantineCache;
}

async function pushQuarantine(envelope: string, intentToRecord: KeeperWriteIntent): Promise<void> {
  const existing = await readQuarantineSlots();
  if (existing.length >= QUARANTINE_SLOTS) {
    incrementCounter("quarantine.evicted");
  }
  const entry: QuarantineEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    intent: intentToRecord,
    createdAt: Date.now(),
    envelope,
  };
  await writeQuarantineSlots([entry, ...existing].slice(0, QUARANTINE_SLOTS));
}

async function quarantineCurrent(intentToRecord: KeeperWriteIntent): Promise<void> {
  let raw: string | null = null;
  try {
    raw = await AsyncStorage.getItem(SETTINGS_KEYS.KEEPER_DATA);
  } catch (error) {
    console.error("Error reading keeper data for quarantine:", error);
    return;
  }
  if (!raw) {
    return;
  }
  // Ciphertext is stored verbatim; re-encrypting would change the bytes because
  // every encryption uses a fresh IV. Legacy plaintext is encrypted first so the
  // ring never becomes a second unencrypted copy of keeper on disk.
  const envelope = isEncryptedEnvelope(raw) ? raw : await encryptKeeperData(raw);
  if (!envelope) {
    return;
  }
  await pushQuarantine(envelope, intentToRecord);
}

/** Restores a quarantined snapshot verbatim, after proving the key still opens it. */
export async function restoreQuarantine(id: string): Promise<boolean> {
  const slots = await readQuarantineSlots();
  const index = slots.findIndex((entry) => entry.id === id);
  if (index < 0) {
    return false;
  }
  const entry = slots[index];
  try {
    await decryptKeeperData(entry.envelope);
    // Restoring overwrites live data, so the state being replaced has to become
    // undoable too - otherwise the undo mechanism is itself irreversible.
    await quarantineCurrent("overwrite");
    await AsyncStorage.setItem(SETTINGS_KEYS.KEEPER_DATA, entry.envelope);
    keeperStatus = "ok";
    incrementCounter("keeper.recover.quarantine");
    const remaining = (await readQuarantineSlots()).filter((slot) => slot.id !== id);
    await writeQuarantineSlots(remaining);
    return true;
  } catch (error) {
    console.error("Error restoring quarantined keeper data:", error);
    return false;
  }
}

export interface KeeperWriteResult {
  ok: boolean;
  /** True when the write was refused because keeper is not readable right now. */
  blocked?: boolean;
}

/**
 * The single writer for keeper data.
 *
 * While keeper is unreadable (`key-unavailable`, `key-lost`) ordinary writes are
 * refused instead of re-encrypting over ciphertext that still holds the user's
 * entries. Only explicit recovery intents may write in those states.
 */
export async function writeKeeper(text: string, intent: KeeperWriteIntent): Promise<KeeperWriteResult> {
  if (!isWritable(keeperStatus) && !RECOVERY_INTENTS.includes(intent)) {
    incrementCounter("keeper.write.blockedByStatus");
    console.warn(`Keeper write blocked in status "${keeperStatus}" for intent "${intent}"`);
    return { ok: false, blocked: true };
  }

  try {
    if (DESTRUCTIVE_INTENTS.includes(intent)) {
      await quarantineCurrent(intent);
    }
    const serialized = await encryptKeeperData(text);
    await AsyncStorage.setItem(SETTINGS_KEYS.KEEPER_DATA, serialized);
    keeperStatus = "ok";
    return { ok: true };
  } catch (error) {
    console.error("Error saving keeper data:", error);
    return { ok: false };
  }
}
