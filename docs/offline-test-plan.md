# Pruebas del modo sin conexión (rama `feat/offline-sync`)

Lista para probar en el teléfono, en orden: cada bloque supone que el anterior pasó. Marca cada casilla al confirmarla. Si algo falla, anota el número del paso y lo que viste (y, si hay, lo que dice la consola de Metro con `[offline]`).

**Convenciones**
- **Sin conexión** = modo avión (con Wi-Fi también apagado).
- **Nube** = el botón de la nube en el encabezado; **hoja** = la hoja que abre.
- "Coincide con la web" = abre la misma pantalla en la web (con conexión) y compara cifras.

---

## 0. Preparación

- [ ] API de esta rama corriendo, con las migraciones `20261130090000_offline_sync` y `20261201090000_import_ready_notification` aplicadas (`pnpm turbo run db:migrate:deploy --filter=@finnit/database`).
- [ ] `pnpm --filter @finnit/rules build` antes de arrancar la API.
- [ ] Web de esta rama corriendo (para comparar y para el paso 13).
- [ ] App: `npx expo prebuild --clean` y luego `pnpm app:install --os ios --debug --device` (módulos nativos nuevos: `expo-sqlite` con SQLCipher, NetInfo, `expo-crypto`, `expo-file-system`).
- [ ] Un usuario de prueba con datos variados: varias cuentas (una tarjeta de crédito con día de corte y de pago), movimientos de varios meses, un pago recurrente, un préstamo con calendario, un presupuesto del mes, una meta, un nombre automático y, si se puede, una conexión bancaria.
- [ ] Para los conflictos (paso 12): un segundo dispositivo o simulador con el mismo usuario, o la web.

## 1. Primera descarga

- [ ] 1.1 Inicia sesión con conexión. La app funciona normal mientras descarga (navega por Inicio e Historial).
- [ ] 1.2 Abre la nube durante la descarga: muestra el porcentaje. Anota cuánto tardó: ______.
- [ ] 1.3 Al terminar, la nube desaparece (con conexión y nada pendiente).
- [ ] 1.4 Cierra y vuelve a abrir la app con conexión: no vuelve a descargar todo (entra directo).

## 2. Indicador y hoja

- [ ] 2.1 Pon modo avión: aparece la nube tachada.
- [ ] 2.2 La hoja dice "Sin conexión", la hora de la última sincronización y "Sincronizar ahora" deshabilitado con su motivo.
- [ ] 2.3 Quita el modo avión: la nube desaparece sola en unos segundos.

## 3. Lectura sin conexión (todas las pantallas)

Con modo avión, abre cada pantalla. Ninguna debe quedar en blanco ni con error.

- [ ] 3.1 Inicio: saldos, totales del mes, flujo diario, comparación con el mes pasado, pagos próximos, tarjeta de presupuesto.
- [ ] 3.2 Historial (con filtros y "Por clasificar"), y el detalle de un movimiento.
- [ ] 3.3 Cuentas y tarjetas, y el detalle de una cuenta (saldo día a día). En la tarjeta: periodos, lo que se debe al corte, pago sin intereses, uso de crédito.
- [ ] 3.4 Recurrentes y Calendario, también meses adelante (más de 2 meses).
- [ ] 3.5 Deudas y el detalle de un préstamo (calendario de pagos).
- [ ] 3.6 Presupuestos, Metas y el detalle de una meta.
- [ ] 3.7 Análisis (tendencia y proyección).
- [ ] 3.8 Configuración → Categorías y Nombres automáticos.
- [ ] 3.9 Quita el modo avión y compara Inicio, Análisis, una tarjeta y un préstamo con la web: **coinciden**.

## 4. Movimientos y cuentas sin conexión

Con modo avión:

