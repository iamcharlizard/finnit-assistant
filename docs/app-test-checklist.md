# Checklist de pruebas de la app móvil

Qué probar en la app desde el commit `75ff451` (#42), con lo que llegó en:
- **#43**: pantalla Pagos, registrar/ligar/marcar pagado, conciliación y calendario en Inicio;
- **#45**: scripts de instalación, arreglos y menús;
- **#46**: reiniciar los datos locales al instalar.

Lo que depende del modo sin conexión tiene su propio plan: [offline-test-plan.md](./offline-test-plan.md) (bloques 19–23).

## Antes de empezar

- La Debug habla con la API de `.env.local` (hoy **testing**). Testing debe tener desplegado el #43, con la migración `20261205090000_recurring_reconciliation`.
- Instala con `pnpm app:install` → iOS → Debug → Device y contesta **"Yes, start clean"** (prueba el #46 y arranca con datos limpios). Luego `pnpm start` y abre la app desde su pantalla de desarrollo.
- Pasos completos de instalación: [apps/finnit-app/README.md](../apps/finnit-app/README.md).

## 1. Instalación y arranque (#45, #46)

- [ ] `pnpm app:install` pregunta: sistema operativo → build → dónde. Con Debug **no** pregunta el entorno y avisa a qué API apunta `.env.local`. Al final pregunta si reiniciar los datos locales.
- [ ] Con "Yes, start clean": al abrir, pide login y baja todo de nuevo.
- [ ] Al cerrar y abrir la app otra vez, no vuelve a pedir login.
- [ ] `pnpm start` pregunta si la Debug está instalada. Si contestas "No", te da el comando para instalarla y no arranca.
- [ ] En la terminal ya no salen errores de la versión web (`wa-sqlite.wasm`, `react-dom-server`, `@expo/ui`) ni el de `forward() must only be called once`.
- [ ] Release:
  - corre `LANG=en_US.UTF-8 pnpm prebuild` y luego `pnpm app:install` → Release → production;
  - la app abre desde el ícono, sin `pnpm start`;
  - muestra los datos de producción.

## 2. Inicio (#43)

- [ ] Después de registrar un gasto o ingreso, el saldo de Inicio cambia sin jalar para actualizar.
- [ ] "Próximos pagos" tiene el selector **Lista / Calendario**, y la app recuerda la opción al volver a abrirse.
- [ ] En Calendario:
  - tocar un día muestra sus pagos;
  - "Mostrar el mes" regresa a la vista del mes;
  - las flechas cambian de mes.
- [ ] Tocar un pago del calendario abre ese día en **Pagos**.

## 3. Jalar para actualizar (#43, #45)

- [ ] Al terminar, en cualquier pantalla, sale un aviso: "Actualizado", "Sin conexión", "sigue en segundo plano" o un error.
- [ ] En **Cuentas y tarjetas**, el logo se va al terminar y no se queda encima de las tarjetas.
- [ ] En **Historial**, el logo nunca dura más de ~12 s aunque la carga tarde.
- [ ] En modo avión sale el aviso de sin conexión.

## 4. Pantalla Pagos (#43)

- [ ] El menú dice **Pagos**. Los enlaces viejos a Recurrentes y Calendario llevan aquí.
- [ ] Tiene las pestañas **Pagos · Recurrentes · Sugeridos · Resumen**.
- [ ] **Pagos**:
  - [ ] el calendario del mes se puede plegar;
  - [ ] por defecto muestra solo los pendientes, ordenados por fecha;
  - [ ] "Mostrar pagados" agrega los pagados;
  - [ ] funcionan el buscador y los filtros de tipo y cuenta.
- [ ] **Recurrentes**:
  - [ ] cada recurrente tiene ⋮ con editar, pausar, eliminar y ver detalle;
  - [ ] se puede crear uno nuevo.
- [ ] **Editar un recurrente**: se pueden cambiar nombre, periodicidad, monto, cuenta, categoría y el **monto y la moneda original** (por ejemplo, USD).
- [ ] **Detalle de un recurrente**: muestra sus datos, la gráfica de lo cobrado por mes y los próximos pagos.
- [ ] **Sugeridos** funciona igual que antes.
- [ ] **Resumen** muestra sus gráficas, con filtros de cuenta y tipo.
- [ ] Al final de **Análisis** aparece la sección de pagos recurrentes (esenciales y por categoría).

## 5. Marcar pagado (#43)

- [ ] "Marcar pagado" abre tres opciones.
- [ ] **Registrar el gasto**:
  - [ ] abre el formulario con la banda "Pago de Netflix · fecha" y los datos prellenados;
  - [ ] al guardar, el gasto aparece en Historial y el pago queda pagado y ligado.
- [ ] **Ligar a un gasto existente**: muestra el buscador con candidatos. Al elegir uno, el pago queda pagado con ese gasto.
- [ ] **Solo marcar**: pide confirmación con la advertencia de que no se registrará ningún gasto. El pago queda como "pagado sin gasto".
- [ ] Un pago de préstamo no ofrece "Solo marcar".
- [ ] Formulario general de gasto → "Avanzado" → **"Es el pago de…"**:
  - [ ] lista pagos recurrentes y de préstamos;
  - [ ] al elegir uno, rellena los campos vacíos;
  - [ ] al guardar, el pago queda pagado (si es de un préstamo, como pago de la deuda).
- [ ] Repite las tres opciones en modo avión. Al volver la conexión, se suben sin errores.

## 6. Conciliación pendiente (#43)

- [ ] Un pago pagado sin gasto muestra **Sin gasto ligado** y la acción de ligar.
- [ ] Un pago vencido en una cuenta manual (sin banco) muestra **Por registrar**.
- [ ] **Coincidencia por confirmar** aparece después de una sincronización bancaria con un cargo dudoso. Mientras la sincronización esté apagada en producción no aparece.
  - [ ] Confirmar liga el cargo.
  - [ ] Descartar quita la sugerencia.
- [ ] Al guardar a mano un gasto parecido a un pago pendiente, pregunta **"¿Es el pago de…?"** antes de cerrar el formulario. También en modo avión.

## 7. Historial y movimientos (#45)

- [ ] Las tarjetas de movimientos y de transferencias **no tienen ⋮**.
- [ ] Tocar una tarjeta abre el detalle con todas sus acciones.
- [ ] En una transferencia, tocar un lado abre su detalle. En modo compacto, tocar la tarjeta abre el lado de salida.
- [ ] En el detalle de un lado de una transferencia está **"Eliminar transferencia"**. Pide confirmación, cierra el detalle y recarga el historial.
- [ ] "Eliminar" (del movimiento) sigue funcionando por separado.

## 8. Detalle de cuenta (#45)

- [ ] En una cuenta de débito o efectivo ya no aparece la lista de movimientos.
- [ ] El botón **"Ver movimientos"** (bajo Saldo y Balance previsto) abre el Historial filtrado por esa cuenta.
- [ ] Las tarjetas de crédito conservan su pestaña Movimientos.
- [ ] Al registrar un gasto en una cuenta, su saldo cambia en el teléfono.

## 9. Cambio de entorno (#45, #46)

- [ ] Instala la Release con production e inicia sesión. Luego instala la Debug (`.env.local`, testing) **sin** reiniciar los datos:
  - [ ] baja su propia copia, con los saldos de testing;
  - [ ] un gasto registrado ahí mueve el saldo en el teléfono y solo aparece en testing.
- [ ] Al volver a instalar la Release, tiene los datos de producción y no aparece el gasto de testing.

## 10. Cambiar la cuenta de un movimiento (rama `fix/edit-movement-account`)

- [ ] En un gasto o ingreso registrado a mano, "Editar" muestra **Cuenta**. Al elegir otra cuenta, avisa que sale de una y entra a la otra.
- [ ] Al guardar, el saldo de la cuenta vieja sube (o baja, si era un ingreso), el de la nueva cambia al revés, y el movimiento aparece en la cuenta nueva.
- [ ] Con una cuenta en otra moneda, avisa que el movimiento quedará en esa moneda con el mismo monto, y el campo Monto muestra esa moneda.
- [ ] Un movimiento del banco, una transferencia o un ajuste **no** muestran Cuenta.
- [ ] Una compra a meses de una tarjeta, al cambiarla de cuenta, muestra el error "pertenece a su tarjeta".
- [ ] Un pago recurrente o de préstamo ligado se mueve y sigue ligado.
- [ ] Lo mismo en modo avión: se ve al momento y se sube al volver la conexión.
- [ ] En la web, el diálogo "Editar" del movimiento hace lo mismo.

## 11. Tarjeta de crédito y Efectivo (rama `feat/card-periods-cash-neutral`)

- [ ] La tarjeta **Efectivo** se ve en un tono neutro (gris del tema) en claro y oscuro y en cada paleta, nunca morada. En la web, al editarla no aparece "Diseño".
- [ ] En el detalle de una tarjeta de crédito, al subir, la tarjeta y su subtítulo se van y las pestañas se quedan fijas bajo el encabezado; al soltar cerca del inicio, la pantalla se acomoda con la tarjeta completa o sin ella.
- [ ] Resumen: Límite de crédito junto a Balance previsto, y Fecha de corte junto a Fecha de pago; los montos caben (se achican si hace falta).
- [ ] La pestaña se llama **Periodos**: chips de periodos y su resumen, sin el selector "Por periodo / Por mes".
- [ ] "Movimientos del periodo" abre una pantalla nueva con el resumen del periodo, sus cifras y sus movimientos.
- [ ] En un periodo cerrado (ej. 17 oct – 16 nov) aparece **"Pagos a este periodo"** con los pagos hechos después del corte y hasta la fecha de pago (ej. el del 1 dic), y su total es igual al "Pagado" del resumen.
- [ ] En el periodo en curso esos pagos ya no aparecen; una nota dice que los pagos hasta la fecha de pago anterior pagan el periodo anterior.

## 12. Widget (#43)

- [ ] Tocar el widget "Calendario y pagos" abre **Pagos** (no la ruta vieja del calendario).

## Lo que no se ve en la app

- La API ya no corrige el saldo de una cuenta conectada con un saldo viejo del banco (#45). Se podrá probar cuando la sincronización bancaria vuelva a encenderse en producción.
