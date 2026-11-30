# Revisión del PR #41 (`feat/offline-sync` → `testing`)

Revisión commit por commit, en orden cronológico.

Severidad:
- 🔴 Alto: rompe algo o es un riesgo de seguridad.
- 🟠 Medio: falla en un caso realista o le cuesta trabajo a quien desarrolla.
- 🟡 Bajo: detalle o deuda técnica.

Estado:
- **Abierto:** sin resolver.
- **Resuelto en `<sha>`:** un commit posterior lo arregla.
- **Sigue en HEAD:** revisado al final, sigue presente.

---

## 1. `c95d600` refactor(rules): move pure finance rules to @finnit/rules

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| 1.1 | 🟠 | **`check-types` falla en un clon nuevo.** La API usa `moduleResolution: node`, que toma los tipos de `typesVersions` (`dist/*.d.ts`), pero en `turbo.json` `check-types` depende de `^check-types` y no de `^build`. En un clon nuevo, `pnpm check-types` falla en la API hasta que alguien compile el paquete. Además, `start:dev` usa el `dist` viejo si cambias una regla y no la recompilas. | Abierto |
| 1.2 | 🟠 | **La web no transpila `@finnit/rules`.** `apps/web/next.config.ts` solo tiene `@finnit/ui` y `@finnit/core` en `transpilePackages`. Hoy no falla, porque la web solo importa `core/sync/conflict-diff`, que no usa rules. Pero si la web importa un módulo de core que use rules, Next recibirá un `.ts` sin compilar. Lo que falta es agregar `'@finnit/rules'`. | Abierto (latente) |
| 1.3 | 🟡 | **`main` y `types` apuntan a un archivo que no existe.** `packages/rules/package.json` los manda a `dist/index.*`, pero no hay `index.ts`. Un `import '@finnit/rules'` sin subruta falla. | Abierto |
| 1.4 | 🟡 | **Nada detecta si los enums se desalinean.** `packages/rules/src/enums.ts` copia a mano los enums de Prisma. Si se agrega un valor en `schema.prisma` y no se copia aquí, ni una prueba ni TypeScript lo detectan. | Abierto |
| 1.5 | 🟡 | **Cambio de comportamiento menor.** En `debt-insights.ts`, `months[0] ?? monthKey(today)` cambia lo que pasa con un horizonte de 0: antes era `undefined`, ahora es el mes actual. | Informativo |
| 1.6 | 🟡 | **Cambios ajenos al refactor.** El commit borra `apps/api/schema.gql` (una copia vieja) y reformatea `jest-e2e.json`. | Informativo |

## 2. `a98a0ed` feat(db): offline sync columns, triggers and tombstones

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| 2.1 | 🟠 | **Las tablas no tienen índice compuesto por usuario.** Cada tabla solo tiene un índice en `syncTxid`. El plan pedía `(userId, syncTxid)`, que solo existe en `SyncTombstone`. Una descarga por usuario recorre los cambios de todos los usuarios desde el cursor, y la primera descarga (cursor 0) lee la tabla completa. Con pocos usuarios no se nota, pero no escala. | Abierto |
| 2.2 | 🟠 | **`SyncTombstone` y `SyncOperation` crecen para siempre.** No hay limpieza ni retención. Al borrar un usuario quedan todos sus tombstones, porque `SyncTombstone` no tiene llave foránea a `User`. | Abierto |
| 2.3 | 🟠 | **Los hijos borrados en cascada no dejan tombstone.** Cuando ya no existe el padre (por ejemplo, Attachment o Transfer al borrar el Transaction, o DebtPaymentAllocation al borrar el DebtPayment), el trigger no inserta nada y el comentario dice que el registro del padre lo cubre. Esto solo funciona si el dispositivo replica todas las cascadas `ON DELETE CASCADE` del schema. Hay que comprobarlo en el motor (`b6d3041`). _Actualización: `CASCADES` en `offline/rebase.ts` cubre todas las tablas hijas cuyo dueño sale del padre, de forma recursiva. Las tablas con su propio `userId` siempre dejan tombstone. Lo comparé con los `onDelete: Cascade` del schema y no falta ninguna. Lo que borran los SET NULL llega como un UPDATE del hijo._ | Resuelto en `b6d3041` |
| 2.4 | 🟠 | **Hay que comprobar cómo se descargan los renglones viejos y los globales.** _Actualización en `41f6b55`: la descarga usa `>= lo` empezando en 0, así que sí llegan los renglones viejos; las categorías y traducciones globales se mandan con `includesGlobal` y sus tombstones se incluyen. `MerchantTaxId` global no se sincroniza, lo cual es coherente._ Los renglones que ya existían reciben `syncTxid = 0`; si la descarga filtra con `> cursor` empezando en 0, se los salta. Además, las categorías globales y los `MerchantTaxId` globales (`userId` NULL) generan tombstones con `userId` NULL; si la descarga filtra solo por `userId = yo`, nunca se entera de esos cambios ni de esos borrados. Hay que comprobar ambos en el módulo sync (`41f6b55`). | Resuelto en `41f6b55` |
| 2.5 | 🟠 | **El cursor por xid puede saltarse transacciones.** `pg_current_xact_id()` se asigna al inicio de la transacción, no al confirmarla. Una transacción larga (por ejemplo, una sincronización con el banco) que confirma después de que un dispositivo ya avanzó su cursor quedaría fuera si el cursor no se acota con `pg_snapshot_xmin`. El plan lo menciona; hay que comprobarlo en `41f6b55`. _Actualización: la ventana es `[lo, hi)` con `hi = pg_snapshot_xmin(...)`, así que no se salta nada. Queda el costo descrito en 4.3._ | Resuelto en `41f6b55` |
| 2.6 | 🟡 | **Un costo extra en cada UPDATE.** El trigger de versión hace `to_jsonb(NEW)` contra `to_jsonb(OLD)` en cada UPDATE de 37 tablas. Pesa en tablas anchas como Transaction y en actualizaciones masivas de la sincronización con el banco. No está medido. | Abierto |
| 2.7 | 🟡 | **La migración bloquea muchas tablas a la vez.** Toma `ACCESS EXCLUSIVE` sobre unas 37 tablas en una sola transacción, y los `CREATE INDEX` no son concurrentes. Si el contenedor anterior sigue sirviendo mientras corre `migrate deploy`, puede haber esperas de bloqueo. | Abierto |
| 2.8 | 🟡 | **Las traducciones de categorías globales no dejan tombstone.** El trigger de `CategoryTranslation` busca el dueño en `Category.userId`, que es NULL en las globales, así que su borrado nunca genera tombstone. El caso de "padre en cascada" se confunde con el de "categoría global". | Abierto |
| 2.9 | 🟡 | **`BigInt.prototype.toJSON` se cambia para todo el proceso.** `main.ts` lo modifica de forma global, y eso afecta a cualquier código que serialice un BigInt. Además no aplica en las pruebas que no pasan por `main.ts`. | Informativo |
| 2.10 | 🟡 | **El tombstone de `User` no le sirve a nadie.** Usa `userId = OLD.id`, pero ese usuario ya no existe para descargarlo. | Informativo |

## 3. `ce88813` feat(api): client ids and version checks for movements, transfers, accounts, categories

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| 3.1 | 🟠 | **`deleteTransfer` revisa la versión antes de revisar el dueño.** `transfers.service.ts` `delete()` llama a `expectVersion` (`SELECT … FOR UPDATE` sin `userId`) antes de `transferOfMovement(…, fromTxn: { userId })`. Otro usuario que conozca el id de una transferencia ajena puede llamar `deleteTransfer(id, expectedVersion: 0)`. Recibe `STALE_VERSION` con `currentVersion`, o `DELETED`, y así confirma que esa transferencia existe y ve su versión. Además deja la fila bloqueada mientras dura la transacción. No puede borrar nada, porque la revisión del dueño falla después, y los ids son UUID, así que es difícil adivinarlos. Aun así es una fuga de información entre usuarios. Las demás rutas (transaction, account, category) revisan el dueño primero. | Sigue en HEAD |
| 3.2 | 🟠 | **Dos envíos simultáneos del mismo create fallan en vez de devolver el renglón.** `claimClientId` revisa y luego crea, pero no en la misma transacción ni con un bloqueo. Si el mismo create llega dos veces a la vez (un reintento mientras el primero sigue en curso), los dos ven `'new'`, y el segundo truena con un error de llave única de Prisma (P2002) en lugar de devolver el renglón existente. Hay que comprobar si `SyncOperation` lo evita en `syncPush` (`41f6b55`). _Actualización: no lo evita, porque `SyncOperation` se lee antes y se escribe después. El P2002 no es un `GraphQLError`, así que el resultado es RETRY y el siguiente intento recibe `exists`: los creates se recuperan. El caso de los updates está en 4.2._ | Mitigado (ver 4.2) |
| 3.3 | 🟠 | **`wasDeleted` busca sin índice.** Busca en `SyncTombstone` por `(entity, rowId)`, pero el único índice es `(userId, syncTxid)`. Recorre toda la tabla en cada create con id del dispositivo y en cada edición de un renglón que no existe, y la tabla nunca se limpia (ver 2.2). | Abierto |
| 3.4 | 🟡 | **Los ids de los lados de una transferencia no se validan.** `fromTxnId` y `toTxnId` (y `openingTxnId` en cuentas) no pasan por `claimClientId`. No se valida que sean UUID ni se revisan los tombstones, así que se puede recrear el id de un movimiento borrado. Si el id ya existe, Prisma falla por llave duplicada (no sobrescribe nada), pero el error no tiene tipo. | Abierto |
| 3.5 | 🟡 | **`expectVersion` supone que la tabla tiene columna `id`.** Fallaría con un error de SQL en `CreditCardTerms` (su llave es `accountId`), `CategoryHidden` y `TransactionTag` (llaves compuestas), aunque están en `SYNCED_TABLES`. Hoy nadie la llama con esas tablas. | Latente |
| 3.6 | 🟡 | **Hay que comprobar cómo la web obtiene la versión de una transferencia.** `deleteTransfer` recibe `expectedVersion` de la transferencia, pero en este commit el tipo GraphQL `Transfer` no expone `version`, solo sus movimientos (`fromTxn` / `toTxn`). Hay que ver qué envía la web (`9272d40`, `transfer-group-card`). _Actualización: la web lee la versión de la transferencia con `syncRow('Transfer', id)` al confirmar el borrado; no necesita el campo en el tipo GraphQL._ | Resuelto en `9272d40` |
| 3.7 | 🟡 | **Un reintento con datos distintos regresa lo viejo sin avisar.** Si un reintento manda el mismo id con otro contenido, `claimClientId` devuelve el renglón viejo y no informa. Con reintentos reales es lo esperado, pero no se detecta un mal uso. | Informativo |
| 3.8 | 🟡 | **Formato sin Prettier.** El import `ID, Int } from '@nestjs/graphql'` en `transactions.resolver.ts` quedó mal formateado. | Nit |

