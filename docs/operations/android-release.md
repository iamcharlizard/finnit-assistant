# Publishing the Android app (Google Play testing tracks) with EAS

This guide covers how to build Finnit for Android and upload it to Google Play. The order is:

1. internal testing (testers by email, no review);
2. closed testing (Google reviews it, and it counts toward production access);
3. production, later.

It covers three ways to build: on the Mac (`eas build --local`), on EAS's cloud, and from GitHub Actions. It also covers push notifications through Firebase Cloud Messaging (FCM). The iOS counterpart is [ios-release.md](./ios-release.md); what both platforms share (EAS environments, variants, OTA channels, versioning) is explained there and only referenced here.

Run commands in `apps/finnit-app` unless stated otherwise.

## First release checklist

Mark each item when it's done. Steps marked _(Claude)_ are code work in the repo. The rest are done by hand in Play Console, Firebase, Google Cloud or Expo.

**Google Play account**

- [ ] Play Console developer account (personal, US$25 once) with identity verification done, and the phone verified in the account.
- [ ] Create the app in Play Console. App name "Finnit", default language Spanish (Mexico) – es-419, App (not game), Free. Accept the declarations.

**Firebase (push) and Google Sign-In**

- [ ] Firebase project linked to the **same Google Cloud project** as the Google OAuth clients. Add three Android apps (`com.karlhub.finnitapp`, `.beta`, `.dev`) and download `google-services.json`. One file holds all three.
- [ ] Store the file as an EAS file variable in each EAS environment (production, preview, development), and keep a local copy that git ignores ("2. Firebase and FCM").
- [ ] _(Claude)_ `app.config.ts`: set `android.googleServicesFile` from the `GOOGLE_SERVICES_JSON` variable. Fall back to `./google-services.json` and add it to `.gitignore`.
- [ ] FCM V1 service account key uploaded to EAS (`eas credentials -p android` → Google Service Account → **Push Notifications (FCM V1)**), for each of the three apps.
- [x] Google Cloud → Credentials: **Android** OAuth clients for `com.karlhub.finnitapp.dev` and `com.karlhub.finnitapp.beta`, with the debug keystore SHA-1 (`5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25`).
- [ ] Android OAuth client for `com.karlhub.finnitapp`, with the **upload key** SHA-1 (from EAS) and the **app signing key** SHA-1 (from Play Console). One client per fingerprint ("5. Signing and Google Sign-In").

**Uploading from EAS**

- [ ] Google Cloud service account for uploads, with a JSON key. Invite its email in Play Console → Users and permissions with release permissions for Finnit only. Upload the key to EAS ("3. One-time setup").
- [ ] _(Claude)_ `eas.json`: `submit.testflight.android` (track `internal`) and `submit.production.android` (track `production`), with `releaseStatus: draft` while the app is a draft.
- [ ] First `.aab` built and uploaded **by hand** in Play Console → Internal testing. Google's API can't create an app's first release.

**Testing tracks**

- [ ] Internal testing: create the testers' email list, share the opt-in link, and give every tester a Finnit account in `/admin` with the same email.
- [ ] The minimum store presence, required before closed testing:
  - App content: privacy policy, app access (demo account), ads, content rating, target audience, Data safety, financial features, account deletion.
  - Main store listing.
- [ ] Closed testing with **at least 12 testers opted in for 14 days in a row**. Personal accounts created after November 13, 2023 need it before Google grants production access ("7. Closed testing and production access").
- [ ] Web: `ANDROID_APP_LINKS` with the SHA-256 of every key (debug, upload, app signing), so reset links open the app ([deployment.md](./deployment.md) → Universal links).

**Automation**

- [ ] _(Claude)_ `pnpm app:store --os android`: the local build script for Android (an `.aab` in `dist/`, then an optional `eas submit`).
- [ ] _(Claude)_ GitHub Actions for Android ("9. GitHub Actions"), and `update:*` scripts and OTA updates for both platforms.

## 1. Prerequisites

- **Play Console account (personal).** It's paid once. Google verifies the identity, and the account needs a verified Android phone.
  - A personal account created after November 13, 2023 can't publish to production directly: see "7. Closed testing and production access".
  - A personal account shows the developer's legal name on the store listing. An organization account (with a D-U-N-S number) avoids that and the 12-tester rule, if that matters later.
- **The app created in Play Console** with the package `com.karlhub.finnitapp`. The package can never change once the first `.aab` is uploaded.
- **Expo:** the same project and account as iOS (`eas login`, owner `karlhub`). The EAS environments (`production`, `preview`, `development`) are shared with iOS.
- **On the Mac, for local builds:** JDK 17, the Android SDK in `~/Library/Android/sdk`, the NDK required by React Native (27.1.12297006 for RN 0.88), and in `~/.zshrc`:
  ```bash
  export ANDROID_HOME="$HOME/Library/Android/sdk"
  export JAVA_HOME="$(/usr/libexec/java_home -v 17)"
  export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
  ```

