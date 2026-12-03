# Finnit — mobile app

Expo Router app (Expo SDK 58, React Native 0.88) for iOS and Android. It has no web version: Finnit's web is `apps/web`.

Run every command inside `apps/finnit-app`. The questions they ask can be skipped with flags; `--help` lists them all.

| Command | What it does |
|---|---|
| `pnpm app:install` | Builds the app and installs it on a simulator or a device. Asks the operating system, **Debug** or **Release**, where, and the environment. |
| `pnpm start` | Starts the development server for a **Debug** build already installed. |
| `pnpm prebuild` | Generates the native `ios/` and `android/` projects again (`expo prebuild --clean`). |

## Environments

Each environment has its own file with its own `EXPO_PUBLIC_GRAPHQL_URL` (the API the app talks to):

- `local`: `.env.local`
- `testing`: `.env.testing`
- `production`: `.env.production`

To create one, copy `.env.example`.

- **Debug and `pnpm start` always use `.env.local`** (the script says so and doesn't ask for the environment). In development Expo bundles a module that reads the `.env` files directly, so `.env.local` would win over any other environment. To point Debug at another API, change `EXPO_PUBLIC_GRAPHQL_URL` in `.env.local` and start with `pnpm start --clear`.
- **Release asks for the environment.** The URL is baked into the app at build time: to change it, install the Release again.

## Resetting local data

At the end of its questions, `pnpm app:install` asks whether to reset the device's local data (`--reset-data` / `--keep-data`). If you say yes, the first time you open that install the app deletes its offline copies and queued files and signs out: you start from the login and everything downloads again. It happens only once per install. Changes that weren't uploaded are lost.

Use it when you switch environments or when the phone's data doesn't match the server. In Debug, open the app with the server `pnpm app:install` started: if you stop it first and run `pnpm start`, that server doesn't carry the mark and nothing is reset.

## When prebuild is needed

`ios/` and `android/` are not in git: they're generated from `app.json`, the plugins and the native libraries. Run prebuild before installing when:

- it's the first time on this machine (or `ios/` / `android/` were deleted);
- a library with native code was added, removed or updated (any change to the app's dependencies, when in doubt);
- `app.json` or something in `plugins/` changed.

```bash
LANG=en_US.UTF-8 pnpm prebuild   # pod install needs a UTF-8 LANG
```

A JavaScript- or TypeScript-only change doesn't need prebuild: with Debug, Metro reloading is enough.

## Debug: developing with the server

The Debug build doesn't carry the JavaScript inside. It asks the development server (`pnpm start`) for it, so it has live reload and developer tools.

1. If prebuild is due (see above), run it.
2. Install the Debug build (once; again only after a prebuild or if you installed a Release over it):

   ```bash
   pnpm app:install --os ios --debug --device      # or --simulator
   ```

3. Start the server:

   ```bash
   pnpm start --os ios --device                   # uses the API in .env.local
   ```

   Before starting it asks whether the Debug build is installed. If not, it tells you what to install.

4. Open the app:
   - **Simulator:** `pnpm start` opens it.
   - **iPhone:** on the same Wi-Fi as the Mac, open Finnit and pick the server on its development screen, or scan the QR **from that screen**. The iPhone's camera would open the link in Safari, not in the app.

After changing `metro.config.js` or the CSS imported from the packages, start with `pnpm start --clear`.

To test onboarding from scratch, install with `--onboarding` (`pnpm app:install --debug --onboarding`) or start with `pnpm start --onboarding`: on every launch the app forgets it was seen.

## Release: testing the app as the user will use it

The Release build carries the JavaScript inside: it works on its own, without `pnpm start`, and never opens the development server.

1. Run prebuild if it's the first time, if a library changed or if `app.json` changed (see above):

   ```bash
   LANG=en_US.UTF-8 pnpm prebuild
   ```

2. Install the Release build with the environment it should talk to:

   ```bash
   pnpm app:install --os ios --release --device --env production   # or --env testing
   ```

3. Open Finnit from its icon.

Debug and Release use the same identifier, so one replaces the other on the device. To develop again after installing a Release, install the Debug again (Debug step 2).

## Publishing to TestFlight (EAS)

Full guide (prerequisites, testers, Apple review, what to do when a build fails): [`docs/operations/ios-release.md`](../../docs/operations/ios-release.md).

The TestFlight build is compiled in Expo's cloud (EAS Build) with the `testflight` profile in `eas.json`. It talks to the **production** API and takes its variables from EAS's `production` environment, not from the `.env` files (they aren't uploaded because they're in `.gitignore`). EAS keeps the build number and bumps it on its own.

Once:

```bash
npm i -g eas-cli
eas login                                    # your Expo account
cd apps/finnit-app
eas init                                     # links the project (writes projectId and owner in app.json)
eas env:push --environment production --path .env.production
```

Every build:

```bash
cd apps/finnit-app
eas build -p ios --profile testflight --auto-submit
```

The first time it asks for your Apple ID and creates the distribution certificate and the app's and widget's profiles, and for the upload an App Store Connect API key. Once done, the build takes 5 to 30 minutes to process in App Store Connect → TestFlight; internal testers get it automatically, external ones after Apple's review (first build of each version). To change the visible version, bump `version` in `app.json`. If you change a variable in `.env.production`, run `eas env:push` again.

The TestFlight build uses the same identifier as Debug and Release: on an iPhone, installing one replaces the other.

## More

How the app is built (screens, data, theme, offline mode, widget): the "Mobile App" section of `CLAUDE.md` at the repo root. What's done and what's missing per screen: `docs/product/features.md` → "Mobile app".