## 4. `41f6b55` feat(api): sync module (syncChanges pull, syncPush)

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| 4.1 | 🔴 | **El texto del banco se queda en el teléfono después de volver privado un nombre automático.** `sync-tables.ts` oculta `description`, `merchantName` y `notes` de un movimiento cuando su alias es privado o protegido (`LEFT JOIN "MerchantAlias" a`). Esa decisión solo se toma al **enviar** el renglón del movimiento. Si después el usuario marca como privado o protegido un alias que ya existía, la fila del alias cambia, pero las de sus movimientos no: `recomputeAliasesSql` solo los actualiza cuando cambia `aliasId` o la categoría (`merchant-alias.sql.ts:109`). Su `syncTxid` no se mueve y el teléfono nunca recibe la versión oculta, así que el texto del banco se queda en la base de datos local. Esto contradice el requisito de que el texto privado nunca esté en el dispositivo. El caso contrario también falla: al quitarle la privacidad, el texto no vuelve. | Sigue en HEAD |
| 4.2 | 🟠 | **Un dispositivo puede chocar consigo mismo.** `apply()` lee `SyncOperation`, ejecuta el handler y guarda el resultado en pasos separados, sin bloqueo ni transacción común. Esto pasa en dos casos: (a) llegan dos pushes con la misma op a la vez (la app y la tarea en segundo plano, o un reintento mientras el primero sigue en curso), o (b) el proceso muere entre el handler y el `create` del log. En ambos, el segundo intento de un **update** con `baseVersion` recibe STALE_VERSION. Entonces `changedUserFields(baseValues, server)` encuentra el propio cambio del dispositivo y responde CONFLICT, y el usuario ve un conflicto consigo mismo. Un comando que no use versión se aplicaría dos veces. Se arregla con un bloqueo por `(userId, opId)` (`pg_advisory_xact_lock`) o guardando el resultado en la misma transacción que la escritura. | Abierto |
| 4.3 | 🟠 | **Una transacción larga detiene la sincronización de todos.** `hi = pg_snapshot_xmin(pg_current_snapshot())` es el xid más viejo que sigue corriendo en **todo el servidor de Postgres**. Una sesión "idle in transaction", un `pg_dump` o `db:promote`, o una sincronización con el banco de varios minutos frenan el avance de todos los dispositivos mientras duran. No se pierden datos, pero no llega nada nuevo. | Abierto |
| 4.4 | 🟠 | **Un error que no es GraphQL se reintenta para siempre.** Cualquier error que no sea `GraphQLError` (un P2003 de llave foránea, un `TypeError` del código, un `Error('Transfer not found after creation')`) se convierte en `RETRY` y no se registra. Una op "envenenada" se reintenta indefinidamente y puede detener la cola FIFO del dispositivo. Hay que ver si el motor (`b6d3041` / `dda149d`) tiene un tope de intentos. _Actualización: el motor no tiene tope (`attempts` crece y el backoff llega a 5 min), y `pushPending` hace `break` cuando la op está en backoff, así que **toda la cola** queda detenida detrás de ella. Ver 5.2._ | Confirmado, sigue en HEAD |
| 4.5 | 🟠 | **Las fechas fallaban la validación.** `input()` usa `plainToInstance` sin conversión implícita, así que una fecha en texto del JSON no se convierte en `Date` y `@IsDate` falla. En este commit, `Transaction.create` con `txnDate` se rechazaría como VALIDATION. El resumen de la sesión dice que se corrigió después (`input()` convierte las fechas). _Actualización: en `1abe022`, `input()` reintenta la validación convirtiendo a `Date` las propiedades que fallan `isDate`. Solo convierte las de primer nivel, ver 10.5._ | Resuelto en `1abe022` |
| 4.6 | 🟡 | **Algunas tablas siempre dan conflicto.** Las tablas que no están en `USER_FIELDS` usan todas las llaves en `changedUserFields`, incluidas `version` y `updatedAt`, así que cualquier STALE en ellas es siempre CONFLICT. Los commits siguientes agregan más tablas a la lista. | Parcial (ver commits posteriores) |
| 4.7 | 🟡 | **Puede quedar texto privado en otras tablas.** `MerchantRule.pattern`, `Notification.title/message`, `Attachment.fileName` y `RecurringSuggestionState.aiName` se envían completos, y pueden llevar el comercio de un movimiento privado. Hay que confirmar si alguna se llena con texto de movimientos privados. | Por verificar |
| 4.8 | 🟡 | **Un cursor manipulado provoca un error 500.** El cursor valida `lo` y `hi`, pero no `e`: con `e = -1`, `SYNC_TABLES[-1]` es `undefined` y la consulta truena con 500 en vez de `Invalid sync cursor`. Solo afecta a quien manipula su propio cursor. | Abierto |
| 4.9 | 🟡 | **El commit edita una migración que ya existía.** Cambia el `rowId` del tombstone de `RecurringEssentialProfile` a `userId`, lo cual corrige una discrepancia con `sync-tables`. Pero cualquier base de datos local que ya la hubiera aplicado queda con otro checksum. | Informativo |
| 4.10 | 🟡 | **La descarga hace JOIN sin índices compuestos.** Las tablas hijas se filtran por el dueño con JOINs, sin índice en `(userId, syncTxid)`. Esto agrava 2.1. | Abierto |

## 5. `b6d3041` feat(core): offline engine (local changes, push, pull, conflicts)

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| 5.1 | 🟠 | **Un cambio ya aplicado puede revertirse en pantalla.** `finishPull` quita las ops `applied` con `appliedAt <= startedAt`, suponiendo que la ventana que se acaba de bajar las incluye. Pero la ventana termina en `hi = pg_snapshot_xmin` (lo más viejo que sigue corriendo), no en el momento en que empezó la descarga. Si al empezar seguía abierta una transacción más vieja (ver 4.3), el renglón de la op tiene `syncTxid >= hi` y no viene en esta ventana, pero la op se borra igual. La pantalla vuelve a la base vieja: el cambio "desaparece" y los saldos movidos con `inc` regresan al valor anterior hasta la siguiente ventana. La solución es quitar la op solo cuando la base tenga su versión, o guardar con cada op el xid del servidor y compararlo con `hi`. | Sigue en HEAD |
| 5.2 | 🟠 | **Una sola op detiene toda la cola.** `pushPending` hace `break` (no `continue`) cuando una op está en backoff (`nextAttemptAt > now`) o cuando su `entityId` tiene un conflicto o rechazo abierto. El comentario dice que "espera tras un conflicto en el mismo renglón", pero en la práctica detiene **todos** los cambios posteriores, aunque sean de otros renglones. Hay tres casos: (a) un conflicto sin resolver; (b) un rechazo sin descartar, seguido de otro cambio al mismo renglón; (c) una op que el servidor contesta con RETRY para siempre (4.4: no hay tope de intentos). En los tres, el teléfono deja de subir cambios hasta que el usuario actúa. | Sigue en HEAD |
| 5.3 | 🟠 | **"Restaurar editado" solo funciona para movimientos.** `resolveConflict('mine')` sobre algo que se borró en el servidor manda `kind: 'restore'`. En HEAD, la API solo tiene `Transaction.restore`, que además solo acepta gastos e ingresos. Para cualquier otra entidad (cuenta, deuda, presupuesto, meta, transferencia…) el servidor contesta `REJECTED UNSUPPORTED` después de que el usuario eligió conservar lo suyo. Hay que ver si la UI ofrece esa opción solo donde existe (`21e373b`). _Actualización: `ConflictSheet` muestra "Restaurar editado" para **cualquier** entidad con `deleted-there`; ver 9.1._ | Confirmado, sigue en HEAD |
| 5.4 | 🟡 | **El renglón desaparece durante un conflicto con borrado.** Cuando el servidor contesta CONFLICT con el renglón borrado, se hace `deleteBase` y luego `rebuild`. Un `patch` sobre `null` regresa `null`, así que el renglón desaparece de la pantalla mientras el conflicto sigue abierto. Esto contradice el comentario de que "el dispositivo sigue mostrando su versión". `conflict.mine` sí se guarda. | Abierto |
| 5.5 | 🟡 | **Un corte reinicia toda la primera descarga.** El cursor solo se guarda al terminar la ventana. Si la app se cierra a mitad de la primera descarga, la siguiente empieza desde cero, y con un historial largo esto se repite. | Abierto |
| 5.6 | 🟡 | **La base no compara versiones al guardar.** `putBase` (en la descarga y en un CONFLICT) sobrescribe sin comparar versiones. Hoy no causa un error, porque cada página lee el estado actual y filtra por `< hi`, pero no hay protección si el orden cambia. | Informativo |
| 5.7 | 🟡 | **Las cascadas no alcanzan lo que se creó sin conexión.** Las cascadas locales solo recorren la base (`baseWhere`). Si se crea un hijo sin conexión (por ejemplo, un adjunto) y el servidor borra su padre, el hijo queda visible como huérfano. | Abierto |
| 5.8 | 🟡 | **Las horas mezclan dos relojes.** La hora del dispositivo (`clientWrittenAt`) se muestra junto a la del servidor (`updatedAt` o `clientUpdatedAt`) en el selector de conflictos. Si el reloj del teléfono está desfasado, la comparación de "quién escribió después" engaña. | Informativo |
| 5.9 | 🟡 | **Elegir "lo del servidor" no arrastra los cambios siguientes.** Con `resolveConflict('server')`, los demás cambios pendientes del mismo renglón se mandan después con su `baseVersion` vieja, así que el usuario puede recibir otro conflicto por el mismo renglón. | Abierto |

