import { parseKeeperText, serializeKeeperData } from "../keeper";
import { differingFields, isWildcardEntry, settingsTokens, sortEntries } from "../keeper-view";

const concrete = {
  digits: true,
  punctuation: true,
  mixedCase: true,
  special: false,
  digitsOnly: false,
  length: 16,
};

const wildcard = {
  digits: null,
  punctuation: null,
  mixedCase: null,
  special: null,
  digitsOnly: null,
  length: null,
};

describe("sortEntries", () => {
  it("orders tags for humans, including Cyrillic", () => {
    const data = parseKeeperText("zebra=D8\napple=D8\nкошелек=D8");
    expect(sortEntries(data).map((keepObj) => keepObj.tag)).toEqual(["apple", "zebra", "кошелек"]);
  });

  it("matches the order an exported file uses", () => {
    const data = parseKeeperText("bank2=D8\nbank.example=D8\nZebra=D8");
    const rows = sortEntries(data).map((keepObj) => keepObj.tag);
    const fileOrder = serializeKeeperData(data)
      .split("\n")
      .map((line) => line.split("=")[0]);
    expect(rows).toEqual(fileOrder);
  });

  it("keeps a versioned tag visible as its own row", () => {
    const data = parseKeeperText("bank=D8");
    expect(sortEntries(data).map((keepObj) => keepObj.tag)).toEqual(["bank"]);
  });
});

describe("isWildcardEntry", () => {
  it("treats an all-null entry as open rather than broken", () => {
    expect(isWildcardEntry(wildcard)).toBe(true);
    expect(isWildcardEntry(concrete)).toBe(false);
    expect(isWildcardEntry({ ...concrete, length: null })).toBe(false);
  });
});

describe("settingsTokens", () => {
  it("renders only the settings that are pinned", () => {
    expect(settingsTokens(concrete)).toEqual(["0-9", "!@#", "Aa", "A-Za-z", "16"]);
    expect(settingsTokens({ ...wildcard, length: 12 })).toEqual(["12"]);
    expect(settingsTokens(wildcard)).toEqual([]);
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
