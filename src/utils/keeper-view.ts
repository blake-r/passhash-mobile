// keeper-view.ts - Pure derivations shared by every surface that shows keeper entries.
//
// Kept free of React so the rules that decide what a row says are testable without
// rendering anything - and so the Keeper list and the Generator hint list cannot drift
// into telling two different stories about one entry.

import { toString } from "./site-tag";

import type { KeepObj, KeeperSettings } from "./keeper";

export const KEEPER_FIELD_KEYS = ["digits", "punctuation", "mixedCase", "special", "digitsOnly", "length"] as const;

export type KeeperFieldKey = (typeof KEEPER_FIELD_KEYS)[number];

/**
 * A stored setting has three states, and silence must never stand for two of them at
 * once: pinned on, pinned off ("this site must not contain digits"), or open to any
 * value because the record left the field out.
 */
export type SlotState = "on" | "off" | "any";

export interface FieldSlot {
  field: KeeperFieldKey;
  state: SlotState;
  /** Locale-neutral glyph naming this constraint; empty for length until it has one. */
  symbol: string;
}

/** Marks a constraint that is explicitly switched off rather than absent. */
export const DISABLED_PREFIX = "-";

/** Stands for a field the record left open. Locale-neutral so columns never shift. */
export const ANY_TOKEN = "*";

/** Separates slots in every rendered summary so both surfaces read identically. */
export const SLOT_SEPARATOR = " \u00b7 ";

/**
 * Rows above this count get a filter field. Derived once from ~54dp rows against a phone
 * viewport: below it the whole list fits on a screen or two, above it scrolling stops being
 * a way to find something.
 */
export const KEEPER_FILTER_THRESHOLD = 12;

const SLOT_SYMBOLS: Record<KeeperFieldKey, string> = {
  digits: "0-9",
  punctuation: "!@#",
  mixedCase: "Aa",
  // Shown as the restriction it controls ("letters only"), so every slot reads the same
  // way round - active always means constrained.
  special: "A-Za-z",
  // Deliberately unlike the digit requirement above: this one forbids everything else.
  digitsOnly: "123",
  length: "",
};

/**
 * Names for each field in the polarity the constraint is actually in.
 *
 * Two of these fields are labelled by what they forbid ("No special", "Digits only"), so
 * appending a state word produced double negatives - "No special off" for an entry that
 * simply allows special characters. Each field therefore carries its own opposite wording,
 * and a switched-off constraint is stated positively instead of negated twice.
 */
const FIELD_LABEL_KEYS: Record<KeeperFieldKey, { on: string; off?: string }> = {
  digits: { on: "generator.requirements.digits", off: "keeper.fieldNoDigits" },
  punctuation: { on: "generator.requirements.punctuation", off: "keeper.fieldNoPunctuation" },
  mixedCase: { on: "generator.requirements.mixedCase", off: "keeper.fieldSingleCase" },
  special: { on: "generator.restrictions.noSpecial", off: "keeper.fieldSpecialAllowed" },
  digitsOnly: { on: "generator.restrictions.digitsOnly", off: "keeper.fieldOtherCharsAllowed" },
  length: { on: "generator.restrictions.size" },
};

function booleanState(value: boolean | null): SlotState {
  if (value === null) {
    return "any";
  }
  return value ? "on" : "off";
}

/**
 * Six slots in fixed order - requirements first, then restrictions, then length - so rows
 * can be compared vertically instead of read one by one.
 */
export function settingsSlots(settings: KeeperSettings): FieldSlot[] {
  return [
    { field: "digits", state: booleanState(settings.digits), symbol: SLOT_SYMBOLS.digits },
    { field: "punctuation", state: booleanState(settings.punctuation), symbol: SLOT_SYMBOLS.punctuation },
    { field: "mixedCase", state: booleanState(settings.mixedCase), symbol: SLOT_SYMBOLS.mixedCase },
    {
      field: "special",
      state: booleanState(settings.special === null ? null : !settings.special),
      symbol: SLOT_SYMBOLS.special,
    },
    { field: "digitsOnly", state: booleanState(settings.digitsOnly), symbol: SLOT_SYMBOLS.digitsOnly },
    {
      field: "length",
      state: settings.length === null ? "any" : "on",
      symbol: settings.length === null ? "" : String(settings.length),
    },
  ];
}

/** Length values come from a slider bounded at 4-26, so two characters always suffice. */
const LENGTH_SLOT_WIDTH = 2;

/**
 * Column widths computed once from the symbol table rather than per row, so padding is a
 * constant of the vocabulary and no translation length can shift a column.
 */
export const SLOT_WIDTHS: readonly number[] = KEEPER_FIELD_KEYS.map((key) =>
  key === "length"
    ? Math.max(LENGTH_SLOT_WIDTH, ANY_TOKEN.length)
    : Math.max(SLOT_SYMBOLS[key].length + DISABLED_PREFIX.length, ANY_TOKEN.length),
);

function slotToken(slot: FieldSlot): string {
  if (slot.state === "any") {
    return ANY_TOKEN;
  }
  if (slot.state === "off") {
    return `${DISABLED_PREFIX}${slot.symbol}`;
  }
  return slot.symbol;
}

/**
 * Pads a slot to its column width. Pinned values sit at the left edge so they read as a
 * list; an open field is centred instead, because a lone marker hugging the left edge of
 * every column made the all-open row look like scattered noise rather than six empty cells.
 */