- [ ] 4.1 Crea un gasto y un ingreso: aparecen al momento en Historial y el saldo de la cuenta cambia.
- [ ] 4.2 Un gasto con un comercio que tiene nombre automático: aparece ya con ese nombre (y la categoría de su regla, si la hay).
- [ ] 4.3 Edita un movimiento (monto, categoría, nota), cámbiale el nombre y la privacidad.
- [ ] 4.4 Borra un movimiento: desaparece y el saldo se corrige.
- [ ] 4.5 Haz una transferencia entre dos cuentas: se ve en ambas.
- [ ] 4.6 Haz una transferencia por más de lo que hay en la cuenta de origen: la app la rechaza con el mismo mensaje que con conexión.
- [ ] 4.7 Crea una cuenta nueva y regístrale un gasto (sin conexión los dos).
- [ ] 4.8 La nube muestra el número de cambios y la hoja los lista con su hora.
- [ ] 4.9 Quita el modo avión: en segundos la lista queda vacía y la web muestra todo igual (saldos incluidos).

## 5. Pagos recurrentes sin conexión

- [ ] 5.1 Marca como pagado un pago de este mes y uno de dentro de 3 meses o más (que el servidor todavía no generó).
- [ ] 5.2 Omite uno y reabre otro.
- [ ] 5.3 Crea un pago recurrente nuevo, edítalo y páusalo.
- [ ] 5.4 Con conexión: en la web, los pagos quedan igual (incluido el de dentro de 3 meses, en su fecha).

## 6. Deudas sin conexión

- [ ] 6.1 Registra un pago de un préstamo: se crea el gasto, baja el saldo de la cuenta y la mensualidad queda pagada.
- [ ] 6.2 Un pago mayor a lo que se debe: lo rechaza.
- [ ] 6.3 Mueve un pago a otro día.
- [ ] 6.4 Crea una deuda "Otra deuda" y un préstamo nuevo: el préstamo aparece con lo básico y en la hoja dice "se completa al sincronizar".
- [ ] 6.5 Con conexión: el préstamo nuevo ya trae su calendario completo y la web coincide.

## 7. Presupuestos y metas sin conexión

- [ ] 7.1 Crea el presupuesto del mes siguiente, edita sus topes y borra uno de prueba.
- [ ] 7.2 Crea una meta con un primer aporte, agrega otro aporte y quita uno.
- [ ] 7.3 Con conexión: la web muestra lo mismo (lo ahorrado de la meta incluido).

## 8. Categorías, contactos y nombres automáticos sin conexión

- [ ] 8.1 Crea una categoría, renómbrala, ocúltala y muéstrala.
- [ ] 8.2 Borra una categoría en uso moviendo lo que tiene a otra.
- [ ] 8.3 Crea un contacto (desde un préstamo personal) y otra vez con el mismo nombre en otras mayúsculas: no se duplica.
- [ ] 8.4 Crea un nombre automático: los movimientos que coinciden lo toman al momento. Bórralo: se lo quitan.
- [ ] 8.5 Con conexión: el nombre nuevo de la categoría queda traducido y los movimientos privados que coincidan toman su nombre automático.

## 9. Tarjetas y sugerencias sin conexión

- [ ] 9.1 Registra un gasto en la tarjeta: el periodo actual y el uso de crédito cambian al momento.
- [ ] 9.2 Resuelve una sugerencia de transferencia con "No es transferencia" y otra con "Fue a mi cuenta": desaparecen.
- [ ] 9.3 Con conexión: la de "Fue a mi cuenta" queda convertida en transferencia.

## 10. Archivos en cola

Con modo avión:

- [ ] 10.1 Escanea un ticket: dice "Guardamos tu ticket". En la hoja aparece en "Archivos" como "Esperando conexión".
- [ ] 10.2 Importa una captura de la app del banco: queda en cola igual.
- [ ] 10.3 Sube un estado de cuenta: aparece en la lista como "Esperando conexión".
- [ ] 10.4 Crea un movimiento y adjúntale una foto (todo sin conexión): el adjunto dice "Esperando conexión".
- [ ] 10.5 Quita el modo avión: se suben solos. Llegan las notificaciones "Tu ticket está listo" y "Tu captura está lista"; al tocarlas se abre la revisión. Confirma el gasto del ticket.
- [ ] 10.6 En la hoja, el ticket y la captura desaparecen al confirmarlos; el estado de cuenta sigue su flujo normal; el adjunto se ve en el movimiento.
- [ ] 10.7 Ningún archivo quedó repetido (un solo ticket, un solo adjunto).
- [ ] 10.8 Cierra la app a la mitad de una subida y vuelve a abrirla: el archivo se sube (no queda en "Subiendo…").

