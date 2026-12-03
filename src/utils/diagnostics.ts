// diagnostics.ts - Local, offline counters for keeper lifecycle events.
//
// There is no telemetry in this app. These counters exist so a user (or a
// maintainer reading a pasted report) can tell what actually happened to keeper
// data: whether a load hit a lost key, whether writes were blocked, whether a
// recovery path ran. Counts only, no identifiers, no network.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

export type CounterKey =
  | "keeper.load.ok"
  | "keeper.load.legacyPlaintext"
  | "keeper.load.keyUnavailable"
  | "keeper.load.keyLost"
  | "keeper.recover.legacyFile"
  | "keeper.write.blockedByStatus"
  | "keeper.entry.deleted"
  | "keeper.entry.restored"
  | "keeper.sweep.checked"
  | "keeper.migrate.backupWritten"
  | "keeper.migrate.backupFailed"
  | "keeper.migrate.encrypted"
  | "keeper.backup.restored"
  | "keeper.backup.deleted";

const STORAGE_KEY = "@PasswordHasher:diagnostics";

const counters = new Map<CounterKey, number>();

function persist(): void {
  const payload = JSON.stringify(Object.fromEntries(counters));
  AsyncStorage.setItem(STORAGE_KEY, payload).catch(() => undefined);
}

export function incrementCounter(key: CounterKey): void {
  counters.set(key, (counters.get(key) ?? 0) + 1);
  persist();
}

export function getCounters(): Record<string, number> {
  return Object.fromEntries(counters);
}

export async function loadCounters(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return;
    }
    const parsed = JSON.parse(raw) as Record<string, number>;
    Object.entries(parsed).forEach(([key, value]) => {
      if (typeof value === "number" && Number.isFinite(value)) {
        counters.set(key as CounterKey, value);
      }
    });
  } catch {
    // Diagnostics must never break startup.
  }
}

export function resetCounters(): void {
  counters.clear();
  persist();
}

export function buildDiagnosticsReport(): string {
  const lines = [`platform: ${Platform.OS}`];
  const entries = Object.entries(getCounters()).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) {
    lines.push("no keeper events recorded");
  } else {
    entries.forEach(([key, value]) => lines.push(`${key}: ${value}`));
  }
  return lines.join("\n");
}