function padSlot(token: string, width: number, state: SlotState): string {
  if (state !== "any") {
    return token.padEnd(width);
  }
  const spare = width - token.length;
  const left = Math.floor(spare / 2);
  return `${" ".repeat(left)}${token}${" ".repeat(spare - left)}`;
}

/**
 * Per-slot strings padded to their column width. Exported so padding correctness can be
 * asserted at slot level; the joined summary alone would hide a width bug.
 */
export function formatSettingsSlots(settings: KeeperSettings): string[] {
  return settingsSlots(settings).map((slot, index) => padSlot(slotToken(slot), SLOT_WIDTHS[index], slot.state));
}

/**
 * One summary string per entry, used by both the Keeper list and the Generator hints.
 *
 * Every slot is padded to the width of its widest possible state rather than its current
 * one, so rows line up vertically in a monospace font no matter which fields are pinned.
 */
export function formatSettingsSummary(settings: KeeperSettings): string {
  return formatSettingsSlots(settings).join(SLOT_SEPARATOR).trimEnd();
}

/**
 * The same facts as words, for screen readers. A composed label reads as one sentence per
 * entry; six separately focusable text nodes would make an audit list unusable by touch
 * exploration alone.
 *
 * Open fields are counted rather than named: naming them would either repeat the negative
 * wording ("No special any value") or invent a neutral name for every field, and what a
 * listener needs to know is that the rest of the entry is not pinned.
 */
export function describeSettings(settings: KeeperSettings, translate: (key: string) => string): string {
  const slots = settingsSlots(settings);
  const pinned = slots
    .filter((slot) => slot.state !== "any")
    .map((slot) => {
      const labels = FIELD_LABEL_KEYS[slot.field];
      if (slot.state === "on") {
        return slot.field === "length" ? `${translate(labels.on)} ${slot.symbol}` : translate(labels.on);
      }
      return translate(labels.off ?? labels.on);
    });

  if (pinned.length === 0) {
    return translate("keeper.allOpen");
  }
  if (pinned.length < slots.length) {
    pinned.push(translate("keeper.someOpen"));
  }
  return pinned.join(", ");
}

/**
 * Human order for tags on screen.
 *
 * Primary key is the lowercased tag compared as UTF-16 code units, tie-break is the raw tag,
 * so tags differing only by case resolve deterministically instead of following Map insertion
 * order. Deliberately not Intl.Collator: Hermes projects platform ICU, whose CLDR version
 * varies by Android release, and an ordering that changes between devices cannot be pinned by
 * a test. This comparator behaves identically on every device and in CI.
 *
 * What it does not do, stated so nobody assumes otherwise: punctuation still sorts before
 * digits ("bank.example" before "bank2") and Cyrillic still sorts after Latin.
 */
export function createTagComparator(): (a: KeepObj, b: KeepObj) => number {
  return (a, b) => {
    const aTag = toString(a);
    const bTag = toString(b);
    const aLower = aTag.toLowerCase();
    const bLower = bTag.toLowerCase();
    if (aLower !== bLower) {
      return aLower < bLower ? -1 : 1;
    }
    if (aTag !== bTag) {
      return aTag < bTag ? -1 : 1;
    }
    return 0;
  };
}

/** Entries in human order; serialization keeps its own byte sort untouched. */
export function sortEntries(data: Map<string, KeepObj>): KeepObj[] {
  return Array.from(data.values()).sort(createTagComparator());
}

/**
 * Substring filter over what the row actually shows, so typing a versioned tag finds it.
 * Order is preserved rather than re-ranked - rows must not jump under a finger while typing,
 * and both surfaces use this one function so they cannot disagree about order.
 */
export function filterEntries(query: string, data: Map<string, KeepObj>): KeepObj[] {
  const sorted = sortEntries(data);
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return sorted;
  }
  return sorted.filter((keepObj) => toString(keepObj).toLowerCase().includes(needle));
}

/** Width of the delete affordance that a leftward drag uncovers behind a row. */
export const SWIPE_DELETE_WIDTH = 76;

/** Horizontal travel that turns a touch into a swipe instead of a tap. */
export const SWIPE_CLAIM_DISTANCE = 8;

/** Share of the row width a drag must cover before release deletes the entry. */
export const SWIPE_DELETE_RATIO = 0.5;

export type SwipeOutcome = "delete" | "reveal" | "closed";

/**
 * Travel needed to delete on release. Half the row keeps the gesture deliberate, the
 * doubled affordance width keeps it reachable on a narrow row, and the row width caps
 * both so a short row can never ask for a drag longer than itself.
 */
export function swipeDeleteThreshold(rowWidth: number): number {
  return Math.min(rowWidth, Math.max(SWIPE_DELETE_WIDTH * 2, rowWidth * SWIPE_DELETE_RATIO));
}

/**
 * What a released drag means. Pure so the thresholds can be asserted without a gesture:
 * a row that deletes too early loses data, one that never deletes makes the affordance
 * a lie.
 */
export function resolveSwipeOutcome(offsetX: number, rowWidth: number): SwipeOutcome {
  const dragged = Math.max(0, -offsetX);
  if (dragged >= swipeDeleteThreshold(rowWidth)) {
    return "delete";
  }
  if (dragged >= SWIPE_DELETE_WIDTH / 2) {
    return "reveal";
  }
  return "closed";
}

/**
 * Fields where the stored entry pins a value that differs from the current generator
 * settings. Null means "any", so it never counts as a difference.
 */
export function differingFields(stored: KeeperSettings, current: KeeperSettings): KeeperFieldKey[] {
  return KEEPER_FIELD_KEYS.filter((key) => stored[key] !== null && stored[key] !== current[key]);
}
