// keeper-file.ts - Real file export/import for keeper backups.
//
// Clipboard export is a convenience: the clipboard is cleared after 30 seconds
// and the text has to survive a round trip through another app. A file handed to
// the system share sheet is the actual backup mechanism.
//
// The native modules are imported lazily so that the web bundle (used by the
// Playwright e2e suite) never evaluates them.

import { Platform } from "react-native";

export function isFileTransferAvailable(): boolean {
  return Platform.OS !== "web";
}

function exportFileName(): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return `passhash-keeper-${stamp}.txt`;
}

/**
 * Writes keeper text to a file in the cache directory and opens the system share
 * sheet. Returns false when sharing is unavailable (web, or no share targets).
 */
export async function exportKeeperToFile(text: string): Promise<boolean> {
  if (!isFileTransferAvailable()) {
    return false;
  }
  const { File, Paths } = await import("expo-file-system");
  const Sharing = await import("expo-sharing");

  const file = new File(Paths.cache, exportFileName());
  if (file.exists) {
    file.delete();
  }
  file.create({ overwrite: true });
  file.write(text);

  if (!(await Sharing.isAvailableAsync())) {
    return false;
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: "text/plain",
    dialogTitle: "Password Hasher keeper backup",
    UTI: "public.plain-text",
  });
  return true;
}

/** Opens the system file picker and returns the picked file's text. */
export async function pickKeeperFileText(): Promise<string | null> {
  if (!isFileTransferAvailable()) {
    return null;
  }
  const { File } = await import("expo-file-system");
  const picked = await File.pickFileAsync(undefined, "text/plain");
  const file = Array.isArray(picked) ? picked[0] : picked;
  if (!file) {
    return null;
  }
  return await file.text();
}
