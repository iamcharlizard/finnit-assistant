# Finnit — app móvil

App de Expo Router (Expo SDK 58, React Native 0.88) para iOS y Android. No tiene versión web: la web de Finnit es `apps/web`.

Todos los comandos se corren dentro de `apps/finnit-app`. Las preguntas que hacen se pueden saltar con opciones; `--help` las lista todas.

| Comando | Qué hace |
|---|---|
| `pnpm app:install` | Compila la app y la instala en un simulador o un dispositivo. Pregunta el sistema operativo, **Debug** o **Release**, dónde y el entorno. |
| `pnpm start` | Arranca el servidor de desarrollo para una build **Debug** ya instalada. |
| `pnpm prebuild` | Genera de nuevo los proyectos nativos `ios/` y `android/` (`expo prebuild --clean`). |

## Entornos

Cada entorno tiene su archivo con su propio `EXPO_PUBLIC_GRAPHQL_URL` (la API a la que habla la app):

- `local`: `.env.local`
- `testing`: `.env.testing`
- `production`: `.env.production`

Para crear uno, copia `.env.example`.

- **Debug y `pnpm start` usan siempre `.env.local`** (el script lo avisa y no pregunta el entorno). En desarrollo Expo mete en la app un módulo que lee los archivos `.env` directamente, así que `.env.local` ganaría sobre cualquier otro entorno. Para que la Debug hable con otra API, cambia `EXPO_PUBLIC_GRAPHQL_URL` en `.env.local` y arranca con `pnpm start --clear`.
- **Release pregunta el entorno.** La URL queda dentro de la app al compilar: para cambiarla hay que volver a instalar la Release.

## Reiniciar los datos locales

Al final de sus preguntas, `pnpm app:install` pregunta si quieres reiniciar los datos locales del dispositivo (`--reset-data` / `--keep-data`). Si dices que sí, la primera vez que abras esa instalación la app borra sus copias sin conexión y los archivos en cola, y cierra la sesión: empiezas desde el login y baja todo de nuevo. Solo pasa una vez por instalación. Los cambios que no se hayan subido se pierden.

Úsalo cuando cambies de entorno o cuando los datos del teléfono no cuadren con el servidor. En Debug, abre la app con el servidor que levantó `pnpm app:install`: si antes lo detienes y corres `pnpm start`, ese servidor no lleva la marca y no se reinicia nada.

## Cuándo hace falta prebuild

`ios/` y `android/` no están en git: se generan a partir de `app.json`, los plugins y las librerías nativas. Hay que correr el prebuild antes de instalar cuando:

- es la primera vez en esta máquina (o se borró `ios/` / `android/`);
- se agregó, quitó o actualizó una librería con código nativo (cualquier cambio de dependencias de la app, ante la duda);
- cambió `app.json` o algo en `plugins/`.

```bash
LANG=en_US.UTF-8 pnpm prebuild   # pod install necesita LANG en UTF-8
```

Un cambio solo de JavaScript o TypeScript no necesita prebuild: con Debug basta con que Metro recargue.

## Debug: desarrollar con el servidor

La build Debug no trae el JavaScript adentro. Lo pide al servidor de desarrollo (`pnpm start`), así que tiene recarga en vivo y herramientas de desarrollo.

1. Si toca prebuild (ver arriba), córrelo.
2. Instala la build Debug (una vez; de nuevo solo tras un prebuild o si instalaste una Release encima):

   ```bash
   pnpm app:install --os ios --debug --device      # o --simulator
   ```

3. Arranca el servidor:

   ```bash
   pnpm start --os ios --device                   # usa la API de .env.local
   ```

   Antes de arrancar pregunta si la build Debug está instalada. Si no, te dice qué instalar.

4. Abre la app:
   - **Simulador:** `pnpm start` la abre solo.
   - **iPhone:** en la misma red Wi-Fi que la Mac, abre Finnit y elige el servidor en su pantalla de desarrollo, o escanea el QR **desde esa pantalla**. La cámara del iPhone abriría el enlace en Safari, no en la app.

Después de cambiar `metro.config.js` o el CSS importado de los paquetes, arranca con `pnpm start --clear`.

Para probar el onboarding desde cero, instala con `--onboarding` (`pnpm app:install --debug --onboarding`) o arranca con `pnpm start --onboarding`: en cada arranque la app olvida que ya lo vio.

## Release: probar la app como la usará el usuario

La build Release trae el JavaScript adentro: funciona sola, sin `pnpm start`, y nunca abre el servidor de desarrollo.

1. Corre el prebuild si es la primera vez, si cambió alguna librería o si cambió `app.json` (ver arriba):

   ```bash
   LANG=en_US.UTF-8 pnpm prebuild
   ```

2. Instala la build Release con el entorno al que debe hablar:

   ```bash
   pnpm app:install --os ios --release --device --env production   # o --env testing
   ```

3. Abre Finnit desde su ícono.

Debug y Release usan el mismo identificador, así que una reemplaza a la otra en el dispositivo. Para volver a desarrollar después de instalar una Release, instala otra vez la Debug (paso 2 de Debug).

## Más

Cómo está hecha la app (pantallas, datos, tema, modo sin conexión, widget): la sección "Mobile App" de `CLAUDE.md` en la raíz del repo. Qué está hecho y qué falta por pantalla: `docs/features.md` → "App móvil".
