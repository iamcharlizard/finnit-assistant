#!/usr/bin/env node
// Bumps the mobile app's marketing version (`expo.version` in app.json) for
// the next App Store cycle. Run by .github/workflows/bump-app-version.yml.
//
//   node .github/scripts/bump-app-version.mjs <major|minor|patch> [released]
//
// `released` is the version just sent to the App Store. When app.json is
// already past it (the bump for that release ran before), nothing changes,
// so a repeated dispatch doesn't bump twice. When app.json is behind it, the
// bump starts from the released version. Only the version line changes; the
// rest of the file keeps its formatting. APP_JSON overrides the file's path.
// Outputs (also to $GITHUB_OUTPUT): changed, previous, version.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const [bump, released = ''] = process.argv.slice(2);
const file = process.env.APP_JSON ?? 'apps/finnit-app/app.json';

function fail(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}

function parse(version, what) {
  const match = SEMVER.exec(version);
  if (!match) fail(`${what} "${version}" is not MAJOR.MINOR.PATCH.`);
  return match.slice(1).map(Number);
}

function compare(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

function output(values) {
  for (const [key, value] of Object.entries(values))
    console.log(`${key}=${value}`);
  if (process.env.GITHUB_OUTPUT) {
    const lines = Object.entries(values).map(([k, v]) => `${k}=${v}\n`);
    appendFileSync(process.env.GITHUB_OUTPUT, lines.join(''));
  }
}

if (!['major', 'minor', 'patch'].includes(bump))
  fail(`The bump must be major, minor or patch (got "${bump ?? ''}").`);

const text = readFileSync(file, 'utf8');
const current = JSON.parse(text).expo?.version;
if (typeof current !== 'string') fail(`${file} has no expo.version.`);
const currentParts = parse(current, `${file}'s version`);

let base = currentParts;
if (released) {
  const releasedParts = parse(released, 'The released version');
  if (compare(currentParts, releasedParts) > 0) {
    console.log(
      `${file} is at ${current}, past the released ${released}: already bumped, nothing to do.`,
    );
    output({ changed: 'false', previous: current, version: current });
    process.exit(0);
  }
  if (compare(currentParts, releasedParts) < 0) base = releasedParts;
}

const [major, minor, patch] = base;
const next = {
  major: `${major + 1}.0.0`,
  minor: `${major}.${minor + 1}.0`,
  patch: `${major}.${minor}.${patch + 1}`,
}[bump];

// Replace the first "version" key whose value is the current one: expo.version
// comes before any nested "version" in app.json; checked right after.
const line = new RegExp(
  `("version"\\s*:\\s*)"${current.replace(/\./g, '\\.')}"`,
);
const updated = text.replace(line, `$1"${next}"`);
if (JSON.parse(updated).expo?.version !== next)
  fail(`Could not rewrite expo.version in ${file}.`);
writeFileSync(file, updated);
console.log(`${file}: ${current} → ${next} (${bump}).`);
output({ changed: 'true', previous: current, version: next });
