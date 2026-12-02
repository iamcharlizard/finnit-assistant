# Tablero de pantallas

El control del avance por pantalla: qué está hecho, qué revisaste tú y qué falta. El detalle por funcionalidad (API, móvil y web) está en [features.md](./features.md); qué probar después de los últimos cambios, en [app-test-checklist.md](./app-test-checklist.md).

**Cómo se usa**

- **Hecha** — la marca Claude al terminar una pantalla. ✅ = usa datos reales y tiene lo principal · 🟡 = existe pero le falta algo de "Pendientes" · ⏳ = no existe.
- **Revisada** — la marcas **tú**, con la fecha (`✅ 2026-12-05`), cuando la pruebas en el dispositivo o el navegador y te convence. Claude no la toca. Si una pantalla cambia mucho después de revisada, Claude agrega a sus pendientes "volver a revisar".
- **Pendientes** — lo que falta o los bugs que encuentres en esa pantalla, separados por `·`. Lo que no es de una sola pantalla va en [Pendientes generales](#pendientes-generales).

Última actualización: 1 de diciembre de 2026 (después de #43, #45 y #46).

## App móvil (`apps/finnit-app`)

| Pantalla | Hecha | Revisada | Pendientes |
|---|---|---|---|
| Login (contraseña, Google, "Mantener sesión iniciada") | ✅ | ⏳ | Google sin probar en dispositivo · Recuperar contraseña (no se envían correos) |
| Bienvenida y recorrido guiado | ✅ | ⏳ | Sin probar en dispositivo |
| Inicio (saldo, analíticas, cuentas, Próximos pagos con Lista / Calendario, deudas) | ✅ | ⏳ | — |
| Historial (búsqueda, filtros, por día, Por clasificar) | ✅ | ⏳ | — |
| Detalle de un movimiento (editar, también su cuenta; convertir, duplicado, cancelar, eliminar, eliminar transferencia) | ✅ | ⏳ | Adjuntos · Crear nombre automático desde el editor |
| Nuevo movimiento (gasto, ingreso, transferencia, pago de tarjeta, "Es el pago de…", "¿Es el pago de…?") | ✅ | ⏳ | Adjuntar comprobante al crear · Transferencia: proponer movimientos ya registrados |
| Escanear ticket | ✅ | ⏳ | Tickets pendientes · "¿Es este?" con coincidencias del ticket |
| Importar captura del banco | 🟡 | ⏳ | Verificar estado (features.md la marca pendiente, pero la pantalla y la cola sin conexión ya existen) |
| Cuentas y tarjetas | 🟡 | ⏳ | Diseño de la tarjeta al darla de alta · Editar · Archivar · "Actualizar saldo" · Gráfica de saldo diario |
| Detalle de cuenta ("Ver movimientos"; tarjeta de crédito con pestañas fijas Resumen, Periodos y Pagos a meses; Resumen con cifras en dos columnas) | 🟡 | ⏳ | Lo de Cuentas y tarjetas |
| Movimientos de un periodo de tarjeta (desde "Movimientos del periodo": resumen, "Pagos a este periodo" y sus cargos) | ✅ | ⏳ | — |
| Conectar banco | 🟡 | ⏳ | Pantalla vieja, sin migrar a `@finnit/ui-native` |
| Pagos (Pagos con calendario y filtros, Recurrentes, Sugeridos, Resumen) | 🟡 | ⏳ | Calendario solo en vista de mes · Sugeridos: ajustar una sugerencia antes de agregarla y guardarla como préstamo · "Coincidencia por confirmar" sin probar |
| Detalle de un pago recurrente (datos, cobrado por mes, próximos pagos, editar con moneda original) | ✅ | ⏳ | — |
| Análisis (con la sección de pagos recurrentes) | ✅ | ⏳ | — |
| Presupuestos | ✅ | ⏳ | — |
| Deudas | 🟡 | ⏳ | Plan de pago · Eliminar préstamos |
| Detalle de deuda | 🟡 | ⏳ | Candidatos de movimientos bancarios · Sin probar en dispositivo con datos |
| Nueva deuda | ✅ | ⏳ | — |
| Metas y detalle de meta | ✅ | ⏳ | Proyección con aportación editable |
| Simulador | 🟡 | ⏳ | Gastos mensuales y movimientos únicos del escenario |
| Estados de cuenta y detalle | 🟡 | ⏳ | Conciliar líneas (ligar, ignorar, crear) y confirmar |
| Notificaciones | ✅ | ⏳ | — |
| Configuración (idioma, apariencia, PIN, opciones de visualización, cerrar sesión) | ✅ | ⏳ | Editar perfil y foto |
| Perfil (hoja del avatar: tema, cerrar sesión) | ✅ | ⏳ | — |
| Categorías | 🟡 | ⏳ | Crear, editar y eliminar categorías propias |
| Nombres automáticos | 🟡 | ⏳ | Crear y editar con vista previa y sugerencia de IA |
| PIN de privacidad (desbloquear) | ✅ | ⏳ | — |
| Uso sin conexión (nube tachada, cambios pendientes, conflictos) | 🟡 | ⏳ | Seguir [offline-test-plan.md](./offline-test-plan.md) en dispositivo |
| Widget de iOS "Calendario y pagos" | 🟡 | ⏳ | Sin probar en dispositivo · Fechas de pago de tarjeta sin monto · Android no tiene |

## Web (`apps/web`)

| Pantalla | Hecha | Revisada | Pendientes |
|---|---|---|---|
| Landing pública y lista de espera (`/`) | ✅ | ⏳ | — |
| Login | ✅ | ⏳ | Recuperar contraseña (no se envían correos) |
| Inicio (con Próximos pagos en Lista / Calendario) | ✅ | ⏳ | — |
| Historial y Por clasificar | ✅ | ⏳ | — |
| Detalle de un movimiento (cajón / modal; editar, también su cuenta) | ✅ | ⏳ | — |
| Nuevo movimiento (con "Es el pago de…") | ✅ | ⏳ | — |
| Cuentas y tarjetas | ✅ | ⏳ | — |
| Detalle de cuenta | ✅ | ⏳ | — |
| Pagos (Pagos, Recurrentes, Sugeridos, Resumen) | ✅ | ⏳ | "Coincidencia por confirmar" sin probar |
| Análisis | ✅ | ⏳ | — |
| Presupuestos | ✅ | ⏳ | — |
| Deudas y detalle | ✅ | ⏳ | — |
| Préstamos y detalle (`/planning/loans`) | ✅ | ⏳ | Verificar si sigue en uso o ya lo cubre Deudas |
| Metas | ✅ | ⏳ | — |
| Simulador | ✅ | ⏳ | — |
| Estados de cuenta y detalle | ✅ | ⏳ | — |
| Notificaciones | ✅ | ⏳ | — |
| Configuración (perfil, apariencia, PIN, opciones de visualización) | ✅ | ⏳ | — |
| Restablecer PIN de privacidad | ✅ | ⏳ | — |
| Categorías | ✅ | ⏳ | — |
| Nombres automáticos | ✅ | ⏳ | — |
| Bancos y conectar banco | ✅ | ⏳ | — |
| Admin: Usuarios | ✅ | ⏳ | — |
| Admin: Lista de espera | ✅ | ⏳ | — |
| Admin: Configuración global (Inteligencia artificial, Bancos) | ✅ | ⏳ | — |

## Pendientes generales

**Datos y entornos**
- [ ] Registrar en producción los dos gastos que quedaron solo en testing: "Innecesario" $500 (28 nov) y HBO Max $119.50 (1 dic), de Mi Cuenta •8912.
- [ ] Mi Cuenta •8912 (producción) tiene abierto un ajuste "Diferencia con el banco" de +$2,202.52 (26 nov). Decidir si se queda o se corrige a mano.
- [ ] La sincronización bancaria está apagada en producción desde el 27 nov. Al encenderla, probar que ya no corrige el saldo con un saldo viejo del banco (#45).
- [ ] Desplegar en producción la API con #43 y #45 (migración `20261205090000_recurring_reconciliation`).

**Pruebas**
- [ ] Probar en el iPhone: [app-test-checklist.md](./app-test-checklist.md) y [offline-test-plan.md](./offline-test-plan.md).
- [ ] Probar la build Release (`pnpm prebuild` + `pnpm app:install` → Release).
- [ ] Probar en Android (`pnpm app:install` → Android): nunca se ha probado.
- [ ] Tests faltantes en la API: categories, transfers, notifications, reports, users. No hay E2E.

**Calidad**
- [ ] El CI solo compila y despliega la API: no corre lint ni tests.
- [ ] Unos ~777 errores de ESLint en la API.
- [ ] La API no valida los inputs (no hay `ValidationPipe`): acepta montos negativos, tasas > 100, etc.
- [ ] Error de lint `react-hooks/refs` en `apps/finnit-app/contexts/AuthContext.tsx` (`clientRef.current = client`).
- [ ] Ciclo de imports en la app: `graphql/client` → `offline/exchange` → `sync-service` → `file-queue` → `files/upload` → `graphql/client` (solo un aviso de Metro).

**Producto**
- [ ] Correos (recuperar contraseña, avisos): solo existe el transporte de consola.