## 6. `6346af9` feat(core): answer the app's queries and writes on the device

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| 6.1 | 🟠 | **Cada consulta lee la tabla de movimientos completa.** `transactions`, `transactionSpending` y cada comando (con `showMovement` → `movementCaches`) leen **todos** los renglones de `Transaction` del usuario y además todas las cuentas, categorías, traducciones, aliases y transferencias. En SQLite (`sqlite-store.ts` `list`) eso es `SELECT data FROM rows WHERE entity = ?` más un `JSON.parse` por renglón. Luego se ordena y filtra en JS. Con "todo el historial" en el teléfono (miles de movimientos), cada pantalla del historial, cada "cargar más" y cada guardado repiten ese trabajo. | Sigue en HEAD |
| 6.2 | 🟠 | **Hay que comprobar qué contesta una mutation sin conexión.** `executeLocal` contesta una raíz sin resolver local con `ctx.persisted[key]`, la última respuesta del servidor. Esto vale también para **mutations**: si una mutation sin comando local llega a `executeLocal` con `persisted`, devuelve la respuesta vieja **sin ejecutar nada** y la pantalla cree que guardó. Hay que ver si el exchange de la app (`dda149d`) manda mutations a `executeLocal` solo cuando están cubiertas. _Actualización: el exchange solo corre en el teléfono las operaciones con todas sus raíces cubiertas, y una mutation que falla por red no usa `persisted` (`operation.kind !== 'query'`)._ | Resuelto en `dda149d` |
| 6.3 | 🟡 | **Las etiquetas de la lista de pendientes están fijas en español.** `label` usa textos como `` `Gasto · …` ``, `Editado`, `Transferencia` o `Cuenta nueva` en 5 archivos de comandos. La hoja de sincronización los muestra tal cual (`sync-sheet.tsx:132`), así que un usuario en inglés los ve en español. Esto rompe la regla "Never hardcode UI text". Además el texto queda guardado en la cola, así que cambiar el idioma no lo traduce. | Sigue en HEAD |
| 6.4 | 🟡 | **La paginación puede volver a empezar.** En `connection()`, si el renglón del cursor `after` ya no existe (se borró o se filtró), `findIndex` da -1 y la página empieza desde el principio. "Cargar más" repite la primera página en vez de seguir; la API usa keyset y continúa. | Abierto |
| 6.5 | 🟡 | **`setAlias` en el push no pasa la versión.** El handler `Transaction.setAlias` no recibe `sync` (ni `expectedVersion` ni `clientWrittenAt`), aunque el comando sí guarda la base: un nombre puesto sin conexión sobrescribe sin detectar conflicto. Con un alias protegido el resultado es siempre `PRIVACY_LOCKED`, porque el push no tiene el header de desbloqueo. | Abierto |
| 6.6 | 🟡 | **Una tarjeta nueva no tiene sus términos sin conexión.** `createAccount` sin conexión no crea `CreditCardTerms` locales, así que una tarjeta creada sin conexión no tiene cortes ni fechas de pago hasta que se sincroniza. | Abierto |
| 6.7 | 🟡 | **Algunas operaciones fallan con un error genérico.** `OFFLINE_UNSUPPORTED` (convertir movimientos ya registrados en transferencia, o borrar una transferencia convertida) se lanza como `Error` plano. Hay que ver cómo lo muestra la UI. _Actualización: es peor de lo esperado, ver 8.1._ | Ver 8.1 |

## 7. `0a53a48` fix(api): import TransactionAliasInput in the sync push

Agrega el import que le faltaba al handler `Transaction.setAlias` de `6346af9`. Sin él, la API no compilaba, así que `6346af9` deja la rama rota durante un commit (importa si alguien hace bisect). No tiene más hallazgos.

## 8. `dda149d` feat(mobile): offline copy on the device (SQLite, sync, local answers)

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| 8.1 | 🔴 | **Varias funciones fallan con "sin conexión" aunque haya red.** Después de la primera descarga, `offlineExchange` corre en el teléfono **toda** operación cuyas raíces estén cubiertas, haya red o no. Cuando el comando local lanza `OFFLINE_UNSUPPORTED`, `runLocal` responde `offlineError` (network error `OFFLINE`) **en vez de mandarla a la API**. Por eso, en HEAD, en el teléfono y **con conexión**: (a) crear una transferencia a partir de movimientos ya registrados (`createTransfer` con `fromTransactionId`/`toTransactionId`, que usa el formulario de nuevo movimiento y el flujo de duplicados); (b) borrar una transferencia convertida; (c) borrar un pago de deuda ligado a un cargo (`payment.chargeId`, en `debts.ts`); (d) crear o editar un nombre automático **protegido** (`catalog.ts`). Además, editar un alias que ya está protegido lanza `PRIVACY_LOCKED` en el teléfono aunque el usuario haya desbloqueado con su PIN. La solución es que, si hay red, un `OFFLINE_*` del comando local se mande a la API (`forward`). | Sigue en HEAD |
| 8.2 | 🟠 | **Un error de la descarga puede deshacer un cambio que ya se mostró.** `SqliteStore.transaction` usa un contador global `depth`: si hay una transacción abierta, **cualquier** llamada nueva hace `return work()` y corre dentro de ella, aunque venga de otro flujo asíncrono. Por ejemplo, un `recordChange` desde una pantalla mientras la sincronización está guardando una página de la descarga se mete en la transacción de la descarga. Si esa transacción falla y se revierte, el cambio del usuario se pierde aunque la pantalla ya lo mostró como guardado. Las escrituras también se mezclan. La solución es pasar un contexto o token de transacción explícito, o poner todo en la cola (`queue`). | Sigue en HEAD |
| 8.3 | 🟠 | **El caché de consultas puede guardar texto privado.** `network$` guarda en `query_cache` (SQLite) la respuesta de **toda** query que se manda a la API. Con la privacidad desbloqueada (header `x-privacy-unlock`), la API devuelve el texto original de los movimientos privados o protegidos en las consultas que se resuelven en el servidor (revisión de estados de cuenta, candidatos de duplicados, sugerencias…). Ese texto queda guardado en el teléfono, y eso contradice el requisito. Hay que confirmar cuáles queries no cubiertas traen texto privado. | Por verificar |
| 8.4 | 🟡 | **No se verifica que el cifrado esté activo.** Si `useSQLCipher` no queda en el build (por ejemplo, un prebuild viejo), `PRAGMA key` no hace nada en SQLite normal y la base queda **sin cifrar** sin ningún aviso. Se puede comprobar con `PRAGMA cipher_version` y negarse a abrir si viene vacío. | Abierto |
| 8.5 | 🟡 | **Las páginas de la descarga se quedan en memoria.** `syncChanges` corre por el cliente urql, que tiene `cacheExchange`. Cada página (hasta 500 renglones) tiene otro cursor, así que todas se quedan en el caché en memoria de urql durante la sesión. En la primera descarga, con un historial largo, pueden ser decenas de MB. Hay que usar `requestPolicy: 'no-cache'` o mandarlas sin pasar por el caché. | Abierto |
| 8.6 | 🟡 | **"Jalar para actualizar" no actualiza.** Con la primera descarga hecha, las queries cubiertas se responden siempre en el teléfono. Jalar para refrescar vuelve a leer SQLite pero no dispara `offlineSync.sync()`, así que no trae nada nuevo del servidor hasta el siguiente disparador (volver a la app, reconexión o un cambio local). | Abierto |
| 8.7 | 🟡 | **El caché de queries no tiene límite.** `query_cache` crece sin límite, con una entrada por cada combinación de variables (cada mes, cada búsqueda…). Además, la llave `nombre:largoDelTexto:variables` puede chocar entre dos operaciones con el mismo nombre y el mismo largo. | Abierto |
| 8.8 | 🟡 | **Sin conexión, la app abre con el último usuario.** Si no hay red al iniciar, la app entra con `cachedMe`, aunque el refresh token ya haya vencido o el admin haya desactivado al usuario. Es lo que se decidió, pero un usuario desactivado sigue viendo sus datos hasta que vuelva la red. | Informativo |

