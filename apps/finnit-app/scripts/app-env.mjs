// The env file each local build reads (used by scripts/app.mjs).
//
// One file per app, the same variable names in each (see .env.example), named
// after the EAS environment that holds the same values for cloud builds:
//   .env.development   Finnit Dev   (development)
//   .env.preview       Finnit Beta  (beta)
//   .env.production    Finnit       (production)
//
// app.mjs puts the file's values in the Expo CLI's environment and sets
// EXPO_NO_DOTENV=1, so Expo (the CLI, `expo export:embed` in Xcode's bundle
// phase, expo-constants' getAppConfig) reads no .env file by itself: in a
// Release build it would otherwise load .env.production (NODE_ENV=production)
// and fill in whatever the build's file left out. The one exception is
// Metro's development bundle: its `expo/virtual/env` module reads .env,
// .env.development, .env.local and .env.development.local from disk and puts
// them over the process's variables (@expo/metro-config's transform worker),
// so Debug builds always take .env.development's values and the other three
// files must not exist.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

/** Each variant's own file. */
export const ENV_FILES = {
  development: '.env.development',
  beta: '.env.preview',
  production: '.env.production',
};

/** Files Metro's development bundle reads over .env.development (expo/virtual/env). */
export const DEV_OVERRIDE_FILES = ['.env', '.env.local', '.env.development.local'];

/** Files of the old scheme that nothing reads any more. */
export const OLD_FILES = ['.env.local', '.env.testing'];

const URL_KEY = 'EXPO_PUBLIC_GRAPHQL_URL';

function readEnvFile(appDir, name) {
  const file = join(appDir, name);
  if (!existsSync(file)) {
    throw new Error(`Missing ${name} (copy .env.example into it and fill in that app's values)`);
  }
  return parseEnv(readFileSync(file, 'utf8'));
}

/**
 * The variables a build gets. Throws an Error (with a message for the user)
 * when its file, or the API URL it needs, is missing.
 *
 * - `debug` (Debug installs and `pnpm start`): .env.development, whatever the
 *   variant, because Metro serves that file's values anyway.
 * - Otherwise the variant's own file. Every build talks to its file's
 *   EXPO_PUBLIC_GRAPHQL_URL; to use another API, edit it there.
 * - `requireUrl`: fail without an EXPO_PUBLIC_GRAPHQL_URL (a Release build
 *   would quietly use lib/api/config.ts's default).
 *
 * @param {{
 *   appDir: string;
 *   variant: 'development' | 'beta' | 'production';
 *   debug?: boolean;
 *   requireUrl?: boolean;
 * }} options
 * @returns {{ file: string; vars: Record<string, string>; url: string | undefined }}
 */
export function resolveAppEnv({ appDir, variant, debug = false, requireUrl = false }) {
  if (!ENV_FILES[variant]) throw new Error(`Unknown variant: ${variant}`);
  if (debug) {
    const stray = DEV_OVERRIDE_FILES.filter((name) => existsSync(join(appDir, name)));
    if (stray.length) {
      throw new Error(
        `${stray.join(', ')} would override .env.development in the Debug bundle ` +
          '(Metro reads them over it): move what you need into .env.development and delete ' +
          (stray.length > 1 ? 'them' : 'it'),
      );
    }
  }
  const file = debug ? '.env.development' : ENV_FILES[variant];
  const vars = readEnvFile(appDir, file);
  if (requireUrl && !vars[URL_KEY]) throw new Error(`${file} has no ${URL_KEY} (the API this build talks to)`);
  return { file, vars, url: vars[URL_KEY] || undefined };
}

/**
 * The environment for the Expo CLI: the shell's, the build's variables over it
 * (the file wins), and Expo's own .env loading off. `overridden` lists the
 * shell variables the file replaced with another value.
 *
 * @param {NodeJS.ProcessEnv} base
 * @param {Record<string, string>} vars
 */
export function buildEnv(base, vars) {
  const overridden = Object.keys(vars).filter((key) => base[key] !== undefined && base[key] !== vars[key]);
  return { env: { ...base, ...vars, EXPO_NO_DOTENV: '1' }, overridden };
}
