import AsyncStorage from "@react-native-async-storage/async-storage";

import { getLastKeeperChangeAt } from "../keeper-backup";
import { encryptKeeperData } from "../secure-storage";
import { KEEPER_DATA_STORAGE_KEY, loadKeeperState, writeKeeper } from "../storage";

let mockStoredKey: string | null = null;

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async () => mockStoredKey),
  setItemAsync: jest.fn(async (_alias: string, value: string) => {
    mockStoredKey = value;
  }),
  deleteItemAsync: jest.fn(async () => {
    mockStoredKey = null;
  }),
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
}));

jest.mock("expo-crypto", () => ({
  getRandomBytesAsync: jest.fn(async () => new Uint8Array(32).fill(9)),
}));

jest.mock("react-native-aes-gcm-crypto", () => ({
  __esModule: true,
  default: {
    encrypt: jest.fn(async (plainText: string) => ({
      iv: "aXY=",
      tag: "dGFn",
      content: Buffer.from(plainText, "utf8").toString("base64"),
    })),
    decrypt: jest.fn(async (content: string) => Buffer.from(content, "base64").toString("utf8")),
  },
}));

async function seedEncryptedKeeper(text: string): Promise<string> {
  const envelope = await encryptKeeperData(text);
  await AsyncStorage.setItem(KEEPER_DATA_STORAGE_KEY, envelope);
  return envelope;
}

beforeEach(async () => {
  mockStoredKey = null;
  await AsyncStorage.clear();
});

describe("keeper load state machine", () => {
  it("reports an empty keeper as ok", async () => {
    await expect(loadKeeperState()).resolves.toEqual({ status: "ok", text: "" });
  });

  it("reports plaintext keeper as legacy-plaintext", async () => {
    await AsyncStorage.setItem(KEEPER_DATA_STORAGE_KEY, "google=DpMso8");
    await expect(loadKeeperState()).resolves.toEqual({ status: "legacy-plaintext", text: "google=DpMso8" });
  });

  it("reports key-lost when the ciphertext outlives its key", async () => {
    await seedEncryptedKeeper("google=DpMso8");
    mockStoredKey = null;
    await expect(loadKeeperState()).resolves.toEqual({ status: "key-lost", text: "" });
  });

  it("reads encrypted keeper back after a normal launch", async () => {
    await seedEncryptedKeeper("google=DpMso8");
    await expect(loadKeeperState()).resolves.toEqual({ status: "ok", text: "google=DpMso8" });
  });
});

describe("writeKeeper guard", () => {
  it("refuses ordinary writes while the key is lost", async () => {
    const envelope = await seedEncryptedKeeper("google=DpMso8\nbank=dO16");
    mockStoredKey = null;
    await loadKeeperState();

    const result = await writeKeeper("other=D8", "generate");
    expect(result).toEqual({ ok: false, blocked: true });
    // The original ciphertext must survive untouched.
    await expect(AsyncStorage.getItem(KEEPER_DATA_STORAGE_KEY)).resolves.toBe(envelope);
  });

  it("allows an explicit recovery intent while the key is lost", async () => {
    await seedEncryptedKeeper("google=DpMso8");
    mockStoredKey = null;
    await loadKeeperState();

    const result = await writeKeeper("restored=D8", "import");
    expect(result.ok).toBe(true);
    await expect(loadKeeperState()).resolves.toEqual({ status: "ok", text: "restored=D8" });
  });

  it("allows ordinary writes when keeper is readable", async () => {
    await seedEncryptedKeeper("google=DpMso8");
    await loadKeeperState();

    const result = await writeKeeper("google=DpMso8\nbank=dO16", "generate");
    expect(result.ok).toBe(true);
    await expect(loadKeeperState()).resolves.toEqual({ status: "ok", text: "google=DpMso8\nbank=dO16" });
  });
});

describe("change stamp", () => {
  it("stamps only content that actually differs from what was read", async () => {
    await seedEncryptedKeeper("google=DpMso8");
    await loadKeeperState();
    await expect(getLastKeeperChangeAt()).resolves.toBeNull();

    await writeKeeper("google=DpMso8", "generate");
    await expect(getLastKeeperChangeAt()).resolves.toBeNull();

    await writeKeeper("google=DpMso8\nbank=dO16", "generate");
    await expect(getLastKeeperChangeAt()).resolves.not.toBeNull();
  });

  it("stamps a write that empties keeper", async () => {
    await seedEncryptedKeeper("google=DpMso8");
    await loadKeeperState();

    await writeKeeper("", "discard");
    await expect(getLastKeeperChangeAt()).resolves.not.toBeNull();
  });
});