## 9. `21e373b` feat(mobile): offline indicator, sync sheet and conflict chooser

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| 9.1 | 🟠 | **"Restaurar editado" falla después de elegirlo, salvo en gastos e ingresos.** `ConflictSheet` muestra el botón para cualquier entidad borrada en el otro lado, pero la API solo tiene `Transaction.restore`, y solo para `expense`/`income`. En una cuenta, deuda, meta, presupuesto, transferencia o ajuste, el usuario elige "Restaurar" y la op termina en `REJECTED` (`UNSUPPORTED` o `VALIDATION_ERROR`). Sus datos quedan en "Rechazados" sin explicación útil. Confirma 5.3. | Sigue en HEAD |
| 9.2 | 🟠 | **"Editar" en un cambio rechazado lleva a un callejón sin salida.** El botón abre el movimiento, pero el nuevo cambio que haga el usuario cae sobre un `entityId` con un rechazo abierto. `pushPending` lo considera `stuck` y detiene la cola (5.2), así que nunca se envía. La única salida es "Descartar" el rechazo, y eso también revierte sus efectos: si era un create, el movimiento editado desaparece. | Sigue en HEAD |
| 9.3 | 🟡 | **Los conflictos muestran el nombre técnico de la entidad.** `labelOf` busca la etiqueta solo en `pending` y `rejected`, pero una op en conflicto tiene `status: 'conflict'`, así que no está en ninguna de las dos listas. Por eso la fila del conflicto siempre muestra el nombre técnico (`"Transaction"`, `"Account"`) en lugar de "Gasto · Starbucks". | Abierto |
| 9.4 | 🟡 | **Las fechas sin hora se ven un día antes.** En el selector, `show()` formatea toda cadena ISO como fecha y hora de Ciudad de México. `txnDate` se guarda a medianoche UTC, así que un movimiento del 29 de noviembre aparece como "28 nov, 18:00". Además los montos salen como número crudo, sin formato de dinero, y `metadata` sale como JSON. | Abierto |
| 9.5 | 🟡 | **La restauración pierde datos y puede duplicarse.** `Transaction.restore` crea un movimiento **nuevo**, con otro id y `source: manual`, y pierde `externalId`, el origen bancario y el alias. Si el movimiento era privado, `description` y `merchantName` vienen en NULL desde el teléfono y se restaura sin su texto. No es idempotente (no le pasa id), así que con 4.2 se puede duplicar. En este commit, `txnDate` en texto fallaba `@IsDate` (4.5). | Abierto |
| 9.6 | 🟡 | **Nits de estilo.** El badge usa un color fijo (`bg-[#ba1a1a]`) en lugar de un token del tema. Los campos sin traducción muestran su nombre técnico (`fieldLabel` usa `field` como respaldo). | Nit |

## 10. `1abe022` feat(offline): debts and recurring payments on the device

Verificación: en HEAD pasan las pruebas unitarias de la API de `debts` y `recurring-expenses` (12 suites, 226 tests), que cubren el cambio de los servicios a `debt-ledger`, `loan-schedule` y `debtInsights`.

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| 10.1 | 🟠 | **El check de versión de `checked()` no protege nada y filtra datos de otros usuarios.** `checked(table, write)` llama a `expectVersion(this.prisma, …)` **fuera de una transacción**. El `SELECT … FOR UPDATE` corre en autocommit y suelta el bloqueo en cuanto termina, y la escritura (`recurring.update`, `debts.update`, `loans.updateCharge`…) va después en otra conexión. Hay dos consecuencias. (a) **Sin protección real:** otro cambio puede entrar entre el check y la escritura, así que la versión sirve como aviso, no como compare-and-set, para RecurringExpense, RecurringOccurrence, Debt, DebtCharge y DebtPayment. (b) **Misma fuga que 3.1, en más entidades:** el check corre antes de que el servicio revise al dueño. Si un usuario manda a `syncPush` un `entityId` de otro usuario con una `baseVersion` cualquiera, la respuesta cambia según el renglón ajeno: si existe y la versión no coincide, `STALE_VERSION` termina en `CONFLICT deleted:true`, porque `changes.row` sí filtra por dueño; si ya se borró, `DELETED`; si nunca existió, `NOT_FOUND`. Con eso sabe si ese id existe o existió, y la fila queda bloqueada un instante. | Sigue en HEAD |
| 10.2 | 🟠 | **"Agregar a un préstamo existente" no es idempotente.** `Debt.create` con `mergeIntoDebtId` manda `id: undefined`, así que no pasa por `claimClientId` y solo lo protege el log de `SyncOperation`. Con 4.2 (log sin escribir, o dos pushes al mismo tiempo), el monto se **suma dos veces** al préstamo destino. Tampoco son idempotentes `Debt.addCharge` (no lleva id) ni `Transaction.restore` (9.5). | Abierto |
| 10.3 | 🟡 | **Un pago puede pedir conflicto solo porque el sistema lo marcó como vencido.** `RecurringOccurrence` tiene `status` en `USER_FIELDS`, pero el programador lo cambia (por ejemplo a `missed`). Pagar o saltar sin conexión un pago que el servidor marcó como vencido mientras tanto termina en CONFLICT y le pregunta al usuario, aunque nadie más lo editó. | Abierto |
| 10.4 | 🟡 | **Una fecha inválida al reprogramar se reintenta para siempre.** `RecurringOccurrence.reschedule` usa `new Date(String(op.args?.dueDate))` sin validar. Una fecha inválida llega a Prisma, el error no es GraphQL y termina en RETRY infinito (4.4, 5.2). | Abierto |
| 10.5 | 🟡 | **Las fechas anidadas siguen fallando.** La conversión de fechas de `input()` solo toca propiedades de primer nivel con error `isDate`. Las fechas dentro de objetos o arreglos anidados (`ValidateNested`) siguen fallando con VALIDATION. | Abierto |
| 10.6 | 🟡 | **Los ids virtuales confían en `args`.** Las ops con id virtual (`v~<expense>~<día>`) toman `recurringExpenseId` y `scheduleDate` de `args`, no del id. Si los dos no coinciden, se actúa sobre la fecha de `args`. `occurrenceByKey` revisa al dueño, así que el riesgo es solo de consistencia. | Informativo |

## 11. `a255221` feat(offline): budgets and goals on the device

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| 11.1 | 🟠 | **`checked()` también protege presupuestos y metas sin transacción.** `Budget.update/delete`, `Goal.update/delete` y `GoalContribution.delete` usan el mismo `checked()`: la versión se revisa fuera de una transacción y antes de revisar al dueño. Es el mismo problema que 10.1 (no hay compare-and-set real y se filtra si el id existe), ahora en 3 entidades más. | Sigue en HEAD |
| 11.2 | 🟠 | **Los ids secundarios pueden atorar la cola para siempre.** El id de una contribución (`contributionId`), de un pago de deuda (`paymentId`) y de sus movimientos, de los lados de una transferencia y del movimiento de saldo inicial se crean con `withClientId` **sin** `claimClientId`. Si la op ya se aplicó pero su log de `SyncOperation` no quedó escrito (4.2), cada reenvío falla con P2002 (llave duplicada). Ese error no es GraphQL, así que es RETRY: nunca se registra y se reintenta para siempre, y con 5.2 detiene toda la cola del dispositivo. La solución es tratar P2002 de un id del dispositivo como "ya existe" (APPLIED) o pasar esos ids por `claimClientId`. | Sigue en HEAD |
| 11.3 | 🟡 | **Las etiquetas de presupuestos y metas siguen fijas en español.** Las etiquetas nuevas de la cola (`Presupuesto nuevo`, `Meta nueva`, `Aporte`…) están escritas en español en `commands/planning.ts`, igual que en 6.3. | Sigue en HEAD |

Bien hecho: los `caps` de presupuesto ahora llevan `@IsArray @ValidateNested @Type`, y `BudgetCategoryInput` tiene validadores, así que `whitelist` ya no los quita en el push. `createBudgetFromTemplate` también pasa por `claimClientId`. Aportar a una meta mueve `currentAmount` con `inc`, así que se suma correctamente a los aportes hechos en otro dispositivo.

