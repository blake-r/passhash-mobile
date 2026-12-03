const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const { MAX_LENGTH, changelogText, latestAncestorTag, locales, pending, textLength } = require("./play-release-notes");

const ROOT = path.join(__dirname, "..");
const VALUE_FLAGS = ["--version-code", "--base-tag", "--tag", "--body-out"];

function git(args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" });
}

function parseArgs(argv) {
  const args = {
    versionCode: process.env.VERSION_CODE || "",
    baseTag: process.env.BASE_TAG || undefined,
    tag: process.env.VERSION_NAME || "",
    bodyOut: "",
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run") {
      args.dryRun = true;
      continue;
    }
    if (arg === "--no-base") {
      args.baseTag = "";
      continue;
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg : arg.slice(0, eq);
    if (!VALUE_FLAGS.includes(name)) throw new Error(`Unknown argument: ${arg}`);
    let value;
    if (eq === -1) {
      value = argv[i + 1];
      i += 1;
    } else {
      value = arg.slice(eq + 1);
    }
    if (!value) throw new Error(`${name} needs a value`);
    if (name === "--version-code") args.versionCode = value;
    else if (name === "--base-tag") args.baseTag = value;
    else if (name === "--tag") args.tag = value;
    else args.bodyOut = value;
  }
  if (args.versionCode && !/^\d+$/.test(args.versionCode)) {
    throw new Error(`versionCode must be numeric, got "${args.versionCode}"`);
  }
  return args;
}

function setWorkflowOutput(name, value) {
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

function repoSlug() {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  try {
    const url = git(["remote", "get-url", "origin"]).trim();
    const match = url.match(/github\.com[:/]([^/]+)\/(.+?)(?:\.git)?$/);
    return match ? `${match[1]}/${match[2]}` : "";
  } catch {
    return "";
  }
}

function buildBody({ tag, baseTag, versionCode, results }) {
  const primary = results.find((result) => result.locale === "en-US") || results[0];
  // The release title already carries the tag, so the body starts with the notes.
  const parts = ["## What's new", "", primary.text, ""];
  for (const result of results) {
    if (result === primary) continue;
    parts.push(`<details><summary>${result.locale}</summary>`, "", result.text, "", "</details>", "");
  }
  const slug = repoSlug();
  if (baseTag && slug) {
    parts.push(`**Full Changelog**: https://github.com/${slug}/compare/${baseTag}...${tag}`, "");
  }
  if (versionCode) {
    // Publishing this GitHub release triggers release-android.yml, which reads the
    // versionCode from here instead of guessing it from the tag.
    parts.push(`<!-- play-version-code: ${versionCode} -->`, "");
  }
  return parts.join("\n");
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(path.join(ROOT, "fastlane/release-notes"))) {
    throw new Error("Missing fastlane/release-notes");
  }

  const allLocales = locales();
  if (allLocales.length === 0) {
    throw new Error("No locale files in fastlane/release-notes");
  }

  // The tag being released is already reachable from HEAD, so it cannot serve as its
  // own base; the newest ancestor tag other than it is the previous release.
  const baseTag = args.baseTag === undefined ? latestAncestorTag(args.tag) : args.baseTag;
  const results = [];
  const emptyLocales = [];
  const problems = [];

  for (const locale of allLocales) {
    if (!/^[a-z]{2}-[A-Z]{2}$/.test(locale)) {
      problems.push(`${locale}: not a Google Play locale code (expected e.g. en-US)`);
      continue;
    }

    let bullets;
    try {
      bullets = pending(locale, baseTag);
    } catch (error) {
      problems.push(`${locale}: ${error.message}`);
      continue;
    }

    if (bullets.length === 0) {
      emptyLocales.push(locale);
      continue;
    }

    const text = changelogText(bullets);
    const length = textLength(text);
    if (length > MAX_LENGTH) {
      problems.push(
        `${locale}: ${length} characters, Google Play allows ${MAX_LENGTH}; ` +
          `consolidate the bullets added since ${baseTag || "the first release"}`,
      );
      continue;
    }

    results.push({
      locale,
      text,
      length,
      changelogDir: path.join(ROOT, "fastlane/metadata/android", locale, "changelogs"),
    });
  }

  if (results.length === 0 && emptyLocales.length === allLocales.length && problems.length === 0) {
    setWorkflowOutput("has_notes", "false");
    console.log(`No unpublished Google Play release notes for ${allLocales.join(", ")}; changelogs skipped.`);
    console.log(`base tag: ${baseTag || "(none)"}`);
    return;
  }

  if (emptyLocales.length > 0) {
    problems.push(`No unpublished release-note bullets for: ${emptyLocales.join(", ")}`);
  }
  if (problems.length > 0) {
    for (const problem of problems) console.error(`error: ${problem}`);
    process.exit(1);
  }

  setWorkflowOutput("has_notes", "true");

  for (const result of results) {
    const targets = [path.join(result.changelogDir, "default.txt")];
    if (args.versionCode) targets.push(path.join(result.changelogDir, `${args.versionCode}.txt`));
    for (const target of targets) {
      if (!args.dryRun) {
        fs.mkdirSync(result.changelogDir, { recursive: true });
        fs.writeFileSync(target, `${result.text}\n`);
      }
      console.log(`${args.dryRun ? "would write" : "wrote"} ${path.relative(ROOT, target)}`);
    }
    console.log(`  ${result.locale} — ${result.length}/${MAX_LENGTH} characters`);
  }

  console.log(`base tag: ${baseTag || "(none)"}`);

  if (args.bodyOut && args.tag) {
    const body = buildBody({ tag: args.tag, baseTag, versionCode: args.versionCode, results });
    if (!args.dryRun) fs.writeFileSync(args.bodyOut, body);
    console.log(`${args.dryRun ? "would write" : "wrote"} ${args.bodyOut}`);
  }
}

if (require.main === module) main();
