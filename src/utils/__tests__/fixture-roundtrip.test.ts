import { readFileSync } from "fs";
import { join } from "path";

import { parseKeeperText, serializeKeeperData } from "../keeper";

function fixtureKeeperText(): string {
  const raw = readFileSync(join(__dirname, "../../../maestro/fixtures/qt-settings.conf"), "utf8");
  const line = raw.split("\n").find((candidate) => candidate.startsWith("data="));
  if (!line) {
    throw new Error("fixture has no keeper data line");
  }
  return line
    .slice("data=".length)
    .replace(/\\x([0-9A-Fa-f]{2,4})/g, (_match, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\n/g, "\n");
}

describe("Qt fixture keeper round trip", () => {
  it("keeps every entry from the fixture", () => {
    const parsed = parseKeeperText(fixtureKeeperText());
    expect(Array.from(parsed.keys())).toEqual(["example.com", "github.com", "кошелек"]);
  });

  it("round-trips canonical records byte for byte", () => {
    const canonical = "example.com=DpMSo8\nкошелек=DpMSo8";
    expect(serializeKeeperData(parseKeeperText(canonical))).toBe(canonical);
  });

  it("normalizes non-canonical codes deterministically instead of dropping them", () => {
    // The fixture carries codes that are not setting letters (Xy9Qw2, Zz1Yy2).
    // The parser keeps their numeric meaning and drops unknown letters, exactly
    // like the Qt implementation this format comes from.
    expect(serializeKeeperData(parseKeeperText(fixtureKeeperText()))).toBe(
      "example.com=DpMSo8\ngithub.com=92\nкошелек=12",
    );
  });
});
