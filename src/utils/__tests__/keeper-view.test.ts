import { parseKeeperText } from "../keeper";
import {
  ANY_TOKEN,
  DISABLED_PREFIX,
  KEEPER_FIELD_KEYS,
  SLOT_SEPARATOR,
  SLOT_WIDTHS,
  SWIPE_CLAIM_DISTANCE,
  SWIPE_DELETE_WIDTH,
  createTagComparator,
  describeSettings,
  differingFields,
  filterEntries,
  formatSettingsSlots,
  formatSettingsSummary,
  resolveSwipeOutcome,
  sortEntries,
  swipeDeleteThreshold,
} from "../keeper-view";
import { toString } from "../site-tag";

import type { KeeperSettings } from "../keeper";

const concrete: KeeperSettings = {
  digits: true,
  punctuation: true,
  mixedCase: true,
  special: false,
  digitsOnly: false,
  length: 16,
};

const wildcard: KeeperSettings = {
  digits: null,
  punctuation: null,
  mixedCase: null,
  special: null,
  digitsOnly: null,
  length: null,
};

describe("formatSettingsSummary", () => {
  it("renders every slot in fixed order so rows can be compared vertically", () => {
    expect(formatSettingsSummary(concrete)).toBe("0-9  · !@#  · Aa  · A-Za-z  · -123 · 16");
    expect(formatSettingsSummary(wildcard)).toBe(" *   ·  *   ·  *  ·    *    ·  *   · *");
    expect(formatSettingsSummary({ ...wildcard, length: 12 })).toBe(" *   ·  *   ·  *  ·    *    ·  *   · 12");
    expect(formatSettingsSummary({ ...concrete, digits: false })).toBe("-0-9 · !@#  · Aa  · A-Za-z  · -123 · 16");
    expect(formatSettingsSummary({ ...concrete, digitsOnly: true })).toBe("0-9  · !@#  · Aa  · A-Za-z  · 123  · 16");
    expect(formatSettingsSummary({ ...concrete, special: true })).toBe("0-9  · !@#  · Aa  · -A-Za-z · -123 · 16");
    expect(formatSettingsSummary({ ...concrete, length: null })).toBe("0-9  · !@#  · Aa  · A-Za-z  · -123 · *");
    expect(formatSettingsSummary({ ...concrete, punctuation: null })).toBe("0-9  ·  *   · Aa  · A-Za-z  · -123 · 16");
    expect(formatSettingsSummary({ ...concrete, mixedCase: false })).toBe("0-9  · !@#  · -Aa · A-Za-z  · -123 · 16");
    expect(formatSettingsSummary({ ...concrete, digitsOnly: null })).toBe("0-9  · !@#  · Aa  · A-Za-z  ·  *   · 16");
    expect(formatSettingsSummary({ ...concrete, special: null })).toBe("0-9  · !@#  · Aa  ·    *    · -123 · 16");
    expect(formatSettingsSummary({ ...concrete, digits: null })).toBe(" *   · !@#  · Aa  · A-Za-z  · -123 · 16");
  });
});

describe("slots", () => {
  it("keeps six fixed-width columns for every possible entry", () => {
    const states = [true, false, null] as const;
    const lengths = [null, 16] as const;
    let combinations = 0;
    for (const digits of states) {
      for (const punctuation of states) {
        for (const mixedCase of states) {
          for (const special of states) {
            for (const digitsOnly of states) {
              for (const length of lengths) {
                combinations += 1;
                const settings: KeeperSettings = { digits, punctuation, mixedCase, special, digitsOnly, length };
                const slots = formatSettingsSlots(settings);
                expect(slots).toHaveLength(KEEPER_FIELD_KEYS.length);
                slots.forEach((token, index) => {
                  expect(token.trim().length).toBeGreaterThan(0);
                  expect(token).toHaveLength(SLOT_WIDTHS[index]);
                });
                expect(formatSettingsSummary(settings)).toBe(slots.join(SLOT_SEPARATOR).trimEnd());
                if (digits === true && digitsOnly === true) {
                  expect(slots[0].trim()).not.toBe(slots[4].trim());
                }
              }
            }
          }
        }
      }
    }
    expect(combinations).toBe(486);
  });

  it("exports the vocabulary constants the renderer depends on", () => {
    expect(ANY_TOKEN).toBe("*");
    expect(DISABLED_PREFIX).toBe("-");
    expect(SLOT_SEPARATOR).toContain("\u00b7");
    expect(SLOT_WIDTHS[3]).toBe(7);
    expect(SLOT_WIDTHS[5]).toBe(2);
  });
});

const FIELD_NAMES: Record<string, string> = {
  "generator.requirements.digits": "Digits",
  "generator.requirements.punctuation": "Punctuation",
  "generator.requirements.mixedCase": "Mixed case",
  "generator.restrictions.noSpecial": "No special",
  "generator.restrictions.digitsOnly": "Digits only",
  "generator.restrictions.size": "Size",
  "keeper.fieldNoDigits": "No digits",
  "keeper.fieldNoPunctuation": "No punctuation",
  "keeper.fieldSingleCase": "Single case",
  "keeper.fieldSpecialAllowed": "Special characters allowed",
  "keeper.fieldOtherCharsAllowed": "Other characters allowed",
  "keeper.allOpen": "all settings open",
  "keeper.someOpen": "other settings open",
};

