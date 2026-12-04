#!/usr/bin/env node
// Runs the app against an environment's API.
//
//   pnpm app:install                   # installs the app: asks the OS, Debug or Release,
//                                      # where and (Release only) the environment
//   pnpm start                         # the dev server for a Debug build already installed
//   pnpm prebuild                      # generates ios/ and android/ again (expo prebuild --clean)
//
// A Release build carries its JavaScript inside and never opens the dev
// server; `pnpm start` needs the Debug build on the simulator or phone
// (`pnpm app:install` → Debug), and asks before starting.
//
// Three apps live side by side on one phone (APP_VARIANT for app.config.ts,
// each with its own bundle id, icon band, App Group and URL scheme):
//   Finnit       production   the TestFlight / App Store app (EAS builds)
//   Finnit Beta  beta         Release builds installed from this Mac
//   Finnit Dev   development  Debug builds, served by `pnpm start`
// So Debug installs and `pnpm start` are Finnit Dev, Release installs are
// Finnit Beta, and `--variant` picks another one (`--variant production`
// for the rare local build of the real app). When ios/ or android/ was
// generated for another variant (or not at all), install runs
// `expo prebuild --clean` first (asking, when there's a terminal).
//
// Each app has its own env file, the same variables in each (.env.example):
//   .env.development   Finnit Dev    API local by default
//   .env.preview       Finnit Beta   API testing by default
//   .env.production    Finnit        API production by default
// (named after the EAS environment with the same values). This script loads
// the build's file and turns off Expo's own .env loading (scripts/app-env.mjs
// explains why). Debug builds and `pnpm start` always use .env.development:
// Metro's development bundle reads that file itself (expo/virtual/env), so
// to point a Debug build at another API, edit EXPO_PUBLIC_GRAPHQL_URL there
// and restart with `pnpm start --clear`. A Release build can take only the
// API URL from another app's file (--env); everything else stays its own.
//
// Options (whatever is missing is asked; without a terminal they default to
// iOS, Debug and the simulator, and a Release build fails):
//   --os ios|android                   the platform
//   --debug | --release                install only: the build
//   --device | --simulator             where it runs. start: the simulator opens the
//                                      app itself; a device (the Debug build installed,
//                                      on the same Wi-Fi) connects to the dev server
//                                      over the local network
//   --env local|testing|production     Release only: the API, i.e. whose
//                                      EXPO_PUBLIC_GRAPHQL_URL the build takes (local =
//                                      .env.development's, testing = .env.preview's,
//                                      production = .env.production's); every other
//                                      variable comes from the variant's own file
//   --onboarding                       Debug only: the welcome slides and tour show
//                                      on every launch (EXPO_PUBLIC_RESET_ONBOARDING=1)
//   --reset-data | --keep-data         install only: whether the app deletes its local
//                                      data (offline copies, queued files) and signs out
//                                      the first time it opens after this install
//   --variant development|beta|production
//                                      the app: development ("Finnit Dev", the default
//                                      for Debug, start and prebuild), beta ("Finnit
//                                      Beta", the default for Release) or production
//                                      ("Finnit", the App Store app's identity).
//                                      start: the variant of the Debug build installed.
//                                      prebuild: also APP_VARIANT from the shell.
//                                      Its env file: development .env.development,
//                                      beta .env.preview, production .env.production
//   --clear                            start only: clears Metro's cache (after changing
//                                      metro.config.js or CSS imported from packages)
//   --yes                              start only: don't ask whether the Debug build
//                                      is installed
//
//   pnpm app:install --os ios --release --device --env production
//   pnpm app:install --os ios --debug --device --onboarding
//   pnpm start --os ios --device
//   pnpm app:install --os ios --release --device --env production --variant production
//   pnpm prebuild --variant beta --os ios

import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { emitKeypressEvents } from 'node:readline';
import { fileURLToPath } from 'node:url';