## 11. Sesión

- [ ] 11.1 Con cambios pendientes (modo avión), cierra sesión: pregunta "Tienes N cambios sin subir".
- [ ] 11.2 "Cerrar sesión de todos modos", vuelve a entrar con la misma cuenta y quita el modo avión: los cambios se suben.
- [ ] 11.3 Con conexión y pendientes: "Sincronizar y cerrar sesión" sube todo y cierra.
- [ ] 11.4 "Cerrar sesión y borrar los cambios": pide confirmar; al volver a entrar, esos cambios ya no están y la app descarga todo otra vez.
- [ ] 11.5 Con pendientes de la cuenta A, entra con la cuenta B: B no ve nada de A. Vuelve a A: sus pendientes siguen y se suben.
- [ ] 11.6 Abre la app sin conexión con sesión iniciada: entra con los datos de la última vez.

## 12. Conflictos entre dos dispositivos

Dispositivo 1 (teléfono) y dispositivo 2 (otro teléfono, simulador o la web):

- [ ] 12.1 **Editar contra editar:** con el teléfono en modo avión, cambia el monto de un movimiento; en el otro dispositivo cambia su categoría. Quita el modo avión: aparece el conflicto en la hoja (pregunta en cuanto el otro dispositivo cambió algo que edita el usuario, aunque sea otro campo), con las dos versiones campo por campo y la hora de cada una.
- [ ] 12.2 Resuelve un conflicto con "Conservar el mío" y otro con "Conservar el del otro dispositivo": queda lo elegido en ambos dispositivos.
- [ ] 12.3 **Borrado contra edición:** borra en el otro dispositivo un movimiento que editaste sin conexión: pregunta "Mantener eliminado" o "Restaurar editado". Prueba las dos.
- [ ] 12.4 **Edición contra borrado:** borra sin conexión algo que el otro dispositivo editó: pregunta.
- [ ] 12.5 Un cambio que solo movió algo derivado (un saldo, tras una sincronización bancaria) **no** genera conflicto.

## 13. Diálogo de conflicto en la web

- [ ] 13.1 Abre en la web el diálogo de editar un pago recurrente; mientras está abierto, cambia ese pago desde el teléfono. Guarda en la web: aparece "Esto cambió en otro dispositivo" con lo tuyo y lo de ahora.
- [ ] 13.2 "Guardar el mío": se guarda. Repite y elige "Usar lo de ahora": se cierra y la página muestra lo del teléfono.
- [ ] 13.3 Borra algo desde el teléfono con el diálogo de editarlo abierto en la web: al guardar dice "Ya no existe".
- [ ] 13.4 Repite 13.1 con una meta, una categoría y un movimiento.

## 14. Sincronización en segundo plano

- [ ] 14.1 Con modo avión, haz un cambio. Cierra la app (que quede en segundo plano, sin forzar su cierre), quita el modo avión y espera. El sistema decide cuándo corre (en iOS pueden ser horas); revisa la web de vez en cuando.
- [ ] 14.2 En el simulador de iOS se puede forzar desde Xcode: pausa la app y en la consola de LLDB ejecuta `e -l objc -- (void)[[BGTaskScheduler sharedScheduler] _simulateLaunchForTaskWithIdentifier:@"com.expo.modules.backgroundtask.processing"]` (el identificador que usa `expo-background-task`; si no responde, revisa el `Info.plist` generado). Al reanudar, el cambio llega a la web.
- [ ] 14.3 En Android: con la app cerrada, el cambio llega en unos 15 minutos.

