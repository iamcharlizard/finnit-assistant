# Mobile app sitemap and pre-tester review

Every screen, sheet and overlay of the mobile app (`apps/finnit-app`), as the code builds them today (mapped on 2026-12-08 from branch `feat/account-sign-in-methods`). The purpose is to go screen by screen and decide whether each one is ready for testers, or what is missing or should go.

UI labels are quoted as the app shows them in Spanish. Routes are Expo Router paths; files are relative to `apps/finnit-app/`.

## How to use it

1. Open the screen on the phone.
2. Compare it with its block below: **Contents** (what it shows, in order), **Actions** (what each button does) and **States** (loading, empty, error, offline, hidden amounts).
3. Mark it in its block:
   - `[x] Ready`, or
   - write what's missing in **Missing** and what should go in **Extra**.
4. Tick it in the checklist below too, so the overall progress shows at a glance.

**Notes** in each block are things found in the code that look unfinished or inconsistent. Check them on the phone; they are leads, not verdicts.

This file is a review aid. `docs/product/screens.md` stays the board of what's built and pending (its "Reviewed" column is yours), and `docs/product/features.md` stays the feature inventory.

## Found while mapping, and what was done (2026-12-08)

The first mapping found these gaps; all of them were worked on the same day, on branch `feat/account-sign-in-methods`. They are **built but not yet tried on a phone**. The screen blocks below were written before the fixes: where a block and this list disagree, this list wins, and the screen still needs your review. The screens most affected are Configuración (now one screen per module), Conectar banco, Estados de cuenta, Categorías and Nombres automáticos.

**Was broken**
- **Login → "¿Olvidaste tu contraseña?":** it opens a screen that asks for the email. Resend sends the link, which opens the app's "Elige una contraseña nueva" when the app is installed (universal links), or the web's `/reset-password` otherwise. *Needs Resend configured, a prebuild and a new native build.*
- **Unknown routes:** "Oops!" is translated, with "Ir al inicio".
- **Nueva deuda:** if its data fails to load, it shows the error with "Reintentar".
- **Presupuestos:** if the summary fails, it shows the error with "Reintentar".
- **Conectar banco:** rebuilt with the app's components, palettes and translated copy, and the legacy theme code is removed. Banks that need Syncfy's widget still say to connect them from the web (no WebView, by choice).

**Was promised but missing**
- **Categorías:** create, edit and delete your own (moving their movements to another category), and add subcategories.
- **Nombres automáticos:** create and edit them, with a live preview, "Sugerir con IA" (online only) and PIN protection.
- **Deudas:** "Eliminar deuda" in the detail's "⋮", for every type of debt.
- **Estados de cuenta:**
  - In a statement: confirmar, eliminar, volver a leer, descargar el PDF, ignorar o restaurar líneas, ligar o desligar movimientos, categoría por línea.
  - In the list: paginación y "Ir a Cuentas".
- **Cuentas y tarjetas:** totals at the top ("Todas las cuentas", "Disponible", "Deuda en tarjetas") and "Actualizar saldo" in an account's detail.
- **Tour:** steps 5 and 7 now describe what's really in «Más» and in the profile, and say "Configuración".

**Was inconsistent**
- **"Ocultar montos":** it now masks every displayed figure in the app, including movements, accounts, statements, payments, debts, budgets, goals, the simulator and analysis. Charts that would reveal amounts are left out while it's on. Inputs stay visible. Cuentas y tarjetas has its own eye.
- **Movimientos:** the tab and the screen title both say "Movimientos".
- **Inicio:** upcoming payments open from "Lista" too.
- **PIN de privacidad:** the copy says "en este teléfono". "Olvidé mi PIN" is in the PIN sheet and in Configuración → Seguridad. The emailed link opens the app.
- **Configuración:** the main screen shows the profile, the modules and "Cerrar sesión". Each module (Bancos, Movimientos, Notificaciones, Seguridad, Cuenta, Apariencia, Ayuda) is its own screen. "Tema" is also in Apariencia, and "Fuente" is gone.
- **Bank connection while an admin has bank sync off:** "Bancos" and every "Conectar banco" entry are hidden, and adding an account goes straight to the manual form.

**Added later (2026-12-09, branch `feat/onboarding-guides`)**
- **Inicio:** "Configura tu cuenta" checklist at the top; each step opens a guide (`/guide/[key]`).
- **Configuración → Ayuda:** "Guías" (every guide) and "Mostrar «Configura tu cuenta» en Inicio".
- **Welcome slides:** once per user (the server remembers them across phones); with bank sync not on, slide 2 is "Registra tus movimientos".
- **Configuración → Bancos with bank sync off:** opened anyway (from a link), it shows "La conexión con bancos no está disponible" with "Ir a Cuentas".
- **Cards' purchases in installments:** "Compras a meses en curso" when adding a credit card, "¿Lo que falta ya está en el saldo de la tarjeta?" in Nueva deuda, and "¿Ya está en el saldo?" in the card's Pagos a meses tab.

