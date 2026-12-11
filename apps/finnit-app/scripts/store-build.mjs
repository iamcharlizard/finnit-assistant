#!/usr/bin/env node
// Builds the store app (Finnit, `production` variant) on this Mac and, if
// asked, uploads it to App Store Connect: no Expo build servers and no CI
// minutes (`eas build --local`; EAS only provides the signing credentials,
// the build number and the variables of its `production` environment).
//
//   pnpm app:store                     # asks TestFlight or App Store, then
//                                      # whether to upload the .ipa when it's built
//
// Options (whatever is missing is asked):
//   --profile testflight|production    testflight: update channel `testflight`, for the
//                                      TestFlight testers; production: channel
//                                      `production`, for the App Store
//   --submit | --no-submit             upload the .ipa with `eas submit` once built
//
//   pnpm app:store --profile testflight --submit
//
// The .ipa lands in dist/ (git-ignored). Without --submit, upload it later
// with `eas submit -p ios --profile <profile> --path <ipa>` or Apple's
// Transporter app. Needs Xcode, CocoaPods and `eas login`. A local build is
// not listed in EAS, so the GitHub workflows (which look builds up by
// fingerprint) still make their own; a production binary sent to the store
// from here doesn't bump the version: run GitHub → Actions → Bump app
// version afterwards.

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, realpathSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { emitKeypressEvents } from 'node:readline';
import { fileURLToPath } from 'node:url';

const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const PROFILES = ['testflight', 'production'];

function fail(message) {
  console.error(`\x1b[31m✗ ${message}\x1b[0m`);
  process.exit(1);
}

let profile = null;
let submit = null;
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--help' || arg === '-h') {
    console.log('pnpm app:store [--profile testflight|production] [--submit|--no-submit]');
    process.exit(0);
  } else if (arg === '--profile') profile = args[++i];
  else if (arg.startsWith('--profile=')) profile = arg.slice('--profile='.length);
  else if (arg === '--submit') submit = true;
  else if (arg === '--no-submit') submit = false;
  else fail(`Unknown option: ${arg}`);
}
if (profile !== null && !PROFILES.includes(profile)) fail(`--profile must be one of: ${PROFILES.join(', ')}`);

/** A list to pick from with the arrow keys (or the option's number) and Enter. */
async function choose(question, options) {
  if (!process.stdin.isTTY) fail(`${question}: pass it as an option (--help)`);
  const { stdin, stdout } = process;
  let index = 0;
  const draw = (first) => {
    if (!first) stdout.write(`\x1b[${options.length}A`);
    options.forEach((option, i) => {
      const line = i === index ? `\x1b[36m❯ ${option.label}\x1b[0m` : `  ${option.label}`;
      stdout.write(`\x1b[2K${line}\n`);
    });
  };
  stdout.write(`\n\x1b[1m${question}\x1b[0m \x1b[2m(↑/↓, Enter)\x1b[0m\n\x1b[?25l`);
  draw(true);
  emitKeypressEvents(stdin);
  stdin.setRawMode(true);
  stdin.resume();
  try {
    return await new Promise((resolve) => {
      const onKey = (text, key = {}) => {
        if ((key.ctrl && key.name === 'c') || key.name === 'escape') {
          stdout.write('\x1b[?25h');
          stdin.setRawMode(false);
          fail('Cancelled');
        }
        if (key.name === 'up' || key.name === 'k') index = (index - 1 + options.length) % options.length;
        else if (key.name === 'down' || key.name === 'j' || key.name === 'tab') index = (index + 1) % options.length;
        else if (/^[1-9]$/.test(text ?? '') && options[Number(text) - 1]) index = Number(text) - 1;
        else if (key.name === 'return' || key.name === 'enter') {
          stdin.off('keypress', onKey);
          resolve(options[index].value);
          return;
        } else return;
        draw(false);
      };
      stdin.on('keypress', onKey);
    });
  } finally {
    stdin.setRawMode(false);
    stdin.pause();
    stdout.write('\x1b[?25h');
  }
}

/** The EAS CLI: the installed one, else the latest through npx. */
const eas = spawnSync('eas', ['--version'], { stdio: 'ignore' }).status === 0 ? ['eas'] : ['npx', '--yes', 'eas-cli@latest'];

function run(cmd, env) {
  return new Promise((resolve) => {
    const child = spawn(cmd[0], cmd.slice(1), { cwd: APP_DIR, env, stdio: 'inherit' });
    child.on('exit', (code, signal) => resolve(signal ? 1 : (code ?? 0)));
  });
}

if (process.platform !== 'darwin') fail('iOS builds need macOS with Xcode');

profile ??= await choose('Which build?', [
  { label: 'TestFlight (channel testflight, for the testers)', value: 'testflight' },
  { label: 'App Store (channel production)', value: 'production' },
]);
submit ??= await choose('Upload it to App Store Connect when it is built?', [
  { label: 'Yes (eas submit)', value: true },
  { label: 'No, only the .ipa', value: false },
]);

const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
mkdirSync(join(APP_DIR, 'dist'), { recursive: true });
const ipa = join(APP_DIR, 'dist', `finnit-${profile}-${stamp}.ipa`);

// Like the cloud build: the variables come from EAS's `production`
// environment (eas.json), never from local .env files; pod install needs a
// UTF-8 LANG.
// EAS copies the project to a working folder, by default under /var/folders.
// /var is a symlink to /private/var and Xcode reports the project's folder
// as /var/…, so the widget bundle (expo-widgets) imports widgets/*.tsx by
// one path while Metro knows it by the other ("Unable to resolve module
// …/widgets/payments-calendar.tsx"). A folder without symlinks avoids it.
const workingDir = join(realpathSync(homedir()), 'Library', 'Caches', 'finnit-eas-build');
rmSync(workingDir, { recursive: true, force: true });
mkdirSync(workingDir, { recursive: true });
const env = {
  ...process.env,
  APP_VARIANT: 'production',
  EXPO_NO_DOTENV: '1',
  LANG: process.env.LANG?.includes('UTF-8') ? process.env.LANG : 'en_US.UTF-8',
  EAS_LOCAL_BUILD_WORKINGDIR: workingDir,
};

console.log(`\n\x1b[1mBuilding Finnit (${profile}) on this Mac\x1b[0m → ${relative(process.cwd(), ipa)}`);
const built = await run([...eas, 'build', '-p', 'ios', '--profile', profile, '--local', '--output', ipa], env);
if (built !== 0) fail('The build failed (see the log above)');
console.log(`\x1b[32m✓ Built ${relative(process.cwd(), ipa)}\x1b[0m`);

if (!submit) {
  console.log(`Upload it when you want: ${eas.join(' ')} submit -p ios --profile ${profile} --path ${ipa}\n(or open it in Apple's Transporter app).`);
  process.exit(0);
}
const sent = await run([...eas, 'submit', '-p', 'ios', '--profile', profile, '--path', ipa, '--non-interactive'], env);
if (sent !== 0) fail(`The upload failed; retry with: ${eas.join(' ')} submit -p ios --profile ${profile} --path ${ipa}`);
console.log(
  `\x1b[32m✓ Uploaded to App Store Connect\x1b[0m. ${
    profile === 'production'
      ? 'Attach the build to the version there and send it to review; then bump the version (GitHub → Actions → Bump app version).'
      : 'It shows in TestFlight once Apple processes it.'
  }`,
);