const fakeTranslate = (key: string): string => FIELD_NAMES[key] ?? key;

describe("describeSettings", () => {
  it("states each constraint in its own polarity instead of negating a negative", () => {
    expect(describeSettings(concrete, fakeTranslate)).toBe(
      "Digits, Punctuation, Mixed case, No special, Other characters allowed, Size 16",
    );
    expect(describeSettings({ ...concrete, digits: false }, fakeTranslate)).toBe(
      "No digits, Punctuation, Mixed case, No special, Other characters allowed, Size 16",
    );
    expect(describeSettings({ ...concrete, special: true }, fakeTranslate)).toBe(
      "Digits, Punctuation, Mixed case, Special characters allowed, Other characters allowed, Size 16",
    );
    expect(describeSettings({ ...concrete, mixedCase: false }, fakeTranslate)).toBe(
      "Digits, Punctuation, Single case, No special, Other characters allowed, Size 16",
    );
  });

  it("counts open fields instead of naming them", () => {
    expect(describeSettings(wildcard, fakeTranslate)).toBe("all settings open");
    expect(describeSettings({ ...concrete, punctuation: null }, fakeTranslate)).toBe(
      "Digits, Mixed case, No special, Other characters allowed, Size 16, other settings open",
    );
  });
});

describe("sortEntries", () => {
  it("orders case-insensitively and breaks case-only ties deterministically", () => {
    const data = parseKeeperText("Zebra=D8\napple=D8\nBank=D8\nbank=D8\nкошелек=D8");
    const first = sortEntries(data).map((keepObj) => toString(keepObj));
    const second = sortEntries(data).map((keepObj) => toString(keepObj));
    expect(first).toEqual(["apple", "Bank", "bank", "Zebra", "кошелек"]);
    expect(second).toEqual(first);
  });

  it("keeps a versioned tag visible as its own row", () => {
    const data = parseKeeperText("bank:2=D8");
    expect(sortEntries(data).map((keepObj) => toString(keepObj))).toEqual(["bank:2"]);
  });

  it("is a total order on distinct tags", () => {
    const compare = createTagComparator();
    const data = parseKeeperText("b=D8\na=D8\nc=D8");
    const entries = Array.from(data.values());
    entries.forEach((left) => {
      entries.forEach((right) => {
        if (toString(left) === toString(right)) {
          expect(compare(left, right)).toBe(0);
        } else {
          expect(Math.sign(compare(left, right))).toBe(-Math.sign(compare(right, left)));
        }
      });
    });
  });
});

describe("filterEntries", () => {
  it("lists every entry in comparator order when nothing is typed", () => {
    const data = parseKeeperText("zebra=D8\napple=D8");
    expect(filterEntries("", data).map((keepObj) => toString(keepObj))).toEqual(["apple", "zebra"]);
  });

  it("finds a versioned entry by what the row shows and by its base tag", () => {
    const data = parseKeeperText("bank:2=D8\ngithub.com=D8");
    expect(filterEntries("bank:2", data).map((keepObj) => toString(keepObj))).toEqual(["bank:2"]);
    expect(filterEntries("bank", data).map((keepObj) => toString(keepObj))).toEqual(["bank:2"]);
  });

  it("preserves order instead of re-ranking matches", () => {
    const data = parseKeeperText("zebra=D8\napple=D8\nbanana=D8");
    expect(filterEntries("a", data).map((keepObj) => toString(keepObj))).toEqual(["apple", "banana", "zebra"]);
  });

  it("returns nothing when no tag matches", () => {
    const data = parseKeeperText("bank=D8");
    expect(filterEntries("nowhere", data)).toEqual([]);
  });
});

describe("differingFields", () => {
  it("ignores wildcards and reports pinned differences", () => {
    expect(differingFields(concrete, concrete)).toEqual([]);
    expect(differingFields(wildcard, concrete)).toEqual([]);
    expect(differingFields({ ...concrete, length: 12 }, concrete)).toEqual(["length"]);
    expect(differingFields({ ...concrete, digits: false }, concrete)).toEqual(["digits"]);
  });
});

describe("swipe delete thresholds", () => {
  it("keeps a short drag closed and snaps a revealed affordance open", () => {
    expect(resolveSwipeOutcome(0, 348)).toBe("closed");
    expect(resolveSwipeOutcome(-SWIPE_CLAIM_DISTANCE, 348)).toBe("closed");
    expect(resolveSwipeOutcome(-SWIPE_DELETE_WIDTH / 2, 348)).toBe("reveal");
    expect(resolveSwipeOutcome(-SWIPE_DELETE_WIDTH, 348)).toBe("reveal");
  });

  it("deletes only past half the row, so a reveal never loses data", () => {
    expect(swipeDeleteThreshold(348)).toBe(174);
    expect(resolveSwipeOutcome(-173, 348)).toBe("reveal");
    expect(resolveSwipeOutcome(-174, 348)).toBe("delete");
  });

  it("never asks for a drag longer than a narrow row", () => {
    expect(swipeDeleteThreshold(120)).toBe(120);
    expect(resolveSwipeOutcome(-119, 120)).toBe("reveal");
    expect(resolveSwipeOutcome(-120, 120)).toBe("delete");
  });

  it("ignores rightward travel", () => {
    expect(resolveSwipeOutcome(200, 348)).toBe("closed");
  });
});
