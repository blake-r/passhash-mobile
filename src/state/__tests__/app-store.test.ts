import { generatorSettingsToCodes, useAppStore } from "../app-store";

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
  listQuarantine: jest.fn(async () => []),
  saveSettings: jest.fn(async () => undefined),
  saveThemePreference: jest.fn(async () => undefined),
  writeKeeper: jest.fn(async () => ({ ok: true })),
  restoreQuarantine: jest.fn(async () => true),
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
    path: ["google"],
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
});