The Android apps match the iOS variants, so the three coexist on one phone:

| App | Variant | Built by | Env file / EAS environment | Package | Signed with |
|---|---|---|---|---|---|
| Finnit | `production` | EAS (`testflight` / `production` profiles) | `.env.production` / `production` | `com.karlhub.finnitapp` | EAS upload key, re-signed by Google Play |
| Finnit Beta | `beta` | `pnpm app:install --os android --release` | `.env.preview` / `preview` | `com.karlhub.finnitapp.beta` | `android/app/debug.keystore` |
| Finnit Dev | `development` | `pnpm app:install --os android --debug` + `pnpm start` | `.env.development` / `development` | `com.karlhub.finnitapp.dev` | `android/app/debug.keystore` |

What doesn't exist on Android: the widget (`expo-widgets` is iOS only here), App Groups, and Sign in with Apple. The button hides itself on Android.

## 2. Firebase and FCM (push notifications)

On Android, Expo's push service delivers through FCM. Two pieces are needed: the app must be built with `google-services.json`, and EAS needs the FCM V1 key to send.

1. **Firebase project.** In [console.firebase.google.com](https://console.firebase.google.com), add Firebase to the **existing Google Cloud project**, the one holding the Google Sign-In clients. One project keeps the OAuth clients and FCM together.
2. **Android apps.** Project settings → Your apps → Add app → Android, three times: `com.karlhub.finnitapp`, `com.karlhub.finnitapp.beta`, `com.karlhub.finnitapp.dev`. The SHA-1 here is optional (FCM doesn't need it). Download `google-services.json` after adding the last one: it lists all three apps.
3. **The file in the build.** `google-services.json` holds no secrets, but keep it out of git anyway:
   ```bash
   # local builds (Beta, Dev and pnpm app:store): next to app.json, git-ignored
   cp ~/Downloads/google-services.json apps/finnit-app/google-services.json
   # EAS builds: one file variable per environment
   eas env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json \
     --environment production --environment preview --environment development --visibility secret
   ```
   `app.config.ts` reads it as `android.googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? './google-services.json'` (pending, _(Claude)_). Adding it changes the native code, so Android needs a new build, and a local build needs `pnpm prebuild` again.
4. **FCM V1 key in EAS.** Firebase → Project settings → Service accounts → **Generate new private key**: you get a JSON file. Don't commit it.
   ```bash
   eas credentials -p android     # profile production → Google Service Account
                                  # → Manage your Google Service Account Key for Push Notifications (FCM V1)
                                  # → Upload a new key
   ```
   Repeat with the `beta` and `development` profiles (`APP_VARIANT=beta eas credentials -p android`, and the same for `development`). Each package needs the key assigned. You can reuse the same JSON.
5. **On the phone.** Android 13 and later ask for the notification permission (`POST_NOTIFICATIONS`). The app already asks after the tour (`PushPrompt`), and `expo-notifications` declares the permission. The notification icon is `assets/images/brand/finnit-notification-icon.png` (white on transparent) and its color `#6c72cb` (`app.json`).

The API needs nothing new: it sends to Expo's push service, which routes Android tokens through FCM using the key in EAS.

## 3. One-time setup

**Service account for uploads (`eas submit`).**

1. Google Cloud console, same project → IAM and admin → Service accounts → Create, e.g. `play-uploads`. It needs no Cloud role. Keys → Add key → JSON.
2. Enable the **Google Play Android Developer API** in that project.
3. Play Console → **Users and permissions** → Invite new users → the service account's email. App permissions: Finnit only, with "Release to testing tracks" (and later "Release to production"), plus "View app information".
4. Give the key to EAS: `eas credentials -p android` → profile production → Google Service Account → **Manage your Google Service Account Key for Play Store Submissions** → upload it. Alternatively, put `serviceAccountKeyPath` in `eas.json` with the file outside git.

**`eas.json`** (pending, _(Claude)_). Android reuses the iOS profiles: `testflight` is the testers' build (channel `testflight`) and `production` the store's. The profile names stay as they are, because the workflows and the OTA channels already use them. Only `submit` gets an Android block:

```jsonc
"submit": {
  "testflight": {
    "ios": { /* as today */ },
    "android": { "track": "internal", "releaseStatus": "draft" }
  },
  "production": {
    "ios": { /* as today */ },
    "android": { "track": "production", "releaseStatus": "draft" }
  }
}
```

- `releaseStatus: draft` is required while the app has never been published: Google refuses any other status on a draft app. Once the first release is rolled out by hand, change it to `completed` for internal testing.
- Keep `production` on `draft`, so a release is always sent to review by hand.
- For closed testing use `track: "alpha"` (or the closed track's name), or promote the internal release in Play Console.

**The version code.** With `cli.appVersionSource: "remote"` and `autoIncrement`, EAS keeps Android's `versionCode` remotely and bumps it on every store build, just like iOS's build number. The visible version is the same `expo.version` in `app.json`, bumped by the same workflow ([ios-release.md](./ios-release.md) → Versioning).

## 4. Build and upload

**The first time (by hand).** The first release has to be created in Play Console:

```bash
eas build -p android --profile testflight            # in EAS's cloud; or the local build below
```

1. The first time, EAS asks to generate the **upload keystore**: answer Yes. EAS stores it; back it up with `eas credentials -p android` → Download.
2. Download the `.aab` from the build's page on expo.dev.
3. Play Console → Test and release → Testing → **Internal testing** → Create new release.
4. Accept **Play App Signing**: Google keeps the key users' installs are signed with, and the EAS key becomes only the upload key.
5. Upload the `.aab`, write the release notes, and Save → Review → Start rollout.

**Later builds** go up by themselves:

```bash
eas build -p android --profile testflight --auto-submit      # internal testing
eas build -p android --profile production --auto-submit      # production track (as a draft)
eas submit -p android --profile testflight --latest          # upload a build that's already made
```

**Local build** (no build credits). It needs the prerequisites from "1. Prerequisites" and `eas login`. EAS downloads the upload keystore and the production environment's variables:

```bash
cd apps/finnit-app
APP_VARIANT=production EXPO_NO_DOTENV=1 \
  EAS_LOCAL_BUILD_WORKINGDIR="$HOME/Library/Caches/finnit-eas-build" \
  eas build -p android --profile testflight --local --output dist/finnit-testflight.aab
eas submit -p android --profile testflight --path dist/finnit-testflight.aab
```

- The working folder outside `/var` avoids the symlink problem `pnpm app:store` solves on iOS.
- Once `pnpm app:store --os android` exists (pending, _(Claude)_), it does the same with the same questions as iOS.
- As on iOS, EAS doesn't list a local build, so the workflows won't find it by fingerprint.

An `.aab` can't be installed directly on a phone. To try the store variant on a device before uploading, build an APK with an internal profile, or install from internal testing.

## 5. Signing and Google Sign-In

Google Sign-In on Android checks the package plus the SHA-1 of the certificate that signed the installed app, against an **Android** OAuth client in the same Google Cloud project as the web client. The app never sends that client's id: the `.env` files and `lib/google-signin.ts` stay as they are. There are three keys:

| Key | Signs | Where to read the fingerprint |
|---|---|---|
| Debug keystore (`android/app/debug.keystore`) | Finnit Dev and Finnit Beta (local) | `keytool -list -v -keystore android/app/debug.keystore -storepass android` |
| Upload key (EAS) | The `.aab` before Google re-signs it; also internal-distribution APKs of the production variant | `eas credentials -p android` → profile production → Keystore |
| App signing key (Google) | What testers and users install from Play | Play Console → Test and release → App integrity → App signing |

- **OAuth clients.** For `com.karlhub.finnitapp`, create one Android OAuth client with the **app signing** SHA-1 (what testers install), and another with the **upload key** SHA-1 if you install production-variant APKs outside Play. One client per fingerprint.
- **Symptom.** A missing client shows as `DEVELOPER_ERROR` (code 10) in `adb logcat`, and the app says Google sign-in failed.
- **App links.** The SHA-256 of the same keys go in the web's `ANDROID_APP_LINKS` (`assetlinks.json`), so reset links open the app.

## 6. Internal testing

Internal testing is the TestFlight-internal equivalent: up to 100 testers, available minutes after the upload, no review by Google.

1. Play Console → Internal testing → Testers → create an email list with the testers' Google accounts.
2. Copy the **opt-in link** and send it. Each tester opens it on the phone, accepts, and installs "Finnit" from Play (it may show as "(Prueba interna)").
3. Each tester needs a Finnit account created in `/admin` with an email they can sign in with. Google Sign-In works if their Google email is that one.
4. New releases reach them as Play updates. OTA updates on the `testflight` channel reach them without a new release ("8. OTA updates").

## 7. Closed testing and production access

- **The rule.** A personal developer account created after November 13, 2023 must run a **closed test with at least 12 testers opted in for at least 14 days in a row** before applying for production access (Dashboard → Apply for production). Google also asks how the test went.
- **Practical route.** Promote the internal release to closed testing (Testing → Closed testing → create a track, add a list of 12+ Google accounts, promote the release). Keep the testers opted in, and keep shipping updates during the 14 days.
- **Review.** The first closed release goes through Google's review (from hours to a few days). It requires everything in "App content" below.
- **No unlisted option.** Play has nothing like Apple's unlisted distribution: a production app shows in search. While access to Finnit is by invitation, the testing tracks can serve as the distribution channel (closed testing allows up to 200 email lists, or Google Groups).

**App content (Policy → App content), required before closed testing:**

- **Privacy policy:** `https://finnit.app/privacy`.
- **App access:** "All or some functionality is restricted". Give a demo account (email + password, no 2FA, sample data) created in production's `/admin`, and instructions.
- **Ads:** none.
- **Content rating:** the IARC questionnaire (category: utility/productivity; financial data, no user-to-user content).
- **Target audience:** 18+.
- **Data safety.** It must match what the app does, the same as Apple's privacy labels:
  - name and email (account);
  - financial info (user's transactions and balances);
  - photos (receipts and attachments);
  - user IDs;
  - encrypted in transit; not shared; not sold.
  - **Account deletion:** the in-app path ("Ajustes → Cuenta → Eliminar mi cuenta") and the web URL `https://finnit.app/privacy#delete`, which Play requires.
- **Financial features:** declare what applies (personal finance management / budgeting; no loans offered, no payments processed).
- **Government apps, news, health:** no.

**Main store listing:**

- short description (80 characters) and full description, in Spanish;
- icon 512×512;
- feature graphic 1024×500;
- at least 2 phone screenshots;
- category Finance;
- contact email and website `https://finnit.app`;
- support at `https://finnit.app/support`.

## 8. OTA updates

Updates work the same way as on iOS ([ios-release.md](./ios-release.md) → Over-the-air updates). Each Android store build carries its profile's channel (`testflight` or `production`), and an update reaches only builds with the same Android fingerprint. Android's fingerprint is computed apart from iOS's: the same commit can need a new Android build and not an iOS one, or the other way around.

Today `pnpm update:testflight`, `update:production`, `update:promote` and the workflows publish with `--platform ios` only. Until they include Android (pending, _(Claude)_), publish by hand:

```bash
APP_VARIANT=production eas update --channel testflight --environment production --platform android --message "…"
```

## 9. GitHub Actions

The flow will match iOS (pending, _(Claude)_; [ios-release.md](./ios-release.md) → Release pipeline). The plan:

- **`ios-testers.yml` becomes per platform**, a matrix over `ios` and `android` (or a twin `android-testers.yml`).
  - It waits for the production API.
  - `find-build.sh` takes the platform (`eas fingerprint:generate -p android`, `eas build:list -p android`).
  - With no `testflight` build for that fingerprint, it runs `eas build -p android --profile testflight --auto-submit --no-wait`. Otherwise it runs `eas update --channel testflight --platform android`.
- **`release-app.yml`** releases both platforms. Each one either builds `production` and submits it as a draft (send it to review in Play Console), or promotes the `testflight` update with `promote-update.sh` per platform. The version bump runs once, after the first new binary.
- **No new GitHub secret.** `EXPO_TOKEN` is enough: the upload key, the Play service account and FCM live in EAS.

Only the build itself runs on EAS (build credits); the rest runs on the GitHub runner, as on iOS.

## 10. When a build fails

- **Logs.** Same as iOS ([ios-release.md](./ios-release.md) → When a build fails), with `--platform android`. Gradle's errors are in the "Run gradlew" phase.
- **`SDK location not found`** (local): `ANDROID_HOME` isn't set in that shell.
- **`Unsupported class file major version`:** a JDK other than 17. Check `java -version` and `JAVA_HOME`.
- **`NDK not configured` / wrong version:** install the version React Native asks for (Android Studio → SDK Manager → SDK Tools → NDK, "Show package details").
- **`File google-services.json is missing`:** the `GOOGLE_SERVICES_JSON` variable isn't in that EAS environment, or the local copy isn't next to `app.json`.
- **Google sign-in fails only on the Play-installed app:** the app signing key's SHA-1 isn't in an Android OAuth client ("5. Signing and Google Sign-In").
- **`eas submit`: "Only releases with status draft may be created on draft app":** keep `releaseStatus: "draft"` until the first release was rolled out by hand.
- **`eas submit`: "The caller does not have permission":** the service account isn't invited in Play Console, or lacks release permission on Finnit. New invitations can take a while to apply.