## 12. `d965d04` feat(offline): categories, contacts and automatic names on the device

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| 12.1 | 🔴 | **Un nombre automático privado o protegido se aplica a todos los movimientos en el teléfono.** `sync-tables.ts` manda el `pattern` en NULL cuando el alias es privado o protegido (4.1). En el teléfono, `candidate()` (`commands/catalog.ts`) lo convierte en `''`, y `aliasMatches('contains', texto, '')` devuelve **true para cualquier texto** (`''.includes('')`). Además `aliasOrder` pone primero los protegidos. **Lo reproduje:** con un alias protegido, `pickAlias` elige el alias protegido para "OXXO REFORMA" y para "NETFLIX.COM". Tiene dos efectos. (a) `autoNameAndCategory`: **cada movimiento creado sin conexión** recibe ese alias, así que se muestra con su nombre, como privado y con su categoría. (b) `applyAliases`, que corre al crear, editar o borrar un alias sin conexión, cambia el `aliasId` de **todo el historial visible** a ese alias. Al servidor solo va `args.input`, así que los datos del servidor no se dañan. Pero la copia local se ve mal hasta que el cambio sube y la siguiente ventana lo reemplaza; sin conexión, por tiempo indefinido. La solución es excluir los aliases con `pattern` vacío o null (o los `isPrivate`/`isProtected` ocultos) de `pickAlias`, y dejar en esos movimientos el `aliasId` que trae el servidor. | Sigue en HEAD |
| 12.2 | 🟠 | **El `aliasId` de un movimiento oculto se queda viejo.** `applyAliases` salta los movimientos `privateHidden`, así que si un alias cambia sin conexión, su `aliasId` local queda como estaba. Es lo correcto para no adivinar, pero si el alias nuevo debería tomarlos, el teléfono no lo refleja hasta la siguiente descarga. | Informativo |
| 12.3 | 🟡 | **Las regex de JS y de Postgres no son iguales.** Con `matchType: 'regex'`, el teléfono usa `RegExp` de JS y el servidor usa regex POSIX de Postgres (`~*`). Las clases (`[[:alpha:]]`), los límites de palabra (`\m`/`\M` contra `\b`) y los lookaheads se comportan distinto, así que una regex válida en un lado puede fallar o coincidir distinto en el otro. Además, una regex con backtracking catastrófico se evalúa en el hilo de JS del teléfono, sin el límite de tiempo que el servidor sí aplica. | Abierto |
| 12.4 | 🟡 | **Los handlers de categorías y contactos no pasan la hora del dispositivo.** `Category.hide/show` y `Contact.create` no reciben `clientWrittenAt`, y `hide`/`show` no revisan versión. Ese caso es inofensivo, porque esconder es idempotente. | Informativo |
| 12.5 | 🟡 | **`realId` se detecta de forma genérica.** `run()` reporta `realId` cuando **cualquier** create devuelve un objeto con un `id` distinto al del dispositivo. Hoy solo pasa con contactos, pero un handler futuro que devuelva otra cosa (por ejemplo, el renglón padre) mandaría un `realId` equivocado. Además, en el teléfono solo `contactRef` (en la API) usa ese mapeo, y el motor no reescribe los ids locales. | Abierto |

## 13. `bb189d7` feat(offline): dashboard and analytics answered on the device

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| 13.1 | 🔴 | **Los rangos de fechas dejan fuera el primer día del mes e incluyen el primero del siguiente.** `Transaction.txnDate` es `@db.Date`, así que `to_jsonb(r)` en `syncChanges` lo manda como `"2026-11-01"`, sin hora. Los movimientos creados en el teléfono usan `dateOnly()`, que da `"2026-11-01T00:00:00.000Z"`. Los resolvers comparan `String(t.txnDate)` contra límites ISO completos, y en orden de texto `"2026-11-01" >= "2026-11-01T00:00:00.000Z"` es **false** y `"2026-12-01" < "2026-12-01T00:00:00.000Z"` es **true** (lo comprobé). Con eso, en los movimientos que vienen del servidor: **(a)** el gasto de un presupuesto en el mes (`planning.ts monthRange`) **excluye el día 1 e incluye el día 1 del mes siguiente**; **(b)** el primer día de `dailyCashFlow` sale sin los movimientos del servidor, y `monthToDateComparison` y la base de proyecciones se recortan igual (`reports.ts`); **(c)** la ventana de ingresos de `debtInsights` (`debts.ts:354`) y el gasto por alias o categoría desde una fecha (`catalog.ts:106,156`) sufren lo mismo. Son 9 comparaciones en 4 resolvers. Las pruebas no lo detectan porque sus datos usan `T00:00:00.000Z`, un formato que el servidor nunca manda (13.3). La solución es normalizar las fechas al guardar la base (`putBase`), o comparar con `slice(0, 10)` contra días. | Sigue en HEAD |
| 13.2 | 🟠 | **Las fechas con hora se leen como hora local.** Las columnas `timestamp(3)` sin zona (`createdAt`, `updatedAt`, `clientUpdatedAt`, `lastSyncedAt`, `cancelledAt`…) llegan como `"2026-11-29T18:00:00.123"`, sin `Z`. `new Date()` y `Date.parse()` interpretan una fecha con hora sin zona como **hora local** del teléfono, así que en México quedan 6 horas corridas. Afecta, por ejemplo, la hora "guardado por el otro" del selector de conflictos (`serverWrittenAt`), "actualizado hace…" de las conexiones bancarias y cualquier `dayKeyOf` de un timestamp cerca de la medianoche. | Sigue en HEAD |
| 13.3 | 🟠 | **Los datos de prueba no se parecen a lo que manda el servidor.** Todas las pruebas del motor (`*.test.ts` en `offline/`) arman los renglones con `day = \`${d}T00:00:00.000Z\``, no con el formato real de `to_jsonb` (`YYYY-MM-DD` para DATE, sin `Z` para timestamp). Por eso 13.1 y 13.2 pasan sin que nada falle. Falta una prueba que use renglones con la forma exacta que entrega `syncChanges`. | Sigue en HEAD |
| 13.4 | 🟡 | **Las proyecciones heredan dos inconsistencias de la API.** `openBalance` suma las cuentas no archivadas **sin** respetar `includeInTotal` y mezcla monedas. Es igual que `ReportsService` (paridad correcta), pero choca con Inicio, que sí excluye esas cuentas. Ya existía en la API. | Informativo |
| 13.5 | 🟡 | **Los reportes también leen todos los movimientos.** Cada reporte vuelve a leer todos los movimientos y el índice de categorías (6.1). El dashboard lanza varias de estas queries a la vez. | Sigue en HEAD |

## 14. `e00745f` feat(offline): receipts, screenshots, statements and attachments queued offline

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| 14.1 | 🟠 | **Los archivos en cola quedan sin cifrar y entran en el respaldo de iCloud.** `fileQueue.enqueue` copia tickets, capturas de la app del banco y **estados de cuenta en PDF** (número de cuenta, movimientos y saldos) a `Paths.document/offline-files`. La base de datos va cifrada con SQLCipher, pero estos archivos **no**. En iOS, `Documents` entra por defecto en el respaldo de iCloud o de la computadora, y solo tiene la protección de archivos estándar. Si la subida falla con un error permanente (`failed`) y el usuario no descarta el archivo, la copia se queda indefinidamente. Hay dos opciones: guardarlos en `Paths.cache` o Application Support con exclusión del respaldo (`isExcludedFromBackup`), o cifrarlos con la misma llave. | Sigue en HEAD |
| 14.2 | 🟡 | **Puede llegar un aviso "listo" repetido.** Si se vuelve a subir un archivo idéntico (mismo hash) cuya importación había fallado, `upload()` lo reprocesa con `queued` y vuelve a notificar. Pasa al reintentar desde la cola un ticket que ya había fallado. | Informativo |
| 14.3 | 🟡 | **El sondeo cada 5 s no se detiene sin red ni en segundo plano.** `follow()` pregunta el estado cada 5 s mientras haya trabajos `reading` y `schedulePoll` no revisa si hay red ni si la app está en primer plano. Sin red, cada consulta falla en silencio y se vuelve a programar en 5 s. | Abierto |
| 14.4 | 🟡 | **Las copias de archivos de todos los usuarios comparten carpeta.** Los trabajos viven en la base de cada usuario, pero las copias están en una sola carpeta `offline-files`. Si se borra la base de un usuario sin pasar por `forget()` (por ejemplo, con una reinstalación parcial), sus archivos quedan huérfanos y nadie los limpia. | Abierto |

Bien hecho:
- **Ids de adjuntos:** el adjunto toma su id de `Idempotency-Key` y pasa por `claimClientId`, con un `ownerSql` que llega al dueño por el movimiento. Un reintento sobrescribe la misma llave de S3.
- **Duplicados:** recibos, capturas y estados de cuenta no se duplican porque se deduplican por `userId + fileHash`.
- **Migración:** usa `ADD VALUE IF NOT EXISTS` dentro de `BEGIN/COMMIT`, que es válido desde PG 12, y el valor nuevo no se usa en la misma transacción. El rollback reconstruye el enum con la lista exacta de valores anteriores.
- **Cola:** un upload que se corta vuelve a `waiting` al iniciar la app, un descarte a mitad de la subida es seguro y los reintentos esperan cada vez más (backoff).