## 15. Privacidad y seguridad

- [ ] 15.1 En el simulador, ubica el archivo: `xcrun simctl get_app_container booted com.karlhub.finnitapp data`, carpeta `Documents/SQLite`. Abrirlo con `sqlite3` sin la llave falla ("file is not a database"): está cifrado.
- [ ] 15.2 Un movimiento privado sin conexión no muestra su texto original del banco en ninguna pantalla.

## 16. Casos de borde

- [ ] 16.1 Señal intermitente (activa y desactiva el modo avión varias veces mientras sincroniza): no se duplica nada.
- [ ] 16.2 Un cambio que el servidor rechaza (p. ej. una transferencia sin saldo hecha sin conexión) aparece en la hoja como "rechazado" con "Editar" y "Descartar".
- [ ] 16.3 Un cambio que depende de otro rechazado (un gasto en una cuenta creada sin conexión que el servidor no aceptó) queda "bloqueado".
- [ ] 16.4 Muchos cambios sin conexión (unos 50) suben bien y en orden.

## 17. Casos de la revisión del PR

Después de instalar la versión con los arreglos, la primera sincronización vuelve a bajar todo una vez (cambió el formato de las fechas). Los cambios pendientes se conservan.

- [ ] 17.1 Ten un nombre automático **protegido** o **privado**. Sin conexión, crea un gasto con otro comercio (p. ej. "OXXO"): no toma el nombre protegido ni su categoría. Crea o edita otro nombre automático sin conexión: el historial no se renombra.
- [ ] 17.2 **Con conexión**: convierte en transferencia dos movimientos ya registrados, borra una transferencia convertida, borra un pago de préstamo ligado a un cargo y edita un nombre automático protegido (con el PIN abierto). Todo funciona; antes respondía "sin conexión".
- [ ] 17.3 En la web, haz privado un nombre automático que ya tenga movimientos. Sincroniza el teléfono y revisa el archivo de la base (como en 15.1, con la llave del Keychain del simulador): esos movimientos ya no tienen su texto del banco.
- [ ] 17.4 Presupuesto del mes con un gasto del **día 1** y uno del día 1 del mes siguiente: sin conexión, el gastado cuenta el primero y no el segundo (igual que en la web). El flujo diario de Inicio incluye el día 1.
- [ ] 17.5 Deja un cambio en conflicto sin resolver y haz otros cambios en otros registros: esos sí suben. Un cambio que el servidor contesta mal ocho veces aparece en "Rechazados" ("No se pudo subir después de varios intentos").
- [ ] 17.6 Borra en la web una meta, una cuenta y un pago recurrente; edítalos sin conexión en el teléfono. Al sincronizar, "Restaurar editado" los trae de vuelta (la meta con lo que tenía ahorrado). En un ajuste de saldo o un lado de una transferencia, el selector explica por qué no se puede y ofrece "Aceptar".
- [ ] 17.7 En la web, abre "Editar movimiento", crea un nombre automático y cambia también la categoría: se guarda sin pedir conflicto. Deja la pestaña abierta, edita el mismo movimiento en el teléfono y guarda en la web: ahora sí pide conflicto.
- [ ] 17.8 Edita el mismo registro dos veces seguidas sin conexión: al sincronizar suben las dos sin conflicto.
- [ ] 17.9 Con el teléfono **bloqueado** (después de haberlo desbloqueado una vez), la sincronización en segundo plano sube un cambio (forzándola como en 14.2).
- [ ] 17.10 Toma un ticket y un estado de cuenta sin conexión. En `Documents/offline-files/<usuario>@<host de la API>/` del contenedor del simulador hay archivos `.bin` que no se abren como imagen ni PDF (están cifrados). Al volver la conexión se suben y se borran.
- [ ] 17.11 Jala para actualizar en el historial con un cambio hecho en la web: aparece sin esperar otra sincronización.
- [ ] 17.12 Cambia el idioma a inglés con cambios pendientes: la hoja los muestra en inglés.
- [ ] 17.13 Corta la primera descarga (modo avión a la mitad) y vuelve a abrir: sigue desde donde iba (la barra no empieza de cero).
- [ ] 17.14 Inicia sesión con otra persona en el mismo teléfono: la copia de la primera, si no tenía pendientes, se borra; si tenía, se conserva.

