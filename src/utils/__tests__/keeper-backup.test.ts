import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  deleteKeeperBackup,
  getLastKeeperChangeAt,
  getLastKeeperExportAt,
  listKeeperBackups,
  markKeeperChanged,
  readKeeperBackup,
  recordKeeperExport,
  writeKeeperBackup,
} from "../keeper-backup";

const mockFiles = new Map<string, string>();
const mockDirectories = new Set<string>();

jest.mock("expo-file-system", () => {
  const join = (parts: (string | { uri: string })[]): string =>
    parts.map((part) => (typeof part === "string" ? part : part.uri)).join("/");

  class FakeFile {
    uri: string;

    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(parts);
    }

    get name(): string {
      return this.uri.split("/").pop() ?? "";
    }

    get exists(): boolean {
      return mockFiles.has(this.uri);
    }

    get size(): number {
      return mockFiles.get(this.uri)?.length ?? 0;
    }

    create(): void {
      mockFiles.set(this.uri, "");
    }

    write(text: string): void {
      mockFiles.set(this.uri, text);
    }

    async text(): Promise<string> {
      return mockFiles.get(this.uri) ?? "";
    }

    delete(): void {
      mockFiles.delete(this.uri);
    }
  }

  class FakeDirectory {
    uri: string;

    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(parts);
    }

    get name(): string {
      return this.uri.split("/").pop() ?? "";
    }

    get exists(): boolean {
      return mockDirectories.has(this.uri);
    }

    create(): void {
      mockDirectories.add(this.uri);
    }

    list(): FakeFile[] {
      const prefix = `${this.uri}/`;
      return Array.from(mockFiles.keys())
        .filter((uri) => uri.startsWith(prefix) && !uri.slice(prefix.length).includes("/"))
        .map((uri) => new FakeFile(uri));
    }
  }

  return {
    File: FakeFile,
    Directory: FakeDirectory,
    Paths: { document: new FakeDirectory("file:///documents") },
  };
});

let mockNow = 1_700_000_000_000;

beforeEach(async () => {
  mockFiles.clear();
  mockDirectories.clear();
  mockNow = 1_700_000_000_000;
  jest.spyOn(Date, "now").mockImplementation(() => mockNow);
  await AsyncStorage.clear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("keeper backups", () => {
  it("writes a named backup that reads back verbatim", async () => {
    const backup = await writeKeeperBackup("pre-encryption", "google=DpMso8");

    expect(backup).not.toBeNull();
    expect(backup?.slug).toBe("pre-encryption");
    expect(backup?.fileName).toMatch(/^pre-encryption-\d{8}-\d{6}\.txt$/);
    await expect(readKeeperBackup(backup?.uri as string)).resolves.toBe("google=DpMso8");
  });

  it("lists backups newest first", async () => {
    const first = await writeKeeperBackup("pre-encryption", "a=D8");
    mockNow += 60_000;
    const second = await writeKeeperBackup("pre-encryption", "b=D8");

    const listed = await listKeeperBackups();
    expect(listed.map((backup) => backup.fileName)).toEqual([second?.fileName, first?.fileName]);
  });

  it("keeps at most three backups per slug", async () => {
    for (const text of ["a=D8", "b=D8", "c=D8", "d=D8"]) {
      await writeKeeperBackup("pre-encryption", text);
      mockNow += 60_000;
    }

    const listed = await listKeeperBackups();
    expect(listed).toHaveLength(3);
    await expect(readKeeperBackup(listed[0].uri)).resolves.toBe("d=D8");
  });

  it("writes nothing for empty text", async () => {
    await expect(writeKeeperBackup("pre-encryption", "")).resolves.toBeNull();
    await expect(listKeeperBackups()).resolves.toEqual([]);
  });

  it("reads a missing backup as null and deletes an existing one", async () => {
    await expect(readKeeperBackup("file:///documents/keeper-backups/gone.txt")).resolves.toBeNull();

    const backup = await writeKeeperBackup("pre-encryption", "a=D8");
    await expect(deleteKeeperBackup(backup?.uri as string)).resolves.toBe(true);
    await expect(listKeeperBackups()).resolves.toEqual([]);
  });
});

describe("export bookkeeping", () => {
  it("records when keeper changed and when it was exported", async () => {
    await expect(getLastKeeperChangeAt()).resolves.toBeNull();
    await expect(getLastKeeperExportAt()).resolves.toBeNull();

    await markKeeperChanged(1000);
    await recordKeeperExport(2000);

    await expect(getLastKeeperChangeAt()).resolves.toBe(1000);
    await expect(getLastKeeperExportAt()).resolves.toBe(2000);
  });
});
