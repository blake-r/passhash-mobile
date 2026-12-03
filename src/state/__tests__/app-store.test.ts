import { generatorSettingsToCodes, keeperSettingsToGenerator, useAppStore } from "../app-store";

import type { KeepObj, KeeperSettings } from "../../utils/keeper";

jest.mock("../../utils/storage", () => ({
  loadGeneratorSettings: jest.fn(async () => ({
    digits: true,
    punctuation: true,
    mixedCase: true,
    noSpecial: false,
    digitsOnly: false,
    passwordLength: 8,
  })),
  loadThemePreference: jest.fn(async () => "system"),
  loadKeeperState: jest.fn(async () => ({ status: "ok", text: "" })),
  saveSettings: jest.fn(async () => undefined),
  saveThemePreference: jest.fn(async () => undefined),
  writeKeeper: jest.fn(async () => ({ ok: true })),
}));

jest.mock("../../utils/keeper-backup", () => ({
  listKeeperBackups: jest.fn(async () => []),
  getLastKeeperExportAt: jest.fn(async () => null),
  getLastKeeperChangeAt: jest.fn(async () => null),
  recordKeeperExport: jest.fn(async () => undefined),
  readKeeperBackup: jest.fn(async () => null),
  deleteKeeperBackup: jest.fn(async () => true),
}));

const storage = jest.requireMock("../../utils/storage") as {
  writeKeeper: jest.Mock;
};

const currentCodes = generatorSettingsToCodes({
  digits: true,
  punctuation: true,
  mixedCase: true,
  noSpecial: false,
  digitsOnly: false,
  passwordLength: 8,
});

function entry(settings: KeeperSettings): KeepObj {
  return {
    tag: "google",
    ver: NaN,
    settings,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  useAppStore.setState({
    keeperData: new Map<string, KeepObj>(),
    keeperStatus: "ok",
    settings: {
      digits: true,
      punctuation: true,
      mixedCase: true,
      noSpecial: false,
      digitsOnly: false,
      passwordLength: 8,
    },
    savedSettings: {
      digits: true,
      punctuation: true,
      mixedCase: true,
      noSpecial: false,
      digitsOnly: false,
      passwordLength: 8,
    },
  });
});

describe("storeSiteTag write policy", () => {
  it("creates an entry for a new tag and persists it", async () => {
    const outcome = useAppStore.getState().storeSiteTag("google", currentCodes);
    expect(outcome).toEqual({ kind: "created" });
    expect(useAppStore.getState().keeperData.has("google")).toBe(true);
    expect(storage.writeKeeper).toHaveBeenCalledWith("google=DPMSo8", "generate");
  });

  it("never overwrites stored settings that disagree", async () => {
    useAppStore.setState({ keeperData: new Map([["google", entry({ ...currentCodes, length: 12 })]]) });

    const outcome = useAppStore.getState().storeSiteTag("google", currentCodes);
    expect(outcome).toEqual({ kind: "conflict" });
    expect(storage.writeKeeper).not.toHaveBeenCalled();
    expect(useAppStore.getState().keeperData.get("google")?.settings.length).toBe(12);
  });

  it("fills wildcard fields of an imported entry", async () => {
    const imported = entry({
      digits: null,
      punctuation: null,
      mixedCase: null,
      special: null,
      digitsOnly: null,
      length: null,
    });
    useAppStore.setState({ keeperData: new Map([["google", imported]]) });

    const outcome = useAppStore.getState().storeSiteTag("google", currentCodes);
    expect(outcome).toEqual({ kind: "updated" });
    expect(useAppStore.getState().keeperData.get("google")?.settings).toEqual(currentCodes);
    expect(storage.writeKeeper).toHaveBeenCalledTimes(1);
  });

  it("skips the write when nothing changed", async () => {
    useAppStore.setState({ keeperData: new Map([["google", entry(currentCodes)]]) });

    const outcome = useAppStore.getState().storeSiteTag("google", currentCodes);
    expect(outcome).toEqual({ kind: "unchanged" });
    expect(storage.writeKeeper).not.toHaveBeenCalled();
  });

  it("refuses to write while keeper is unreadable", async () => {
    useAppStore.setState({ keeperStatus: "key-lost" });

    const outcome = useAppStore.getState().storeSiteTag("google", currentCodes);
    expect(outcome).toEqual({ kind: "blocked", status: "key-lost" });
    expect(storage.writeKeeper).not.toHaveBeenCalled();
    expect(useAppStore.getState().keeperData.size).toBe(0);
  });

  it("protects the stored entry when a versioned tag is generated", async () => {
    useAppStore.setState({ keeperData: new Map([["bank", entry({ ...currentCodes, length: 12 })]]) });

    // "bank:2" is the same site with a bumped counter, so it must find the
    // entry stored as "bank" instead of silently replacing it.
    const outcome = useAppStore.getState().storeSiteTag("bank:2", currentCodes);
    expect(outcome).toEqual({ kind: "conflict" });
    expect(storage.writeKeeper).not.toHaveBeenCalled();
    expect(useAppStore.getState().keeperData.get("bank")?.settings.length).toBe(12);
  });

  it("updates the base entry when a versioned tag agrees with it", async () => {
    useAppStore.setState({ keeperData: new Map([["bank", entry(currentCodes)]]) });

    const outcome = useAppStore.getState().storeSiteTag("bank:2", currentCodes);
    expect(outcome).toEqual({ kind: "unchanged" });
    expect(useAppStore.getState().keeperData.has("bank")).toBe(true);
  });
});