## 18. Pagos de cada compra

- [ ] 18.1 Abre una compra a plazos (Kueski) con conexión: en Compras cada compra es una tarjeta; "⋮" → "Ver pagos" lista sus pagos. Las compras que ya existían tienen sus pagos guardados (la API los llena al arrancar) y se pueden editar.
- [ ] 18.2 Sin conexión, cambia el monto de un pago pendiente: el pago del préstamo de ese día cambia al momento y aparece el aviso "Los pagos suman … más que el total". "Actualizar el total" lo quita; repite con "Repartir entre los pendientes". Al sincronizar quedan igual en la web.
- [ ] 18.3 Mueve un pago a la siguiente fecha con "Mover también los pagos siguientes": los demás se recorren. Sin esa opción no deja elegir una fecha después del siguiente pago.
- [ ] 18.4 Agrega una compra sin conexión: se abre su lista de pagos con las fechas del préstamo. Al sincronizar no se duplican (mismos ids).
- [ ] 18.5 Con pagos editados, cambia el número de pagos de la compra: el diálogo avisa; al guardar, los pendientes se recalculan y los pagados se quedan.
- [ ] 18.6 En Pagos, "⋮" → "Ver lo que incluye" en un pago con varias compras: lista cada parcialidad y una pendiente se edita igual.
- [ ] 18.7 Haz scroll en el detalle: el resumen se va y las pestañas se quedan bajo el encabezado; al soltar cerca del inicio, el resumen se ve completo o se esconde.
- [ ] 18.8 Edita el mismo pago en la web y en el teléfono sin conexión: al sincronizar aparece el conflicto (fecha y monto).

## 19. Marcar pagado: registrar, ligar o solo marcar

- [ ] 19.1 Registra un gasto desde Nuevo movimiento y vuelve a Inicio sin jalar: el saldo ya cambió. Igual al pagar una deuda y al marcar un pago.
- [ ] 19.2 Jala para actualizar con conexión: el logo gira mientras sincroniza y sale "Actualizado". En modo avión sale "Sin conexión: mostrando lo guardado en el teléfono".
- [ ] 19.3 Sin conexión, en Calendario toca "Marcar pagado" → "Registrar el gasto": el formulario llega con monto, cuenta, categoría y comercio del pago, la banda "Pago de …" y, en Avanzado, el pago fijo. Al guardar, el pago queda Pagado y el gasto aparece en el historial. Al sincronizar quedan ligados en la web.
- [ ] 19.4 "Ligar a un gasto que ya registré": la lista sale sin conexión (cerca en monto y fecha, primero los que dicen el nombre); la búsqueda por texto también. Al ligar, el pago queda Pagado.
- [ ] 19.5 "Solo marcarlo como pagado": pide confirmación; al confirmar queda "Pagado sin gasto" con el botón "Ligar gasto", que liga un gasto sin cambiar su fecha de pago.
- [ ] 19.6 En un pago de préstamo, "Marcar pagado" solo ofrece registrar o ligar; registrar crea el pago del préstamo (baja el saldo de la deuda).
- [ ] 19.7 En Nuevo movimiento (gasto) abre Avanzado → "Es el pago de…" y elige un pago: llena lo vacío sin borrar lo que escribiste. Si avisa de un posible duplicado y eliges "Es este", ese movimiento queda ligado al pago.

## 20. Conciliación pendiente

