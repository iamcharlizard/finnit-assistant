#!/usr/bin/env node
// Runs the app against an environment's API.
//
//   pnpm app:install                   # installs the app: asks the OS, Debug or Release,
//                                      # where and (Release only) the environment
//   pnpm start                         # the dev server for a Debug build already installed
//
// A Release build carries its JavaScript inside and never opens the dev
// server; `pnpm start` needs the Debug build on the simulator or phone
// (`pnpm app:install` → Debug), and asks before starting.
//
// Debug builds and `pnpm start` always use .env.local: in development Expo
// bundles a module (expo/virtual/env) that reads the .env files themselves,
// so .env.local would override any environment chosen here anyway. To point
// a Debug build at another API, edit EXPO_PUBLIC_GRAPHQL_URL in .env.local.
//
// Options (whatever is missing is asked; without a terminal they default to
// iOS, Debug and the simulator, and a Release build fails):
//   --os ios|android                   the platform
//   --debug | --release                install only: the build
//   --device | --simulator             where it runs. start: the simulator opens the
//                                      app itself; a device (the Debug build installed,
//                                      on the same Wi-Fi) connects to the dev server
//                                      over the local network
//   --env local|testing|production     Release only: local = .env.local only (as Expo
//                                      loads it); testing / production = .env.testing /
//                                      .env.production, over .env.local
//   --onboarding                       Debug only: the welcome slides and tour show
//                                      on every launch (EXPO_PUBLIC_RESET_ONBOARDING=1)
//   --reset-data | --keep-data         install only: whether the app deletes its local
//                                      data (offline copies, queued files) and signs out
//                                      the first time it opens after this install
//   --clear                            start only: clears Metro's cache (after changing
//                                      metro.config.js or CSS imported from packages)
//   --yes                              start only: don't ask whether the Debug build
//                                      is installed
//
//   pnpm app:install --os ios --release --device --env production
//   pnpm app:install --os ios --debug --device --onboarding
//   pnpm start --os ios --device

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { emitKeypressEvents } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENVS = ['local', 'testing', 'production'];
const OSES = ['ios', 'android'];
const COMMANDS = ['start', 'install'];

function fail(message) {
  console.error(`\x1b[31m✗ ${message}\x1b[0m`);
  process.exit(1);
}