## 15. `91b6136` feat(offline): background sync and confirm sign-out with pending changes

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| 15.1 | 🟠 | **Un error leyendo la llave puede dejar la base ilegible para siempre.** `databaseKey()` (`sync-service.ts:79`) trata "no pude leer la llave" igual que "no hay llave", porque `readItem` atrapa **cualquier** error de SecureStore y devuelve `null`. En ese caso genera una llave nueva y la **sobrescribe** con `writeItem`. Si la lectura falló por un error pasajero del Keychain o Keystore y la escritura sí funcionó, la base cifrada que ya existía (`finnit-<userId>.db`) **ya no se puede abrir**: se pierden los cambios pendientes y la copia local. Ahora que la tarea en segundo plano abre la base sin interacción del usuario, aumentan las ocasiones de que esto pase. La solución es no regenerar la llave si ya existe algún archivo `finnit-*.db`, y distinguir el error de "no existe". | Sigue en HEAD |
| 15.2 | 🟠 | **La sincronización en segundo plano casi nunca corre en iOS con el teléfono bloqueado.** La tarea lee `lastUser` y `accessToken` con `SecureStore.getItem`. Las llaves se guardan con la accesibilidad por defecto (`WHEN_UNLOCKED`, no hay `keychainAccessible` en `storage.ts`), así que con el teléfono bloqueado la lectura falla, `readItem` devuelve `null` y la tarea termina como `Success` sin hacer nada. iOS suele lanzar estas tareas con el teléfono bloqueado y cargando, así que la función casi no se ejecuta. Lo mismo vale para el token que usaría el cliente. La solución es usar `AFTER_FIRST_UNLOCK` para las llaves que necesita la tarea, sopesando la seguridad. | Sigue en HEAD |
| 15.3 | 🟡 | **La primera descarga casi nunca termina en segundo plano.** iOS da alrededor de 30 s por ejecución. Una primera descarga larga se corta a mitad de una transacción, se revierte bien, pero como el cursor solo se guarda al cerrar la ventana (5.5), cada ejecución empieza desde cero y puede no terminar nunca en segundo plano. | Abierto |
| 15.4 | 🟡 | **Si "Mantener sesión iniciada" está apagado, un despertar en segundo plano cierra la sesión.** `AuthContext.tsx:30` (`if remember === 'false' clearSession()`) corre al cargar el bundle, y una tarea en segundo plano también lo carga, así que cuenta como "la app volvió a iniciar". Es coherente con "la sesión termina al volver a abrir", pero puede sorprender. | Informativo |
| 15.5 | 🟡 | **Las copias de otros usuarios no se borran nunca.** "Cerrar sesión y conservarlos" deja el archivo cifrado del usuario en el teléfono indefinidamente. Cuando otro usuario inicia sesión, su archivo es otro, pero nada borra los de usuarios que no vuelven, y la llave del dispositivo es la misma para todos. | Informativo |

Bien hecho: la tarea solo corre si hay sesión. `pendingCount` no cuenta los archivos que ya se subieron. El borrado pide una segunda confirmación (`confirmDelete`). `forget()` descarta los archivos en cola, cierra la base y borra su archivo. La app y la tarea comparten el singleton, así que si las dos corren en el mismo proceso, el guard `running` evita sincronizaciones dobles.

## 16. `9272d40` feat(web): conflict dialog when a save meets a newer version

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| 16.1 | 🟠 | **El diálogo de edición choca con el cambio que el mismo usuario acaba de hacer.** En `transaction-edit-dialog.tsx`, el paso 1 crea el nombre automático (`editor.save`, **fuera** de `guard`). El recálculo de aliases le pone `aliasId` (y la categoría, si no tenía) a este mismo movimiento, y el trigger sube su `version`. El paso 2 (`guard(updateTransaction)`) manda la versión que se leyó al abrir el diálogo, así que recibe `STALE_VERSION`, y el usuario ve el diálogo de conflicto **contra su propio cambio** cada vez que crea un nombre automático y cambia algún otro campo del movimiento en la misma vez. Si elige "Usar lo de ahora", la regla ya quedó creada y el resto no se guarda, así que queda un guardado a medias. La solución es volver a leer la versión después del paso 1, o correr el paso 1 dentro de `guard`. | Sigue en HEAD |
| 16.2 | 🟠 | **La versión se lee al abrir el diálogo, no al cargar la página.** `useConflictGuard` pide `syncRow` cuando se abre el diálogo, pero el formulario se llena con los datos que la página trajo en el SSR. Si la pestaña quedó abierta mientras otro dispositivo editaba, el diálogo muestra valores viejos con la versión **nueva**, y el guardado sobrescribe sin aviso. Es el caso más común que el guard debería atrapar, y ya se había reconocido como limitación. La solución es traer `version` junto con los datos de la página (los tipos ya lo exponen) y pasársela al guard. | Sigue en HEAD |
| 16.3 | 🟡 | **Si no se pudo leer la versión, se guarda sin revisar.** Si `syncRow` falla o todavía no responde cuando el usuario guarda (un doble clic rápido o una red lenta), `version.current` es `null` y la mutation va sin `expectedVersion`, es decir, sin protección. No se avisa ni se espera. | Abierto |
| 16.4 | 🟡 | **"Guardar el mío" repite toda la acción.** La opción vuelve a correr la acción completa que se le pasó a `guard`. Hoy cada uso envuelve una sola mutation, pero si alguien envuelve varios pasos sin versión, se repetirían (por ejemplo, un create duplicado). | Latente |

Bien hecho: `syncRow` usa `changes.row`, que filtra por dueño y oculta lo privado igual que la descarga. El id y la versión se leen al guardar (refs). Después de cada mutation con versión se vuelve a leer la versión. El borrado de una transferencia lee la versión de `Transfer` al confirmar, así que 3.6 queda resuelto.

## 17. `4460e59` feat(offline): credit cards, balance history and transfer suggestions on the device

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| 17.1 | 🟠 | **El resumen del mes de una tarjeta repite el error de fechas de 13.1.** `cardMonthSummary` compara `String(s.periodEnd)` y `String(o.dueDate)` (columnas DATE, que llegan como `"YYYY-MM-DD"`) contra `monthStart` en ISO completo (`"…T00:00:00.000Z"`). Cuando el mes no tiene estado de cuenta, los pagos recurrentes de la tarjeta que vencen **el día 1** quedan fuera del resumen (`"2026-11-01" < "2026-11-01T00:00:00.000Z"`). Con un estado de cuenta, uno que cierra el día 1 no se encuentra. El resto de `cards.ts` sí usa `dayOf()` (`slice(0, 10)`) y no tiene el problema. | Sigue en HEAD |
| 17.2 | 🟡 | **El historial de saldo puede correr un día su inicio.** `balanceHistory` calcula `createdOn` con `dayKeyOf(String(account.createdAt))`, un timestamp sin `Z` que se interpreta como hora local (13.2). Una cuenta creada cerca de la medianoche puede quedar con su "primer día confiable" (`completeFrom`) corrido un día. | Sigue en HEAD |
| 17.3 | 🟡 | **Una sugerencia ya revisada en otro dispositivo termina en "Rechazados".** Si otro dispositivo ya la resolvió, el servidor contesta "already reviewed" y la op queda `REJECTED` y aparece en "Rechazados", aunque el resultado (la sugerencia resuelta) es el mismo que el usuario quería. Si fue con "Fue a mi cuenta", el usuario tiene que descartarla a mano. | Abierto |
| 17.4 | 🟡 | **El resumen del mes no muestra los cargos nuevos del estado de cuenta.** Sin conexión, `cardMonthSummary` devuelve `lines: []`, porque las líneas del estado de cuenta no se sincronizan. Es una decisión documentada, pero la pantalla no avisa que faltan. | Informativo |

Bien hecho: los ciclos de la tarjeta, el uso de crédito y el historial de saldo usan las mismas reglas que la API (`credit-card-cycle`, `card-installments`, `balance-history` en `@finnit/rules`). Los días se toman con `slice(0, 10)`, así que no les afecta el formato de las fechas. `TransferSuggestion.resolve` revisa el dueño en el servicio (`findFirst({ id, userId })`).

## 18. `a8b2ca2` docs: on-device test plan for the offline mode

Solo cambia documentación: agrega `docs/offline-test-plan.md` (16 bloques de pruebas en el dispositivo y la lista de lo que necesita conexión) y la línea en el índice de `CLAUDE.md`.

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| 18.1 | 🟠 | **El plan no cubre los fallos que encontró esta revisión, y una afirmación es falsa.** Faltan pruebas para: (a) crear o editar movimientos sin conexión **teniendo un nombre automático protegido o privado** (12.1); (b) gasto de un presupuesto con movimientos del servidor del **día 1** y del día 1 del mes siguiente (13.1); (c) **con conexión**: convertir movimientos existentes en transferencia, borrar una transferencia convertida, borrar un pago ligado a un cargo y editar un alias protegido (8.1); (d) volver privado un alias que ya existe y revisar la base local (4.1); (e) un conflicto sin resolver más cambios en otros renglones: la cola se detiene (5.2); (f) "Restaurar editado" en algo que no sea gasto o ingreso (9.1); (g) en la web, crear un nombre automático y cambiar otro campo en el mismo guardado (16.1); (h) tarea en segundo plano con el teléfono bloqueado (15.2); (i) la carpeta `offline-files` en el respaldo y sin cifrar (14.1). La sección "Lo que se sabe que necesita conexión" dice que los nombres protegidos funcionan con conexión, pero **en el teléfono tampoco funcionan con conexión** (8.1). | Abierto |

---

# Resumen del PR completo

