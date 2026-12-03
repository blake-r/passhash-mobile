const fs = require("fs");

const {
  MAX_LENGTH,
  addedSince,
  changelogText,
  latestAncestorTag,
  locales,
  pending,
  textLength,
} = require("./play-release-notes");

const SKIP_CHECKBOX =
  /^\s*-\s*\[\s*x\s*\]\s*This PR has no user-visible changes and intentionally skips Google Play release notes\.\s*$/im;

function readEvent() {
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!eventPath) throw new Error("GITHUB_EVENT_PATH is required");
  return JSON.parse(fs.readFileSync(eventPath, "utf8"));
}

function checkNewBullets(allLocales, pullRequest) {
  if (SKIP_CHECKBOX.test(pullRequest.body || "")) {
    console.log("Google Play release notes skipped: PR explicitly has no user-visible changes");
    return;
  }
  const baseSha = process.env.BASE_SHA;
  if (!baseSha) throw new Error("BASE_SHA is required");
  const missing = allLocales.filter((locale) => addedSince(locale, baseSha).size === 0);
  if (missing.length > 0) {
    throw new Error(
      `Add at least one new Google Play release-note bullet for each locale (${allLocales.join(", ")}), ` +
        `or check "This PR has no user-visible changes and intentionally skips Google Play release notes." ` +
        `Missing: ${missing.join(", ")}`,
    );
  }
  console.log(`Google Play release-note bullets added for all locales: ${allLocales.join(", ")}`);
}

function checkLength(allLocales) {
  const baseTag = latestAncestorTag("");
  const problems = [];
  for (const locale of allLocales) {
    const text = changelogText(pending(locale, baseTag));
    const length = textLength(text);
    if (length > MAX_LENGTH) {
      problems.push(
        `${locale}: ${length} characters, Google Play allows ${MAX_LENGTH} ` +
          `(bullets added since ${baseTag || "the first release"})`,
      );
    } else {
      console.log(`${locale}: ${length}/${MAX_LENGTH} characters since ${baseTag || "the first release"}`);
    }
  }
  if (problems.length > 0) {
    throw new Error(
      `Consolidate fastlane/release-notes/<locale>.md so the next Google Play changelog fits ${MAX_LENGTH} ` +
        `characters per locale. Over the limit: ${problems.join("; ")}`,
    );
  }
}

function main() {
  const event = readEvent();
  const eventName = process.env.GITHUB_EVENT_NAME || (event.pull_request ? "pull_request" : "push");
  const allLocales = locales();
  if (eventName === "pull_request") checkNewBullets(allLocales, event.pull_request || {});
  checkLength(allLocales);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`error: ${error.message}`);
    process.exit(1);
  }
}

module.exports = { addedSince };