const [command, ...args] = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  // The comment at the top of this file.
  const { readFileSync } = await import('node:fs');
  const lines = readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n');
  console.log(lines.slice(1, lines.findIndex((l) => l.startsWith('import'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n').trim());
  process.exit(0);
}
if (!COMMANDS.includes(command)) {
  fail(
    `Usage: app.mjs <${COMMANDS.join('|')}> [--os ios|android] [--debug|--release] [--device|--simulator] ` +
      '[--env local|testing|production] [--onboarding] [--clear] [--yes]',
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
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--env') env = args[++i];
  else if (arg.startsWith('--env=')) env = arg.slice('--env='.length);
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
if (command === 'start' && build) fail('--debug / --release are for install (start always runs the Debug build)');
if (command !== 'start' && clear) fail('--clear is for start only');
if (command !== 'start' && yes) fail('--yes is for start only');
if (command === 'start' && resetData !== null) fail('--reset-data / --keep-data are for install only');
if (build === 'release' && onboarding) fail('--onboarding is for Debug builds only');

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

console.log(
  command === 'install'
    ? '\n\x1b[1mInstall Finnit\x1b[0m: builds the app and installs it on a simulator or a device.'
    : '\n\x1b[1mFinnit dev server\x1b[0m: serves the JavaScript to the Debug build installed on a simulator or a device.',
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
// Debug (and the dev server, which serves it) always takes .env.local.
const debug = command === 'start' || build === 'debug';
if (debug && env !== null) {
  fail('--env is for Release builds only: Debug builds and `pnpm start` always use .env.local');
}
if (debug) env = 'local';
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
  const options = [
    { value: 'local', label: 'local (.env.local)' },
    { value: 'testing', label: 'testing (.env.testing)' },
    { value: 'production', label: 'production (.env.production)' },
  ];
  // A release build usually goes to a real environment.
  if (build === 'release') options.push(options.shift());
  env = await choose('Which environment?', options);
}

if (command === 'install' && resetData === null) {
  resetData = await choose('Reset the local data on the device? (the app deletes its offline copies and signs out the first time it opens)', [
    { value: false, label: 'No, keep it' },
    { value: true, label: 'Yes, start clean (pending changes not uploaded yet are lost)' },
  ]);
}

const place = target === 'device' ? `the ${PHONES[os]}` : `the ${OS_NAMES[os]} ${SIMULATORS[os].toLowerCase()}`;
if (command === 'start' && !yes && process.stdin.isTTY) {
  const installed = await choose(`Is the Debug build of Finnit installed on ${place}?`, [
    { value: true, label: 'Yes' },
    { value: false, label: 'No / not sure (a Release build never opens the dev server)' },
  ]);
  if (!installed) {
    const flags = `--os ${os} --debug --${target}`;
    console.log(
      `\nInstall it first, choosing Debug:\n\n  pnpm app:install ${flags}\n\n` +
        `Then run \`pnpm start\` again (pnpm start --os ${os} --${target}).\n`,
    );
    process.exit(0);
  }
}

if (debug) {
  const file = join(APP_DIR, '.env.local');
  const { readFileSync } = await import('node:fs');
  const url = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')).EXPO_PUBLIC_GRAPHQL_URL : undefined;
  console.log(
    `\n\x1b[33m! Debug uses .env.local\x1b[0m: the app will talk to ${url ?? '(no EXPO_PUBLIC_GRAPHQL_URL in .env.local: lib/api/config.ts default)'}.\n` +
      '  To use another API in Debug, change EXPO_PUBLIC_GRAPHQL_URL in .env.local and restart with `pnpm start --clear`.',
  );
}

const childEnv = { ...process.env };
if (env !== 'local') {
  const file = join(APP_DIR, `.env.${env}`);
  if (!existsSync(file)) fail(`Missing ${file} (copy .env.example)`);
  // Loaded before Expo: Expo never overwrites a variable already set, so
  // these win over .env.local, which still fills in anything not here.
  const before = process.env.EXPO_PUBLIC_GRAPHQL_URL;
  delete process.env.EXPO_PUBLIC_GRAPHQL_URL;
  process.loadEnvFile(file);
  // Without its own URL the build would quietly take .env.local's API.
  if (!process.env.EXPO_PUBLIC_GRAPHQL_URL) {
    fail(`${file} has no EXPO_PUBLIC_GRAPHQL_URL (the app reads only that one)`);
  }
  if (before && before !== process.env.EXPO_PUBLIC_GRAPHQL_URL) {
    console.warn(`! EXPO_PUBLIC_GRAPHQL_URL from your shell is replaced by ${file}'s`);
  }
  Object.assign(childEnv, process.env);
}
if (onboarding) childEnv.EXPO_PUBLIC_RESET_ONBOARDING = '1';
// A new mark per install: the app resets once when it sees a mark it hasn't run.
if (resetData) childEnv.EXPO_PUBLIC_RESET_LOCAL_DATA = new Date().toISOString();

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

const api = debug ? '.env.local' : (childEnv.EXPO_PUBLIC_GRAPHQL_URL ?? '(lib/api/config.ts default)');
console.log(`\n▸ expo ${expoArgs.join(' ')} · ${env} · API ${api}${onboarding ? ' · onboarding reset' : ''}${resetData ? ' · local data reset on first open' : ''}\n`);
if (command === 'start' && target === 'device') {
  console.log(
    `  Open Finnit on the ${PHONES[os]} (the Debug build, on the same Wi-Fi as this Mac) and pick\n` +
      "  this server in its development screen, or scan the QR code from there (the camera\n" +
      "  would open it in the browser).\n",
  );
}

const expoCli = createRequire(join(APP_DIR, 'package.json')).resolve('expo/bin/cli');
const child = spawn(process.execPath, [expoCli, ...expoArgs], {
  cwd: APP_DIR,
  env: childEnv,
  stdio: 'inherit',
});
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 0)));
