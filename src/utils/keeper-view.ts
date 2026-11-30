// keeper-view.ts - Pure derivations for the keeper screen and the Generator prompt.
//
// Kept free of React so the rules that decide what a row says are testable
// without rendering anything.

import { toString } from "./site-tag";

import type { KeepObj, KeeperSettings } from "./keeper";

export const KEEPER_FIELD_KEYS = ["digits", "punctuation", "mixedCase", "special", "digitsOnly", "length"] as const;

export type KeeperFieldKey = (typeof KEEPER_FIELD_KEYS)[number];

/**
 * Entries in file order. The exported file is the only order with an external
 * witness (the Qt layout), so rows and hints share it instead of each inventing
 * one; comparing `tag=` keeps prefix tags in the same order as a serialized line.
 */
export function sortEntries(data: Map<string, KeepObj>): KeepObj[] {
  return Array.from(data.values()).sort((a, b) => {
    const aKey = `${toString(a)}=`;
    const bKey = `${toString(b)}=`;
    if (aKey < bKey) return -1;
    if (aKey > bKey) return 1;
    return 0;
  });
}

/**
 * A stored entry whose every field is null accepts any settings - it came from
 * an import or a Qt-era record with an empty code string. Rendering that as six
 * empty values would claim the entry is broken when it is deliberately open.
 */
export function isWildcardEntry(settings: KeeperSettings): boolean {
  return KEEPER_FIELD_KEYS.every((key) => settings[key] === null);
}

/** Locale-neutral setting symbols, matching the ones the hint list uses. */
export function settingsTokens(settings: KeeperSettings): string[] {
  const tokens: string[] = [];
  if (settings.digits === true) tokens.push("0-9");
  if (settings.punctuation === true) tokens.push("!@#");
  if (settings.mixedCase === true) tokens.push("Aa");
  if (settings.special === false) tokens.push("A-Za-z");
  // Digits-only already implies the digit requirement; listing "0-9" twice reads
  // like two different constraints.
  if (settings.digitsOnly === true && settings.digits !== true) tokens.push("0-9");
  if (settings.length !== null) tokens.push(String(settings.length));
  return tokens;
}

/**
 * Fields where the stored entry pins a value that differs from the current
 * generator settings. Null means "any", so it never counts as a difference.
 */
export function differingFields(stored: KeeperSettings, current: KeeperSettings): KeeperFieldKey[] {
  return KEEPER_FIELD_KEYS.filter((key) => stored[key] !== null && stored[key] !== current[key]);
}