**Still open**
- **Inicio:**
  - The stat tiles' hints aren't shown (ui-native's `StatTile` has no hint).
  - There's no eye when the user has no accounts.
- **Nombres automáticos:** the learned rules aren't shown.
- **"Ajustes" in copy shared with the web:** `login.errors.apple_not_linked`, `bankConnect.consent.disconnect` and `advisor.help.bankSync`. The app calls the screen "Configuración".
- **Simulador:** its income field starts with the real income even with amounts hidden.
- **Hidden on mobile on purpose** (`lib/nav/hidden.ts`): Presupuestos, Metas and Simulador. Their routes still open from a link or a notification. Decide whether they stay hidden for testers.

## Review checklist

**1. Shell and navigation**

- [ ] Root layout (no UI of its own) — `app/_layout.tsx`
- [ ] Index redirect (no UI) — `/`
- [ ] Session guard (no UI) — `app/(app)/_layout.tsx`
- [ ] Bottom bar (tabs) — `app/(app)/(tabs)/_layout.tsx`
- [ ] Más secciones — `/more`
- [ ] Screen header (shared) — every `Screen`
- [ ] Perfil (sheet) — `/profile`
- [ ] PIN de privacidad — `/privacy-unlock`
- [ ] Notificaciones — `/notifications`
- [ ] Actualización lista (banner) — overlay
- [ ] Splash — overlay
- [ ] Oops! — `+not-found`
- [ ] Theme preview (dev only) — `/dev/theme-preview`
- [ ] Bienvenido de nuevo — `/login`
- [ ] Te damos la bienvenida a Finnit (welcome slides) — `/onboarding`
- [ ] Recorrido (tour) — over the tabs
- [ ] Guía (Configura tu cuenta) — `/guide/[key]`
- [ ] Push permission prompt (system dialog)

**2. Inicio**

- [ ] Inicio — `/dashboard`

**3. Movimientos, Cuentas and imports**

- [ ] Historial — `/(tabs)/history`
- [ ] Filtros (filter sheet) — sheet over `/(tabs)/history`
- [ ] Por clasificar (review mode) — `/(tabs)/history?review=1`
- [ ] Detalle del movimiento — `/transaction/[id]`
- [ ] Editar movimiento — sheet over `/transaction/[id]`
- [ ] Nuevo movimiento — `/new-entry`
- [ ] Nuevo movimiento (kind picker) — `/new-entry` (step `kind`)
- [ ] Nuevo gasto / Nuevo ingreso — `/new-entry` (step `entry`)
- [ ] Nueva transferencia / Pago de tarjeta — `/new-entry` (step `transfer`)
- [ ] Capturar ticket (receipt) — `/new-entry?action=receipt` (step `receipt`)
- [ ] ¿Ya está registrado? — `/new-entry` (step `duplicates`)
- [ ] ¿Es el pago de {name}? — `/new-entry` (step `matchAsk`)
- [ ] Importar captura — `/screenshot-import`
- [ ] Revisa los movimientos — `/screenshot/[id]`
- [ ] Estados de cuenta — `/(tabs)/statements`
- [ ] {Account name} (statement review) — `/statements/[id]`
- [ ] Cuentas y tarjetas — `/(tabs)/accounts`
- [ ] Agregar cuenta — sheet over `/(tabs)/accounts`
- [ ] {Account name} (account detail) — `/accounts/[accountId]`
- [ ] Editar cuenta — sheet over `/accounts/[accountId]`
- [ ] Periodo {range} (card period) — `/card-period/[accountId]/[statementDate]`
- [ ] Conectar banco — `/connect-bank`

**4. Pagos, Planeación and Análisis**

- [ ] Pagos (tab «Pagos») — `/payments`
- [ ] ¿Cómo pagaste {name}? (sheet "Marcar pagado")
- [ ] Ligar un gasto existente (sheet)
- [ ] Pagar a {nombre} (sheet)
- [ ] Reabrir pago (sheet)
- [ ] Recurrentes (tab) — `/payments?tab=recurring`
- [ ] Nuevo / Editar pago recurrente (sheet)
- [ ] Sugeridos (tab) — `/payments?tab=suggestions`
- [ ] Resumen (tab) — `/payments?tab=summary`
- [ ] {Payment name} (recurring detail) — `/payments/[expenseId]`
- [ ] Presupuestos — `/planning/budgets` (hidden on mobile)
- [ ] Presupuesto de {mes} (sheet)
- [ ] Deudas — `/planning/debts`
- [ ] {Debt name} (debt detail) — `/planning/debts/[id]`
- [ ] Debt detail sheets
- [ ] Nueva deuda — `/new-debt`
- [ ] Metas de ahorro — `/planning/goals` (hidden on mobile)
- [ ] Nueva / Editar meta (sheet)
- [ ] {Goal name} (detail) — `/planning/goals/[goalId]`
- [ ] Simulador ¿Y si…? — `/planning/simulator` (hidden on mobile)
- [ ] Análisis — `/analytics`
- [ ] ¿Qué podrías recortar? (questionnaire sheet)

**5. Configuración**

- [ ] Configuración — `/settings`
- [ ] Nombres automáticos — `/settings/aliases`
- [ ] Categorías — `/settings/categories`

**6. Asesor**

- [ ] Asesor (conversations) — `/advisor`
- [ ] Chat — `/advisor/[id]` (`new` for a new one)
- [ ] Block full screen — `/advisor-block?key=`

---

## 1. Shell and navigation

### App shell

#### Root layout (no UI of its own) — `app/_layout.tsx`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `app/_layout.tsx`
- **Reached from:** Every launch
- **Purpose:** Loads the fonts, i18n, auth, appearance, theme and money format, and holds the root Stack.
- **Contents:**
  - Stack: `index`, `login`, `(app)`, `dev/theme-preview`, `+not-found`
  - Drawn over everything: the animated splash while loading, the update banner and the toaster
- **States:** Nothing renders until the fonts load (the splash covers it). Registers the widget refresh and offline sync in the background.

#### Index redirect (no UI) — `/`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `app/index.tsx`
- **Purpose:** Signed in → `/dashboard`, otherwise → `/login`.

#### Session guard (no UI) — `app/(app)/_layout.tsx`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `app/(app)/_layout.tsx`
- **Purpose:** Guards the session, mounts the providers (feature flags, "Ocultar montos", display preferences) and decides how each route is presented.
- **Contents:**
  - Pushed screens: account detail, card period, debt detail, goal detail, payment detail, statement, `settings/categories`, `settings/aliases`, `notifications`, `connect-bank`, `advisor`, `advisor/[id]`
  - Full-height form sheets: `new-entry`, `screenshot-import`, `screenshot/[id]`, `new-debt`
  - Form sheet at 80 % height: `guide/[key]`
  - Content-height sheets: `transaction/[id]`, `profile`, `privacy-unlock`, `more`
  - Full-screen modals: `advisor-block`, `onboarding`
- **Actions:**
  - Opens `/onboarding` after the user's first sign-in (seen on this device or, per the server's `onboardingProgress.welcomeSeenAt`, on any other; it waits up to 1.5 s for the server's answer).
  - Loads the onboarding progress and sends the marks made offline (`useOnboardingProgressSync`).
  - Registers push. Tapping a push opens its screen, or `/notifications` when it has no link.
  - Syncs the widget.

#### Bottom bar (tabs) — `app/(app)/(tabs)/_layout.tsx`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `app/(app)/(tabs)/_layout.tsx` (bar: `packages/ui-native/src/components/navigation/bottom-nav-bar.tsx`)
- **Purpose:** The floating bar, the tour and the push prompt.
- **Contents:** Left to right:
  - "Inicio" → `/dashboard`
  - "Movimientos" → `/history`
  - Round "+" ("Agregar movimiento")
  - "Cuentas" → `/accounts`
  - "Más" → the `/more` sheet
  - A highlight slides under the active tab; "Más" is marked active on any of its screens.
- **Actions:** "+" fans out shortcuts that open `/new-entry?action=…`:
  - "Gasto"
  - "Ingreso"
  - "Transferencia"
  - "Pago a tarjeta" (only with a credit card that isn't archived)
  - "Escanear ticket"
  - "Importar captura" (switches to `/screenshot-import`)
- **Notes:** Finishing the tour navigates to `/dashboard`.

#### Más secciones — `/more`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `app/(app)/more.tsx` (entries: `lib/nav/use-nav.ts`, `lib/nav/hidden.ts`, `packages/core/src/nav/sections.ts`)
- **Reached from:** "Más" in the bottom bar
- **Contents:** In order, then a divider and "Configuración" → `/settings`:
  1. "Pagos"
  2. "Estados de cuenta"
  3. "Deudas"
  4. "Asesor" (only with the `advisor` flag)
  5. "Análisis"
- **Actions:** Tapping an entry closes the sheet and navigates.
- **Notes:**
  - Presupuestos, Metas and Simulador are hidden on mobile (`HIDDEN_ON_MOBILE`). Their routes still work from a link or a notification.
  - `nav.moreDescription` is unused.

#### Screen header (shared) — every `Screen`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/shell/page-header.tsx`, `components/shell/screen.tsx`
- **Contents:**
  - Optional back arrow
  - Title
  - Optional "?" help, which opens the screen's help text
  - Screen tools (e.g. "+")
  - Avatar, with a small sync-status circle at its bottom right (green check up to date, grey arrow uploading, grey crossed cloud offline, red alert when something needs the user)
  - Only on Inicio: the bell with unread count, at the start of the bar (Inicio has no title)
- **Actions:**
  - Bell (Inicio) → the `/notifications` sheet
  - Avatar → `/profile`, whose sync cloud (next to the name and email) opens the "Sincronización" sheet:
    - Connection and last sync
    - First-download progress
    - "Cambios en conflicto" ("Resolver")
    - "No se pudieron guardar" ("Descartar", "Editar")
    - "Archivos (N)" ("Revisar", "Reintentar", "Descartar")
    - Pending count, and "Sincronizar ahora"
- **States:**
  - Sync cloud: hidden when online with nothing pending; crossed out offline; red with conflicts or failures; spinner while syncing; a badge with the pending count.
  - Screen frame: loading spinner; error "No pudimos cargar tus datos" with "Reintentar"; pull to refresh.
- **Notes:** `components/shell/screen-placeholder.tsx` ("Próximamente") is unused.

#### Perfil (sheet) — `/profile`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `app/(app)/profile.tsx`
- **Reached from:** The header avatar
- **Contents:**
  - Avatar, name and email, and on the right the sync cloud (`components/offline/sync-status-button.tsx`: the status icon and the pending count; opens the "Sincronización" sheet)
  - "Modo de color": "Claro" / "Oscuro" / "Como el sistema"
  - "Tema": "Finnit", "Glass", "Suave", "Mono"
  - "Ayuda" (`components/shell/profile-help-rows.tsx`): "Ver el recorrido" (the welcome slides, then the tour) and "Configurar mi cuenta" (goes to Inicio with "Configura tu cuenta" shown and unfolded, and opens the guide of its first pending step; hint "Retoma «Configura tu cuenta»: {progress}." or "Ya completaste los pasos; vuelve a verlos en Inicio.")
  - "Configuración"
  - "Cerrar sesión" (red)
- **Actions:**
  - Color mode and palette are saved on the device.
  - "Configuración" → `/settings`.
  - "Cerrar sesión" with pending changes offers:
    - "Sincronizar y cerrar sesión"
    - "Cerrar sesión de todos modos"
    - "Cerrar sesión y borrar los cambios"
    - "Cancelar"
- **Notes:**
  - The palette picker only lives here, not in Configuración → Apariencia.
  - A leftover empty fragment wraps the theme block.

#### PIN de privacidad — `/privacy-unlock`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `app/(app)/privacy-unlock.tsx`
- **Reached from:** Showing amounts on Inicio with a locked PIN; a locked automatic name; the movement detail
- **Contents:** "PIN de privacidad", a description, the "PIN" field (4–8 digits) and "Desbloquear"
- **Actions:** A correct PIN unlocks protected names and bank texts for 10 minutes and refreshes the data.
- **States:**
  - "El PIN tiene de 4 a 8 números."
  - "PIN incorrecto."
  - "Demasiados intentos…"
  - No PIN yet
  - Generic error
- **Notes:**
  - "Olvidé mi PIN" (`components/privacy/forgot-pin-button.tsx`) emails a link; it opens `/privacy-reset?token=` (sheet: new PIN + repeat).

#### Notificaciones — `/notifications`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/notifications.tsx` (a form sheet over Inicio: fixed title "Notificaciones" with its close button, the list scrolls)
- **Reached from:** Inicio's bell; a push without a link (goes to Inicio and opens the sheet)
- **Contents:**
  - Chips "Todas" / "No leídas"
  - "Marcar todas como leídas"
  - "N de M"
  - Rows with a type icon (unread ones marked with a dot)
  - "Cargar más"
- **Actions:** Tapping a row marks it read, closes the sheet and opens its link (admin links are ignored). Mark all.
- **States:** Loading and error. Empty: "No tienes notificaciones." / "No tienes notificaciones sin leer."

#### Actualización lista (banner) — overlay

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/shell/update-banner.tsx`
- **Contents:** "Actualización lista", "Después", "Reiniciar"
- **States:** Hidden in development and in builds without OTA updates.

#### Splash — overlay

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/shell/animated-splash.tsx`
- **Contents:** The Finnit mark and the word, in the saved palette (about 4.1 s plus a 0.6 s fade)
- **States:**
  - API unreachable: "No pudimos conectar con Finnit. Seguimos intentando…" with "Reintentar"
  - "Reduce motion" skips the animation

#### Oops! — `+not-found`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `app/+not-found.tsx`
- **Notes:** Still the English Expo template ("This screen does not exist.", "Go to home screen!"), not translated.

#### Theme preview (dev only) — `/dev/theme-preview`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `app/dev/theme-preview.tsx`
- **Notes:** The route is registered in production builds but renders blank there.

### Sign-in and first run

#### Bienvenido de nuevo — `/login`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/login.tsx`
- **Contents:**
  - Light/dark switch
  - Logo, "Bienvenido de nuevo"
  - "Correo electrónico", "Contraseña" (with an eye button and "¿Olvidaste tu contraseña?")
  - "Mantener sesión iniciada"
  - "Iniciar sesión"
  - "O continuar con": "Continuar con Google", "Continuar con Apple" (where available)
  - Footer: "El acceso a Finnit es por invitación…"
- **Actions:**
  - Sign in with password, Google or Apple.
  - Signing in cancels a pending account deletion and shows "Recuperaste tu cuenta".
- **States:** Inline errors for:
  - missing fields, wrong credentials, too many attempts, service down
  - Google: no access, failed, unavailable
  - Apple: no access, not linked, failed, unavailable
- **Notes:** "¿Olvidaste tu contraseña?" opens `/forgot-password` (email → neutral confirmation); the email's link opens `/reset-password?token=` (new password + repeat → login).

#### Te damos la bienvenida a Finnit (welcome slides) — `/onboarding`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/onboarding.tsx`
- **Reached from:** The user's first sign-in (on any device); Configuración → Ayuda → "Ver el tutorial de nuevo"
- **Contents:** "Saltar" and four slides:
  1. "Te damos la bienvenida a Finnit"
  2. "Registra o conecta tu banco" ("Registra tus movimientos" while bank sync isn't known to be on)
  3. "Tus pagos, a tiempo"
  4. "Privado y a la mano"
- **Actions:**
  - "Siguiente" / "Atrás"
  - "Saltar" / "Ahora no"
  - "Ver el recorrido" starts the tour
  - Closing marks it seen on the device and on the server (queued offline).

#### Recorrido (tour) — over the tabs

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `lib/onboarding/tour-steps.ts`
- **Contents:** Seven steps:
  1. "Tu saldo de un vistazo"
  2. "Agrega en un toque"
  3. "Tus movimientos"
  4. "Cuentas y tarjetas"
  5. "Todo lo demás"
  6. "Calendario de pagos" (goes to `/payments`)
  7. "Tu perfil"
- **Notes:**
  - "Todo lo demás" says Presupuestos, metas and recurrentes are in «Más», but they are hidden or don't exist there.
  - "Tu perfil" mentions hiding amounts from the profile, but that control lives on Inicio.
  - It says "Ajustes", while the screen is called "Configuración".

#### Guía (Configura tu cuenta) — `/guide/[key]`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `app/(app)/guide/[key].tsx` → `screens/guide/guide-screen.tsx` (pager and page from `@finnit/ui-native/components/onboarding/*`; catalog `@finnit/core/onboarding/guides`)
- **Reached from:** A step of "Configura tu cuenta" on Inicio; Configuración → Ayuda → "Guías"
- **Contents:** The guide's icon, title and 2–4 pages with "{current} de {total}". Seven guides: "Tus cuentas", "Tus movimientos", "Pagos recurrentes", "Tus deudas", "Categorías", "Configuración", "Asesor" (only with the advisor flag). Pages about banks ("O conecta tu banco", "Con tu banco conectado", Configuración's banks page) only when bank sync is on.
- **Actions:**
  - "Siguiente" / "Atrás", swipe between pages, the X ("Cerrar")
  - "Hacerlo ahora" on the last page closes the sheet and opens the flow: "Agregar una cuenta" (`/accounts?add=1`), "Registrar un gasto" (`/new-entry?action=expense`), "Agregar un pago recurrente" (`/payments?tab=recurring&new=1`), "Agregar una deuda" (`/new-debt`), "Ver categorías", "Ir a Configuración", "Abrir el Asesor"
  - Second way in for some: "Agregar una compra a meses" (Tus deudas, only with a credit card), "Nombres automáticos" (Categorías)
- **States:** Reaching the last page and closing, or opening the flow, marks the guide seen (also offline). An unknown key closes the sheet.

#### Push permission prompt (system dialog)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `lib/push/use-push.ts`
- **States:** Asked once per device, after the welcome and the tour, while the app is in the foreground.

## 2. Inicio

#### Inicio — `/dashboard`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/dashboard.tsx` (+ `components/dashboard/*`)
- **Reached from:** The "Inicio" tab; after sign-in
- **Contents:** In order:
  0. Header without a title: the bell at the start, the avatar (with its sync-status circle) at the end.
  1. Date subtitle.
  2. "Configura tu cuenta" (`components/dashboard/setup-checklist-card.tsx`): subtitle "Unos pasos para que Finnit refleje tu dinero real.", "{done} de {total}" with a bar, "Ver pasos" / "Ocultar pasos", and the steps "Agrega tus cuentas", "Registra un movimiento", "Agrega tus pagos recurrentes", "Registra tus deudas", "Ajusta tus categorías", "Conoce Configuración", "Prueba el Asesor" (with the flag), each with its hint and a tick when done; "No tengo deudas" / "Lo haré después" skip their step ("Omitido", "Deshacer"); "Ocultar". All done: "¡Listo, tu cuenta está configurada!" with "Cerrar".
  3. Balance card: "Saldo disponible", "También: …" for other currencies, and the eye ("Ocultar montos").
  4. Tiles: "Gastos del mes", "Ingresos del mes" (with trend and sparkline), "Pagos pendientes".
  5. "Salud financiera": thermometer, factors, the main lever and "Pregúntale al asesor ›".
  6. "Cuentas" (collapsible, with "Ver todas"): account cards with "•••• last4", "No suma al total" and the sync pill.
  7. "Próximos pagos" (collapsible): "Lista" / "Calendario" and "Ver todos".
  8. "Tus deudas" (collapsible, only with debts): "Deuda actual", "Pagado", "Pagas al mes" with its share of income, the progress bar and two charts.
- **Actions:**
  - Balance card → `/accounts`
  - Bell → the "Notificaciones" sheet
  - A checklist step → `/guide/<key>`; "Ocultar" hides it (toast: "Ocultamos «Configura tu cuenta». Puedes volver a mostrarlo en Configuración → Ayuda.")
  - "Conectar banco" → `/connect-bank`
  - Health card → `/advisor` (with the flag)
  - Account → its detail
  - Calendar payment → its detail or the loan payment
  - "Ver deudas" → `/planning/debts`
  - Section titles collapse their sections
  - Pull to refresh
- **States:**
  - Brand-new user: only "Configura tu cuenta" (the welcome card with three steps once it's hidden).
  - Existing users (2+ steps already done by their data) see the checklist folded.
  - No accounts: "Aún no tienes cuentas".
  - Empty states for payments and the calendar.
  - Health: skeleton while loading, a retry row offline, and hidden without data.
  - "Ocultar montos": masked figures; with a locked PIN it opens `/privacy-unlock`; without a PIN it offers "¿Proteges tus montos con un PIN?".
- **Notes:**
  - In "Lista" mode upcoming payments can't be tapped (in "Calendario" they open).
  - The tile hints (`dashboard.stats.*Hint`) are not shown.
  - With no accounts there's no eye button.
  - The budget card is hidden on mobile.
  - No "?" help.

## 3. Movimientos, Cuentas and imports

### Historial

#### Historial — `/(tabs)/history`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/history.tsx`
- **Reached from:** The bottom bar tab labelled "Movimientos". You also land here from several other places:
  - the old `/transactions/categorize` route, which redirects here with `review=1&month=all`
  - Settings → movements section, and Aliases screens, which open it with `review=1` ("Por clasificar")
  - "Ver movimientos" on a non-credit account's detail, which opens it filtered by that account
  - "Ver todos en el historial" in a card period
- **Purpose:** Your movements grouped by day and filtered through URL params. It also has the "Por clasificar" mode for uncategorized movements.
- **Contents:**
  - The header says "Historial", while the tab says "Movimientos".
  - **Fixed toolbar under the header:**
    - A month pill "‹ {Mes Año} ›" (`HistoryMonth`). It is hidden when the filter is "Todo el historial" or a date range is set. "›" is missing on the current month.
    - A filter card:
      - search field with placeholder "Buscar por nombre", debounced 400 ms
      - a "Por clasificar" toggle (tag icon plus count badge, shows "999+" over 999)
      - a filters button (sliders icon) with a count badge (shows "9+" over 9)
      - a row of removable chips, one per active filter group: Tipo, Estado, Cuentas, Categorías, the dates ("{desde} – {hasta}" or "Todo el historial"), and the alias "Nombre automático: {name}"
  - **Scrolling content:**
    1. "Posibles duplicados · N" panel, only when there are any
    2. "Posibles transferencias · N" panel, only when there are any
    3. Account balance card, when the list is filtered to one account (see below)
    4. Either the "Por clasificar" list (when `review=1`) or the history list:
       - count line "{shown} de {N} movimientos"
       - day groups with a sticky pill heading and the day's net amount (green when positive)
       - each item is a movement card (`TransactionListCard`) or a transfer card (`TransferGroupCard`)
    5. "Top categorías · {month}" card with a "Ver como" toggle: "Lista" or "Gráfica" (donut, centre label "Gastado"). The choice is saved on the device.
  - **Movement card:** name, category, time, amount, a status badge (Completado / Pendiente / En proceso / Cancelado), a "Privado" label when private, and a tint by type. When the AI has a pending suggestion, a "Sugerencia: {category}" pill appears with ✓ / ✕.
  - **Transfer card:** title, route, amount, status label, and a card-payment icon for card payments. It lists both sides unless the "Modo compacto en transferencias" display preference is on.
  - **Account balance card:**
    - account name and a "Ver cuenta" link
    - "Saldo actual", "Deuda actual" or "Saldo a favor", with the amount
    - for credit cards: a usage bar and "Disponible {x} de {y}"
    - either the compact period summary (with "Pagar tarjeta" / "Registrar intereses") or the text "Agrega tus días de corte y de pago para ver cuánto pagar en cada periodo."
- **Actions:**
  - Search: filters by name after you stop typing.
  - "Por clasificar" toggle: switches to the review list.
  - Filters button: opens the "Filtros" sheet (next block).
  - Chip ✕: removes that filter group.
  - Month arrows: previous or next month.
  - Tap a movement: opens the movement detail sheet. Tap a transfer side, or the whole card in compact mode, to open that side's detail.
  - Suggestion ✓ / ✕: accepts or rejects it, with toast "# sugerencia aceptada" / "# sugerencia rechazada".
  - Duplicates panel:
    - "Fusionar" opens the "Marcar como duplicado" sheet with the pair already chosen. It shows "Se queda" / "Se elimina", "¿Qué nombre mostrar?", the outcome text, then "Fusionar" ("Fusionando…").
    - "No es duplicado" dismisses the pair, with toast "Listo, no volveremos a sugerirlos".
  - Transfers panel, per suggestion:
    - "A mi cuenta" / "De mi cuenta", only when a likely account is known
    - "A otra persona" / "De otra persona"
    - "Ignorar"
    - When there are more than shown: "Y # más; aparecerá(n) al resolver estas."
  - Paging: the next page loads as you near the end of the list. A ghost "Cargar más" button is also shown, and "Cargando…" while it loads. When the month has no more pages, an outline button "Ver {mes anterior}" appears.
  - Top categories: "Lista" / "Gráfica" toggle.
  - Pull to refresh.
- **States:**
  - Loading: logo spinner.
  - Load error: "No pudimos cargar tus datos" / "Revisa tu conexión e intenta de nuevo en un momento." with "Reintentar".
  - Empty states:
    - search with no hit in this month: "Sin resultados" / "No hay coincidencias en este mes. Puede que esté en otro." with "Buscar en todo el historial"
    - filters with no results: "Sin resultados" / "Ningún movimiento coincide con estos filtros."
    - empty month: "Sin movimientos este mes" with "Ver {mes anterior}"
    - no movements at all: "Aún no tienes movimientos" / "Conecta tu banco para importar tus movimientos automáticamente." with "Conectar banco" (goes to `/connect-bank`)
  - Load-more failure: the error text shows inline and scroll-loading pauses.
  - Private movements show "Privado". The search field's accessibility label says private ones are found only by their name.
  - "Ocultar montos" is not handled here; amounts always show.
- **Notes:**
  - Header "Historial" vs. tab "Movimientos". `pageTitles.history` is "Movimientos" but is not used here.
  - `history.rowMenu.*` keys ("Ver detalle", "Renombrar", "Ver {account}") are unused. The code comment says there is no "⋮" on cards.
  - `history.accountCard.setTerms` ("Configurar") is unused: the "needs terms" text has no button.
  - The duplicates panel's code comment says "at the top of Clasificar", but it renders in Historial.
  - The month pill is not part of the chip row, despite what the filter code comment says.

#### Filtros (filter sheet) — sheet over `/(tabs)/history`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/history/history-filter-sheet.tsx`
- **Reached from:** The sliders button in the Historial toolbar.
- **Purpose:** Every history filter in one sheet, organised in tabs.
- **Contents:**
  - Title "Filtros".
  - "Limpiar todo" (ghost button, disabled when no filters are set).
  - Segmented tabs "Cuentas", "Categorías", "Tipo", "Estado", "Fechas". A tab that narrows the list gets a " •" suffix.
  - Fixed-height scroll area with:
    - **Cuentas:** "Seleccionar todas" / "Deseleccionar todas" plus a checkbox per account.
    - **Categorías:** search "Buscar categoría", select-all toggle, checkboxes. Parents check their children and can show an indeterminate state. The first 8 show, then "Ver todas ({n})" / "Ver menos".
    - **Tipo:** checkboxes "Ingresos", "Gastos", "Transferencias".
    - **Estado:** checkboxes "Pendientes", "Completados", "Cancelados".
    - **Fechas:** a radio pair "Por mes" / "Todo el historial", then "Rango de fechas" with date pickers "Desde" and "Hasta". Each picker can be cleared ("Quitar fecha"); no future dates.
  - Footer: "Listo".
- **Actions:** Every toggle applies immediately (updates the route params). "Listo" closes the sheet; the X or a swipe also closes it and resets the category search.
- **States:** None specific.
- **Notes:** `history.filters.range` ("Rango") is not used as a tab label.

#### Por clasificar (review mode) — `/(tabs)/history?review=1`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/categorize/review-list.tsx`, rendered by `screens/history.tsx`
- **Reached from:** The "Por clasificar" toggle in Historial, the old categorize route, Settings, Aliases.
- **Purpose:** Pick uncategorized movements, move them to a category, and ask the AI or review its suggestions.
- **Contents:**
  - **Toolbar:**
    - checkbox "Seleccionar todo"
    - "{shown} de {N} movimientos"
    - "Sugerir con IA" (shows "Pidiendo sugerencias…" while busy)
    - when suggestions are pending: "Aceptar todas ({n})" and "Rechazar todas ({n})"
  - **Day groups** (plain heading, not sticky) of selectable movement cards. The category text adds its source: (Por regla) / (IA) / (Banco). Non-categorizable rows read "Sin categoría (transferencia o ajuste)". AI suggestion pills appear as in the history.
  - **Selection bar** (when anything is selected):
    - "# seleccionado(s)" and "Quitar selección"
    - select "Mover a…" with a search "Buscar categoría…"
    - checkbox "Recordar para este comercio", on by default
    - button "Mover" ("Moviendo…")
- **Actions:**
  - Select a row, or all.
  - Move the selection to a category, optionally creating merchant rules.
  - "Sugerir con IA". Toasts:
    - "La IA no está disponible ahora; puedes clasificar manualmente."
    - "Solo se enviarán los primeros {max}."
    - "# sugerencia(s) nueva(s)"
  - Accept or reject one suggestion, or all of them.
  - Loading the next page: automatic on scroll, plus an outline "Cargar más" ("Cargando…") button.
  - Tapping a row opens the movement detail.
- **States:**
  - Empty: "Todo clasificado 🎉" / "No hay movimientos sin categoría en este periodo." When the period is a month with no date range, it offers "Ver todo el tiempo".
  - Errors show as toasts.
  - "Ocultar montos" is not handled.
- **Notes:** The `categorize.auto.*` keys ("Clasificar automáticamente" and its modes), `categorize.suggestHint`, and the "Nombres automáticos" / "Categorías" links are not used by this mobile list.

### Movement detail sheet

#### Detalle del movimiento — `/transaction/[id]`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/transaction-detail/transaction-detail-screen.tsx` (frame: `components/detail-frame.tsx`)
- **Reached from:**
  - tapping any movement card or transfer side (Historial, Por clasificar, card period lists)
  - a matched line in a statement review
  - debt detail rows
  - the offline sync sheet
  - links to `/transactions/{id}` (`appHref`: notifications, facts)
  - a transfer's other side, or a merge result (`router.replace`)
- **Purpose:** A movement's data, links and every action, in a form sheet that sizes to its content.
- **Contents (in order):**
  1. **Fixed summary card:**
     - type pill (Ingreso / Gasto / Transferencia / Ajuste o pago)
     - state badge "Cancelado", "Pendiente" or "En proceso"
     - "Privado" badge
     - a lock icon and the name
     - the large amount, struck through when cancelled
     - for a transfer, its route line
     - the date line: "{date} · {account}", or just the date for transfers
     - round X to close
     - **when private:** "Este movimiento es privado: en listas y búsquedas solo se ve su nombre." plus either "Ver original" / "Ocultar original" (reveals the original text), or, when locked, "Ver original" leading to the PIN, with "Su nombre automático está protegido con PIN."
  2. A "¿Qué es «Diferencia con el banco»?" explainer card, for bank-difference movements.
  3. An installments link note ("Es el paso a meses de…" / "Pasó a meses en {name}…"). Tapping it closes the sheet and opens the plan.
  4. **"Detalles"** card, laid out two per row:
     - "Origen" / "Destino" for transfers (the other side is a link), otherwise "Cuenta"
     - "Categoría"
     - "Registro": "A mano", "Sincronizado con el banco", "Estado de cuenta", "Recibo" or "SMS"
     - "Estado"
     - "Préstamo" (link)
     - "Pago recurrente" (link)
     - "Comercio"
     - "Descripción"
     - "Texto original"
     - "Notas"
     - Comercio, Descripción and Texto original are hidden when the movement is private.
  5. "Pago a {name}" section when the movement pays loans: one row per loan and per installment, each a link to the loan.
  6. **"Acciones"** list. Every action shown at all appears in this order:
     - "Editar"
     - "Marcar como aplicado"
     - "Convertir en transferencia"
     - "Registrar como pago a tarjeta de crédito"
     - "Deshacer transferencia"
     - "Ligar a gasto recurrente"
     - "Desligar del gasto recurrente"
     - "Ligar a compra a meses"
     - "Es el paso a meses de…"
     - "Desligar paso a meses"
     - "Ligar a préstamo"
     - "Desligar"
     - "Marcar como duplicado"
     - "Recalcular con el saldo del banco"
     - "Es un ingreso" / "Es un gasto"
     - "Marcar como cancelado"
     - "Reactivar"
     - "Eliminar transferencia" (red)
     - "Eliminar" (red)
     - Under the list, when deletion is blocked: "Los ajustes de saldo no se pueden eliminar: corrige el saldo con «Actualizar saldo» en la cuenta."
  7. **"Archivos adjuntos"** section:
     - empty text "Sin archivos adjuntos."
     - file rows (open or delete)
     - queued rows: "Esperando conexión", "Subiendo…", or a failure reason, with retry and discard
     - "Adjuntar archivo" button
- **Actions:**
  - **Editar:** opens "Editar movimiento" (next block).
  - **Marcar como aplicado:** toast "Marcado como aplicado por el banco".
  - **Convertir en transferencia / Registrar como pago a tarjeta de crédito:** open the convert sheet:
    - select "Cuenta destino" or "Cuenta de origen" ("Tarjeta que pagaste" / "Cuenta desde la que pagaste" in card mode)
    - "Encontramos esto en {account}. ¿Es el mismo movimiento?" with candidate rows plus "Ninguno de estos"
    - or the "No encontramos esta entrada/salida…" text
    - button "Convertir" / "Registrar pago"
    - toast "Ahora es una transferencia" / "Registrado como pago de tarjeta"
  - **Deshacer transferencia:** alert "¿Deshacer la transferencia?" → "Deshacer".
  - **Ligar a gasto recurrente:** sheet "Ligar a gasto recurrente".
  - **Desligar del gasto recurrente:** alert → "Desligar".
  - **Ligar a compra a meses:** sheet "Ligar a compra a meses". Its "Crear compra a meses con este gasto" opens `/new-debt` prefilled.
  - **Es el paso a meses de… / Desligar paso a meses:** sheet "¿De qué compra es este paso a meses?". Its "Crear compra a meses" opens `/new-debt`.
  - **Ligar a préstamo:** sheet "Ligar a un pago de préstamo". If the payment needs a different amount, it hands off to the "Pagar a …" lender sheet.
  - **Desligar:** sheet "Desligar el gasto" with "Volver a por pagar" or "Dejarlo pagado sin movimiento".
  - **Marcar como duplicado:** the merge sheet. Pick a candidate → "Siguiente" → "Fusionar"; "Elegir otro" goes back. If the kept movement is the other one, the sheet replaces itself with it.
  - **Recalcular con el saldo del banco:** toast, then closes the sheet.
  - **Es un ingreso / Es un gasto:** sheet "¿Registrarlo como ingreso/gasto?":
    - switch "Hacer lo mismo con los movimientos cuyo texto contiene…"
    - when on: "Texto que contiene" and "Nombre de esos movimientos"
    - button "Cambiar"
  - **Marcar como cancelado:** first checks the statement and shows "Revisando…"-type notes, then alert "¿Marcar como cancelado?".
  - **Reactivar:** toast "Volvió a contar".
  - **Eliminar transferencia:** alert "¿Eliminar esta transferencia?", then closes.
  - **Eliminar:** alert "¿Eliminar este movimiento?" with the delete notes. On cards it also offers "Marcar como cancelado". Closes after deleting.
  - **Adjuntar archivo:** sheet with "Tomar foto", "Elegir de tus fotos" and "Elegir un PDF".
  - **Attachments:** tap a file to download and preview it. Trash asks "¿Eliminar el archivo?".
  - X closes the sheet.
  - **`?action=` variants** (`lib/transactions/detail-action.ts`). Each runs once the movement loads:
    - `edit`: opens the edit sheet
    - `convert`: opens the convert sheet in transfer mode, only if the movement has a convert source
    - `direction`: opens the direction sheet, only if `view.turn`
    - `cancel`: shows the cancel alert after 350 ms, only if `canCancel`
    - `delete`: shows the delete alert after 350 ms, only when deleting isn't blocked
    - Any other value is ignored.
- **States:**
  - Loading: skeletons of the summary and body.
  - Error: "No pudimos conectar con Finnit. Seguimos intentando…" with "Reintentar".
  - Offline / unsynced movement: attachments are queued, with toast "Lo subiremos cuando vuelvas a tener conexión."
  - Privacy PIN: "Ver original" pushes `/privacy-unlock`. The sheet reloads when a "transactions changed" event with a null id fires.
  - "Ocultar montos" is not handled.
- **Notes:**
  - No caller in the app passes `?action=`. The screen comment mentions the list's "⋮" menu, but cards have none.
  - `transaction.menu.*` and `transaction.drawer.notFound/failed` are unused: a missing movement shows the generic "unreachable" text.
  - The `ActionsList` comment says "every one but Editar", yet "Editar" is listed first.
  - The convert sheet doesn't render the `transfers.convert.remember` / `pattern` options that exist in es.json.

#### Editar movimiento — sheet over `/transaction/[id]`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/transaction-detail/transaction-edit-sheet.tsx`
- **Reached from:** "Editar" in the detail, or `?action=edit`.
- **Purpose:** Edit the movement's own name and privacy, plus the fields its rules allow.
- **Contents (in order):**
  - Hints:
    - "Viene del banco o de un estado de cuenta…" (imported movements)
    - "En una transferencia el monto y la fecha no cambian…" (transfers)
  - "Nombre propio (opcional)" with its hint.
  - Switch "Privado". When privacy comes from an automatic-name rule, the switch is locked and the hint says so ("…protegido con PIN" when the rule is protected).
  - Separator.
  - "Cuenta" select, only when there is more than one choice. Shows the move hint and a currency note.
  - "Categoría", with a "Sugerida: {category}" pill.
  - "Monto", "Fecha" (no future dates), "Comercio", "Descripción", "Notas". Each appears only when the rules allow it.
  - Error text.
  - Footer: "Guardar" ("Guardando…").
- **Actions:** Saving with no changes shows toast "No hubo cambios". Otherwise toast "Movimiento actualizado". Validation messages: "Escribe el monto.", "La fecha no puede ser futura.", and so on.
- **States:** Inline submit error.
- **Notes:** `transaction.form.aiSuggest*` ("Sugerir categoría con IA") and `transaction.name.makeRule*` (automatic-name rule creation) exist in es.json but are not in this sheet.

### Nuevo movimiento

#### Nuevo movimiento — `/new-entry`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/new-entry/new-entry-screen.tsx` (body: `components/new-entry-body.tsx`, submit: `components/use-new-entry-submit.ts`)
- **Reached from:**
  - the "+" in the bottom bar. Its shortcuts are "Gasto", "Ingreso", "Transferencia", "Pago a tarjeta" (only when a credit card exists), "Escanear ticket" and "Importar captura", each opening with `?action=`.
  - "Pagar tarjeta" / "Pagar este periodo" (`action=transfer&to=&amount=&due=`)
  - "Registrar intereses" (`action=expense&account=&amount=&merchant=Intereses&category=`)
  - "Capturar a mano" from the screenshot import
  - scheduled payments (`pays`, `paysDue`)
  - receipt notifications (`receipt`)
- **Purpose:** A step-by-step form sheet to record an expense, income, transfer, card payment or receipt.
- **Contents:** One block per step (see the blocks below). The header has the title plus "X" (close) or "←" ("Regresar"). A pinned footer holds the main button.
- **Actions:**
  - **Back targets:**
    - "Avanzado"-free flow: from a form back to the kind picker
    - from look-alikes back to the form
    - from a receipt's expense back to the camera
    - with `?action=`, it closes instead
  - `action=screenshot` or `screenshot=` immediately redirects to the screenshot screens.
- **States:**
  - Loading: spinner while accounts load.
  - No accounts: "Primero necesitas una cuenta" / "Conecta tu banco o agrega una cuenta para registrar movimientos." with "Conectar banco".
  - Submit errors show under the form, for example "No pudimos registrar el movimiento. Intenta de nuevo." or "La cuenta de origen no tiene saldo suficiente."
  - "Ocultar montos" is not handled.
- **Notes:** The `newEntry.fields.attachment*`, `newEntry.upload.*`, `newEntry.toasts.withAttachment/attached` and `duplicates.attachHint` keys exist (attaching a receipt while creating), but the mobile form has no attachment field. `newEntry.noTransferAccounts` is unused.

#### Nuevo movimiento (kind picker) — `/new-entry` (step `kind`)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/new-entry/entry-kind-picker.tsx`
- **Reached from:** Opening `/new-entry` without `action`, or going back from a form.
- **Purpose:** Choose what to record.
- **Contents:**
  - Title "Nuevo movimiento", description "¿Qué quieres registrar?".
  - Tiles:
    - "Gasto" (Una compra o un pago)
    - "Ingreso" (Dinero que recibiste)
    - "Transferencia" (Entre tus cuentas)
    - "Pago a tarjeta" (Abono a tu tarjeta), only with a credit card
- **Actions:** A tile opens its form.
- **States:** None beyond the screen's.
- **Notes:** "Escanear ticket" and "Importar captura" are not tiles here; they are only in the "+" menu.

#### Nuevo gasto / Nuevo ingreso — `/new-entry` (step `entry`)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/new-entry/entry-form/entry-form.tsx`
- **Reached from:** The "Gasto" / "Ingreso" tile or shortcut, a receipt that was read, interest or payment shortcuts.
- **Purpose:** Record an expense or income, with smart suggestions.
- **Contents (in order):**
  1. "Pago de {name}" / "Pago del préstamo {name}" band, when the expense pays a scheduled payment. For loans it adds "Se registra como pago del préstamo: el comercio será el del préstamo."
  2. Receipt check banner "Revisa los campos marcados antes de guardar.". Fields that need checking get an amber outline.
  3. "Monto": calculator keypad (+ − × ÷ =, "Listo" jumps to the name), in the account's currency.
  4. "Comercio o concepto" (placeholder "Ej. Oxxo, renta, súper") or "Origen o concepto" (placeholder "Ej. Nómina, venta, reembolso"). Can show "Parece el pago de {payment}" with "No es este pago".
  5. "Categoría (opcional)", searchable. Hint "Sugerida según tus movimientos anteriores." or "Sugerida por IA: revísala antes de guardar."
  6. "Cuenta". Hint "Sugerida: la que más usas con este comercio."
  7. "Fecha" (no future dates).
  8. "Nota (opcional)".
  9. "Avanzado" collapsible (expenses only, when there are payable payments or it's locked): select "Es el pago de…" with "Ninguno", plus a hint, or "Viene del pago que estás registrando." when locked.
  10. Error text.
  11. Footer: "Registrar gasto" / "Registrar ingreso" ("Revisando…" / "Guardando…").
- **Actions:**
  - Suggestions are filled from the typed name: history after 400 ms, then AI after 800 ms when online and history had no category.
  - **Saving:**
    1. Checks for look-alikes, which may go to "¿Ya está registrado?".
    2. Creates the movement. Toast "Gasto registrado" / "Ingreso registrado".
    3. An expense that looks like a pending payment goes to "¿Es el pago de…?".
    4. When it pays a payment: toast "Gasto registrado y ligado al pago de {name}".
    5. A personal loan payment with another amount hands off to "Pagar a …" after the sheet closes.
  - For receipts it confirms the receipt instead. Toasts "Con la foto del ticket." and "Gasto registrado".
- **States:** Validation messages ("Escribe el monto.", "Elige una cuenta.", "La fecha no puede ser posterior a hoy."). AI suggestions are skipped offline.
- **Notes:** None beyond the attachment field noted on the parent screen.

#### Nueva transferencia / Pago de tarjeta — `/new-entry` (step `transfer`)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/new-entry/transfer-form.tsx`
- **Reached from:** The "Transferencia" or "Pago a tarjeta" tile or shortcut, "Pagar tarjeta" (account detail), "Pagar este periodo" / "Pagar tarjeta" (period summaries).
- **Purpose:** Move money between your accounts, or pay a credit card.
- **Contents (in order):**
  1. "Monto" (calculator).
  2. "Desde" (placeholder "Cuenta de origen") with "Disponible: {amount}".
  3. "Hacia" (placeholder "Cuenta o tarjeta de destino"; only cards in card-payment mode) with "Debes: {amount}" for cards.
  4. Hint: the card-payment box "Es un pago de tarjeta: …" or the text "Para pagar una tarjeta de crédito, elígela como destino."
  5. "Fecha". If it's after the card's due date: "Esta fecha es después de la fecha límite ({date}): el pago contará para el siguiente periodo."
  6. "Descripción (opcional)".
  7. "Ya existe en {account}" boxes per side, when a matching recorded movement exists: "Usar este movimiento: …" rows plus "Crear uno nuevo", with the hint.
  8. Error text.
  9. Footer: "Registrar transferencia" / "Registrar pago".
- **Actions:** Saving shows toast "Transferencia registrada" / "Pago de tarjeta registrado". The default description is "Transferencia a {account}" / "Pago de tarjeta {account}". The title switches to "Pago de tarjeta" when the destination is a card.
- **States:** Validation ("Elige dos cuentas distintas.", "Las dos cuentas deben tener la misma moneda.", and so on). With a single open card, card-payment mode preselects it.
- **Notes:** None.

#### Capturar ticket (receipt) — `/new-entry?action=receipt` (step `receipt`)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/receipts/receipt-capture.tsx` (reader: `lib/receipts/use-receipt-reader.ts`)
- **Reached from:** "Escanear ticket" in the "+" menu, or a receipt notification (`?receipt=`).
- **Purpose:** Take or pick a receipt photo, upload it and have it read, then continue in the expense form.
- **Contents:**
  - **Idle:** a dashed card "Toma una foto del ticket o elige una imagen" with tips "Que se vea completo, con buena luz y sin sombras. Si es factura, incluye el código QR.". Buttons "Capturar ticket" (camera) and "JPG, PNG, WEBP o HEIC, hasta 10 MB" (library).
  - **Uploading:** "Subiendo la foto…".
  - **Reading:** "Leyendo tu ticket…" / "Esto toma unos segundos." with "Cancelar".
  - **Failed:** reason text, plus "Capturar a mano" for read failures and timeouts.
  - **Queued (offline):** "Guardamos tu ticket" / "No hay conexión. Lo leeremos en cuanto vuelva y te avisaremos para que revises el gasto." with "Listo".
- **Actions:** Camera (asks permission) or library. Polls every 1.5 s for up to 60 s. On success, goes to the "Nuevo gasto" form prefilled, with check marks.
- **States:** Offline queues the photo. Failure reasons: upload network / too large / invalid, read failed, timeout, discarded, already confirmed.
- **Notes:**
  - The library button's label is the file-type hint text (`receipts.picker.hint`), not an action label.
  - The step title is always "Capturar ticket"; `receipts.titles.reading` / `failed` are unused.
  - `receipts.match.*` ("Adjuntar a este movimiento"), `receipts.discard`, `receipts.actions.keepWaiting`, `source.*` and `confidence.*` are not used on mobile.
  - A "timeout" offers no "Seguir esperando".

#### ¿Ya está registrado? — `/new-entry` (step `duplicates`)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/new-entry/duplicate-review.tsx`
- **Reached from:** Saving an expense or income that has look-alikes.
- **Purpose:** Avoid recording the same money twice.
- **Contents:** The text "Encontramos {un movimiento parecido / # movimientos parecidos} en esta cuenta…". Match rows (name or "Sin descripción", date · amount), each with "Es este". Footer: "Registrar de todos modos".
- **Actions:**
  - "Es este": closes with "Listo, ese movimiento ya estaba registrado.". If the form was paying a payment, it links the existing movement instead: "Listo, ligamos ese movimiento al pago de {name}.".
  - "Registrar de todos modos": creates the movement.
  - Back (←) returns to the form.
- **States:** Error text.
- **Notes:** None.

#### ¿Es el pago de {name}? — `/new-entry` (step `matchAsk`)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/new-entry/match-ask.tsx`
- **Reached from:** After saving an expense that looks like a pending recurring or loan payment.
- **Purpose:** Optionally link the saved expense to that payment.
- **Contents:** Text "Tenías pendiente {name} del {date} por {amount}. Si lo ligas, ese pago queda pagado con este gasto." Outline button "No, solo guardar el gasto". Footer: "Sí, ligarlo".
- **Actions:**
  - Yes: links it, toast "Gasto registrado y ligado al pago de {name}", and may hand off to "Pagar a …".
  - No, or X: closes with the saved toast. The expense is already saved.
- **States:** Error text.
- **Notes:** None.

### Screenshot import

#### Importar captura — `/screenshot-import`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/screenshot-import.tsx`
- **Reached from:** "Importar captura" in the "+" menu (via `/new-entry?action=screenshot`, which redirects here).
- **Purpose:** Pick a screenshot of the bank app's movement list, upload it and wait while it's read.
- **Contents:**
  - **Idle:** dashed card "Elige la captura de pantalla de tus movimientos", tips "Toma la captura en la lista de movimientos de la app de tu banco, con el nombre de la cuenta visible arriba.", and "JPG, PNG, WEBP o HEIC, hasta 10 MB". Upload error text when relevant. Buttons "Elegir de tus fotos" and "Tomar foto".
  - **Uploading:** "Subiendo la captura…".
  - **Reading:** "Leyendo tu captura…" / "Esto toma unos segundos." with "Cancelar".
  - **Failed** after reading:
    - reason text
    - "Seguir esperando" (timeout)
    - "Capturar a mano" (read failure or timeout; goes to `/new-entry?action=expense`)
    - "Usar otra captura" (unless already confirmed)
    - "Cerrar"
  - **Queued:** "Guardamos tu captura" / "Sin conexión no podemos leerla…" with "Cerrar".
  - Title changes with the state: "Importar captura", "Leyendo tu captura…" or "No pudimos leer la captura". The header X is "Cerrar".
- **Actions:** On ready, replaces itself with `/screenshot/[id]`.
- **States:** Offline queue; upload errors (too large, invalid, failed); read failed, timeout, discarded, already confirmed.
- **Notes:** None.

#### Revisa los movimientos — `/screenshot/[id]`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/screenshot-review/screenshot-review-screen.tsx`
- **Reached from:** After reading a screenshot, or from its notification (`/new-entry?screenshot=` redirects here).
- **Purpose:** Review what was read from the screenshot, fix it, and save the movements together.
- **Contents:**
  - "Cuenta" select ("Elige la cuenta"), amber when missing. Hint: "En la captura: {hint}", "No encontramos la cuenta «{hint}». Elígela…" or "Elige la cuenta de estos movimientos.".
  - "{n} movimientos leídos · {n} para revisar".
  - Line rows, shown only once an account is chosen:
    - checkbox "Registrar {merchant}"
    - name (or "Sin nombre")
    - amount (green for money in)
    - date
    - badges "En proceso" and "Revisar"
    - "Ya registrado: {name} · {date}"
    - pencil to edit
  - Error text.
  - Blocked note "Completa el monto de los movimientos marcados o quítalos."
  - Footer: "Total: {amount}"; "Guardar # movimiento(s)" (or "Nada que guardar"); "Descartar captura".
- **Actions:**
  - Change the account. Error: "No pudimos cambiar la cuenta…".
  - Include or exclude a line.
  - Edit a line in the "Editar movimiento" sheet:
    - "Comercio o concepto", "Monto", "Fecha"
    - segmented "Gasto o cargo" / "Ingreso o abono"
    - "Categoría" (default "Sin categoría")
    - switch "En proceso" with its hint
    - buttons "Cancelar" and "Guardar cambios"
  - Save: toast "# movimientos guardados" or "Todo ya estaba registrado", then closes.
  - Discard: toast "Captura descartada".
- **States:**
  - Load error: "No pudimos conectar con Finnit. Seguimos intentando…" with "Reintentar".
  - Still reading: spinner, polling every 3 s.
  - Already saved, discarded or unreadable: a reason text with "Cerrar".
- **Notes:** `screenshots.review.includeAnyway` ("Registrar de todos modos") is unused.

### Estados de cuenta

#### Estados de cuenta — `/(tabs)/statements`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/statements.tsx` (upload card: `components/statements/statement-upload.tsx`)
- **Reached from:** "Más" sheet → section "Movimientos" → "Estados de cuenta". The screen accepts `?account=` to preselect a card, but no in-app caller passes it.
- **Purpose:** Upload a credit card statement PDF and follow the uploaded ones.
- **Contents:**
  - Header "Estados de cuenta" with a "?" help button ("Sube el PDF de tu tarjeta para revisar y registrar sus movimientos.").
  - **"Subir estado de cuenta" card:**
    - select "Tarjeta de crédito" ("Elige la tarjeta")
    - file button "Arrastra el PDF o toca para elegirlo" (shows the file name once picked)
    - "El PDF del estado de cuenta, hasta 10 MB."
    - error text
    - "Subir" ("Subiendo…")
    - With no cards, the card only says "Agrega una tarjeta de crédito para subir su estado de cuenta."
  - "Subidos" heading.
  - Queued offline uploads: card name, status badge ("Esperando conexión" / "Subiendo…" / "No se pudo"…), and "Descartar" when failed.
  - Statement rows:
    - account, status badge (Subido / Procesando / Por revisar / Confirmado / Falló)
    - "{period} · Subido el {date}"
    - "Saldo al corte: {amount}"
    - warning "Diferencia: {amount}"
    - chevron
- **Actions:**
  - Upload: toast "Estamos leyendo tu estado de cuenta…", then opens the review.
  - Offline: queues the PDF, with toast "Sin conexión: subiremos el estado de cuenta en cuanto vuelva.".
  - Tap a row: opens the review.
  - Pull to refresh.
- **States:**
  - Loading and generic error (as Historial).
  - Empty: "Aún no subes estados de cuenta" / "Sube el PDF de tu tarjeta y Finnit lo compara con tus movimientos."
  - Offline queue.
  - Upload errors: network, too large (10 MB), not a PDF, failed.
- **Notes:**
  - `statements.upload.addCard` ("Ir a Cuentas") is unused: the no-cards state has no button.
  - Only the first page (`STATEMENTS_PAGE_SIZE`) loads. There is no load-more, and `statements.count` is unused.

#### {Account name} (statement review) — `/statements/[id]`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/statement-review.tsx`
- **Reached from:** A row in Estados de cuenta, or right after uploading.
- **Purpose:** One statement's facts, whether it adds up, and the lines read from it. Read-only.
- **Contents:**
  - Title is the account name (fallback "Estados de cuenta"); subtitle is the period; back arrow.
  - Status badge and parser text.
  - "Tarda unos segundos. Puedes salir y volver después." while processing; polls every 3 s.
  - Server error message, when any.
  - "Resumen del estado" card with the fact rows.
  - "Cuadre" card: "Los movimientos cuadran con el saldo al corte." or the mismatch warning.
  - "Movimientos ({n})" card:
    - "No hay movimientos extraídos." when empty
    - otherwise rows: description, "{date} · {kind} · {category}", amount, and line status (Nuevo / Ya registrado / Creado / Ignorado)
- **Actions:** Tapping a line that matches a movement opens `/transaction/[id]`. Pull to refresh.
- **States:** Loading, generic error, processing polling.
- **Notes:** The mobile review offers no "Confirmar", "Eliminar", "Reprocesar" / "Leer con", "Descargar PDF", "Ignorar" / "Restaurar", "Vincular con un movimiento" / "Desvincular" or category editing, although all of these strings exist in `statements.*`. A statement can't be confirmed from the app.

### Cuentas y tarjetas

#### Cuentas y tarjetas — `/(tabs)/accounts`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/accounts.tsx`
- **Reached from:** The bottom bar tab "Cuentas". Also from the "Más" section "Cuentas y tarjetas", per the nav config.
- **Purpose:** All accounts as a swipeable card deck, plus a balances list.
- **Contents:**
  - Header "Cuentas y tarjetas" with a "+" button ("Agregar cuenta").
  - **Card deck** (`AccountCardStack`):
    - the front card shows whole, the next two peek behind
    - each card shows bank or nickname, masked number, holder name (debit and credit), and a header amount "Debes" / "Disponible"
    - dot indicators below
    - archived cards are dimmed
  - Switch "Mostrar archivadas ({n})", when there are archived accounts.
  - **"Saldos" list:**
    - sticky tabs "Tarjetas de crédito" / "Cuentas de débito", shown only when both kinds exist
    - group titles "Débito" / "Ahorro y efectivo"
    - each row: name; detail and "Archivada"; a sync pill when "Mostrar modo de sincronización" is on; amount (red for debt) with a caption; a usage bar for cards (red at 90 % or more); "Disponible {x} de {y}" and "Pago {date}"
- **Actions:**
  - Swipe the deck down or up to cycle cards. Tap the front card to open the account. Accessibility increment / decrement / activate actions are supported.
  - Tap a list row to open the account.
  - Archived toggle.
  - "+" opens "Agregar cuenta" (next block).
  - Pull to refresh.
- **States:**
  - Loading and generic error.
  - Empty, with no archived accounts either: "Aún no tienes cuentas" / "Conecta tu banco para importar tus cuentas y movimientos, o agrega una cuenta a mano." with "Agregar cuenta".
  - "Ocultar montos" is not handled.
- **Notes:**
  - There is no overall totals figure on this screen. The `accounts.overview.*` keys ("Todas las cuentas", "Disponible", "Deuda en tarjetas"…) and `balanceDay.*` are unused on mobile, though the "Incluir en el saldo total" hint mentions "el total de Cuentas y tarjetas".
  - No "Actualizar saldo" action anywhere (`accounts.balanceUpdate.*` unused), although the movement detail's delete-blocked note tells users to use it.

#### Agregar cuenta — sheet over `/(tabs)/accounts`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/accounts/add-account-sheet.tsx` (+ `components/accounts/add-account/*`)
- **Reached from:** The "+" in the Cuentas header, the empty state's "Agregar cuenta", or `/accounts?add=1` (the accounts guide's "Agregar una cuenta").
- **Purpose:** Connect a bank or add a manual account.
- **Contents:**
  - **Step "choose":** description "Elige cómo quieres agregarla." Two options:
    - "Conectar mi banco" with badge "Automático" and "Tus cuentas, saldos y movimientos llegan solos, a través de Syncfy."
    - "Agregar manualmente" with "Para bancos que no podemos conectar, efectivo, o si prefieres registrar tus movimientos a mano."
  - **Step "manual"**, description "Para bancos que no podemos conectar, o si prefieres registrar tus movimientos a mano.":
    1. "¿Qué quieres agregar?": Cuenta de débito / Tarjeta de crédito / Efectivo / Ahorro, each with a hint.
    2. "Banco" ("Banco (opcional)" for savings) with search and "Otro" → "Nombre del banco". Not shown for cash.
    3. "Últimos 4 dígitos (opcional)". Not shown for cash.
    4. "Apodo (opcional)" with its hint.
    5. "Moneda": "Pesos mexicanos (MXN)" / "Dólares (USD)".
    6. For credit: "Deuda actual" (with hint), "Límite de crédito", then "Corte y pago": "Día de corte", "Día límite de pago", "Tasa de interés anual (opcional)"; then "Compras a meses en curso" (`add-account/msi-rows.tsx`): "Agregar compra a meses" adds a row with "Concepto", "Mensualidad", "Meses en total", "Meses que faltan" and "Quitar", each showing "Lo que falta: {amount}"; the switch "Mi deuda actual ya incluye lo que falta de estas compras" (on; off adds what's left to the debt, "Deuda total: {amount}").
    7. Otherwise: "Saldo actual" with "Lo registramos como saldo inicial: no cuenta como ingreso del mes."
    8. Submit error.
    9. Footer: "Atrás" and "Crear cuenta" ("Creando…").
- **Actions:** "Conectar mi banco" closes the sheet and pushes `/connect-bank`. "Crear cuenta" creates the account, refreshes, and opens its detail; each "Compra a meses en curso" is then saved as a card purchase in installments already in the card's balance (those that fail: "La tarjeta se creó, pero no pudimos guardar estas compras a meses: {names}. Agrégalas desde Deudas.").
- **States:** Validation from `accounts.errors.*` (also "Revisa las compras a meses." and "Lo que falta de tus compras a meses es más que tu deuda actual. Revisa los montos o apaga el interruptor.").
- **Notes:** The web wizard's design step is skipped (the code says so). `wizard.nameNote`, `doneTitle`, `termsFailed` and `viewAccount` are unused. If saving the card terms fails it is silently ignored; a code comment says so.

#### {Account name} (account detail) — `/accounts/[accountId]`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/account-detail/account-detail-screen.tsx` (+ `components/account-actions-row.tsx`, `components/card-tabs.tsx`)
- **Reached from:**
  - the Cuentas deck or list
  - the Dashboard accounts card
  - "Ver cuenta" on Historial's account card
  - after creating an account
  - `appHref` (`/accounts?account=`)
- **Purpose:** One account's figures; credit cards get tabs.
- **Contents:**
  - Title is the account label (fallback "Cuentas y tarjetas"); back arrow; no bottom bar.
  - **Actions row:**
    - "Pagar tarjeta" (credit cards that aren't archived)
    - "Editar" (every account except the default cash)
  - Card visual.
  - Badges: "Tu efectivo", "Archivada", "Conectada" / "Manual" (the last two only with sync mode on), "No suma al total".
  - When archived: "Esta cuenta está archivada: no cuenta en tus saldos."
  - **Credit cards:** sticky segmented tabs "Resumen" / "Periodos" / "Pagos a meses", stored in `?tab=` (values `summary` / `movements` / `plans`):
    - **Resumen:**
      - "Límite de crédito" (or "Sin límite registrado") with "Disponible: {x}"
      - "Balance previsto a fin de mes" with its pending-payments hint
      - "Crédito utilizado", either a split bar ("{p} % de tu límite · incluye {x} a meses") or a progress bar
      - "Fecha de corte" / "Fecha de pago" (or "Sin configurar" / "Agrégala desde Editar.")
      - "Estado de cuenta" facts card
      - "Cómo se usa tu crédito" card: "En una sola exhibición", "Compras a meses por cargar", "# compras a meses"
      - "Cargos por periodo" stacked-bar chart (last 6 cycles; "Una sola exhibición" / "Mensualidades")
      - switch "Incluir en el saldo total" (not shown when archived)
    - **Periodos:**
      - heading "Periodos" and a button "Días de corte y de pago"
      - horizontal chips, one per cycle range, plus "Periodos anteriores"
      - the selected cycle's summary: "Periodo {range}", status badge (En curso / Por pagar / Pagado / Vencido), headline, "{p} % pagado" bar
      - figures: Saldo al corte or Saldo hasta hoy, Pago para no generar intereses, Pagado, Falta, Pago mínimo
      - split box: "De contado", "Mensualidades de este corte", "Saldo a meses"
      - notes: "Incluye {x} de meses sin intereses del periodo.", "Montos de tu estado de cuenta.", and the interest hint
      - buttons "Registrar intereses" and link "Ir a detalles del periodo"
      - with no cycles: "Agrega tus días de corte y de pago (en Editar) para ver tus periodos."
    - **Pagos a meses:** "# compras a meses", "Nueva compra a meses", and debt cards. On a manual card, a plan without its purchase that was never answered carries the banner "¿Ya está en el saldo?" with "Sí, ya está" / "No, agrégalo" (`components/accounts/card-plan-balance-banner.tsx`). Empty: "Sin compras a meses" / "Cuando compres a meses con esta tarjeta, regístralo aquí o desde el movimiento de la compra."
  - **Other accounts:** "Saldo", "Balance previsto a fin de mes", outline button "Ver movimientos" →, and the "Incluir en el saldo total" switch.
- **Actions:**
  - "Pagar tarjeta": opens `/new-entry?action=transfer` to the card, with the cycle's amount and due date.
  - "Editar": opens the "Editar cuenta" sheet. Saving shows toast "Cuenta guardada".
  - "Días de corte y de pago": opens a sheet of the same title with "Día de corte", "Día límite de pago", "Tasa de interés anual (opcional)" and "Guardar". Toast "Días guardados".
  - Chips switch cycles. "Periodos anteriores" loads more.
  - "Registrar intereses": opens `/new-entry?action=expense` prefilled.
  - "Ir a detalles del periodo": opens `/card-period/…`.
  - "Nueva compra a meses": opens `/new-debt?kind=card_installments&account=`.
  - A debt card opens `/planning/debts/[id]`.
  - "¿Ya está en el saldo?": "Sí, ya está" (`setCardPlanBalance` included) or "No, agrégalo" (add); toast "Listo: lo que falta ya cuenta en el saldo de la tarjeta." / "Listo: sumamos lo que falta a la deuda de la tarjeta.".
  - "Ver movimientos": opens Historial filtered by this account.
  - The "Incluir en el saldo total" switch saves at once; on error it reverts with a toast.
  - Pull to refresh.
- **States:** Loading and generic error. Period and plan load errors show as inline red text. Plans loading: "Cargando compras a meses…". "Ocultar montos" is not handled.
- **Notes:**
  - The "movements" tab now shows "Periodos" (a code comment says so). Most `accounts.cardMovements.*` keys and `cardTabs.movements` are leftovers.
  - No "Subir estado de cuenta" (`statements.uploadFromAccount`) or "Actualizar saldo" from here.
  - The default cash account has no "Editar", so the edit sheet's default-cash branch can't be reached from this screen.

#### Editar cuenta — sheet over `/accounts/[accountId]`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/accounts/edit-account/edit-account-sheet.tsx` (+ `account-data-fields.tsx`, `credit-terms-fields.tsx`, `archive-account-button.tsx`, `components/accounts/design-editor.tsx`)
- **Reached from:** "Editar" on the account detail.
- **Purpose:** Customise the account's name and look, bank data, limit and card terms, or archive it.
- **Contents (in order):**
  - Title "Editar cuenta", description "Personaliza cómo ves {name}.".
  - "Apodo (opcional)" with "Nombre en Finnit: {name}".
  - "Diseño" (not for default cash): live card preview; toggle "Predeterminado" / "Un color" / "Degradado"; "Color principal" and "Segundo color" pickers ("Colores sugeridos", "Color personalizado", "Código hexadecimal"); the note "El color del texto se ajusta solo…".
  - "Datos de la cuenta" (not for cash):
    - manual accounts: "Banco (opcional)", with "Otro" → "Nombre del banco", and "Últimos 4 dígitos (opcional)"
    - linked accounts: a read-only box "Esta cuenta se importa de tu banco…" with "Banco: {bank}" and "Terminación: {last4}"
    - credit: "Límite de crédito", plus "Si lo escribes, se usa en lugar del que da tu banco." when linked
  - Credit: switch "Registrar corte y pago" ("Apágalo para quitar el corte y el pago de esta tarjeta."), then "Día de corte", "Día límite de pago", "Tasa de interés anual (opcional)".
  - Error text.
  - "Archivar" (red) or "Desarchivar", or for default cash the note "Tu cuenta de efectivo siempre existe: no se puede archivar ni eliminar.".
  - Footer: "Guardar" ("Guardando…").
- **Actions:**
  - "Guardar": if nothing changed it just closes; otherwise it saves.
  - "Archivar": alert "¿Archivar {name}?" → "Archivar".
  - "Desarchivar": runs at once.
- **States:** Validation from `accounts.errors.*`.
- **Notes:** None beyond the unreachable default-cash branch noted above.

#### Periodo {range} (card period) — `/card-period/[accountId]/[statementDate]`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/card-period/card-period-screen.tsx` (+ `tabs/movements-tab.tsx`, `tabs/payments-tab.tsx`, `tabs/installments-tab.tsx`, `components/day-groups.tsx`)
- **Reached from:** "Ir a detalles del periodo" (account detail → Periodos), or `appHref` for `/accounts/{id}/periods/{date}` (notifications and links, keeping `?tab=`).
- **Purpose:** One billing cycle: its charges, the payments to it, and the installments it bills.
- **Contents:**
  - Title "Periodo {range}" (fallback "Movimientos"); back arrow.
  - **Fixed under the header:** the compact cycle summary (status, headline, progress, split box, interest hint) with "Pagar este periodo" and "Registrar intereses". Then segmented tabs "Gastos" / "Pagos al periodo" / "Pagos a meses" (`?tab=`: `movements` / `payments` / `installments`).
  - **Gastos:**
    - figures "Gastos" (count) and "Total cargado" (red)
    - day groups with sticky pill headings and history-style rows (with AI suggestion pills)
    - empty text "Sin gastos en este periodo."
    - "Ver todos en el historial" when the list is truncated
  - **Pagos al periodo:**
    - a running cycle: "El periodo sigue en curso: los pagos que hagas después del corte ({date}) aparecerán aquí."
    - otherwise: header "Pagos a este periodo" with a green total, and "Pagos hechos después del corte y hasta el {date}: son lo que suma \"Pagado\"."
    - optional notes "También aparecen aquí los reembolsos y ajustes del periodo…" and "Los pagos hasta el {date} pagan el periodo anterior…"
    - day groups, or "Todavía no hay pagos a este periodo."
  - **Pagos a meses:**
    - hint "Mensualidades de compras a meses que cobra este corte." with the total
    - plan rows (label, "Quedan {x}", amount, chevron)
    - or "Este corte no cobra mensualidades de compras a meses."
- **Actions:**
  - "Pagar este periodo" → `/new-entry` transfer prefilled.
  - "Registrar intereses" → `/new-entry` expense prefilled.
  - Rows open the movement detail.
  - Plan rows open `/planning/debts/[id]`.
  - "Ver todos en el historial" opens Historial.
  - Tabs update `?tab=`.
  - Pull to refresh.
- **States:** Loading. Errors, including "No encontramos este periodo.", show the generic load-error state. Reloads on any movement change.
- **Notes:** The segmented control's accessibility label is "Gastos" (the first tab's label).

### Bank connection

#### Conectar banco — `/connect-bank`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/connect-bank/connect-bank-screen.tsx` (steps in `screens/connect-bank/components/*` (`connect-steps.tsx` switches them), origin from `use-connect-origin.ts`, state from `hooks/use-bank-connect-flow.ts` wrapping `BankConnectFlow` from `@finnit/bank-connect` in the user's language)
- **Reached from:**
  - "Agregar cuenta" → "Conectar mi banco"
  - Dashboard welcome / empty "Conectar banco"
  - Historial empty state
  - Nuevo movimiento with no accounts
  - Analytics empty state
  - Settings: movements section (and Bancos)
  - `appHref` for `/settings/banks/connect`
- **Purpose:** Connect a bank through Syncfy and choose what each bank account imports into.
- **Contents:**
  - Shared `Screen` header "Conectar banco" with the back arrow; the steps on a `Card` (same structure and `bankConnect.*` copy as the web's `components/bank-connect/`).
  - Steps:
    - **consent:** "Antes de conectar tu banco", 3 points (credentials go straight to Syncfy; only chosen accounts are kept; you can disconnect), the agreement line. Buttons "Aceptar y continuar" and "Cancelar".
    - **loading:** Finnit spinner with "Cargando bancos…", "Importando tus movimientos…" or "Guardando la conexión en Finnit…".
    - **pickBank:** "Elige tu banco", search "Buscar banco", bank rows; banks that need Syncfy's widget show a globe and "Por ahora, solo desde la web". No match: "No encontramos bancos con “{query}”.".
    - **credentials:** the bank's name, "Usa los datos con los que entras a tu banca en línea.", an alert with the bank's message, Syncfy-defined fields (text, password with show/hide, or select). Buttons "Conectar" and "Cambiar de banco".
    - **connecting:** the bank name, a Syncfy status message and "Esto puede tardar hasta un minuto. No cierres esta pantalla.".
    - **twofa:** "Verificación de {bank}" / "Tu banco pide un dato adicional para continuar." with the fields (code + captcha, image or label choices, QR). Button "Continuar", or "Ya lo hice" when only an external action is needed.
    - **linkAccounts:** "¿Qué cuentas quieres importar?" / "Encontramos {n} cuentas en {bank}…". One row per bank account: name, type and "•••• {mask}", balance; "Ya ligada", or a select (sheet "¿Qué hacemos con {name}?") with "Crear cuenta en Finnit", each Finnit account ("Ligar a una cuenta existente") and "No importar". Alert "No pudimos cargar tus cuentas de Finnit; por ahora solo puedes crear cuentas nuevas." when they fail. Button "Importar movimientos" (or "Terminar" when nothing is imported).
    - **done:** "Listo, conectamos {bank}" / "Importamos {n} cuentas…". Button "Ver mis cuentas" when opened from Cuentas, "Listo" otherwise (both go back where it was opened), and "Ver movimientos" when something was imported.
    - **needsWidget:** "Conéctalo desde la web", with text that depends on whether the login had started. Buttons "Elegir otro banco" and "Cerrar".
    - **error:** "No pudimos conectar tu banco" with the message. Buttons "Intentar de nuevo" or "Elegir otro banco", and "Cerrar".
- **Actions:**
  - Back, Cancel or Close: goes back, or to `/accounts` (`/settings` when opened from settings) when there is no back.
  - The origin is `?from=accounts|banks` when the link passes it, otherwise the screen under it in the stack.
  - After linking: `emitTransactionsChanged()` + `requestWidgetSync()`.
  - Leaving the screen cancels any login in progress.
  - Non-password values are kept in memory to prefill a retry.
- **States:** Loading while `bankSyncAvailable` is asked; when it's false, "La conexión con bancos no está disponible por ahora" with "Cerrar" instead of the flow. Loading and error steps from the flow, with Syncfy code messages from `@finnit/bank-connect` in the user's language (e.g. 401, 509).
- **Notes:** No Syncfy widget in the app (no WebView): widget-only banks and checks are connected from the web.
  - "needsWidget": the mobile app has no Syncfy widget fallback. The copy says "Por ahora… solo se puede conectar desde la versión web de Finnit. Estamos trabajando para traerlo a la app."

## 4. Pagos, Planeación and Análisis

### Pagos

#### Pagos (tab «Pagos») — `/payments`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/payments/payments-screen.tsx` (+ `tabs/payments-tab.tsx`, `components/payments-calendar.tsx`, `components/recurring/payment-filters-bar.tsx`, `payment-list-item.tsx`)
- **Reached from:** Más → "Pagos"; Inicio → "Próximos pagos" → "Ver todos"; the tour; old `/calendar` and `/recurring` links
- **Purpose:** What is still due this month (recurring and loan payments), with a calendar, filters and per-payment actions.
- **Contents:**
  - Header with "?" help.
  - Fixed tabs: "Pagos" | "Recurrentes" | "Sugeridos" | "Resumen".
  - Foldable calendar: event dots, "Mes anterior" / "Mes siguiente", "Hoy".
  - Filters:
    - "Buscar pago"
    - "Tipo" and "Cuenta" (sheets with "Listo")
    - "Mostrar pagados"
    - "Quitar filtros" and the count
  - Tapping a day: "Pagos del {fecha}" with "Ver todo el periodo".
  - Card cut-off and due-date rows.
  - Payment cards:
    - Status badge: "Por pagar", "Pagado", "Pagado sin gasto", "Omitido", "No pagado" / "Vencido", "Recordatorio".
    - Or a reconciliation badge: "Sin gasto ligado", "Coincidencia por confirmar", "Por registrar".
    - "¿Es este cargo? …"
- **Actions:**
  - Tapping a card opens:
    - "Pagar a {nombre}" for an open personal-loan payment
    - the debt detail for other loan payments
    - the recurring detail for everything else
  - Buttons by state:
    - Open: "Marcar pagado", "Omitir"
    - Paid or skipped: "Reabrir"
    - Paid without an expense: "Ligar gasto" and "Reabrir"
    - To confirm: "Sí, es este" / "No es"
- **States:** Loading, error and three empty states.
- **Notes:**
  - The "Conciliación pendiente" group heading isn't shown on mobile.
  - "Ocultar calendario" is unused.
  - "Ocultar montos" isn't applied.

#### ¿Cómo pagaste {name}? (sheet "Marcar pagado")

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/recurring/pay-choice-sheet.tsx`
- **Contents:**
  - "Registrar el gasto"
  - "Ligar a un gasto que ya registré"
  - "Solo marcarlo como pagado" (not for loans), with the confirmation "¿Marcarlo sin un gasto?"
- **Actions:**
  - "Registrar el gasto" → `/new-entry` with the payment linked ("Pagar a …" for personal loans).
  - "Ligar a un gasto que ya registré" → "Ligar un gasto existente".

#### Ligar un gasto existente (sheet)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/loan-links/link-expense-sheet.tsx`
- **Contents:**
  - Search "Buscar por descripción"
  - Matches tagged "Menciona el préstamo" / "Mismo monto"
  - "Ligar gasto"
- **States:** "Buscando…", error with "Reintentar", and two empty states.

#### Pagar a {nombre} (sheet)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/debts/lender-payment/lender-payment-sheet.tsx`
- **Contents:**
  - "Te falta {monto}"
  - "¿Qué pagos cubre?" with a preview and "Aplicar lo que sobra a"
  - "Monto", "Fecha del pago", "¿De qué cuenta salió?", "Categoría (opcional)"
- **Actions:** "Registrar pago" / "Ligar gasto".
- **States:** Skeleton, error, and "No le debes nada a {nombre}."

#### Reabrir pago (sheet)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/debts/lender-payment/lender-reopen-sheet.tsx`
- **Contents:** "¿A qué pago lo pasamos?" and "Reabrir y mover".

#### Recurrentes (tab) — `/payments?tab=recurring`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/payments/tabs/recurring-tab.tsx`
- **Contents:**
  - "+" in the header ("Nuevo pago recurrente")
  - Search
  - Filters: "Estado", "Tipo", "Cuenta", "Ordenar"
  - Chips and the count
  - Cards:
    - type, frequency and amount, with "≈ … al mes"
    - badges: "En pausa", the tracking mode
    - installment progress
    - next payment
- **Actions:**
  - Tapping a card opens its detail.
  - "⋮": "Ver detalle", "Editar", "Pausar" / "Reanudar", "Eliminar".
- **States:** Empty "Aún no tienes pagos recurrentes", and no filter matches.
- **Notes:** The filters aren't kept in the URL.

#### Nuevo / Editar pago recurrente (sheet)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/recurring/expense-form-sheet.tsx`
- **Contents:**
  - "Nombre", "Tipo", "¿Cómo lo registramos?"
  - "Frecuencia" / "Cada", "Primer pago", "Último pago (opcional)"
  - "Monto" / "Moneda" (locked when editing), "El monto varía"
  - "Se cobra en otra moneda"
  - "Número de pagos" / "Pagos ya hechos" (MSI only)
  - "Cuenta o tarjeta", "Categoría", "Texto en tu banco", "Notas"
- **Actions:** "Crear pago" / "Guardar".
- **Notes:** "Registrar como préstamo" and "Agregar pago sugerido" exist in the messages but aren't used.

#### Sugeridos (tab) — `/payments?tab=suggestions`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/payments/tabs/suggestions-tab.tsx`
- **Contents:** Detected recurring payments, with "Visto # veces" and "Clasificado con IA".
- **Actions:** "Agregar" (saves at once) and "Descartar".
- **States:** Loading, error and empty.
- **Notes:**
  - "Agregar" doesn't open the form to review it first.
  - "Parece un préstamo" and "Confianza" aren't shown.
  - Offline behaviour is unclear (no local resolver).

#### Resumen (tab) — `/payments?tab=summary`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/payments/tabs/summary-tab.tsx`
- **Contents:**
  - Filters "Cuenta" / "Tipo"
  - Cards "Por pagar", "Pagado", "Gasto fijo mensual"
  - "Próximos 6 meses" (tap a month for its breakdown)
  - "Avance de {mes}"
  - "Gasto fijo por tipo" / "por cuenta"
- **Notes:** The filters aren't kept in the URL. "Ocultar montos" isn't applied.

#### {Payment name} (recurring detail) — `/payments/[expenseId]`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/recurring-detail.tsx`
- **Contents:**
  - Card with the amount and "≈ … al mes"
  - "Monto", "Periodicidad", "Próximo pago", "Cuenta", "Categoría", "Seguimiento"
  - "Lo cobrado cada mes" (12 months)
  - "Próximos pagos"
- **Actions:** "Editar", "Pausar" / "Reanudar", "Eliminar".
- **Notes:**
  - Upcoming payments are read-only here (no "Marcar pagado").
  - There's no "not found" state.

### Planeación

#### Presupuestos — `/planning/budgets` (hidden on mobile)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/budgets.tsx` (+ `components/budgets/*`)
- **Reached from:** Only a link or a notification (`HIDDEN_ON_MOBILE`).
- **Contents:**
  - Month switcher.
  - With a budget: "Editar", "Eliminar", "Gastado este mes", "Alertas", "Gastos que no cuentan en ningún tope", "Topes por categoría".
  - Without one: "Crear presupuesto", "Copiar de {mes}", and a suggestion with "Usar sugerencia".
- **Notes:** If `budgetSummary` fails, the screen stays blank.

#### Presupuesto de {mes} (sheet)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/budgets/budget-sheet.tsx`
- **Contents:**
  - "Límite del mes (opcional)"
  - "Topes por categoría", "Agregar categoría"
  - Sum of caps and the warning when the limit is lower

#### Deudas — `/planning/debts`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/debts.tsx`
- **Reached from:** Más → "Deudas"; Inicio → "Ver deudas"
- **Contents:**
  - "+" ("Nueva deuda") and "?" help.
  - Tabs: "Resumen" | "Préstamos (n)" | "Tarjetas (n)", with "Mostrar liquidadas".
  - Resumen: "Total que debes", "Pagos mínimos al mes", "Tasa promedio", "Deuda actual por tipo", "Cómo bajará tu deuda".
  - Debt cards:
    - name, lender and badges ("Liquidada", "Vencida")
    - "Te falta pagar", bar, rate and minimum
    - "Próximo pago"
- **Actions:**
  - Tapping a card opens its detail.
  - "+" → `/new-debt`.
- **Notes:**
  - `includeMsi` is always off: the "Incluir MSI de tarjetas" toggle isn't shown.
  - No pagination (100 debts at most).
  - **A debt can't be deleted anywhere in the app.**

#### {Debt name} (debt detail) — `/planning/debts/[id]`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/debt-detail/debt-detail-screen.tsx` (+ `tabs/*`, `components/*`)
- **Reached from:**
  - Deudas
  - Pagos or Inicio (a loan's payment)
  - A card's "Compras a meses" tab
  - A card period
  - After creating the debt
- **Contents:**
  - Summary:
    - "Te falta pagar" and "⋮"
    - "% pagado"
    - "Próximo pago" / "Pago vencido"
    - "Deuda total", "Pagado"
  - Tabs, depending on the type:
    - "Detalles": the loan's data and "Editar". Card purchases also get notes with "Ver gasto de la compra" / "Ver abono del banco".
    - "Pagos": schedule with "Ocultar pagados", "Filtros", statuses and a "⋮" per row.
    - "Compras (n)" / "Préstamos (n)": "Agregar compra" / "Agregar préstamo", purchase cards with "⋮".
    - "Registrados (n)": payments recorded, with "Quitar pago" on historical ones.
- **Actions:**
  - Summary "⋮": "Registrar pago", "Agregar compra" / "Agregar dinero".
  - Row "⋮": "Pagar", "Ver lo que incluye", "Editar mensualidad", "Cambiar fecha", "Ligar gasto", "Ver gasto", "Reabrir", "Desligar".
  - Purchase "⋮": "Ver pagos", "Editar", "Eliminar".
- **Notes:**
  - No "Eliminar deuda".
  - No "Pagos detectados en tus movimientos" and no progress charts (they are on the web).
  - Filters reset when the screen opens.

#### Debt detail sheets

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **Files:** `screens/debt-detail/components/debt-sheets.tsx`, `purchase-sheets.tsx`, `row-sheets.tsx`
- **Contents:**
  - "Registrar pago" (new payment or existing expense; for loans that hold several purchases: "¿Qué pagos cubre?" and what happens to the leftover)
  - "Pagar a {nombre}"
  - "Agregar al préstamo" / "Agregar compra" / "Editar préstamo" / "Editar compra"
  - "Editar préstamo" (loan data)
  - "Pagos de {compra}" (installments, "Actualizar el total" / "Repartir entre los pendientes")
  - "Pago {n} de {total}"
  - "Pago del {fecha}"
  - "Mensualidad {n} de {total}"
  - "Cambiar fecha del pago"
  - "Ligar un gasto existente"
  - "Desligar el gasto"
  - "Reabrir pago"
  - "Filtrar pagos"
- **Notes:** The mensualidad editor doesn't offer "Mover las siguientes…" (`editInstallment.shift`).

#### Nueva deuda — `/new-debt`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/new-debt/new-debt-screen.tsx` → `components/new-debt-form.tsx`
- **Reached from:**
  - "+" in Deudas
  - A card's "Nueva compra a meses"
  - The debts guide's "Agregar una deuda" / "Agregar una compra a meses"
  - A card expense's detail (prefilled)
- **Contents:** "Tipo": "Banco o financiera" | "Personal" | "Compra a plazos" | "Compra a meses" | "Otra deuda". Each type has its own fields:
  - Banco or Compra a plazos:
    - amount, date, opening fee
    - "Cómo se paga": number of payments, frequency, how the interest is known, first payment, preview
    - "Pagos que ya hiciste"
    - "¿Qué pasó con el dinero?"
    - "Cuenta con la que pagas"
    - The merge suggestion "Ya tienes «X» con Y"
  - Personal:
    - lender (contact)
    - optional amount and total
    - "Hay un pago acordado"
    - "¿Cómo te prestó?"
    - "¿Cuándo hay que pagarlo?"
    - repeatable "Pagos que ya hiciste"
  - Compra a meses:
    - card, concept, date, total
    - "Meses" (3–24 / "Otro")
    - "Intereses"
    - editable "Mensualidades"
    - "Mensualidades ya cargadas…"
    - On a manual card without a linked purchase or reversal: "¿Lo que falta ya está en el saldo de la tarjeta?" with "Sí, ya está" / "No, agrégalo" (required: "Elige si lo que falta ya está en el saldo.")
  - Otra deuda: amount, rate, minimum payment, dates, account.
- **Actions:**
  - "Cancelar"
  - "Registrar préstamo" / "Registrar compra a meses" / "Registrar deuda" → opens the new debt
- **Notes:**
  - On the web only: fee per payment, edited deposit amount, "¿En qué se usó?" and the payments' category.
  - If the form's data fails to load, the spinner never ends.

#### Metas de ahorro — `/planning/goals` (hidden on mobile)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/goals.tsx`
- **Contents:**
  - "Ahorrado", "Avance promedio", "Aportación sugerida"
  - Cards with a progress ring, status, "Faltan …" and a projection
- **Actions:** "Nueva meta" / "Crear mi primera meta"; tapping a card opens its detail.
- **Notes:** Hidden from the menu. "Requieren atención" and "Recomendaciones" aren't shown.

#### Nueva / Editar meta (sheet)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/goals/goal-sheet.tsx`
- **Contents:** "Nombre", "Monto meta", "Fecha límite (opcional)", "¿Ya tienes algo ahorrado?"
- **Notes:** No currency field.

#### {Goal name} (detail) — `/planning/goals/[goalId]`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/goal-detail.tsx`
- **Contents:**
  - Progress, "Editar" / "Eliminar"
  - "¿Cuándo llego?"
  - "Aportaciones (#)" with a form, a list and delete
- **Notes:**
  - The projection isn't interactive (no "Aportación mensual").
  - There's no "not found" state.

#### Simulador ¿Y si…? — `/planning/simulator` (hidden on mobile)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/simulator.tsx`
- **Contents:**
  - "Hoy"
  - Figures with and without the scenario
  - "Saldo mes a mes"
  - "Meses a proyectar" (6 / 12 / 24 / 36)
  - "Ingresos" (% or a new amount)
  - "Pago extra a deudas"
  - "Restablecer"
- **Notes:**
  - Hidden from the menu.
  - "Gastos mensuales", "Gasto único" and "Ver tabla" aren't there.
  - The chart has no legend or axes.

### Análisis

#### Análisis — `/analytics`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/analytics.tsx` (+ `components/analytics/*`, `components/recurring/analytics/*`)
- **Reached from:** Más → "Análisis"
- **Contents:** In order:
  1. Month switcher.
  2. "Gasto del mes".
  3. "Tasa de ahorro".
  4. "Ingresos vs gastos".
  5. "Gastos por categoría".
  6. "Flujo de caja" → "Proyección de saldo".
  7. "Pagos recurrentes":
     - "Gasto fijo al mes"
     - "Por categoría" / "Por tipo" donuts
     - "¿Qué podrías recortar?" (questionnaire, AI analysis, levels "Esencial" / "Se puede reducir" / "Prescindible", "Pago por pago")
- **Actions:** Change month; "Empezar" / "Volver a contestar"; "Analizar de nuevo" / "Analizarlos".
- **States:** Empty "Aún no hay datos para analizar" with "Conectar banco".
- **Notes:**
  - No "?" help.
  - "Ver como tabla" isn't used.
  - "Ocultar montos" isn't applied.

#### ¿Qué podrías recortar? (questionnaire sheet)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `components/recurring/analytics/essentials-questionnaire-sheet.tsx`
- **Contents:** 8 questions ("Pregunta n de 8"), then "Analizar mis pagos".

### Cross-cutting

- **"Ocultar montos" and the privacy PIN only apply on Inicio and the advisor.** Pagos, Deudas, Metas, Simulador and Análisis show amounts even when they're hidden.
- **Offline:** every screen shows the sync cloud. "Sugeridos", the essentials questionnaire and the AI analysis have no local resolver.

## 5. Configuración

#### Configuración — `/settings`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/settings/settings-screen.tsx` (+ `screens/settings/sections/*`)
- **Reached from:** Más → "Configuración"; Perfil → "Configuración"
- **Contents:** In order:
  1. Profile card
  2. "Bancos": "Bancos conectados" (with bank sync off for the platform: hidden; its page opened from a link shows "La conexión con bancos no está disponible", "Por ahora no puedes conectar bancos. Agrega tus cuentas a mano con su saldo de hoy y registra tus movimientos." and "Ir a Cuentas")
  3. "Movimientos":
     - "Categorías"
     - "Nombres automáticos"
     - "Clasificar movimientos"
     - "Modo compacto en transferencias" (switch)
     - "Mostrar modo de sincronización" (switch)
  4. "Notificaciones":
     - Permission row ("Activar" or "Abrir configuración")
     - Switches "Tarjetas", "Pagos", "Bancos", "Movimientos" ("Soporte" for admins)
  5. "Seguridad": "Crear/Cambiar PIN de privacidad", "Bloquear ahora"
  6. "Cuenta":
     - "Contraseña"
     - "Conectar cuenta de Google"
     - "Conectar cuenta de Apple"
     - "Aviso de privacidad"
     - "Ayuda y soporte"
     - "Eliminar mi cuenta"
  7. "Apariencia": "Idioma", "Modo de color", "Fuente: Ubuntu"
  8. "Ayuda": "Guías" ("Cómo configurar cada parte de Finnit.", one row per guide with its summary, opening `/guide/<key>`; "Mostrar «Configura tu cuenta» en Inicio" once hidden), then "Ver el tutorial de nuevo"
  9. "Cerrar sesión"
  10. Footer with the version and update
- **Actions:**
  - Rows open their screens or sheets: PIN, password, link/unlink Google and Apple, privacy and support in the in-app browser.
  - Deleting the account asks for confirmation.
  - Language is saved to the account.
- **States:** Notifications offline: switches disabled with a message.
- **Notes:**
  - "Fuente: Ubuntu" does nothing.
  - "Tema" isn't here (only in Perfil).
  - "Categorías" promises "Crea las tuyas" but that screen can't create.
  - Unused messages: `biometrics`, `weeklySummary`, `version`.
  - No "?" help and no pull to refresh.

#### Nombres automáticos — `/settings/aliases`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/aliases/aliases-screen.tsx`
- **Reached from:** Configuración → "Nombres automáticos"
- **Contents:**
  - "Clasificar movimientos"
  - Count
  - Cards with:
    - name and badges ("Protegido", "Privado", "Inactivo")
    - pattern, category, matches and priority
    - "Va a mi cuenta …"
    - this month's and this year's figures
    - the active switch
- **Actions:**
  - "+" in the header, or "Nuevo nombre automático" in the empty state: opens the "Nuevo nombre automático" sheet
  - Tap a card or "Editar": opens "Editar nombre automático" (a locked one → `/privacy-unlock`)
  - The sheet (`components/alias-sheet.tsx`): "Cómo buscar", "Texto del banco a buscar", "Sugerir con IA" (online, once the preview finds movements), "Vista previa" (live, also offline), "Nombre que se mostrará", "Categoría (opcional)", "Va a mi cuenta (opcional)", "Privado", "Proteger con PIN" (only with a PIN), "Opciones avanzadas" (Prioridad, Activo). Saving a protected one while locked hides the sheet, asks the PIN and shows it again with what was typed.
  - Switch on/off (locked → `/privacy-unlock`)
  - "Ver movimientos"
  - "Eliminar" with confirmation, or "Desbloquear" when locked
- **States:** Loading, error and empty ("Aún no tienes nombres automáticos").
- **Notes:**
  - The learned rules aren't shown.

#### Categorías — `/settings/categories`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/categories/categories-screen.tsx` (+ `components/`)
- **Contents:**
  - "Gastos" / "Ingresos"
  - Groups with subcategories: badges "Tuya" / "No cuenta en sumas", movements this month, a show/hide switch and "⋮"
- **Actions:**
  - "+" in the header: "Nueva categoría" sheet (kind starts as the open tab)
  - Tap one of the user's own: "Editar categoría" sheet
  - "⋮": "Editar" and "Eliminar" (the user's own), "Agregar subcategoría en {name}" (main categories, also the catalog's)
  - The sheet: "Nombre", "Tipo" (main categories), "Dentro de", "No cuenta en sumas", "Icono" ("Automático (por el nombre)" or one of the icons)
  - "Eliminar": lists what uses it; when in use, "Pasarlos a" picks where it all moves ("Mover y eliminar")
  - Hide or show a category
  - "No contar en sumas" / "Contar en sumas" (only on the user's own categories)
- **Notes:**
  - Catalog categories can only be hidden or shown (and get subcategories).
  - There's no empty state (the catalog always fills both tabs).

## 6. Asesor

#### Asesor (conversations) — `/advisor`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/advisor/advisor-list-screen.tsx`
- **Reached from:** Más → "Asesor" (flag); Inicio's health card
- **Contents:**
  - "Nueva conversación" (also as a "+" in the header)
  - "Conversaciones" with "⋮" ("Cambiar nombre", "Borrar")
  - "Ver más"
  - "Borrar todas"
  - The disclaimer
- **States:**
  - Flag off → `/dashboard`.
  - Gates: "Sin conexión", "El asesor no está disponible", "El asesor está en pausa", and consent ("Antes de empezar" → "Aceptar y continuar" / "Ahora no").
  - Empty: "Aún no tienes conversaciones."
- **Notes:** Errors when deleting or loading more are swallowed (no toast).

#### Chat — `/advisor/[id]` (`new` for a new one)

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/advisor/advisor-chat-screen.tsx` (+ `components/`, `blocks/`)
- **Contents:**
  - Empty: "¿En qué te ayudo?" with 9 suggestions (among them "¿Cuánto puedo gastar al mes?" and "¿Cuánto puedo gastar para cumplir mi meta de ahorro?").
  - Bubbles with rich text, blocks and progress; message text at 16 pt (`text-base`), the composer too.
  - Once the chat has messages, a row of shortcuts over the composer (`components/quick-actions.tsx`): "Ver opciones" (a sheet "Puedes preguntarme" with the same suggestions) and "Gasto para mi meta de ahorro" (asks for the monthly spending plan at the user's savings goal, or the suggested rate).
  - Notes: "Detuviste la respuesta.", "No pude terminar la respuesta.", "Esta respuesta aún se está escribiendo…".
  - Error box with "Reintentar" / "Cancelar".
  - Composer "Escribe tu pregunta…" with "Enviar" / "Detener" and the disclaimer.
- **Actions:**
  - Send, stop and retry.
  - "Ver opciones" opens the suggestions again; picking one sends it (or fills the composer for "¿Puedo comprar algo de $X?").
  - Blocks: open full screen, "Ver todo (N)".
  - Question chips.
  - Actions: "Confirmar" / "Descartar", and "Ver" afterwards.
- **States:**
  - Offline: composer disabled.
  - Quota: "Te quedan N mensajes…"; when used up, disabled with the reset date.
  - "Ocultar montos" and the locked PIN mask the blocks.
  - Income simulation ("¿y si Howdy me paga 4,000 USD?", "¿si perdiera mi trabajo?"): a "Simulación de ingreso" block (Hoy vs Simulación) and "Ingresos simulados"; until the user asks for their actual figures, blocks built on the simulated income carry a "Simulación" pill.

#### Block full screen — `/advisor-block?key=`

- [ ] **Ready**
- **Missing:** 
- **Extra:** 
- **File:** `screens/advisor/advisor-block-screen.tsx`
- **States:** Stale key: "Este bloque ya no está disponible…"

## 7. Redirect-only routes (no UI)

- `/calendar` → `/payments` (keeps `tab=summary`)
- `/recurring` → `/payments` with the matching tab (`tab=analytics` → `/analytics`)
- `/transactions/categorize` → `/history?review=1&month=all`
