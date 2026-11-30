import AsyncStorage from "@react-native-async-storage/async-storage";

import { encryptKeeperData } from "../secure-storage";
import { KEEPER_DATA_STORAGE_KEY, listQuarantine, loadKeeperState, restoreQuarantine, writeKeeper } from "../storage";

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

describe("quarantine ring", () => {
  it("keeps the previous ciphertext before a destructive write and restores it", async () => {
    const original = await seedEncryptedKeeper("google=DpMso8");
    await loadKeeperState();

    await writeKeeper("bank=dO16", "import");

    const slots = await listQuarantine();
    expect(slots).toHaveLength(1);
    expect(slots[0].intent).toBe("import");

    const restored = await restoreQuarantine(slots[0].id);
    expect(restored).toBe(true);
    await expect(AsyncStorage.getItem(KEEPER_DATA_STORAGE_KEY)).resolves.toBe(original);

    // Restoring is itself a destructive write: the state it replaced stays
    // restorable, so an accidental restore can be undone.
    const afterRestore = await listQuarantine();
    expect(afterRestore).toHaveLength(1);
    expect(afterRestore[0].intent).toBe("overwrite");
    await expect(restoreQuarantine(afterRestore[0].id)).resolves.toBe(true);
    await expect(loadKeeperState()).resolves.toEqual({ status: "ok", text: "bank=dO16" });
  });

  it("quarantines legacy plaintext as ciphertext before restoring over it", async () => {
    await AsyncStorage.setItem(KEEPER_DATA_STORAGE_KEY, "legacy=D8");
    await loadKeeperState();
    await writeKeeper("kept=D8", "import");

    const slots = await listQuarantine();
    expect(slots).toHaveLength(1);

    // The snapshot of the plaintext state must not be readable without the key.
    const stored = await AsyncStorage.getItem("@PasswordHasher:Keeper.quarantine.0");
    expect(stored).not.toBeNull();
    const parsed = JSON.parse(stored as string) as { envelope: string };
    expect(parsed.envelope.startsWith("v1:")).toBe(true);

    await expect(restoreQuarantine(slots[0].id)).resolves.toBe(true);
    await expect(loadKeeperState()).resolves.toEqual({ status: "ok", text: "legacy=D8" });
  });

  it("does not quarantine non-destructive writes", async () => {
    await seedEncryptedKeeper("google=DpMso8");
    await loadKeeperState();

    await writeKeeper("google=DpMso8\nbank=dO16", "generate");
    await expect(listQuarantine()).resolves.toHaveLength(0);
  });

  it("keeps at most three snapshots, newest first", async () => {
    await seedEncryptedKeeper("a=D8");
    await loadKeeperState();

    for (const text of ["b=D8", "c=D8", "d=D8"]) {
      await writeKeeper(text, "overwrite");
      await loadKeeperState();
    }

    const slots = await listQuarantine();
    expect(slots).toHaveLength(3);
    expect(slots[0].intent).toBe("overwrite");
  });
});
