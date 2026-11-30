// Pins plural resolution on a Hermes-like runtime: the engine ships no
// Intl.PluralRules, so without the polyfill i18next falls back to a rule set
// with only "one" and "other" and Russian counts 2-4 print the many form.

const nativePluralRules = Intl.PluralRules;

// Loaded lazily so the polyfill installs after the native implementation is gone.
function loadI18n(): typeof import("../i18n").default {
  return require("../i18n").default as typeof import("../i18n").default;
}

describe("keeper plurals without a native Intl.PluralRules", () => {
  beforeAll((): void => {
    (Intl as unknown as { PluralRules: unknown }).PluralRules = undefined;
  });

  afterAll((): void => {
    (Intl as unknown as { PluralRules: unknown }).PluralRules = nativePluralRules;
  });

  it("resolves one, few and many for Russian through the real i18n instance", async (): Promise<void> => {
    const i18n = loadI18n();
    await i18n.changeLanguage("ru");

    expect(i18n.t("keeper.entryCount", { count: 1 })).toBe("Сохранена 1 запись");
    expect(i18n.t("keeper.entryCount", { count: 2 })).toBe("Сохранено 2 записи");
    expect(i18n.t("keeper.entryCount", { count: 5 })).toBe("Сохранено 5 записей");
  });

  it("resolves German and English counts", async (): Promise<void> => {
    const i18n = loadI18n();

    await i18n.changeLanguage("de");
    expect(i18n.t("keeper.entryCount", { count: 1 })).toBe("1 Eintrag gespeichert");
    expect(i18n.t("keeper.entryCount", { count: 3 })).toBe("3 Einträge gespeichert");

    await i18n.changeLanguage("en");
    expect(i18n.t("keeper.entryCount", { count: 1 })).toBe("1 entry kept");
    expect(i18n.t("keeper.entryCount", { count: 3 })).toBe("3 entries kept");
  });
});
