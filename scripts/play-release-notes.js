const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const NOTES_DIR = path.join(ROOT, "fastlane/release-notes");
const METADATA_DIR = path.join(ROOT, "fastlane/metadata/android");
const MAX_LENGTH = 500;
const BULLET = /^[-*]\s+(.+)$/;

function git(args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" });
}

function gitSucceeds(args) {
  try {
    execFileSync("git", args, { cwd: ROOT, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function locales() {
  return fs
    .readdirSync(NOTES_DIR)
    .filter((name) => name.endsWith(".md"))
    .map((name) => name.slice(0, -3))
    .sort();
}

function sourcePath(locale) {
  return path.join(NOTES_DIR, `${locale}.md`);
}

function readBullets(file) {
  const bullets = [];
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const match = BULLET.exec(line.trim());
    if (!match) continue;
    const text = match[1].trim();
    if (!bullets.includes(text)) bullets.push(text);
  }
  return bullets;
}

function previouslyPublished(locale) {
  const changelogDir = path.join(METADATA_DIR, locale, "changelogs");
  if (!fs.existsSync(changelogDir)) return new Set();
  const bullets = new Set();
  for (const name of fs.readdirSync(changelogDir)) {
    if (!/^\d+\.txt$/.test(name)) continue;
    for (const bullet of readBullets(path.join(changelogDir, name))) bullets.add(bullet);
  }
  return bullets;
}

function addedSince(locale, baseTag) {
  const relative = path.relative(ROOT, sourcePath(locale)).split(path.sep).join("/");
  const diff = git(["diff", "--unified=0", `${baseTag}..HEAD`, "--", relative]);
  const added = new Set();
  for (const line of diff.split("\n")) {
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    const match = BULLET.exec(line.slice(1).trim());
    if (match) added.add(match[1].trim());
  }
  return added;
}

function latestAncestorTag(exclude) {
  let tags;
  try {
    tags = git(["tag", "--list", "--sort=-creatordate"]).split("\n").filter(Boolean);
  } catch {
    return "";
  }
  for (const tag of tags) {
    if (tag === exclude) continue;
    if (gitSucceeds(["merge-base", "--is-ancestor", tag, "HEAD"])) return tag;
  }
  return "";
}

function changelogText(bullets) {
  return bullets.map((bullet) => `- ${bullet}`).join("\n");
}

function pending(locale, baseTag) {
  const published = previouslyPublished(locale);
  const added = baseTag ? addedSince(locale, baseTag) : null;
  return readBullets(sourcePath(locale)).filter((bullet) => (!added || added.has(bullet)) && !published.has(bullet));
}

function textLength(text) {
  return [...text].length;
}

module.exports = {
  MAX_LENGTH,
  addedSince,
  changelogText,
  latestAncestorTag,
  locales,
  pending,
  readBullets,
  sourcePath,
  textLength,
};
