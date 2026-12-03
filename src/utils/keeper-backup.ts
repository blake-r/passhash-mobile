// keeper-backup.ts - Durable keeper backups and export bookkeeping.
//
// A backup is a plaintext keeper file written by the app into its own documents
// directory and named after the event that produced it. It exists so that a
// migration changing how keeper is stored cannot leave the user with data that
// only one device key can open.
//
// The two timestamps are bookkeeping for the UI: they let the screen insist on an
// export before an operation replaces keeper wholesale.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

const BACKUP_DIRECTORY = "keeper-backups";
const LAST_EXPORT_KEY = "@PasswordHasher:Keeper.lastExportAt";
const LAST_CHANGE_KEY = "@PasswordHasher:Keeper.lastChangeAt";
const BACKUPS_PER_SLUG = 3;
const FILE_NAME_PATTERN = /^([a-z0-9-]+)-(\d{8}-\d{6})\.txt$/;

export interface KeeperBackup {
  slug: string;
  fileName: string;
  uri: string;
  createdAt: number;
}

type FileSystemModule = typeof import("expo-file-system");
type FsFile = InstanceType<FileSystemModule["File"]>;

/**
 * Loaded on first use: the web build has no native file system module, and
 * evaluating it at module scope would run it during startup.
 */
function fileSystem(): FileSystemModule {
  return require("expo-file-system") as FileSystemModule;
}

/** Backups need a real filesystem; the web build has none. */
export function isBackupAvailable(): boolean {
  return Platform.OS !== "web";
}

function stamp(at: number): string {
  const iso = new Date(at).toISOString();
  return `${iso.slice(0, 10).replace(/-/g, "")}-${iso.slice(11, 19).replace(/:/g, "")}`;
}

function parseStamp(value: string): number | null {
  const match = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }
  const [, year, month, day, hour, minute, second] = match;
  return Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second));
}

/**
 * Writes one backup and keeps at most `BACKUPS_PER_SLUG` files per slug.
 * Returns null when no backup could be proven to exist on disk.
 */
export async function writeKeeperBackup(slug: string, text: string): Promise<KeeperBackup | null> {
  if (!isBackupAvailable() || text.length === 0) {
    return null;
  }
  try {
    const { Directory, File, Paths } = fileSystem();
    const directory = new Directory(Paths.document, BACKUP_DIRECTORY);
    if (!directory.exists) {
      directory.create({ intermediates: true, idempotent: true });
    }
    const createdAt = Date.now();
    const fileName = `${slug}-${stamp(createdAt)}.txt`;
    const file = new File(directory, fileName);
    file.create({ overwrite: true });
    file.write(text);
    // A backup that cannot be read back is not a backup.
    if (!file.exists || file.size === 0 || (await file.text()) !== text) {
      console.error(`Keeper backup ${fileName} did not verify`);
      return null;
    }
    const files = directory.list().filter((entry): entry is FsFile => entry instanceof File);
    pruneSlug(files, slug);
    return { slug, fileName, uri: file.uri, createdAt };
  } catch (error) {
    console.error("Error writing keeper backup:", error);
    return null;
  }
}

/** Deletes the oldest backups of one slug beyond the retention limit. */
function pruneSlug(entries: FsFile[], slug: string): void {
  const matching = entries
    .filter((entry) => FILE_NAME_PATTERN.exec(entry.name)?.[1] === slug)
    .sort((a, b) => b.name.localeCompare(a.name));
  matching.slice(BACKUPS_PER_SLUG).forEach((entry) => entry.delete());
}

/** Lists backups newest first; an unreadable directory reads as no backups. */
export async function listKeeperBackups(): Promise<KeeperBackup[]> {
  if (!isBackupAvailable()) {
    return [];
  }
  try {
    const { Directory, Paths } = fileSystem();
    const directory = new Directory(Paths.document, BACKUP_DIRECTORY);
    if (!directory.exists) {
      return [];
    }
    const backups: KeeperBackup[] = [];
    for (const entry of directory.list()) {
      const match = FILE_NAME_PATTERN.exec(entry.name);
      if (!match) {
        continue;
      }
      const createdAt = parseStamp(match[2]);
      if (createdAt === null) {
        continue;
      }
      backups.push({ slug: match[1], fileName: entry.name, uri: entry.uri, createdAt });
    }
    return backups.sort((a, b) => b.createdAt - a.createdAt);
  } catch (error) {
    console.error("Error listing keeper backups:", error);
    return [];
  }
}

export async function readKeeperBackup(uri: string): Promise<string | null> {
  try {
    const { File } = fileSystem();
    const file = new File(uri);
    if (!file.exists) {
      return null;
    }
    return await file.text();
  } catch (error) {
    console.error("Error reading keeper backup:", error);
    return null;
  }
}

export async function deleteKeeperBackup(uri: string): Promise<boolean> {
  try {
    const { File } = fileSystem();
    const file = new File(uri);
    if (!file.exists) {
      return false;
    }
    file.delete();
    return !file.exists;
  } catch (error) {
    console.error("Error deleting keeper backup:", error);
    return false;
  }
}

async function readTimestamp(key: string): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) {
      return null;
    }
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch (error) {
    console.error(`Error reading ${key}:`, error);
    return null;
  }
}

async function writeTimestamp(key: string, at: number): Promise<void> {
  try {
    await AsyncStorage.setItem(key, String(at));
  } catch (error) {
    console.error(`Error writing ${key}:`, error);
  }
}

/** Records that keeper content changed; never throws. */
export async function markKeeperChanged(at: number = Date.now()): Promise<void> {
  await writeTimestamp(LAST_CHANGE_KEY, at);
}

/** Records that the user asked for an export; never throws. */
export async function recordKeeperExport(at: number = Date.now()): Promise<void> {
  await writeTimestamp(LAST_EXPORT_KEY, at);
}

export async function getLastKeeperChangeAt(): Promise<number | null> {
  return readTimestamp(LAST_CHANGE_KEY);
}

export async function getLastKeeperExportAt(): Promise<number | null> {
  return readTimestamp(LAST_EXPORT_KEY);
}