**Qué hace:** convierte la app móvil en una app que funciona sin conexión.
- **Servidor:** cada tabla del usuario tiene versión, `syncTxid` y tombstones mantenidos por triggers. La API acepta ids del dispositivo con creates idempotentes y revisa la versión en las ediciones. Un módulo `sync` baja los cambios en ventanas acotadas por `pg_snapshot_xmin` y sube colas ordenadas de cambios con resultado tipado.
- **`@finnit/rules`:** reúne las reglas de dinero (saldos, calendarios, préstamos, tarjetas, historial de saldo, nombres automáticos) para que el teléfono y la API calculen igual.
- **Motor en `@finnit/core`:** guarda base y cambios por separado y reconstruye la pantalla con efectos `put`/`patch`/`inc`/`delete`. Ejecuta las queries y mutations de la app con GraphQL local sobre el schema de la API, con resolvers y comandos para casi todas las áreas.
- **App:** SQLite cifrado por usuario, sincronización automática y en segundo plano, cola de archivos, indicador, hoja de sincronización y selector de conflictos, y confirmación al cerrar sesión.
- **Web:** detecta cuando otro dispositivo guardó antes y pregunta qué hacer.

**Evaluación general:** la arquitectura es sólida. La separación base/cambios, los `inc` para saldos, la ventana por xmin, las reglas compartidas, la idempotencia por `opId` y por id del dispositivo, y las pruebas de integración contra Postgres están bien pensadas. Los problemas están en los bordes. El formato real de los datos que llegan del servidor no coincide con el de las pruebas (13.1–13.3). La privacidad depende de un cálculo que se hace una sola vez (4.1, 12.1). El exchange no vuelve a la red cuando sí hay conexión (8.1). Y hay varias formas de que la cola se quede atorada para siempre (4.4, 5.2, 11.2).

## Hallazgos por severidad (estado en HEAD)

### 🔴 Alto — arreglar antes de hacer merge
| # | Resumen |
|---|---|
| 4.1 | Volver privado o protegido un alias que ya existe no oculta el texto del banco de sus movimientos que ya están en el teléfono: sus renglones no cambian de `syncTxid`. |
| 8.1 | Con conexión, las operaciones que el teléfono no sabe hacer (`OFFLINE_UNSUPPORTED`) fallan con "sin conexión" en vez de ir a la API. Se rompen: transferencia desde movimientos ya registrados, borrar una transferencia convertida, borrar un pago con cargo y crear o editar aliases protegidos. |
| 12.1 | Un alias privado o protegido (patrón vacío en el teléfono) coincide con **todo**: los movimientos nuevos sin conexión y todo el historial, al editar aliases, toman su nombre, su categoría y su privacidad. |
| 13.1 / 17.1 | DATE llega como `YYYY-MM-DD` y se compara como texto contra ISO completo. Presupuestos, flujo diario, comparación de meses, gráficas de deudas, gasto por alias o categoría y el resumen de la tarjeta excluyen el día 1 o incluyen el día 1 del mes siguiente. |

### 🟠 Medio
| # | Resumen |
|---|---|
| 3.1, 10.1, 11.1 | La versión se revisa **antes** de comprobar el dueño, lo que filtra entre usuarios si un id existe o se borró. Además, `checked()` revisa fuera de una transacción, así que no es un compare-and-set real. |
| 4.2 | La idempotencia de `syncPush` no es atómica: con pushes simultáneos o un log no guardado, un update choca consigo mismo y un comando sin id se aplica dos veces. |
| 4.4, 5.2, 11.2, 10.4 | Una op que siempre recibe RETRY, un conflicto o rechazo sin resolver, o un P2002 de un id secundario **detienen toda la cola** del dispositivo, sin tope de intentos. |
| 5.1 | Una op aplicada se quita antes de que su renglón llegue en la ventana, si hay una transacción vieja abierta. El cambio "desaparece" y el saldo regresa por un rato. |
| 4.3 | Una transacción larga en cualquier parte del servidor Postgres frena la descarga de todos los dispositivos. |
| 5.3 / 9.1 | "Restaurar editado" solo funciona para gastos e ingresos; en todo lo demás termina rechazado. |
| 9.2 | "Editar" un cambio rechazado lleva a un callejón sin salida: el cambio nuevo queda atorado detrás del rechazo. |
| 10.2 | "Agregar a un préstamo existente", `addCharge` y `restore` no son idempotentes, así que pueden sumar dos veces. |
| 8.2 | `SqliteStore.transaction` mete escrituras de otros flujos en una transacción ajena; si esta se revierte, se pierde un cambio que ya se mostró como guardado. |
| 8.3 | `query_cache` guarda respuestas del servidor con la privacidad desbloqueada, así que puede guardar texto privado en el teléfono. Por verificar. |
| 6.1, 13.5 | Cada query, comando y reporte lee y parsea **todos** los movimientos. |
| 13.2 | Los timestamps llegan sin zona y se leen como hora local (6 h de diferencia en México). |
| 13.3 | Las pruebas usan un formato de fecha que el servidor nunca manda, y por eso no detectaron 13.1 ni 13.2. |
| 14.1 | Los tickets, capturas y **estados de cuenta en PDF** en cola quedan sin cifrar y entran en el respaldo de iCloud. |
| 15.1 | Si la lectura de la llave de SQLCipher falla, se genera y guarda otra, y la base queda ilegible para siempre. |
| 15.2 | En iOS con el teléfono bloqueado, la sincronización en segundo plano no puede leer el Keychain (`WHEN_UNLOCKED`) y no hace nada. |
| 16.1 | En la web, crear un nombre automático y editar el movimiento en el mismo guardado produce un conflicto consigo mismo y un guardado a medias. |
| 16.2 | La versión se lee al abrir el diálogo, no al cargar la página, así que una pestaña vieja sobrescribe sin aviso. |
| 2.1, 2.2, 3.3, 4.10 | No hay índices `(userId, syncTxid)` ni `(entity, rowId)`, y las tablas de tombstones y operaciones no tienen limpieza. |
| 1.1, 1.2 | `check-types` falla en un clon nuevo sin compilar rules, y la web no transpila `@finnit/rules` (latente). |
| 18.1 | El plan de pruebas no cubre estos fallos, y afirma que los aliases protegidos funcionan con conexión. |

### 🟡 Bajo
1.3–1.6, 2.6–2.10, 3.4, 3.5, 3.7, 3.8, 4.6–4.9, 5.4–5.9, 6.3–6.6, 8.4–8.8, 9.3–9.6, 10.3, 10.5, 10.6, 11.3, 12.2–12.5, 13.4, 14.2–14.4, 15.3–15.5, 16.3, 16.4, 17.2–17.4. Ver el detalle en cada commit. Lo más visible para el usuario: las etiquetas de la cola fijas en español (6.3/11.3), las fechas mal mostradas en el selector de conflictos (9.4), el nombre técnico en los conflictos (9.3) y la falta de comprobación de que SQLCipher esté activo (8.4).

### Resueltos dentro del mismo PR
2.3 (cascadas), 2.4 (renglones viejos y globales), 2.5 (ventana por xmin), 3.2 (mitigado), 3.6 (versión de transferencias en la web), 4.5 (fechas en `input()`), 6.2 (mutations no usan respuestas guardadas), 0a53a48 (import faltante).

---

# Resolución (arreglos posteriores a la revisión)

Commits: `ce12c46` fix(api), `492ffd1` fix(offline) (motor y app), `a244ed5` fix(web), y el commit de documentación. Las pruebas se corrieron después de los arreglos: API (1204 unitarias y 18 de integración contra Postgres), core (501), web (123); tipos limpios en API, core, app y web.

## Hallazgo nuevo encontrado al arreglar

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| N1 | 🟠 | **Dos ediciones seguidas del mismo registro, hechas sin conexión, chocaban entre sí.** Las dos llevaban la `baseVersion` de la base del servidor. Cuando la primera se aplicaba, la segunda recibía STALE_VERSION y `changedUserFields` encontraba los campos de la primera, así que el resultado era CONFLICT contra el propio dispositivo. | Resuelto en `ce12c46` (`onlyMine`: si la última op aplicada a ese renglón es de este dispositivo y dejó la versión actual, la siguiente se aplica sin preguntar). |

## Estado por hallazgo