- [ ] 20.1 Marca un pago "Solo como pagado" y sincroniza el banco con su cargo: el pago queda ligado solo (sin preguntar) y deja de decir "Sin gasto ligado".
- [ ] 20.2 Un recurrente con precio en otra moneda (p. ej. 7.99 USD) cobrado en una cuenta sincronizada: tras sincronizar aparece "Coincidencia por confirmar" con el cargo y el aviso de otra moneda. Sin conexión, "Sí, es este" lo liga y "No es" lo descarta; al sincronizar queda igual en la web.
- [ ] 20.3 Un pago vencido de una cuenta manual sin gasto dice "Por registrar"; en una cuenta conectada dice "Vencido".
- [ ] 20.4 Registra a mano un gasto "Netflix" cerca de su fecha y monto: antes de cerrar pregunta "¿Es el pago de Netflix?". "Sí, ligarlo" lo marca pagado con ese gasto (también sin conexión); "No" solo guarda el gasto.
- [ ] 20.5 En la web, edita un recurrente: "Se cobra en otra moneda" pide monto y moneda juntos; al guardar se ve igual en el teléfono.

## 21. Pantalla Pagos

- [ ] 21.1 En Más aparece "Pagos" (ya no Recurrentes ni Calendario). Un enlace viejo (notificación de un pago, el widget) abre Pagos en su día.
- [ ] 21.2 Pagos: el calendario se pliega y despliega; la lista muestra solo lo pendiente o por conciliar; "Mostrar pagados" agrega el resto; buscar, tipo y cuenta filtran; tocar un día lo filtra.
- [ ] 21.3 Recurrentes: "+" crea uno sin conexión; ⋮ → Editar (también el precio en otra moneda), Pausar, Eliminar (pide confirmación) y Ver detalle.
- [ ] 21.4 Detalle: barras de los últimos 12 meses (gris lo marcado sin gasto), total, promedio y próximos pagos; editar desde ahí.
- [ ] 21.5 Resumen: los filtros de cuenta y tipo cambian tarjetas y gráficas.
- [ ] 21.6 Análisis termina con "Pagos recurrentes" y su cuestionario.

## 22. Calendario en Inicio

- [ ] 22.1 En Inicio → Próximos pagos cambia a "Calendario": muestra el mes con recurrentes y pagos de préstamos; abre en hoy con sus pagos; "Ver el mes" lista lo pendiente del mes; las flechas cambian de mes (también sin conexión).
- [ ] 22.2 Desde un pago del calendario, "Marcar pagado" ofrece registrar, ligar o solo marcar; tocar el pago abre su recurrente o su préstamo.
- [ ] 22.3 Cierra y abre la app: Próximos pagos sigue en Calendario.

---

## 23. Cambiar de entorno

- [ ] 23.1 Instala la Release con `production`, inicia sesión y deja que baje todo. Luego instala la Debug con `testing` (o `local`, que hoy apunta a testing) e inicia sesión con el mismo usuario: baja una copia nueva y los saldos son los de testing, no los de producción.
- [ ] 23.2 Registra un gasto en esa Debug: el saldo de la cuenta cambia en el teléfono y el gasto está en testing, no en producción.
- [ ] 23.3 Vuelve a la Release de producción: sus datos son los de producción y no aparece el gasto de testing.
- [ ] 23.4 Instala con `pnpm app:install` respondiendo "Yes, start clean" al reinicio de datos locales: al abrir, la app pide iniciar sesión y baja todo de nuevo. Ciérrala y ábrela otra vez: ya no se reinicia.

## Lo que se sabe que necesita conexión

- Convertir movimientos ya registrados en transferencia (con conexión funciona desde el teléfono).
- Los cargos nuevos que trae un estado de cuenta (el resumen del mes los muestra al sincronizar).
- Editar los movimientos de una captura en su revisión.
- Crear o editar nombres automáticos protegidos con PIN (con conexión funcionan desde el teléfono), las vistas previas con expresiones regulares y las sugerencias de patrón con IA.
- Conectar o sincronizar un banco, iniciar sesión con Google, el PIN de privacidad, el panel de administración.