const wildcard: KeeperSettings = {
  digits: null,
  punctuation: null,
  mixedCase: null,
  special: null,
  digitsOnly: null,
  length: null,
};

const fallback = {
  digits: false,
  punctuation: false,
  mixedCase: false,
  noSpecial: true,
  digitsOnly: true,
  passwordLength: 20,
};

describe("keeperSettingsToGenerator", () => {
  it("keeps the current generator value wherever the entry pins nothing", () => {
    expect(keeperSettingsToGenerator(wildcard, fallback)).toEqual(fallback);
  });

  it("inverts the stored special restriction instead of copying it", () => {
    expect(keeperSettingsToGenerator({ ...currentCodes, special: false }, fallback).noSpecial).toBe(true);
    expect(keeperSettingsToGenerator({ ...currentCodes, special: true }, fallback).noSpecial).toBe(false);
  });

  it("round-trips through generatorSettingsToCodes", () => {
    const settings = {
      digits: false,
      punctuation: true,
      mixedCase: false,
      noSpecial: true,
      digitsOnly: false,
      passwordLength: 14,
    };
    expect(keeperSettingsToGenerator(generatorSettingsToCodes(settings), fallback)).toEqual(settings);
  });
});

describe("keeper edit handoff", () => {
  it("hands a stored entry over once and clears the request", () => {
    useAppStore.setState({ keeperData: new Map([["google", entry(currentCodes)]]) });

    expect(useAppStore.getState().requestKeeperEdit("google:2")).toBe(true);
    expect(useAppStore.getState().pendingEdit).toEqual({ tag: "google", settings: currentCodes });
    expect(useAppStore.getState().consumePendingEdit()).toEqual({ tag: "google", settings: currentCodes });
    expect(useAppStore.getState().pendingEdit).toBeNull();
    expect(useAppStore.getState().consumePendingEdit()).toBeNull();
  });

  it("refuses a tag keeper does not hold", () => {
    expect(useAppStore.getState().requestKeeperEdit("nowhere")).toBe(false);
    expect(useAppStore.getState().pendingEdit).toBeNull();
  });
});

describe("keeper entry deletion", () => {
  it("removes the entry, persists the remainder and returns it for undo", async () => {
    const kept = entry(currentCodes);
    useAppStore.setState({
      keeperData: new Map<string, KeepObj>([
        ["google", kept],
        ["bank", { tag: "bank", ver: NaN, settings: { ...currentCodes, length: 12 } }],
      ]),
    });

    const removed = await useAppStore.getState().removeKeeperEntry("google");

    expect(removed).toEqual(kept);
    expect(useAppStore.getState().keeperData.has("google")).toBe(false);
    expect(storage.writeKeeper).toHaveBeenCalledWith("bank=DPMSo12", "overwrite");
  });

  it("reports failure instead of pretending the entry is gone", async () => {
    storage.writeKeeper.mockResolvedValueOnce({ ok: false });
    useAppStore.setState({ keeperData: new Map([["google", entry(currentCodes)]]) });

    expect(await useAppStore.getState().removeKeeperEntry("google")).toBeNull();
    expect(storage.writeKeeper).toHaveBeenCalledTimes(1);
  });

  it("refuses to delete while keeper cannot be read", async () => {
    useAppStore.setState({ keeperStatus: "key-lost", keeperData: new Map([["google", entry(currentCodes)]]) });

    expect(await useAppStore.getState().removeKeeperEntry("google")).toBeNull();
    expect(storage.writeKeeper).not.toHaveBeenCalled();
  });

  it("puts a deleted entry back", async () => {
    const kept = entry(currentCodes);
    useAppStore.setState({ keeperData: new Map() });

    expect(await useAppStore.getState().restoreKeeperEntry(kept)).toBe(true);
    expect(useAppStore.getState().keeperData.get("google")).toEqual(kept);
    expect(storage.writeKeeper).toHaveBeenCalledWith("google=DPMSo8", "overwrite");
  });
});