| # | Estado | Cómo |
|---|---|---|
| 1.1 | Resuelto | `check-types` depende de `^build`, y la API compila rules antes de `start:dev`. |
| 1.2 | Resuelto | La web transpila `@finnit/rules` y lo declara como dependencia. |
| 1.3 | Resuelto | Se quitaron `main` y `types` del package.json de rules. |
| 1.4 | Resuelto | `enum-parity.spec.ts` compara cada enum copiado con el de Prisma. |
| 1.5, 1.6 | Sin cambio | Informativos (1.5 es una mejora). |
| 2.1, 3.3, 4.10 | Resuelto | Índices `(userId, syncTxid)` en 22 tablas, `SyncTombstone(entity, rowId)` y `SyncOperation(userId, entity, entityId)`. |
| 2.2 | Resuelto | `SyncRetentionService` (90 días), `SyncRetention.tombstoneFloor` y `reset` al dispositivo; también se borran los tombstones de usuarios eliminados. |
| 2.6 | Resuelto | El trigger sale antes si la fila no cambió. |
| 2.7 | Mitigado | Documentado en `docs/deployment.md`: aplicar en horario de poco uso. La migración ya existente no se modificó, para no cambiar su checksum. |
| 2.8 | Resuelto | Las traducciones de categorías globales dejan tombstone con `userId` NULL. |
| 2.9 | Resuelto | `common/json/bigint-json.ts`, cargado por `main.ts` y por el setup de las pruebas. |
| 2.10 | Resuelto | Se quitó el trigger de tombstone de `User`. |
| 3.1, 10.1, 11.1 | Resuelto | `expectVersion` revisa al dueño antes de la versión. `versionedCall` y `PrismaService.inTransaction` hacen la revisión y la escritura del servicio en una sola transacción (web y push). |
| 3.2, 4.2 | Resuelto | `syncPush` reclama el `opId` antes de correr (`PENDING`), un segundo envío recibe RETRY o la respuesta guardada, y un reclamo que quedó colgado se retoma. |
| 3.4 | Resuelto | `freshClientId` para los lados de una transferencia y el saldo inicial; `claimClientId` para pagos, aportes y cargos. |
| 3.5 | Resuelto | `ownerOf` conoce la llave de `CreditCardTerms` y rechaza las tablas compuestas. |
| 3.7 | Sin cambio | Es el comportamiento esperado de un reintento. |
| 3.8 | Resuelto | Formateado con Prettier. |
| 4.1 | Resuelto | Al cambiar la privacidad de un alias se reenvían sus movimientos, y el teléfono vuelve a bajar todo una vez. Probado en integración. |
| 4.3 | Mitigado | `idle_in_transaction_session_timeout` de 60 s en las sesiones de la API, más documentación. Una transacción larga y activa sigue frenando la descarga, porque eso es lo que garantiza que no se salte nada. |
| 4.4, 5.2, 11.2, 10.4 | Resuelto | P2002 sobre la llave primaria en un create cuenta como APPLIED; otros errores de Prisma se rechazan; se valida la fecha al reprogramar; el teléfono tiene un tope de 8 RETRY; la cola se detiene solo por renglón. |
| 4.6 | Resuelto | Más tablas en `USER_FIELDS`, y las columnas de control nunca cuentan como conflicto. |
| 4.7 | Resuelto | Un movimiento privado ya no genera reglas de comercio ni avisos de cancelación con su texto; también se ocultan el nombre de sus adjuntos y los nombres de IA de las sugerencias. Las reglas que ya existían antes del cambio se quedan como estaban. |
| 4.8 | Resuelto | Se valida el cursor completo. |
| 4.9, 8.8, 12.2 | Sin cambio | Informativos o decisiones de diseño. |
| 5.1 | Resuelto | Una op aplicada se quita cuando la copia tiene la versión que reportó el servidor. |
| 5.3, 9.1 | Resuelto | Hay restore para 13 entidades (`RESTORABLE`), y el selector explica por qué no se puede donde no aplica. |
| 5.4 | Resuelto | Un conflicto con borrado sigue mostrando la versión del dispositivo. |
| 5.5, 15.3 | Resuelto | La primera descarga sigue desde `pullCursor`. |
| 5.6 | Resuelto | `putBase` nunca pone una versión más vieja. |
| 5.7 | Resuelto | `PARENT_DELETED`. |
| 5.8 | Resuelto | `clockSkewMs`: las horas se comparan con el reloj del servidor. |
| 5.9 | Resuelto | Los cambios siguientes del renglón se rebasan sobre la versión del servidor. |
| 6.1, 13.5 | Resuelto | `SqliteStore.list` guarda las listas ya parseadas hasta que una escritura toca esa entidad. |
| 6.2 | Resuelto (antes) | Ver `dda149d`. |
| 6.3, 11.3 | Resuelto | Etiquetas con llaves `offline.ops.*` en es y en. |
| 6.4 | Resuelto | Los cursores locales llevan la llave de orden; prueba incluida. |
| 6.5 | Resuelto | `Transaction.setAlias` pasa por `checked`. |
| 6.6 | Resuelto | Comandos `setCreditCardTerms` y `removeCreditCardTerms` sin conexión, con handlers en la API. |
| 6.7, 8.1 | Resuelto | Con conexión, `OFFLINE_UNSUPPORTED` se manda a la API; sin conexión se muestra el error de red. |
| 8.2 | Resuelto | `transaction(tx => …)`, y las demás escrituras esperan; prueba de rollback incluida. |
| 8.3 | Resuelto | No se guardan respuestas con el PIN abierto, y el caché se borra en las copias con el formato viejo. |
| 8.4 | Resuelto | `PRAGMA cipher_version`: el store no abre sin SQLCipher. |
| 8.5 | Resuelto | Las operaciones de sync no pasan por el caché de urql. |
| 8.6 | Resuelto | Jalar para actualizar sincroniza primero (espera 8 s como máximo). |
| 8.7 | Resuelto | Hash del texto en la llave y tope de 300 entradas. |
| 9.2 | Resuelto | Un rechazo ya no detiene las ediciones siguientes de su renglón. |
| 9.3, 9.4, 9.6 | Resuelto | Etiqueta del conflicto, días como días, montos como dinero, nombres en vez de ids, un token para el color y traducciones de campos. |
| 9.5 | Parcial | Ya es idempotente (`newId`) y conserva nombre y notas. Un movimiento que vino del banco regresa como manual, por diseño. |
| 10.2 | Resuelto | `chargeId` del dispositivo, y el reclamo del `opId` cubre los merges. |
| 10.3 | Resuelto (antes) | `status` ya no está en `USER_FIELDS` de `RecurringOccurrence`. |
| 10.5 | Resuelto | Las fechas anidadas también se convierten. |
| 10.6 | Resuelto | El id virtual manda sobre `args`. |
| 12.1, 12.3 | Resuelto | Los aliases sin patrón y los regex no se evalúan en el teléfono; la vista previa con regex va al servidor. |
| 12.4 | Resuelto | `Contact.create` guarda `clientWrittenAt`. |
| 12.5 | Resuelto | `realId` solo para `Contact.create` y los restore. |
| 13.1, 13.2, 13.3, 17.1, 17.2 | Resuelto | `isoDates` en `syncChanges`, con prueba de integración que revisa el formato real. Las copias viejas vuelven a bajar todo. |
| 13.4 | Resuelto | Las proyecciones (API y teléfono) excluyen las cuentas fuera del total. |
| 14.1 | Resuelto | Copias cifradas con AES-GCM. |
| 14.2 | Resuelto | Un solo aviso por resultado. |
| 14.3 | Resuelto | La consulta de estado corre solo con red y con la app abierta. |
| 14.4 | Resuelto | Carpeta por usuario y limpieza de huérfanos. |
| 15.1 | Resuelto | `readItemOrThrow`: la llave nunca se reemplaza si leerla falló. |
| 15.2 | Resuelto | `AFTER_FIRST_UNLOCK` para lo que necesita la tarea en segundo plano. |
| 15.4 | Resuelto | Un arranque en segundo plano no cierra la sesión. |
| 15.5 | Resuelto | Se borran las copias de otros usuarios que no tienen pendientes. |
| 16.1, 16.2, 16.3 | Resuelto | La versión viene de la página, existe `guard.own`, y la versión se lee al guardar si faltaba. |
| 16.4 | Mitigado | Hoy cada uso envuelve una acción idempotente (`createdRule`). |
| 17.3 | Resuelto | "Ya revisada" cuenta como aplicada. |
| 17.4 | No aplica | La app no pide las líneas del estado de cuenta. |
| 18.1 | Resuelto | Bloque 17 del plan de pruebas y la lista de lo que necesita conexión corregida. |

---

# Segunda revisión (PR completo contra main)

Se revisó la rama completa contra `main` después de los arreglos. Salieron 6 hallazgos más, todos confirmados y arreglados en el commit siguiente a `6088669`.

| # | Sev. | Hallazgo | Estado |
|---|---|---|---|
| R1 | 🟠 | **Cambios que se quedaban "enviándose" para siempre.** Si la app moría durante un push, nada regresaba esos cambios a pendiente: no se reenviaban y los cambios siguientes del renglón no los esperaban. Ya existía desde el primer motor. | Resuelto: `recoverInterrupted` al empezar cada push, y los renglones de lo que se está enviando esperan. Con prueba. |
| R2 | 🟠 | **La tercera edición seguida de un renglón sin conexión daba un conflicto falso.** Al reintentar se guardaba la base reescrita en vez de la que mandó el dispositivo. | Resuelto: `sentBase` se conserva en el reintento. Prueba de integración que falla sin el arreglo. |
| R3 | 🟠 | **La web pedía conflicto cuando solo cambió algo derivado** (el saldo de una cuenta, lo ahorrado en una meta, un pago de deuda). Ocurría más desde que se usa la versión de la página. | Resuelto: `editedSince` compara el renglón que mostró la página (`loaded`) o el leído al abrir; si ningún campo que edita el usuario cambió, se guarda sin preguntar sobre la versión nueva. |
| R4 | 🟠 | **El nombre de un adjunto se quedaba en el teléfono al volverse privado su movimiento.** Solo se reenviaba el movimiento. | Resuelto: migración `20261203090000_attachment_privacy_sync` (un trigger sobre `isPrivate` y `aliasId`), y al cambiar la privacidad de un alias se reenvían también sus adjuntos. Prueba de integración. |
| R5 | 🟠 | **Restaurar una meta cumplida la regresaba en 0.** | Resuelto: se restaura lo ahorrado aunque llegue a la meta. Prueba de integración. |
| R6 | 🟡 | **`docs/prd.md` no estaba actualizado** (lo exige la DoD de CLAUDE.md). | Resuelto: la sección Scope Implemented tiene el alcance sin conexión (API, app y web). |