import { API_FILES, buildEnv, ENV_FILES, OLD_FILES, OWN_API, resolveAppEnv } from './app-env.mjs';

const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENVS = ['local', 'testing', 'production'];
const OSES = ['ios', 'android'];
const COMMANDS = ['start', 'install', 'prebuild'];
const VARIANTS = ['development', 'beta', 'production'];
// The app's identifier per variant (app.config.ts decides them; these only
// recognize which one a generated native project belongs to).
const BUNDLE_IDS = {
  development: 'com.karlhub.finnitapp.dev',
  beta: 'com.karlhub.finnitapp.beta',
  production: 'com.karlhub.finnitapp',
};
// The name on the phone per variant.
const APP_NAMES = { development: 'Finnit Dev', beta: 'Finnit Beta', production: 'Finnit' };
/** "Finnit Beta (beta, com.karlhub.finnitapp.beta)". */
const describe = (name) => `${APP_NAMES[name]} (${name}, ${BUNDLE_IDS[name]})`;

function fail(message) {
  console.error(`\x1b[31m✗ ${message}\x1b[0m`);
  process.exit(1);
}

const [command, ...args] = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  // The comment at the top of this file.
  const lines = readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n');
  console.log(lines.slice(1, lines.findIndex((l) => l.startsWith('import'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n').trim());
  process.exit(0);
}
if (!COMMANDS.includes(command)) {
  fail(
    `Usage: app.mjs <${COMMANDS.join('|')}> [--os ios|android] [--debug|--release] [--device|--simulator] ` +
      '[--env local|testing|production] [--variant development|beta|production] [--onboarding] [--clear] [--yes]',
  );
}

let os = null;
let build = null;
let env = null;
let target = null;
let onboarding = false;
let clear = false;
let yes = false;
let resetData = null;
// null: decided by the build (Debug → development, Release → beta).
let variant = null;
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--env') env = args[++i];
  else if (arg.startsWith('--env=')) env = arg.slice('--env='.length);
  else if (arg === '--variant') variant = args[++i];
  else if (arg.startsWith('--variant=')) variant = arg.slice('--variant='.length);
  else if (arg === '--os') os = args[++i];
  else if (arg.startsWith('--os=')) os = arg.slice('--os='.length);
  else if (arg === '--debug') build = 'debug';
  else if (arg === '--release') build = 'release';
  else if (arg === '--device') target = 'device';
  else if (arg === '--simulator') target = 'simulator';
  else if (arg === '--onboarding') onboarding = true;
  else if (arg === '--clear') clear = true;
  else if (arg === '--yes' || arg === '-y') yes = true;
  else if (arg === '--reset-data') resetData = true;
  else if (arg === '--keep-data') resetData = false;
  else fail(`Unknown option: ${arg}`);
}
if (env !== null && !ENVS.includes(env)) fail(`--env must be one of: ${ENVS.join(', ')}`);
if (os !== null && !OSES.includes(os)) fail(`--os must be one of: ${OSES.join(', ')}`);
if (variant !== null && !VARIANTS.includes(variant)) fail(`--variant must be one of: ${VARIANTS.join(', ')}`);
if (command === 'start' && build) fail('--debug / --release are for install (start always runs the Debug build)');
if (command !== 'start' && clear) fail('--clear is for start only');
if (command !== 'start' && yes) fail('--yes is for start only');
if (command === 'start' && resetData !== null) fail('--reset-data / --keep-data are for install only');
if (build === 'release' && onboarding) fail('--onboarding is for Debug builds only');
if (command === 'prebuild' && (build || target || env !== null || onboarding || resetData !== null)) {
  fail('prebuild takes only --variant and --os');
}

/**
 * A list to pick from with the arrow keys (or j/k, or the option's number)
 * and Enter; the first option starts selected. Ctrl-C or Esc cancels.
 */
async function choose(question, options) {
  if (!process.stdin.isTTY) {
    // No one to ask (e.g. turbo): the first option, except for a release
    // build, which must be told.
    if (build !== 'release') return options[0].value;
    fail(`${question}: pass it as an option (--help)`);
  }
  const { stdin, stdout } = process;
  let index = 0;
  const draw = (first) => {
    // Back to the first option's line and redraw the list in place.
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

const OS_NAMES = { ios: 'iOS', android: 'Android' };
const PHONES = { ios: 'iPhone', android: 'Android phone' };
const SIMULATORS = { ios: 'Simulator', android: 'Emulator' };

/** Runs the Expo CLI with this run's environment; resolves with its exit code. */
const expoCli = createRequire(join(APP_DIR, 'package.json')).resolve('expo/bin/cli');
function expo(expoArgs, env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [expoCli, ...expoArgs], { cwd: APP_DIR, env, stdio: 'inherit' });
    child.on('exit', (code, signal) => resolve(signal ? 1 : (code ?? 0)));
  });
}

/** resolveAppEnv, failing with its message. */
function appEnv(options) {
  try {
    return resolveAppEnv({ appDir: APP_DIR, ...options });
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}

/** The Expo CLI's environment with these variables (and a warning for shell values they replace). */
function expoEnv(vars, file) {
  const { env, overridden } = buildEnv(process.env, vars);
  if (overridden.length) console.warn(`\x1b[33m!\x1b[0m ${file} replaces ${overridden.join(', ')} from your shell`);
  return env;
}

/** Files of the old scheme still in the folder: nothing reads them now. */
const leftovers = OLD_FILES.filter((name) => existsSync(join(APP_DIR, name)));
if (leftovers.length) {
  console.warn(`\x1b[33m! ${leftovers.join(', ')} ${leftovers.length > 1 ? 'are' : 'is'} no longer read\x1b[0m (one file per app now: .env.development, .env.preview, .env.production); delete ${leftovers.length > 1 ? 'them' : 'it'}.`);
}

/** `expo prebuild --clean` for a variant (one platform, or both); pod install needs a UTF-8 LANG. */
function prebuild(name, platform, baseEnv) {
  const env = { ...baseEnv, APP_VARIANT: name };
  if (!/utf-?8/i.test(env.LANG ?? '')) env.LANG = 'en_US.UTF-8';
  const platformArgs = platform ? ['--platform', platform] : [];
  console.log(`\n▸ expo prebuild --clean${platform ? ` --platform ${platform}` : ''} · ${describe(name)}\n`);
  return expo(['prebuild', '--clean', ...platformArgs], env);
}

// `pnpm prebuild`: no questions; Finnit Dev unless told otherwise.
if (command === 'prebuild') {
  const fromShell = process.env.APP_VARIANT;
  if (variant === null && fromShell) {
    if (!VARIANTS.includes(fromShell)) fail(`APP_VARIANT must be one of: ${VARIANTS.join(', ')}`);
    variant = fromShell;
  }
  variant ??= 'development';
  // The Google Sign-In plugin's URL scheme comes from the variant's file.
  const { file, vars } = appEnv({ variant });
  console.log(`\n▸ ${describe(variant)} · ${file}`);
  process.exit(await prebuild(variant, os, expoEnv(vars, file)));
}

console.log(
  command === 'install'
    ? '\n\x1b[1mInstall Finnit\x1b[0m: builds the app and installs it on a simulator or a device ' +
        '(Debug → Finnit Dev, Release → Finnit Beta).'
    : '\n\x1b[1mFinnit dev server\x1b[0m: serves the JavaScript to the Debug build (Finnit Dev) installed on a simulator or a device.',
);

// Without a terminal (e.g. turbo) every question takes its first option.
if (!os) {
  os = await choose('Which OS?', [
    { value: 'ios', label: 'iOS' },
    { value: 'android', label: 'Android' },
  ]);
}
if (command === 'install' && !build) {
  build = await choose('Which build?', [
    { value: 'debug', label: 'Debug (runs with `pnpm start`: live reload, dev tools)' },
    { value: 'release', label: 'Release (the JavaScript inside; works without the dev server)' },
  ]);
}
if (build === 'release' && onboarding) fail('--onboarding is for Debug builds only');
// Debug (and the dev server, which serves it) always takes .env.development.
const debug = command === 'start' || build === 'debug';
// Debug is Finnit Dev, Release is Finnit Beta, unless --variant says otherwise.
variant ??= debug ? 'development' : 'beta';
console.log(`\n\x1b[1m▸ ${describe(variant)}\x1b[0m`);
if (debug && env !== null) {
  fail('--env is for Release builds only: Debug builds and `pnpm start` always use .env.development');
}
if (debug) env = 'local';
// Fail early (missing file, files Metro would read over .env.development).
if (debug) appEnv({ variant, debug });
else appEnv({ variant });
if (!target) {
  const places = [
    { value: 'simulator', label: SIMULATORS[os] },
    { value: 'device', label: `Device (connected ${PHONES[os]})` },
  ];
  // A release build usually goes to the phone.
  if (build === 'release') places.reverse();
  target = await choose('Where?', places);
}
if (!env) {
  // The variant's own API first; the others only lend their URL.
  const own = OWN_API[variant];
  const options = Object.keys(API_FILES).map((name) => ({
    value: name,
    label:
      name === own
        ? `${name} (${ENV_FILES[variant]})`
        : `${name} (only the API URL from ${API_FILES[name]}; the rest from ${ENV_FILES[variant]})`,
  }));
  options.sort((a, b) => (b.value === own) - (a.value === own));
  env = await choose('Which API?', options);
}

if (command === 'install' && resetData === null) {
  resetData = await choose('Reset the local data on the device? (the app deletes its offline copies and signs out the first time it opens)', [
    { value: false, label: 'No, keep it' },
    { value: true, label: 'Yes, start clean (pending changes not uploaded yet are lost)' },
  ]);
}

const place = target === 'device' ? `the ${PHONES[os]}` : `the ${OS_NAMES[os]} ${SIMULATORS[os].toLowerCase()}`;
if (command === 'start' && !yes && process.stdin.isTTY) {
  const installed = await choose(`Is the Debug build of ${APP_NAMES[variant]} installed on ${place}?`, [
    { value: true, label: 'Yes' },
    { value: false, label: 'No / not sure (a Release build never opens the dev server)' },
  ]);
  if (!installed) {
    const variantFlag = variant === 'development' ? '' : ` --variant ${variant}`;
    console.log(
      `\nInstall it first, choosing Debug:\n\n  pnpm app:install --os ${os} --debug --${target}${variantFlag}\n\n` +
        `Then run \`pnpm start\` again (pnpm start --os ${os} --${target}${variantFlag}).\n`,
    );
    process.exit(0);
  }
}

const resolved = appEnv({ variant, debug, api: env, requireUrl: !debug });
if (debug) {
  console.log(
    `\n\x1b[33m! Debug uses .env.development\x1b[0m: the app will talk to ${resolved.url ?? '(no EXPO_PUBLIC_GRAPHQL_URL in .env.development: lib/api/config.ts default)'}.\n` +
      '  To use another API in Debug, change EXPO_PUBLIC_GRAPHQL_URL in .env.development and restart with `pnpm start --clear`.',
  );
  if (variant !== 'development') {
    console.log(`  ${APP_NAMES[variant]} in Debug still gets .env.development's values (Google's iOS client is Finnit Dev's).`);
  }
} else {
  const from = resolved.urlFile === resolved.file ? '' : ` (API URL from ${resolved.urlFile})`;
  console.log(`\n▸ Variables from ${resolved.file}${from}`);
}

const childEnv = expoEnv(resolved.vars, resolved.file);
childEnv.APP_VARIANT = variant;
if (onboarding) childEnv.EXPO_PUBLIC_RESET_ONBOARDING = '1';
// A new mark per install: the app resets once when it sees a mark it hasn't run.
if (resetData) childEnv.EXPO_PUBLIC_RESET_LOCAL_DATA = new Date().toISOString();

/**
 * The variant the generated native project (ios/ or android/) belongs to,
 * by its app identifier; null when it isn't there or isn't recognized.
 */
function nativeVariant() {
  let id = null;
  if (os === 'ios') {
    const dir = join(APP_DIR, 'ios');
    const project = existsSync(dir) ? readdirSync(dir).find((name) => name.endsWith('.xcodeproj')) : undefined;
    const file = project && join(dir, project, 'project.pbxproj');
    if (file && existsSync(file)) {
      // The app's own identifier, not its widget extension's.
      const ids = [...readFileSync(file, 'utf8').matchAll(/PRODUCT_BUNDLE_IDENTIFIER = "?([^";\s]+)"?;/g)]
        .map((m) => m[1])
        .filter((value) => !value.endsWith('.ExpoWidgetsTarget'));
      id = ids[0] ?? null;
    }
  } else {
    const file = join(APP_DIR, 'android', 'app', 'build.gradle');
    if (existsSync(file)) id = /applicationId\s+['"]([^'"]+)['"]/.exec(readFileSync(file, 'utf8'))?.[1] ?? null;
  }
  return VARIANTS.find((name) => BUNDLE_IDS[name] === id) ?? null;
}

// ios/ and android/ are generated for one variant: installing another one
// over them would build the wrong app, so they're generated again first.
if (command === 'install') {
  const current = nativeVariant();
  const folder = os === 'ios' ? 'ios/' : 'android/';
  if (current !== variant) {
    const why =
      current === null
        ? `${folder} is missing or wasn't generated by prebuild`
        : `${folder} was generated for ${describe(current)}`;
    console.log(`\n\x1b[33m! ${why}\x1b[0m: it needs \`expo prebuild --clean\` for ${describe(variant)} before building.`);
    // Without a terminal (e.g. turbo) it just runs.
    const run =
      !process.stdin.isTTY ||
      (await choose(`Run prebuild for ${APP_NAMES[variant]} now?`, [
        { value: true, label: `Yes (expo prebuild --clean --platform ${os})` },
        { value: false, label: 'No, cancel' },
      ]));
    if (!run) fail(`Cancelled: run \`pnpm prebuild --variant ${variant} --os ${os}\` yourself`);
    const code = await prebuild(variant, os, childEnv);
    if (code !== 0) process.exit(code);
  }
}

const expoArgs =
  command === 'start'
    ? [
        'start',
        // The simulator opens the app; a phone finds the server on the network.
        ...(target === 'device' ? ['--lan'] : [`--${os}`]),
        ...(onboarding || clear ? ['--clear'] : []),
      ]
    : os === 'ios'
      ? [
          'run:ios',
          ...(target === 'device' ? ['--device'] : []),
          ...(build === 'release' ? ['--configuration', 'Release'] : []),
        ]
      : [
          'run:android',
          ...(target === 'device' ? ['--device'] : []),
          ...(build === 'release' ? ['--variant', 'release'] : []),
        ];

const api = resolved.url ?? '(lib/api/config.ts default)';
console.log(`\n▸ expo ${expoArgs.join(' ')} · ${APP_NAMES[variant]} · ${env} · API ${api}${onboarding ? ' · onboarding reset' : ''}${resetData ? ' · local data reset on first open' : ''}\n`);
if (command === 'start' && target === 'device') {
  console.log(
    `  Open ${APP_NAMES[variant]} on the ${PHONES[os]} (the Debug build, on the same Wi-Fi as this Mac) and pick\n` +
      "  this server in its development screen, or scan the QR code from there (the camera\n" +
      "  would open it in the browser).\n",
  );
}

process.exit(await expo(expoArgs, childEnv));
