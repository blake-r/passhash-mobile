import de from "../locales/de.json";
import en from "../locales/en.json";
import ru from "../locales/ru.json";

const PLURAL_SUFFIXES = ["zero", "one", "two", "few", "many", "other"] as const;

function flattenKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object") {
      return flattenKeys(value as Record<string, unknown>, path);
    }
    return [path];
  });
}

function splitPlural(key: string): { base: string; suffix: string | null } {
  const index = key.lastIndexOf("_");
  if (index < 0) {
    return { base: key, suffix: null };
  }
  const suffix = key.slice(index + 1);
  if (!(PLURAL_SUFFIXES as readonly string[]).includes(suffix)) {
    return { base: key, suffix: null };
  }
  return { base: key.slice(0, index), suffix };
}

describe("locale files", () => {
  const enKeys = flattenKeys(en);
  const enBases = Array.from(new Set(enKeys.map((key) => splitPlural(key).base))).sort();
  const pluralBases = Array.from(
    new Set(enKeys.filter((key) => splitPlural(key).suffix !== null).map((key) => splitPlural(key).base)),
  );
  const plainKeys = enKeys.filter((key) => splitPlural(key).suffix === null);

  it.each([
    ["de", de],
    ["ru", ru],
  ])("%s covers exactly the same keys as en", (code, locale) => {
    const keys = flattenKeys(locale);
    const bases = Array.from(new Set(keys.map((key) => splitPlural(key).base))).sort();
    expect(bases).toEqual(enBases);

    for (const key of plainKeys) {
      expect(keys).toContain(key);
    }

    // Every plural key must carry exactly the categories this language needs.
    // Hermes has no Intl.PluralRules, so a missing category silently falls back
    // to the many form at runtime - this test is what keeps that from shipping.
    const categories = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
    for (const base of pluralBases) {
      const present = keys
        .filter((key) => splitPlural(key).base === base)
        .map((key) => splitPlural(key).suffix)
        .sort();
      expect(present).toEqual([...categories].sort());
    }
  });
});
