# Plan: iOS balance widget

**Created:** November 17, 2026
**Status:** plan (no code)
**Scope:** mobile app (`apps/finnit-app`), iOS only. Android comes later.

## Goal

See the available balance without opening Finnit:

- **Home screen:** small (`systemSmall`) and medium (`systemMedium`) widget.
- **Lock screen:** `accessoryRectangular` and `accessoryInline`.

Tapping the widget opens the app on Inicio.

### Out of scope (for now)

- Android (`enableAndroid`).
- Live Activities.
- Configurable widgets (pick an account).
- Buttons inside the widget.

## Technical decision

Use **`expo-widgets`** (Expo's official package, stable since SDK 56, with a version for SDK 58), together with `@expo/ui`:

- The widget is written as a component with the `'widget'` directive and components from `@expo/ui/swift-ui`.
- The config plugin generates the widget target, the App Group and the SwiftUI code at `prebuild` (CNG). `ios/` stays out of git.
- The widget **makes no network calls**. The app sends it a "snapshot" with the texts already formatted (`updateSnapshot`). That way the tokens stay in SecureStore and the widget needs no session.

Discarded:

- `@bacons/apple-targets`: forces maintaining Swift by hand.
- Our own config plugin: more maintenance with no clear advantage for a read-only widget.

## What it shows

| Family | Content |
|---|---|
| `systemSmall` | "Disponible", main amount, update time |
| `systemMedium` | The above, plus card debt (if any) and the next payment (phase 2) |
| `accessoryRectangular` | "Disponible" + amount (hidden while the phone is locked, see Privacy) |
| `accessoryInline` | "Finnit · $12,450" (or "Finnit · ••••") |

Rules, the same as Inicio's:

- **Balance:** the one from `summarizeBalances` (`packages/core/src/finance/accounts.ts`). Only non-archived accounts with `includeInTotal`.
- **Currency:** the main one. With other currencies, the medium widget shows "+N monedas" and doesn't add them up.
- **Special states:**
  - No session: "Inicia sesión en Finnit".
  - No accounts: "Agrega una cuenta".
  - Old data: the update time is shown. It doesn't try to be "real time".

## Privacy (a requirement, not an extra)

1. **Hide amounts.** If the user turned on "Ocultar montos" on the device (`useAmountsVisibility`), the snapshot is masked. It reuses `maskDashboardView` from `@finnit/core/dashboard/view`.
2. **Lock screen.** While the phone is locked, the amount is hidden (content marked as private). The spike must confirm that `@expo/ui` exposes `privacySensitive` or `redacted`. If not, the `accessory*` families show only "Finnit" and an icon until it's solved.
3. **"Mostrar saldo en widgets" setting.** On by default on the home screen and off on the lock screen. Stored on the device with `lib/session/storage.ts`, like `hideAmounts`.
4. **Signing out or switching users.** The snapshot changes to "Inicia sesión", so another person's balance isn't left on screen. Hooked into `endSession` in `contexts/AuthContext.tsx`.

## Code design

```
packages/core/src/widgets/
  balance.ts          ← pure builder: DashboardView | state → widget props (strings)
  balance.test.ts
packages/core/messages/{es,en}.json
  widgets.balance.*   ← "Disponible", "Actualizado {time}", "Inicia sesión en Finnit", …

apps/finnit-app/widgets/
  balance-widget.tsx  ← createWidget('BalanceWidget', …) with @expo/ui/swift-ui
apps/finnit-app/lib/widgets/
  sync.ts             ← syncBalanceWidget(props) → BalanceWidget.updateSnapshot(...)
  use-widget-sync.ts  ← hook mounted in (app)/_layout
```

### Builder in `@finnit/core` (pure, with tests)

```ts
type BalanceWidgetProps =
  | { state: 'signedOut' | 'empty'; title: string; updatedAt: string }
  | {
      state: 'ready';
      title: string;          // "Disponible"
      available: string;      // "$12,450.00" o "••••"
      creditDebt: string | null;
      otherCurrencies: number;
      nextPayment: string | null; // fase 2
      updatedAt: string;      // "Actualizado 14:32"
      masked: boolean;
    };

buildBalanceWidgetProps(view: DashboardView | null, opts: { hidden: boolean; now: Date }, l: Localizer)
```

- It takes the `DashboardView` Inicio already builds. No balance rules are duplicated.
- Times are formatted in America/Mexico_City, like the rest of core.
- Translated texts come from the `Localizer`: the widget has no `use-intl`.

### When the snapshot updates

`useWidgetSync()` is mounted in `app/(app)/_layout.tsx` (the session guard) and updates in these cases:

- **When Inicio loads or refreshes.** `DashboardScreen` already has `fullView`, so `syncBalanceWidget` is called with that view.
- **When a movement** (`useOnTransactionsChanged`) **or an account changes.** It runs a light query, `WIDGET_BALANCE_QUERY` in `@finnit/core/widgets/request.ts` with only the accounts, and calls the builder again. The whole `DASHBOARD_QUERY` isn't loaded.
- **When the app goes to the background** (`AppState` → `background`): a last update with what's in memory.
- **When "Ocultar montos"** or the widget setting changes.
- **On sign-out:** `signedOut` state.

After `updateSnapshot`, `reload()` is called only when needed. `updateSnapshot` already shows the change, and iOS limits reloads.

### Widget component

- Root with `containerBackground`. It's required since iOS 17; without it, iOS shows a warning instead of the widget.
- It reads the size from the family (`widgetFamily`) and picks the layout from the table above.
- **Colors:** the `finnit` palette's (light and dark) written directly in the component, because the widget can't import constants. They're taken from `packages/ui-native/src/theme/tokens.generated.ts` and noted in a comment to keep them in sync by hand. For now the widget doesn't follow the palette the user picked.
- **Font:** the system's (SF), unless the spike shows Ubuntu can be bundled in the extension without extra work.
- **Tap:** `finnitapp://dashboard` (with `widgetURL` or equivalent). If unavailable, tapping it opens the app on its last screen, which is the default behavior.

## Phases

### Phase 0: spike (½–1 day)

- [ ] Install `expo-widgets` and `@expo/ui` (SDK 58 versions) and check they work with RN 0.88, React 19.3 and `reactCompiler: true`. The `'widget'` directive may not get along with the compiler; see whether `widgets/` must be excluded.
- [ ] A "Hello" widget in `systemSmall`, built with `npx expo prebuild --clean` (with `LANG=en_US.UTF-8` for `pod install`) on a simulator and on a device.
- [ ] Confirm what `@expo/ui` exposes:
  - `containerBackground`;
  - marking content as private or `redacted`;
  - deep link on tap;
  - different colors in light and dark;
  - reading `widgetFamily`;
  - custom fonts.
- [ ] Confirm signing of the App Group `group.com.karlhub.finnitapp` and of the target `com.karlhub.finnitapp.ExpoWidgetsTarget` with team `DBLC2KXWY6`. It may require registering the App Group in Apple Developer and regenerating profiles.
- [ ] See whether the widget's `displayName` and `description` can be translated (`locales/{es,en}.json`) or stay in Spanish.

**Output:** a list of what can and can't be done. With it, the Privacy and Widget component sections of this plan get adjusted.

### Phase 1: balance widget (2–3 days)

- [ ] `@finnit/core/widgets/balance.ts` + tests: signedOut, empty, ready, masked, another currency, credit without credit.
- [ ] `widgets.balance.*` messages in `es.json` and `en.json`; the test that both files match must pass.
- [ ] `WIDGET_BALANCE_QUERY` in core (only the accounts, with the `ACCOUNT_FIELDS` fields `summarizeBalances` needs).
- [ ] `widgets/balance-widget.tsx` with the 4 families.
- [ ] `lib/widgets/sync.ts` + `use-widget-sync.ts`; hooked into Inicio, movement changes, background and sign-out.
- [ ] "Mostrar saldo en widgets" setting (home and lock) in `screens/settings.tsx`.
- [ ] Plugin in `app.json`:
  ```json
  ["expo-widgets", {
    "widgets": [{
      "name": "BalanceWidget",
      "displayName": "Saldo",
      "description": "Tu saldo disponible en Finnit",
      "ios": { "supportedFamilies": ["systemSmall", "systemMedium", "accessoryRectangular", "accessoryInline"] }
    }]
  }]
  ```

### Phase 2: next payment in the medium widget (1 day)

- [ ] Add to `WIDGET_BALANCE_QUERY` what Inicio's `upcoming` needs, or reuse `view.upcoming[0]` when it comes from Inicio.
- [ ] "Tarjeta BBVA · vence en 3 días". With `updateTimeline` the change from "en 3 días" to "mañana" can be scheduled without opening the app.

### Phase 3 (optional): background refresh

- [ ] `expo-background-task`: query the accounts and update the snapshot when iOS allows.
- [ ] **Risk:** it needs to read and renew the token from SecureStore in the background, with the keychain at `AFTER_FIRST_UNLOCK` accessibility. Review it before committing to this phase.

## Tests

**Automated:**

- `pnpm --filter @finnit/core test`: builder and messages.
- `pnpm check-types` and the app's lint.

**Manual** (simulator and a real iPhone with iOS 17 or later):

1. Sign in, open Inicio, add the small widget: it shows the same "Disponible" as Inicio.
2. Record an expense from "+": the widget changes without going back to Inicio.
3. Turn on "Ocultar montos": the widget changes to `••••`. Turn it off with the PIN: the amount comes back.
4. Add `accessoryRectangular` to the lock screen and lock the phone: the amount isn't visible (or only with the setting on and the phone unlocked).
5. Sign out: the widget says "Inicia sesión en Finnit".
6. Account with `includeInTotal = false`: not added in the widget, same as Inicio.
7. User with an account in USD: the medium widget shows "+1 moneda".
8. System light and dark mode: the widget reads well in both.
9. Tap the widget: it opens Inicio.

## Risks

- **Compatibility** of `expo-widgets` with React Compiler, RN 0.88 or NativeWind in the build. Validated in phase 0.
- **Signing:** the App Group and the new target need profiles. With local builds, they must be configured in Xcode or Apple Developer.
- **Old data:** without phase 3, the widget shows what was there the last time the app was opened. The visible update time mitigates it.
- **Privacy:** a balance on the lock screen is sensitive. That's why it's off by default there.
- **Duplicated colors:** the widget's may drift from the tokens. Note in `CLAUDE.md` that they're updated together with `pnpm --filter @finnit/ui-native tokens`.

## No migrations or API changes

Only the existing `accounts` query is read.

**Rollback:**

1. Remove the plugin from `app.json` and the dependencies.
2. `npx expo prebuild --clean` and rebuild.

Widgets the user already added disappear with the update.

## When done

- [ ] `docs/product/features.md`: the widget under "Mobile app".
- [ ] `CLAUDE.md`, mobile section: where the widget, the builder and the sync live, and the color rule.
- [ ] `docs/product/prd.md`, *Scope implemented*.
