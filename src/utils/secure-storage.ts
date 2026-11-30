// secure-storage.ts - Encrypted envelope for keeper data at rest.
//
// Envelope format (stored as a plain string in AsyncStorage):
//   "v1:<iv>:<tag>:<content>"  - AES-256-GCM, all parts base64
//   anything else              - legacy plaintext, read as-is and migrated on next save
//
// The random device key lives in the platform secure storage (Android Keystore /
// iOS Keychain) via expo-secure-store. On web (Playwright e2e) there is no secure
// storage, so the envelope is transparently disabled and data stays plaintext.
//
// Reading and creating the key are deliberately separate operations: a read path
// must never mint a key, otherwise a device whose key was lost (restore from
// another device's backup, uninstall/reinstall) would silently replace the real
// ciphertext with data encrypted under a fresh key.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import AesGcmCrypto from "react-native-aes-gcm-crypto";

const ENVELOPE_PREFIX = "v1:";
const KEY_ALIAS = "keeper-encryption-key";
const DEV_STASHED_KEY = "@PasswordHasher:devStashedKey";
const DEV_LOCK_FLAG = "@PasswordHasher:devLockNextKeyRead";

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export type KeyAccess = { kind: "ok"; key: string } | { kind: "missing" } | { kind: "unavailable"; error?: unknown };

export type DecryptFailureReason = "key-missing" | "key-unavailable" | "corrupt";

export class KeeperDecryptError extends Error {
  readonly reason: DecryptFailureReason;

  constructor(reason: DecryptFailureReason, message?: string) {
    super(message ?? reason);
    this.name = "KeeperDecryptError";
    this.reason = reason;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let result = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (a << 16) | (b << 8) | c;
    result += BASE64_ALPHABET[(triplet >> 18) & 63];
    result += BASE64_ALPHABET[(triplet >> 12) & 63];
    result += i + 1 < bytes.length ? BASE64_ALPHABET[(triplet >> 6) & 63] : "=";
    result += i + 2 < bytes.length ? BASE64_ALPHABET[triplet & 63] : "=";
  }
  return result;
}

export function isEncryptionAvailable(): boolean {
  return Platform.OS !== "web";
}

export function isEncryptedEnvelope(value: string): boolean {
  return value.startsWith(ENVELOPE_PREFIX);
}

/**
 * Reads the device key without ever creating one.
 * A missing entry means the key is gone (lost/invalidated); a thrown error means
 * the secure storage could not be read right now (locked device, transient).
 */
export async function readKeyBase64(): Promise<KeyAccess> {
  if (!isEncryptionAvailable()) {
    return { kind: "unavailable" };
  }
  try {
    if ((await AsyncStorage.getItem(DEV_LOCK_FLAG)) !== null) {
      await AsyncStorage.removeItem(DEV_LOCK_FLAG);
      return { kind: "unavailable", error: new Error("Simulated locked keychain") };
    }
  } catch {
    // A diagnostics-only flag must never break a real read.
  }
  try {
    const existing = await SecureStore.getItemAsync(KEY_ALIAS);
    if (!existing) {
      return { kind: "missing" };
    }
    return { kind: "ok", key: existing };
  } catch (error) {
    return { kind: "unavailable", error };
  }
}

/**
 * Returns the device key, creating one only when none exists. Write paths call
 * this; read paths must use readKeyBase64 instead.
 */
async function ensureKeyBase64(): Promise<string> {
  const access = await readKeyBase64();
  if (access.kind === "ok") {
    return access.key;
  }
  if (access.kind === "unavailable") {
    throw new KeeperDecryptError("key-unavailable", "Secure storage is not readable right now");
  }
  const key = bytesToBase64(await Crypto.getRandomBytesAsync(32));
  await SecureStore.setItemAsync(KEY_ALIAS, key, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return key;
}

export async function encryptKeeperData(plainText: string): Promise<string> {
  if (!isEncryptionAvailable() || plainText.length === 0) {
    return plainText;
  }
  const key = await ensureKeyBase64();
  const { iv, tag, content } = await AesGcmCrypto.encrypt(plainText, false, key);
  return `${ENVELOPE_PREFIX}${iv}:${tag}:${content}`;
}

/**
 * Decrypts an envelope; legacy plaintext passes through unchanged so callers
 * can treat the migration as transparent (re-save to upgrade the format).
 *
 * Throws KeeperDecryptError with a reason that separates a lost key from a
 * temporarily unreadable one - the two need different user-facing recovery.
 */
export async function decryptKeeperData(stored: string): Promise<string> {
  if (!isEncryptedEnvelope(stored)) {
    return stored;
  }
  if (!isEncryptionAvailable()) {
    throw new KeeperDecryptError("corrupt", "Encrypted keeper data cannot be opened on this platform");
  }
  const parts = stored.split(":");
  if (parts.length !== 4) {
    throw new KeeperDecryptError("corrupt", "Malformed encrypted keeper envelope");
  }
  const [, iv, tag, content] = parts;
  const access = await readKeyBase64();
  if (access.kind === "missing") {
    throw new KeeperDecryptError("key-missing", "Keeper encryption key is not present on this device");
  }
  if (access.kind === "unavailable") {
    throw new KeeperDecryptError("key-unavailable", "Keeper encryption key is not readable right now");
  }
  try {
    return await AesGcmCrypto.decrypt(content, access.key, iv, tag, false);
  } catch (error) {
    throw new KeeperDecryptError("corrupt", error instanceof Error ? error.message : "Decryption failed");
  }
}

/**
 * Dev-only simulation of a lost device key: stashes the current key so it can be
 * restored later, then deletes it from secure storage while leaving the
 * ciphertext untouched. Reproduces the post-restore state of a real device.
 */
export async function simulateLostKey(): Promise<boolean> {
  const access = await readKeyBase64();
  if (access.kind !== "ok") {
    return false;
  }
  await AsyncStorage.setItem(DEV_STASHED_KEY, access.key);
  await SecureStore.deleteItemAsync(KEY_ALIAS);
  return true;
}

/** Dev-only counterpart of simulateLostKey. */
export async function restoreStashedKey(): Promise<boolean> {
  const stashed = await AsyncStorage.getItem(DEV_STASHED_KEY);
  if (!stashed) {
    return false;
  }
  await SecureStore.setItemAsync(KEY_ALIAS, stashed, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  await AsyncStorage.removeItem(DEV_STASHED_KEY);
  return true;
}

export async function hasStashedKey(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(DEV_STASHED_KEY)) !== null;
  } catch {
    return false;
  }
}

/**
 * Dev-only simulation of a locked device: the next key read fails once, even
 * across a relaunch, so the transient state can be reproduced end to end.
 */
export async function simulateLockedKeychainOnce(): Promise<void> {
  await AsyncStorage.setItem(DEV_LOCK_FLAG, "1");
}
