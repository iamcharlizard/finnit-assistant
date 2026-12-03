# Review of PR #41 (`feat/offline-sync` → `testing`)

Review commit by commit, in chronological order.

Severity:
- 🔴 High: breaks something or is a security risk.
- 🟠 Medium: fails in a realistic case or costs the developer effort.
- 🟡 Low: a detail or technical debt.

Status:
- **Open:** unresolved.
- **Resolved in `<sha>`:** a later commit fixes it.
- **Still in HEAD:** reviewed at the end, still present.

---

## 1. `c95d600` refactor(rules): move pure finance rules to @finnit/rules

| # | Sev. | Finding | Status |
|---|---|---|---|
| 1.1 | 🟠 | **`check-types` fails on a fresh clone.** The API uses `moduleResolution: node`, which takes the types from `typesVersions` (`dist/*.d.ts`), but in `turbo.json` `check-types` depends on `^check-types` and not on `^build`. On a fresh clone, `pnpm check-types` fails in the API until someone builds the package. Also, `start:dev` uses the old `dist` if you change a rule and don't rebuild it. | Open |
| 1.2 | 🟠 | **The web doesn't transpile `@finnit/rules`.** `apps/web/next.config.ts` only has `@finnit/ui` and `@finnit/core` in `transpilePackages`. It doesn't fail today, because the web only imports `core/sync/conflict-diff`, which doesn't use rules. But if the web imports a core module that uses rules, Next will get an uncompiled `.ts`. What's missing is adding `'@finnit/rules'`. | Open (latent) |
| 1.3 | 🟡 | **`main` and `types` point to a file that doesn't exist.** `packages/rules/package.json` sends them to `dist/index.*`, but there's no `index.ts`. An `import '@finnit/rules'` without a subpath fails. | Open |
| 1.4 | 🟡 | **Nothing detects the enums drifting apart.** `packages/rules/src/enums.ts` copies Prisma's enums by hand. If a value is added in `schema.prisma` and not copied here, neither a test nor TypeScript catches it. | Open |
| 1.5 | 🟡 | **Minor behavior change.** In `debt-insights.ts`, `months[0] ?? monthKey(today)` changes what happens with a horizon of 0: before it was `undefined`, now it's the current month. | Informational |
| 1.6 | 🟡 | **Changes unrelated to the refactor.** The commit deletes `apps/api/schema.gql` (an old copy) and reformats `jest-e2e.json`. | Informational |

## 2. `a98a0ed` feat(db): offline sync columns, triggers and tombstones

| # | Sev. | Finding | Status |
|---|---|---|---|
| 2.1 | 🟠 | **Tables have no composite index by user.** Each table only has an index on `syncTxid`. The plan asked for `(userId, syncTxid)`, which only exists on `SyncTombstone`. A per-user download walks every user's changes from the cursor, and the first download (cursor 0) reads the whole table. With few users it isn't noticeable, but it doesn't scale. | Open |
| 2.2 | 🟠 | **`SyncTombstone` and `SyncOperation` grow forever.** There's no cleanup or retention. When a user is deleted all their tombstones remain, because `SyncTombstone` has no foreign key to `User`. | Open |
| 2.3 | 🟠 | **Children deleted by cascade leave no tombstone.** When the parent no longer exists (for example, Attachment or Transfer when the Transaction is deleted, or DebtPaymentAllocation when the DebtPayment is deleted), the trigger inserts nothing and the comment says the parent's record covers it. That only works if the device replicates every `ON DELETE CASCADE` cascade of the schema. To check in the engine (`b6d3041`). _Update: `CASCADES` in `offline/rebase.ts` covers every child table whose owner comes from the parent, recursively. Tables with their own `userId` always leave a tombstone. I compared it with the schema's `onDelete: Cascade` and none is missing. What SET NULL clears arrives as an UPDATE of the child._ | Resolved in `b6d3041` |
| 2.4 | 🟠 | **How old and global rows are downloaded needs checking.** _Update in `41f6b55`: the download uses `>= lo` starting at 0, so old rows do arrive; global categories and translations are sent with `includesGlobal` and their tombstones are included. Global `MerchantTaxId` isn't synced, which is consistent._ Rows that already existed get `syncTxid = 0`; if the download filters with `> cursor` starting at 0, it skips them. Also, global categories and global `MerchantTaxId`s (`userId` NULL) generate tombstones with `userId` NULL; if the download filters only by `userId = me`, it never learns of those changes or deletions. Both to check in the sync module (`41f6b55`). | Resolved in `41f6b55` |
| 2.5 | 🟠 | **The xid cursor can skip transactions.** `pg_current_xact_id()` is assigned at the start of the transaction, not at commit. A long transaction (for example, a bank sync) that commits after a device already advanced its cursor would be left out if the cursor isn't bounded by `pg_snapshot_xmin`. The plan mentions it; to check in `41f6b55`. _Update: the window is `[lo, hi)` with `hi = pg_snapshot_xmin(...)`, so nothing is skipped. The cost described in 4.3 remains._ | Resolved in `41f6b55` |
| 2.6 | 🟡 | **An extra cost on every UPDATE.** The version trigger does `to_jsonb(NEW)` against `to_jsonb(OLD)` on every UPDATE of 37 tables. It weighs on wide tables like Transaction and on the bank sync's bulk updates. Not measured. | Open |
| 2.7 | 🟡 | **The migration locks many tables at once.** It takes `ACCESS EXCLUSIVE` on about 37 tables in a single transaction, and the `CREATE INDEX`es aren't concurrent. If the previous container keeps serving while `migrate deploy` runs, there can be lock waits. | Open |
| 2.8 | 🟡 | **Global categories' translations leave no tombstone.** The `CategoryTranslation` trigger looks up the owner in `Category.userId`, which is NULL for global ones, so deleting them never generates a tombstone. The "cascading parent" case gets confused with the "global category" case. | Open |
| 2.9 | 🟡 | **`BigInt.prototype.toJSON` is changed for the whole process.** `main.ts` modifies it globally, and that affects any code that serializes a BigInt. It also doesn't apply in tests that don't go through `main.ts`. | Informational |
| 2.10 | 🟡 | **The `User` tombstone is useless to anyone.** It uses `userId = OLD.id`, but that user no longer exists to download it. | Informational |

## 3. `ce88813` feat(api): client ids and version checks for movements, transfers, accounts, categories

| # | Sev. | Finding | Status |
|---|---|---|---|
| 3.1 | 🟠 | **`deleteTransfer` checks the version before checking the owner.** `transfers.service.ts` `delete()` calls `expectVersion` (`SELECT … FOR UPDATE` without `userId`) before `transferOfMovement(…, fromTxn: { userId })`. Another user who knows the id of someone else's transfer can call `deleteTransfer(id, expectedVersion: 0)`. They get `STALE_VERSION` with `currentVersion`, or `DELETED`, and so confirm that transfer exists and see its version. It also leaves the row locked for the transaction's duration. They can't delete anything, because the owner check fails afterwards, and the ids are UUIDs, so they're hard to guess. Still, it's an information leak between users. The other paths (transaction, account, category) check the owner first. | Still in HEAD |
| 3.2 | 🟠 | **Two simultaneous sends of the same create fail instead of returning the row.** `claimClientId` checks and then creates, but not in the same transaction or with a lock. If the same create arrives twice at once (a retry while the first is still running), both see `'new'`, and the second blows up with a Prisma unique key error (P2002) instead of returning the existing row. To check whether `SyncOperation` prevents it in `syncPush` (`41f6b55`). _Update: it doesn't, because `SyncOperation` is read before and written after. P2002 isn't a `GraphQLError`, so the result is RETRY and the next attempt gets `exists`: creates recover. The updates case is in 4.2._ | Mitigated (see 4.2) |
| 3.3 | 🟠 | **`wasDeleted` searches without an index.** It searches `SyncTombstone` by `(entity, rowId)`, but the only index is `(userId, syncTxid)`. It walks the whole table on every create with a device id and every edit of a row that doesn't exist, and the table is never cleaned (see 2.2). | Open |
| 3.4 | 🟡 | **The ids of a transfer's sides aren't validated.** `fromTxnId` and `toTxnId` (and `openingTxnId` in accounts) don't go through `claimClientId`. They aren't validated as UUIDs and tombstones aren't checked, so a deleted movement's id can be recreated. If the id already exists, Prisma fails with a duplicate key (it doesn't overwrite anything), but the error isn't typed. | Open |
| 3.5 | 🟡 | **`expectVersion` assumes the table has an `id` column.** It would fail with an SQL error on `CreditCardTerms` (its key is `accountId`), `CategoryHidden` and `TransactionTag` (composite keys), even though they're in `SYNCED_TABLES`. Nobody calls it with those tables today. | Latent |
| 3.6 | 🟡 | **How the web gets a transfer's version needs checking.** `deleteTransfer` receives the transfer's `expectedVersion`, but in this commit the GraphQL `Transfer` type doesn't expose `version`, only its movements (`fromTxn` / `toTxn`). To see what the web sends (`9272d40`, `transfer-group-card`). _Update: the web reads the transfer's version with `syncRow('Transfer', id)` when confirming the deletion; it doesn't need the field on the GraphQL type._ | Resolved in `9272d40` |
| 3.7 | 🟡 | **A retry with different data returns the old one silently.** If a retry sends the same id with other content, `claimClientId` returns the old row and doesn't say so. With real retries that's expected, but misuse isn't detected. | Informational |
| 3.8 | 🟡 | **Formatting without Prettier.** The import `ID, Int } from '@nestjs/graphql'` in `transactions.resolver.ts` was badly formatted. | Nit |

## 4. `41f6b55` feat(api): sync module (syncChanges pull, syncPush)

| # | Sev. | Finding | Status |
|---|---|---|---|
| 4.1 | 🔴 | **The bank text stays on the phone after making an automatic name private.** `sync-tables.ts` hides a movement's `description`, `merchantName` and `notes` when its alias is private or protected (`LEFT JOIN "MerchantAlias" a`). That decision is only made when **sending** the movement's row. If the user later marks an existing alias as private or protected, the alias row changes, but its movements' rows don't: `recomputeAliasesSql` only updates them when `aliasId` or the category changes (`merchant-alias.sql.ts:109`). Their `syncTxid` doesn't move and the phone never gets the hidden version, so the bank text stays in the local database. This contradicts the requirement that private text never be on the device. The opposite case fails too: removing privacy, the text doesn't come back. | Still in HEAD |
| 4.2 | 🟠 | **A device can conflict with itself.** `apply()` reads `SyncOperation`, runs the handler and stores the result in separate steps, without a lock or a shared transaction. This happens in two cases: (a) two pushes with the same op arrive at once (the app and the background task, or a retry while the first is still running), or (b) the process dies between the handler and the log's `create`. In both, the second attempt of an **update** with `baseVersion` gets STALE_VERSION. Then `changedUserFields(baseValues, server)` finds the device's own change and answers CONFLICT, and the user sees a conflict with themselves. A command that doesn't use a version would apply twice. It's fixed with a lock per `(userId, opId)` (`pg_advisory_xact_lock`) or by storing the result in the same transaction as the write. | Open |
| 4.3 | 🟠 | **A long transaction stops everyone's sync.** `hi = pg_snapshot_xmin(pg_current_snapshot())` is the oldest xid still running on **the whole Postgres server**. An "idle in transaction" session, a `pg_dump` or `db:promote`, or a bank sync of several minutes hold back every device's progress while they last. No data is lost, but nothing new arrives. | Open |
| 4.4 | 🟠 | **A non-GraphQL error is retried forever.** Any error that isn't a `GraphQLError` (a P2003 foreign key, a code `TypeError`, an `Error('Transfer not found after creation')`) becomes `RETRY` and isn't logged. A "poisoned" op is retried indefinitely and can stop the device's FIFO queue. To see whether the engine (`b6d3041` / `dda149d`) has an attempt cap. _Update: the engine has no cap (`attempts` grows and backoff reaches 5 min), and `pushPending` does `break` when the op is in backoff, so **the whole queue** stays stuck behind it. See 5.2._ | Confirmed, still in HEAD |
| 4.5 | 🟠 | **Dates failed validation.** `input()` uses `plainToInstance` without implicit conversion, so a JSON date string isn't converted to `Date` and `@IsDate` fails. In this commit, `Transaction.create` with `txnDate` would be rejected as VALIDATION. The session summary says it was fixed later (`input()` converts dates). _Update: in `1abe022`, `input()` retries validation converting to `Date` the properties that fail `isDate`. It only converts top-level ones, see 10.5._ | Resolved in `1abe022` |
| 4.6 | 🟡 | **Some tables always give a conflict.** Tables not in `USER_FIELDS` use all keys in `changedUserFields`, including `version` and `updatedAt`, so any STALE on them is always CONFLICT. Later commits add more tables to the list. | Partial (see later commits) |
| 4.7 | 🟡 | **Private text can remain in other tables.** `MerchantRule.pattern`, `Notification.title/message`, `Attachment.fileName` and `RecurringSuggestionState.aiName` are sent in full, and can carry a private movement's merchant. To confirm whether any is filled with private movements' text. | To verify |
| 4.8 | 🟡 | **A tampered cursor causes a 500 error.** The cursor validates `lo` and `hi`, but not `e`: with `e = -1`, `SYNC_TABLES[-1]` is `undefined` and the query blows up with 500 instead of `Invalid sync cursor`. It only affects whoever tampers with their own cursor. | Open |
| 4.9 | 🟡 | **The commit edits a migration that already existed.** It changes the `RecurringEssentialProfile` tombstone's `rowId` to `userId`, which fixes a mismatch with `sync-tables`. But any local database that had already applied it ends up with another checksum. | Informational |
| 4.10 | 🟡 | **The download does JOINs without composite indexes.** Child tables are filtered by owner with JOINs, without an index on `(userId, syncTxid)`. This aggravates 2.1. | Open |

## 5. `b6d3041` feat(core): offline engine (local changes, push, pull, conflicts)

| # | Sev. | Finding | Status |
|---|---|---|---|
| 5.1 | 🟠 | **An already applied change can revert on screen.** `finishPull` removes `applied` ops with `appliedAt <= startedAt`, assuming the window just downloaded includes them. But the window ends at `hi = pg_snapshot_xmin` (the oldest still running), not at the moment the download started. If an older transaction was still open at the start (see 4.3), the op's row has `syncTxid >= hi` and doesn't come in this window, but the op is removed anyway. The screen goes back to the old base: the change "disappears" and balances moved with `inc` return to the previous value until the next window. The fix is to remove the op only when the base has its version, or to store with each op the server's xid and compare it with `hi`. | Still in HEAD |
| 5.2 | 🟠 | **A single op stops the whole queue.** `pushPending` does `break` (not `continue`) when an op is in backoff (`nextAttemptAt > now`) or when its `entityId` has an open conflict or rejection. The comment says it "waits after a conflict on the same row", but in practice it stops **all** later changes, even other rows'. There are three cases: (a) an unresolved conflict; (b) an undismissed rejection, followed by another change to the same row; (c) an op the server answers with RETRY forever (4.4: there's no attempt cap). In all three, the phone stops uploading changes until the user acts. | Still in HEAD |
| 5.3 | 🟠 | **"Restaurar editado" only works for movements.** `resolveConflict('mine')` on something deleted on the server sends `kind: 'restore'`. In HEAD, the API only has `Transaction.restore`, which also only accepts expenses and income. For any other entity (account, debt, budget, goal, transfer…) the server answers `REJECTED UNSUPPORTED` after the user chose to keep theirs. To see whether the UI offers that option only where it exists (`21e373b`). _Update: `ConflictSheet` shows "Restaurar editado" for **any** entity with `deleted-there`; see 9.1._ | Confirmed, still in HEAD |
| 5.4 | 🟡 | **The row disappears during a conflict with a deletion.** When the server answers CONFLICT with the row deleted, `deleteBase` and then `rebuild` run. A `patch` over `null` returns `null`, so the row disappears from the screen while the conflict is still open. This contradicts the comment that "the device keeps showing its version". `conflict.mine` is stored. | Open |
| 5.5 | 🟡 | **A cut restarts the whole first download.** The cursor is only stored when the window finishes. If the app closes halfway through the first download, the next one starts from zero, and with a long history this repeats. | Open |
| 5.6 | 🟡 | **The base doesn't compare versions when saving.** `putBase` (on download and on a CONFLICT) overwrites without comparing versions. It doesn't cause a bug today, because each page reads the current state and filters by `< hi`, but there's no protection if the order changes. | Informational |
| 5.7 | 🟡 | **Cascades don't reach what was created offline.** Local cascades only walk the base (`baseWhere`). If a child is created offline (for example, an attachment) and the server deletes its parent, the child stays visible as an orphan. | Open |
| 5.8 | 🟡 | **The times mix two clocks.** The device's time (`clientWrittenAt`) is shown next to the server's (`updatedAt` or `clientUpdatedAt`) in the conflict chooser. If the phone's clock is off, the comparison of "who wrote last" misleads. | Informational |
| 5.9 | 🟡 | **Choosing "the server's" doesn't carry the following changes.** With `resolveConflict('server')`, the other pending changes of the same row are sent later with their old `baseVersion`, so the user can get another conflict for the same row. | Open |

## 6. `6346af9` feat(core): answer the app's queries and writes on the device

| # | Sev. | Finding | Status |
|---|---|---|---|
| 6.1 | 🟠 | **Each query reads the whole movements table.** `transactions`, `transactionSpending` and each command (with `showMovement` → `movementCaches`) read **all** of the user's `Transaction` rows plus all accounts, categories, translations, aliases and transfers. In SQLite (`sqlite-store.ts` `list`) that's `SELECT data FROM rows WHERE entity = ?` plus a `JSON.parse` per row. Then it sorts and filters in JS. With "the whole history" on the phone (thousands of movements), every history screen, every "load more" and every save repeat that work. | Still in HEAD |
| 6.2 | 🟠 | **What an offline mutation answers needs checking.** `executeLocal` answers a root without a local resolver with `ctx.persisted[key]`, the server's last answer. That also applies to **mutations**: if a mutation without a local command reaches `executeLocal` with `persisted`, it returns the old answer **without running anything** and the screen thinks it saved. To see whether the app's exchange (`dda149d`) sends mutations to `executeLocal` only when they're covered. _Update: the exchange only runs on the phone operations with all their roots covered, and a mutation that fails on the network doesn't use `persisted` (`operation.kind !== 'query'`)._ | Resolved in `dda149d` |
| 6.3 | 🟡 | **The pending list's labels are hardcoded in Spanish.** `label` uses texts like `` `Gasto · …` ``, `Editado`, `Transferencia` or `Cuenta nueva` in 5 command files. The sync sheet shows them as is (`sync-sheet.tsx:132`), so a user in English sees them in Spanish. This breaks the "Never hardcode UI text" rule. Also the text is stored in the queue, so changing the language doesn't translate it. | Still in HEAD |
| 6.4 | 🟡 | **Pagination can start over.** In `connection()`, if the `after` cursor's row no longer exists (it was deleted or filtered out), `findIndex` gives -1 and the page starts from the beginning. "Load more" repeats the first page instead of continuing; the API uses keyset and continues. | Open |
| 6.5 | 🟡 | **`setAlias` in the push doesn't pass the version.** The `Transaction.setAlias` handler doesn't receive `sync` (neither `expectedVersion` nor `clientWrittenAt`), although the command does store the base: a name set offline overwrites without detecting a conflict. With a protected alias the result is always `PRIVACY_LOCKED`, because the push doesn't have the unlock header. | Open |
| 6.6 | 🟡 | **A new card doesn't have its terms offline.** `createAccount` offline doesn't create local `CreditCardTerms`, so a card created offline has no cut-offs or payment dates until it syncs. | Open |
| 6.7 | 🟡 | **Some operations fail with a generic error.** `OFFLINE_UNSUPPORTED` (converting already recorded movements into a transfer, or deleting a converted transfer) is thrown as a plain `Error`. To see how the UI shows it. _Update: it's worse than expected, see 8.1._ | See 8.1 |

## 7. `0a53a48` fix(api): import TransactionAliasInput in the sync push

Adds the import `6346af9`'s `Transaction.setAlias` handler was missing. Without it the API didn't compile, so `6346af9` leaves the branch broken for one commit (it matters if someone bisects). No other findings.

## 8. `dda149d` feat(mobile): offline copy on the device (SQLite, sync, local answers)

| # | Sev. | Finding | Status |
|---|---|---|---|
| 8.1 | 🔴 | **Several features fail with "offline" even with a network.** After the first download, `offlineExchange` runs on the phone **every** operation whose roots are covered, with or without a network. When the local command throws `OFFLINE_UNSUPPORTED`, `runLocal` answers `offlineError` (network error `OFFLINE`) **instead of sending it to the API**. So in HEAD, on the phone and **online**: (a) creating a transfer from already recorded movements (`createTransfer` with `fromTransactionId`/`toTransactionId`, which the new movement form and the duplicates flow use); (b) deleting a converted transfer; (c) deleting a debt payment linked to a charge (`payment.chargeId`, in `debts.ts`); (d) creating or editing a **protected** automatic name (`catalog.ts`). Also, editing an alias that's already protected throws `PRIVACY_LOCKED` on the phone even if the user unlocked with their PIN. The fix is that, with a network, an `OFFLINE_*` from the local command is sent to the API (`forward`). | Still in HEAD |
| 8.2 | 🟠 | **A download error can undo a change that was already shown.** `SqliteStore.transaction` uses a global `depth` counter: if a transaction is open, **any** new call does `return work()` and runs inside it, even if it comes from another async flow. For example, a `recordChange` from a screen while the sync is storing a download page gets into the download's transaction. If that transaction fails and rolls back, the user's change is lost even though the screen already showed it as saved. Writes also get mixed. The fix is passing an explicit transaction context or token, or putting everything on the queue (`queue`). | Still in HEAD |
| 8.3 | 🟠 | **The query cache can store private text.** `network$` stores in `query_cache` (SQLite) the answer of **every** query sent to the API. With privacy unlocked (header `x-privacy-unlock`), the API returns the original text of private or protected movements in the queries resolved on the server (statement review, duplicate candidates, suggestions…). That text stays stored on the phone, which contradicts the requirement. To confirm which uncovered queries carry private text. | To verify |
| 8.4 | 🟡 | **It isn't verified that encryption is on.** If `useSQLCipher` doesn't end up in the build (for example, an old prebuild), `PRAGMA key` does nothing in plain SQLite and the database stays **unencrypted** without any warning. It can be checked with `PRAGMA cipher_version`, refusing to open if it comes back empty. | Open |
| 8.5 | 🟡 | **Download pages stay in memory.** `syncChanges` runs through the urql client, which has `cacheExchange`. Each page (up to 500 rows) has another cursor, so they all stay in urql's in-memory cache during the session. On the first download, with a long history, it can be tens of MB. Use `requestPolicy: 'no-cache'` or send them without going through the cache. | Open |
| 8.6 | 🟡 | **"Pull to refresh" doesn't refresh.** With the first download done, covered queries are always answered on the phone. Pulling to refresh reads SQLite again but doesn't trigger `offlineSync.sync()`, so it brings nothing new from the server until the next trigger (returning to the app, reconnecting or a local change). | Open |
| 8.7 | 🟡 | **The query cache has no limit.** `query_cache` grows without a limit, with one entry per variables combination (every month, every search…). Also, the key `nombre:largoDelTexto:variables` can collide between two operations with the same name and the same length. | Open |
| 8.8 | 🟡 | **Offline, the app opens with the last user.** If there's no network at start, the app opens with `cachedMe`, even if the refresh token already expired or the admin disabled the user. That's what was decided, but a disabled user keeps seeing their data until the network comes back. | Informational |

## 9. `21e373b` feat(mobile): offline indicator, sync sheet and conflict chooser

| # | Sev. | Finding | Status |
|---|---|---|---|
| 9.1 | 🟠 | **"Restaurar editado" fails after choosing it, except on expenses and income.** `ConflictSheet` shows the button for any entity deleted on the other side, but the API only has `Transaction.restore`, and only for `expense`/`income`. On an account, debt, goal, budget, transfer or adjustment, the user picks "Restaurar" and the op ends in `REJECTED` (`UNSUPPORTED` or `VALIDATION_ERROR`). Their data stays in "Rechazados" without a useful explanation. Confirms 5.3. | Still in HEAD |
| 9.2 | 🟠 | **"Editar" on a rejected change leads to a dead end.** The button opens the movement, but the new change the user makes lands on an `entityId` with an open rejection. `pushPending` considers it `stuck` and stops the queue (5.2), so it's never sent. The only way out is to "Descartar" the rejection, which also reverts its effects: if it was a create, the edited movement disappears. | Still in HEAD |
| 9.3 | 🟡 | **Conflicts show the entity's technical name.** `labelOf` looks up the label only in `pending` and `rejected`, but an op in conflict has `status: 'conflict'`, so it's in neither list. That's why the conflict's row always shows the technical name (`"Transaction"`, `"Account"`) instead of "Gasto · Starbucks". | Open |
| 9.4 | 🟡 | **Dates without a time show a day earlier.** In the chooser, `show()` formats every ISO string as a Mexico City date and time. `txnDate` is stored at UTC midnight, so a movement from November 29 shows as "28 nov, 18:00". Also amounts come out as a raw number, without money formatting, and `metadata` comes out as JSON. | Open |
| 9.5 | 🟡 | **Restoring loses data and can duplicate.** `Transaction.restore` creates a **new** movement, with another id and `source: manual`, and loses `externalId`, the bank origin and the alias. If the movement was private, `description` and `merchantName` come as NULL from the phone and it's restored without its text. It isn't idempotent (no id is passed), so with 4.2 it can be duplicated. In this commit, `txnDate` as a string failed `@IsDate` (4.5). | Open |
| 9.6 | 🟡 | **Style nits.** The badge uses a fixed color (`bg-[#ba1a1a]`) instead of a theme token. Untranslated fields show their technical name (`fieldLabel` falls back to `field`). | Nit |

## 10. `1abe022` feat(offline): debts and recurring payments on the device

Verification: in HEAD the API unit tests for `debts` and `recurring-expenses` pass (12 suites, 226 tests), covering the services' move to `debt-ledger`, `loan-schedule` and `debtInsights`.

| # | Sev. | Finding | Status |
|---|---|---|---|
| 10.1 | 🟠 | **`checked()`'s version check protects nothing and leaks other users' data.** `checked(table, write)` calls `expectVersion(this.prisma, …)` **outside a transaction**. The `SELECT … FOR UPDATE` runs in autocommit and releases the lock as soon as it ends, and the write (`recurring.update`, `debts.update`, `loans.updateCharge`…) comes later on another connection. There are two consequences. (a) **No real protection:** another change can slip in between the check and the write, so the version works as a warning, not as compare-and-set, for RecurringExpense, RecurringOccurrence, Debt, DebtCharge and DebtPayment. (b) **The same leak as 3.1, on more entities:** the check runs before the service checks the owner. If a user sends `syncPush` another user's `entityId` with any `baseVersion`, the answer changes depending on the foreign row: if it exists and the version doesn't match, `STALE_VERSION` ends in `CONFLICT deleted:true`, because `changes.row` does filter by owner; if it was already deleted, `DELETED`; if it never existed, `NOT_FOUND`. With that they know whether that id exists or existed, and the row stays locked for an instant. | Still in HEAD |
| 10.2 | 🟠 | **"Agregar a un préstamo existente" isn't idempotent.** `Debt.create` with `mergeIntoDebtId` sends `id: undefined`, so it doesn't go through `claimClientId` and only `SyncOperation`'s log protects it. With 4.2 (log not written, or two pushes at once), the amount is **added twice** to the target loan. `Debt.addCharge` (no id) and `Transaction.restore` (9.5) aren't idempotent either. | Open |
| 10.3 | 🟡 | **A payment can ask about a conflict just because the system marked it overdue.** `RecurringOccurrence` has `status` in `USER_FIELDS`, but the scheduler changes it (for example to `missed`). Paying or skipping offline a payment the server marked overdue meanwhile ends in CONFLICT and asks the user, even though nobody else edited it. | Open |
| 10.4 | 🟡 | **An invalid date when rescheduling is retried forever.** `RecurringOccurrence.reschedule` uses `new Date(String(op.args?.dueDate))` without validating. An invalid date reaches Prisma, the error isn't GraphQL and ends in infinite RETRY (4.4, 5.2). | Open |
| 10.5 | 🟡 | **Nested dates still fail.** `input()`'s date conversion only touches top-level properties with an `isDate` error. Dates inside nested objects or arrays (`ValidateNested`) still fail with VALIDATION. | Open |
| 10.6 | 🟡 | **Virtual ids trust `args`.** Ops with a virtual id (`v~<expense>~<día>`) take `recurringExpenseId` and `scheduleDate` from `args`, not from the id. If the two don't match, it acts on `args`' date. `occurrenceByKey` checks the owner, so the risk is only consistency. | Informational |

## 11. `a255221` feat(offline): budgets and goals on the device

| # | Sev. | Finding | Status |
|---|---|---|---|
| 11.1 | 🟠 | **`checked()` also protects budgets and goals without a transaction.** `Budget.update/delete`, `Goal.update/delete` and `GoalContribution.delete` use the same `checked()`: the version is checked outside a transaction and before checking the owner. It's the same problem as 10.1 (no real compare-and-set and it leaks whether the id exists), now on 3 more entities. | Still in HEAD |
| 11.2 | 🟠 | **Secondary ids can jam the queue forever.** The ids of a contribution (`contributionId`), a debt payment (`paymentId`) and its movements, a transfer's sides and the initial balance movement are created with `withClientId` **without** `claimClientId`. If the op was already applied but its `SyncOperation` log wasn't written (4.2), every resend fails with P2002 (duplicate key). That error isn't GraphQL, so it's RETRY: it's never logged and is retried forever, and with 5.2 it stops the device's whole queue. The fix is treating a device id's P2002 as "already exists" (APPLIED) or passing those ids through `claimClientId`. | Still in HEAD |
| 11.3 | 🟡 | **Budgets' and goals' labels are still hardcoded in Spanish.** The queue's new labels (`Presupuesto nuevo`, `Meta nueva`, `Aporte`…) are written in Spanish in `commands/planning.ts`, as in 6.3. | Still in HEAD |

Well done: budget `caps` now carry `@IsArray @ValidateNested @Type`, and `BudgetCategoryInput` has validators, so `whitelist` no longer strips them in the push. `createBudgetFromTemplate` also goes through `claimClientId`. Contributing to a goal moves `currentAmount` with `inc`, so it adds correctly to contributions made on another device.

## 12. `d965d04` feat(offline): categories, contacts and automatic names on the device

| # | Sev. | Finding | Status |
|---|---|---|---|
| 12.1 | 🔴 | **A private or protected automatic name applies to every movement on the phone.** `sync-tables.ts` sends `pattern` as NULL when the alias is private or protected (4.1). On the phone, `candidate()` (`commands/catalog.ts`) turns it into `''`, and `aliasMatches('contains', texto, '')` returns **true for any text** (`''.includes('')`). Also `aliasOrder` puts protected ones first. **I reproduced it:** with a protected alias, `pickAlias` picks the protected alias for "OXXO REFORMA" and for "NETFLIX.COM". It has two effects. (a) `autoNameAndCategory`: **every movement created offline** gets that alias, so it shows with its name, as private and with its category. (b) `applyAliases`, which runs when creating, editing or deleting an alias offline, changes the `aliasId` of **the whole visible history** to that alias. Only `args.input` goes to the server, so the server's data isn't damaged. But the local copy looks wrong until the change uploads and the next window replaces it; offline, indefinitely. The fix is excluding aliases with an empty or null `pattern` (or the hidden `isPrivate`/`isProtected` ones) from `pickAlias`, and leaving on those movements the `aliasId` the server sends. | Still in HEAD |
| 12.2 | 🟠 | **A hidden movement's `aliasId` goes stale.** `applyAliases` skips `privateHidden` movements, so if an alias changes offline, their local `aliasId` stays as it was. That's right so as not to guess, but if the new alias should take them, the phone doesn't reflect it until the next download. | Informational |
| 12.3 | 🟡 | **JS and Postgres regexes aren't the same.** With `matchType: 'regex'`, the phone uses JS's `RegExp` and the server uses Postgres POSIX regex (`~*`). Classes (`[[:alpha:]]`), word boundaries (`\m`/`\M` vs `\b`) and lookaheads behave differently, so a regex valid on one side can fail or match differently on the other. Also, a regex with catastrophic backtracking is evaluated on the phone's JS thread, without the time limit the server applies. | Open |
| 12.4 | 🟡 | **The category and contact handlers don't pass the device's time.** `Category.hide/show` and `Contact.create` don't receive `clientWrittenAt`, and `hide`/`show` don't check the version. That case is harmless, because hiding is idempotent. | Informational |
| 12.5 | 🟡 | **`realId` is detected generically.** `run()` reports `realId` when **any** create returns an object with an `id` different from the device's. Today it only happens with contacts, but a future handler that returns something else (for example, the parent row) would send a wrong `realId`. Also, on the phone only `contactRef` (in the API) uses that mapping, and the engine doesn't rewrite local ids. | Open |

## 13. `bb189d7` feat(offline): dashboard and analytics answered on the device

| # | Sev. | Finding | Status |
|---|---|---|---|
| 13.1 | 🔴 | **Date ranges leave out the first day of the month and include the first of the next.** `Transaction.txnDate` is `@db.Date`, so `to_jsonb(r)` in `syncChanges` sends it as `"2026-11-01"`, without a time. Movements created on the phone use `dateOnly()`, which gives `"2026-11-01T00:00:00.000Z"`. The resolvers compare `String(t.txnDate)` against full ISO bounds, and in text order `"2026-11-01" >= "2026-11-01T00:00:00.000Z"` is **false** and `"2026-12-01" < "2026-12-01T00:00:00.000Z"` is **true** (I checked it). So, for the movements coming from the server: **(a)** a budget's spending in the month (`planning.ts monthRange`) **excludes day 1 and includes day 1 of the next month**; **(b)** the first day of `dailyCashFlow` comes out without the server's movements, and `monthToDateComparison` and the projections' baseline are cut the same way (`reports.ts`); **(c)** `debtInsights`' income window (`debts.ts:354`) and spending by alias or category from a date (`catalog.ts:106,156`) suffer the same. That's 9 comparisons in 4 resolvers. The tests don't catch it because their data uses `T00:00:00.000Z`, a format the server never sends (13.3). The fix is normalizing dates when storing the base (`putBase`), or comparing with `slice(0, 10)` against days. | Still in HEAD |
| 13.2 | 🟠 | **Dates with a time are read as local time.** The zone-less `timestamp(3)` columns (`createdAt`, `updatedAt`, `clientUpdatedAt`, `lastSyncedAt`, `cancelledAt`…) arrive as `"2026-11-29T18:00:00.123"`, without `Z`. `new Date()` and `Date.parse()` interpret a date with a time and no zone as the phone's **local time**, so in Mexico they end up shifted 6 hours. It affects, for example, the conflict chooser's "saved by the other one" time (`serverWrittenAt`), bank connections' "updated … ago" and any `dayKeyOf` of a timestamp near midnight. | Still in HEAD |
| 13.3 | 🟠 | **The test data doesn't look like what the server sends.** All of the engine's tests (`*.test.ts` in `offline/`) build rows with `day = \`${d}T00:00:00.000Z\``, not with `to_jsonb`'s real format (`YYYY-MM-DD` for DATE, without `Z` for timestamp). That's why 13.1 and 13.2 pass without anything failing. A test that uses rows with the exact shape `syncChanges` returns is missing. | Still in HEAD |
| 13.4 | 🟡 | **Projections inherit two inconsistencies from the API.** `openBalance` adds up the non-archived accounts **without** respecting `includeInTotal` and mixes currencies. It's the same as `ReportsService` (correct parity), but clashes with Inicio, which does exclude those accounts. It already existed in the API. | Informational |
| 13.5 | 🟡 | **Reports also read every movement.** Each report reads every movement and the category index again (6.1). The dashboard fires several of these queries at once. | Still in HEAD |

## 14. `e00745f` feat(offline): receipts, screenshots, statements and attachments queued offline

| # | Sev. | Finding | Status |
|---|---|---|---|
| 14.1 | 🟠 | **Queued files stay unencrypted and go into the iCloud backup.** `fileQueue.enqueue` copies receipts, banking app screenshots and **PDF statements** (account number, movements and balances) to `Paths.document/offline-files`. The database is encrypted with SQLCipher, but these files are **not**. On iOS, `Documents` goes into the iCloud or computer backup by default, and only has standard file protection. If the upload fails with a permanent error (`failed`) and the user doesn't discard the file, the copy stays indefinitely. There are two options: store them in `Paths.cache` or Application Support excluded from the backup (`isExcludedFromBackup`), or encrypt them with the same key. | Still in HEAD |
| 14.2 | 🟡 | **A repeated "ready" notice can arrive.** If an identical file (same hash) whose import had failed is uploaded again, `upload()` reprocesses it with `queued` and notifies again. It happens when retrying from the queue a receipt that had already failed. | Informational |
| 14.3 | 🟡 | **Polling every 5 s doesn't stop without a network or in the background.** `follow()` asks for the status every 5 s while there are `reading` jobs and `schedulePoll` doesn't check whether there's a network or whether the app is in the foreground. Without a network, each query fails silently and is rescheduled in 5 s. | Open |
| 14.4 | 🟡 | **All users' file copies share a folder.** The jobs live in each user's database, but the copies are in a single `offline-files` folder. If a user's database is deleted without going through `forget()` (for example, with a partial reinstall), their files are orphaned and nobody cleans them. | Open |

Well done:
- **Attachment ids:** the attachment takes its id from `Idempotency-Key` and goes through `claimClientId`, with an `ownerSql` that reaches the owner through the movement. A retry overwrites the same S3 key.
- **Duplicates:** receipts, screenshots and statements aren't duplicated because they're deduplicated by `userId + fileHash`.
- **Migration:** it uses `ADD VALUE IF NOT EXISTS` inside `BEGIN/COMMIT`, which is valid since PG 12, and the new value isn't used in the same transaction. The rollback rebuilds the enum with the exact list of previous values.
- **Queue:** an upload that's cut goes back to `waiting` when the app starts, a discard in the middle of the upload is safe and retries wait longer each time (backoff).

## 15. `91b6136` feat(offline): background sync and confirm sign-out with pending changes

| # | Sev. | Finding | Status |
|---|---|---|---|
| 15.1 | 🟠 | **An error reading the key can leave the database unreadable forever.** `databaseKey()` (`sync-service.ts:79`) treats "couldn't read the key" the same as "there's no key", because `readItem` catches **any** SecureStore error and returns `null`. In that case it generates a new key and **overwrites** it with `writeItem`. If the read failed from a transient Keychain or Keystore error and the write worked, the encrypted database that already existed (`finnit-<userId>.db`) **can no longer be opened**: the pending changes and the local copy are lost. Now that the background task opens the database without user interaction, the chances of this happening grow. The fix is not regenerating the key if some `finnit-*.db` file already exists, and telling the error apart from "doesn't exist". | Still in HEAD |
| 15.2 | 🟠 | **Background sync almost never runs on iOS with the phone locked.** The task reads `lastUser` and `accessToken` with `SecureStore.getItem`. The keys are stored with the default accessibility (`WHEN_UNLOCKED`, there's no `keychainAccessible` in `storage.ts`), so with the phone locked the read fails, `readItem` returns `null` and the task ends as `Success` without doing anything. iOS usually launches these tasks with the phone locked and charging, so the feature hardly ever runs. The same goes for the token the client would use. The fix is using `AFTER_FIRST_UNLOCK` for the keys the task needs, weighing the security. | Still in HEAD |
| 15.3 | 🟡 | **The first download almost never finishes in the background.** iOS gives around 30 s per run. A long first download is cut in the middle of a transaction, rolls back fine, but since the cursor is only stored when closing the window (5.5), each run starts from zero and may never finish in the background. | Open |
| 15.4 | 🟡 | **If "Mantener sesión iniciada" is off, a background wake-up signs out.** `AuthContext.tsx:30` (`if remember === 'false' clearSession()`) runs when the bundle loads, and a background task loads it too, so it counts as "the app started again". It's consistent with "the session ends when reopening", but it can surprise. | Informational |
| 15.5 | 🟡 | **Other users' copies are never deleted.** "Cerrar sesión y conservarlos" leaves the user's encrypted file on the phone indefinitely. When another user signs in, their file is another one, but nothing deletes those of users who don't come back, and the device's key is the same for everyone. | Informational |

Well done: the task only runs with a session. `pendingCount` doesn't count files already uploaded. Deleting asks for a second confirmation (`confirmDelete`). `forget()` discards the queued files, closes the database and deletes its file. The app and the task share the singleton, so if both run in the same process, the `running` guard prevents double syncs.

## 16. `9272d40` feat(web): conflict dialog when a save meets a newer version

| # | Sev. | Finding | Status |
|---|---|---|---|
| 16.1 | 🟠 | **The edit dialog conflicts with the change the same user just made.** In `transaction-edit-dialog.tsx`, step 1 creates the automatic name (`editor.save`, **outside** `guard`). Recomputing aliases sets `aliasId` (and the category, if it had none) on this same movement, and the trigger bumps its `version`. Step 2 (`guard(updateTransaction)`) sends the version read when the dialog opened, so it gets `STALE_VERSION`, and the user sees the conflict dialog **against their own change** every time they create an automatic name and change some other field of the movement at the same time. If they pick "Usar lo de ahora", the rule was already created and the rest isn't saved, so it's a half save. The fix is reading the version again after step 1, or running step 1 inside `guard`. | Still in HEAD |
| 16.2 | 🟠 | **The version is read when the dialog opens, not when the page loads.** `useConflictGuard` asks for `syncRow` when the dialog opens, but the form is filled with the data the page brought in the SSR. If the tab stayed open while another device edited, the dialog shows old values with the **new** version, and the save overwrites without warning. It's the most common case the guard should catch, and it had already been acknowledged as a limitation. The fix is bringing `version` along with the page's data (the types already expose it) and passing it to the guard. | Still in HEAD |
| 16.3 | 🟡 | **If the version couldn't be read, it saves without checking.** If `syncRow` fails or hasn't answered yet when the user saves (a quick double click or a slow network), `version.current` is `null` and the mutation goes without `expectedVersion`, that is, without protection. There's no warning or wait. | Open |
| 16.4 | 🟡 | **"Guardar el mío" repeats the whole action.** The option runs again the whole action passed to `guard`. Today each use wraps a single mutation, but if someone wraps several steps without a version, they'd repeat (for example, a duplicated create). | Latent |

Well done: `syncRow` uses `changes.row`, which filters by owner and hides private data like the download. The id and version are read at save time (refs). After each mutation with a version, the version is read again. Deleting a transfer reads `Transfer`'s version when confirming, so 3.6 is resolved.

## 17. `4460e59` feat(offline): credit cards, balance history and transfer suggestions on the device

| # | Sev. | Finding | Status |
|---|---|---|---|
| 17.1 | 🟠 | **A card's month summary repeats 13.1's date error.** `cardMonthSummary` compares `String(s.periodEnd)` and `String(o.dueDate)` (DATE columns, which arrive as `"YYYY-MM-DD"`) against `monthStart` in full ISO (`"…T00:00:00.000Z"`). When the month has no statement, the card's recurring payments due **on day 1** are left out of the summary (`"2026-11-01" < "2026-11-01T00:00:00.000Z"`). With a statement, one that closes on day 1 isn't found. The rest of `cards.ts` does use `dayOf()` (`slice(0, 10)`) and doesn't have the problem. | Still in HEAD |
| 17.2 | 🟡 | **The balance history can shift its start by a day.** `balanceHistory` computes `createdOn` with `dayKeyOf(String(account.createdAt))`, a timestamp without `Z` interpreted as local time (13.2). An account created near midnight can end up with its "first trustworthy day" (`completeFrom`) shifted a day. | Still in HEAD |
| 17.3 | 🟡 | **A suggestion already reviewed on another device ends in "Rechazados".** If another device already resolved it, the server answers "already reviewed" and the op ends `REJECTED` and shows in "Rechazados", even though the result (the resolved suggestion) is what the user wanted. If it was with "Fue a mi cuenta", the user has to dismiss it by hand. | Open |
| 17.4 | 🟡 | **The month summary doesn't show the statement's new charges.** Offline, `cardMonthSummary` returns `lines: []`, because statement lines aren't synced. It's a documented decision, but the screen doesn't say they're missing. | Informational |

Well done: the card's cycles, credit use and balance history use the same rules as the API (`credit-card-cycle`, `card-installments`, `balance-history` in `@finnit/rules`). Days are taken with `slice(0, 10)`, so the date format doesn't affect them. `TransferSuggestion.resolve` checks the owner in the service (`findFirst({ id, userId })`).

## 18. `a8b2ca2` docs: on-device test plan for the offline mode

Only documentation changes: it adds `docs/testing/offline-test-plan.md` (16 blocks of on-device tests and the list of what needs a connection) and the line in `CLAUDE.md`'s index.

| # | Sev. | Finding | Status |
|---|---|---|---|
| 18.1 | 🟠 | **The plan doesn't cover the failures this review found, and one statement is false.** Tests are missing for: (a) creating or editing movements offline **with a protected or private automatic name** (12.1); (b) a budget's spending with server movements from **day 1** and from day 1 of the next month (13.1); (c) **online**: converting existing movements into a transfer, deleting a converted transfer, deleting a payment linked to a charge and editing a protected alias (8.1); (d) making an existing alias private and checking the local database (4.1); (e) an unresolved conflict plus changes on other rows: the queue stops (5.2); (f) "Restaurar editado" on something that isn't an expense or income (9.1); (g) on the web, creating an automatic name and changing another field in the same save (16.1); (h) the background task with the phone locked (15.2); (i) the `offline-files` folder in the backup and unencrypted (14.1). The section "Lo que se sabe que necesita conexión" says protected names work online, but **on the phone they don't work online either** (8.1). | Open |

---

# Summary of the whole PR

**What it does:** turns the mobile app into an app that works offline.
- **Server:** each user table has a version, `syncTxid` and tombstones kept by triggers. The API accepts device ids with idempotent creates and checks the version on edits. A `sync` module downloads changes in windows bounded by `pg_snapshot_xmin` and uploads ordered queues of changes with a typed result.
- **`@finnit/rules`:** gathers the money rules (balances, schedules, loans, cards, balance history, automatic names) so the phone and the API compute the same way.
- **Engine in `@finnit/core`:** stores base and changes separately and rebuilds the screen with `put`/`patch`/`inc`/`delete` effects. It runs the app's queries and mutations with local GraphQL over the API's schema, with resolvers and commands for almost every area.
- **App:** encrypted SQLite per user, automatic and background sync, a file queue, an indicator, a sync sheet and conflict chooser, and confirmation when signing out.
- **Web:** detects when another device saved first and asks what to do.

**Overall assessment:** the architecture is solid. The base/changes split, `inc` for balances, the xmin window, the shared rules, idempotency by `opId` and by device id, and the integration tests against Postgres are well thought out. The problems are at the edges. The real format of the data arriving from the server doesn't match the tests' (13.1–13.3). Privacy depends on a computation done only once (4.1, 12.1). The exchange doesn't go back to the network when there is a connection (8.1). And there are several ways for the queue to get stuck forever (4.4, 5.2, 11.2).

## Findings by severity (status in HEAD)

### 🔴 High — fix before merging
| # | Summary |
|---|---|
| 4.1 | Making an existing alias private or protected doesn't hide the bank text of its movements already on the phone: their rows don't change `syncTxid`. |
| 8.1 | Online, operations the phone can't do (`OFFLINE_UNSUPPORTED`) fail with "offline" instead of going to the API. Broken: a transfer from already recorded movements, deleting a converted transfer, deleting a payment with a charge and creating or editing protected aliases. |
| 12.1 | A private or protected alias (empty pattern on the phone) matches **everything**: new offline movements and the whole history, when editing aliases, take its name, category and privacy. |
| 13.1 / 17.1 | DATE arrives as `YYYY-MM-DD` and is compared as text against full ISO. Budgets, daily flow, month comparison, debt charts, spending by alias or category and the card summary exclude day 1 or include day 1 of the next month. |

### 🟠 Medium
| # | Summary |
|---|---|
| 3.1, 10.1, 11.1 | The version is checked **before** checking the owner, which leaks between users whether an id exists or was deleted. Also, `checked()` checks outside a transaction, so it isn't a real compare-and-set. |
| 4.2 | `syncPush`'s idempotency isn't atomic: with simultaneous pushes or an unsaved log, an update conflicts with itself and a command without an id applies twice. |
| 4.4, 5.2, 11.2, 10.4 | An op that always gets RETRY, an unresolved conflict or rejection, or a secondary id's P2002 **stop the device's whole queue**, without an attempt cap. |
| 5.1 | An applied op is removed before its row arrives in the window, if an old transaction is open. The change "disappears" and the balance goes back for a while. |
| 4.3 | A long transaction anywhere on the Postgres server holds back every device's download. |
| 5.3 / 9.1 | "Restaurar editado" only works for expenses and income; everything else ends rejected. |
| 9.2 | "Editar" on a rejected change leads to a dead end: the new change stays stuck behind the rejection. |
| 10.2 | "Agregar a un préstamo existente", `addCharge` and `restore` aren't idempotent, so they can add twice. |
| 8.2 | `SqliteStore.transaction` puts other flows' writes into someone else's transaction; if it rolls back, a change already shown as saved is lost. |
| 8.3 | `query_cache` stores server answers with privacy unlocked, so it can store private text on the phone. To verify. |
| 6.1, 13.5 | Every query, command and report reads and parses **all** movements. |
| 13.2 | Timestamps arrive without a zone and are read as local time (6 h off in Mexico). |
| 13.3 | The tests use a date format the server never sends, which is why they didn't catch 13.1 or 13.2. |
| 14.1 | Queued receipts, screenshots and **PDF statements** stay unencrypted and go into the iCloud backup. |
| 15.1 | If reading the SQLCipher key fails, another one is generated and stored, and the database becomes unreadable forever. |
| 15.2 | On iOS with the phone locked, background sync can't read the Keychain (`WHEN_UNLOCKED`) and does nothing. |
| 16.1 | On the web, creating an automatic name and editing the movement in the same save produces a conflict with itself and a half save. |
| 16.2 | The version is read when the dialog opens, not when the page loads, so an old tab overwrites without warning. |
| 2.1, 2.2, 3.3, 4.10 | There are no `(userId, syncTxid)` or `(entity, rowId)` indexes, and the tombstone and operation tables aren't cleaned. |
| 1.1, 1.2 | `check-types` fails on a fresh clone without building rules, and the web doesn't transpile `@finnit/rules` (latent). |
| 18.1 | The test plan doesn't cover these failures, and it states that protected aliases work online. |

### 🟡 Low
1.3–1.6, 2.6–2.10, 3.4, 3.5, 3.7, 3.8, 4.6–4.9, 5.4–5.9, 6.3–6.6, 8.4–8.8, 9.3–9.6, 10.3, 10.5, 10.6, 11.3, 12.2–12.5, 13.4, 14.2–14.4, 15.3–15.5, 16.3, 16.4, 17.2–17.4. See the detail in each commit. Most visible to the user: the queue's labels hardcoded in Spanish (6.3/11.3), badly shown dates in the conflict chooser (9.4), the technical name in conflicts (9.3) and the missing check that SQLCipher is active (8.4).

### Resolved within the same PR
2.3 (cascades), 2.4 (old and global rows), 2.5 (xmin window), 3.2 (mitigated), 3.6 (transfers' version on the web), 4.5 (dates in `input()`), 6.2 (mutations don't use stored answers), 0a53a48 (missing import).

---

# Resolution (fixes after the review)

Commits: `ce12c46` fix(api), `492ffd1` fix(offline) (engine and app), `a244ed5` fix(web), and the documentation commit. Tests were run after the fixes: API (1204 unit and 18 integration against Postgres), core (501), web (123); clean types in API, core, app and web.

## New finding while fixing

| # | Sev. | Finding | Status |
|---|---|---|---|
| N1 | 🟠 | **Two consecutive edits of the same record, made offline, conflicted with each other.** Both carried the server base's `baseVersion`. When the first was applied, the second got STALE_VERSION and `changedUserFields` found the first one's fields, so the result was CONFLICT against the device itself. | Resolved in `ce12c46` (`onlyMine`: if the last op applied to that row is this device's and left the current version, the next one applies without asking). |

## Status per finding

| # | Status | How |
|---|---|---|
| 1.1 | Resolved | `check-types` depends on `^build`, and the API builds rules before `start:dev`. |
| 1.2 | Resolved | The web transpiles `@finnit/rules` and declares it as a dependency. |
| 1.3 | Resolved | `main` and `types` were removed from rules' package.json. |
| 1.4 | Resolved | `enum-parity.spec.ts` compares each copied enum with Prisma's. |
| 1.5, 1.6 | No change | Informational (1.5 is an improvement). |
| 2.1, 3.3, 4.10 | Resolved | `(userId, syncTxid)` indexes on 22 tables, `SyncTombstone(entity, rowId)` and `SyncOperation(userId, entity, entityId)`. |
| 2.2 | Resolved | `SyncRetentionService` (90 days), `SyncRetention.tombstoneFloor` and `reset` to the device; deleted users' tombstones are also removed. |
| 2.6 | Resolved | The trigger exits early if the row didn't change. |
| 2.7 | Mitigated | Documented in `docs/operations/deployment.md`: apply at a low-traffic time. The existing migration wasn't modified, so its checksum doesn't change. |
| 2.8 | Resolved | Global categories' translations leave a tombstone with `userId` NULL. |
| 2.9 | Resolved | `common/json/bigint-json.ts`, loaded by `main.ts` and by the test setup. |
| 2.10 | Resolved | The `User` tombstone trigger was removed. |
| 3.1, 10.1, 11.1 | Resolved | `expectVersion` checks the owner before the version. `versionedCall` and `PrismaService.inTransaction` do the check and the service's write in a single transaction (web and push). |
| 3.2, 4.2 | Resolved | `syncPush` claims the `opId` before running (`PENDING`), a second send gets RETRY or the stored answer, and a claim left hanging is taken over. |
| 3.4 | Resolved | `freshClientId` for a transfer's sides and the initial balance; `claimClientId` for payments, contributions and charges. |
| 3.5 | Resolved | `ownerOf` knows `CreditCardTerms`' key and rejects composite tables. |
| 3.7 | No change | It's a retry's expected behavior. |
| 3.8 | Resolved | Formatted with Prettier. |
| 4.1 | Resolved | Changing an alias's privacy resends its movements, and the phone downloads everything again once. Tested in integration. |
| 4.3 | Mitigated | 60 s `idle_in_transaction_session_timeout` on the API's sessions, plus documentation. A long, active transaction still holds back the download, because that's what guarantees nothing is skipped. |
| 4.4, 5.2, 11.2, 10.4 | Resolved | P2002 on the primary key in a create counts as APPLIED; other Prisma errors are rejected; the date is validated when rescheduling; the phone has a cap of 8 RETRYs; the queue only stops per row. |
| 4.6 | Resolved | More tables in `USER_FIELDS`, and control columns never count as a conflict. |
| 4.7 | Resolved | A private movement no longer generates merchant rules or cancellation notices with its text; its attachments' names and the suggestions' AI names are also hidden. Rules that existed before the change stay as they were. |
| 4.8 | Resolved | The whole cursor is validated. |
| 4.9, 8.8, 12.2 | No change | Informational or design decisions. |
| 5.1 | Resolved | An applied op is removed when the copy has the version the server reported. |
| 5.3, 9.1 | Resolved | There's restore for 13 entities (`RESTORABLE`), and the chooser explains why it can't where it doesn't apply. |
| 5.4 | Resolved | A conflict with a deletion keeps showing the device's version. |
| 5.5, 15.3 | Resolved | The first download continues from `pullCursor`. |
| 5.6 | Resolved | `putBase` never puts an older version. |
| 5.7 | Resolved | `PARENT_DELETED`. |
| 5.8 | Resolved | `clockSkewMs`: times are compared with the server's clock. |
| 5.9 | Resolved | The row's following changes are rebased on the server's version. |
| 6.1, 13.5 | Resolved | `SqliteStore.list` keeps the already parsed lists until a write touches that entity. |
| 6.2 | Resolved (earlier) | See `dda149d`. |
| 6.3, 11.3 | Resolved | Labels with `offline.ops.*` keys in es and en. |
| 6.4 | Resolved | Local cursors carry the sort key; test included. |
| 6.5 | Resolved | `Transaction.setAlias` goes through `checked`. |
| 6.6 | Resolved | `setCreditCardTerms` and `removeCreditCardTerms` commands offline, with handlers in the API. |
| 6.7, 8.1 | Resolved | Online, `OFFLINE_UNSUPPORTED` is sent to the API; offline the network error shows. |
| 8.2 | Resolved | `transaction(tx => …)`, and the other writes wait; rollback test included. |
| 8.3 | Resolved | Answers aren't stored with the PIN open, and the cache is cleared in copies with the old format. |
| 8.4 | Resolved | `PRAGMA cipher_version`: the store doesn't open without SQLCipher. |
| 8.5 | Resolved | Sync operations don't go through urql's cache. |
| 8.6 | Resolved | Pull to refresh syncs first (waits 8 s at most). |
| 8.7 | Resolved | A hash of the text in the key and a cap of 300 entries. |
| 9.2 | Resolved | A rejection no longer stops its row's following edits. |
| 9.3, 9.4, 9.6 | Resolved | The conflict's label, days as days, amounts as money, names instead of ids, a token for the color and field translations. |
| 9.5 | Partial | It's now idempotent (`newId`) and keeps name and notes. A movement that came from the bank comes back as manual, by design. |
| 10.2 | Resolved | The device's `chargeId`, and claiming the `opId` covers merges. |
| 10.3 | Resolved (earlier) | `status` is no longer in `RecurringOccurrence`'s `USER_FIELDS`. |
| 10.5 | Resolved | Nested dates are converted too. |
| 10.6 | Resolved | The virtual id rules over `args`. |
| 12.1, 12.3 | Resolved | Aliases without a pattern and regexes aren't evaluated on the phone; the regex preview goes to the server. |
| 12.4 | Resolved | `Contact.create` stores `clientWrittenAt`. |
| 12.5 | Resolved | `realId` only for `Contact.create` and restores. |
| 13.1, 13.2, 13.3, 17.1, 17.2 | Resolved | `isoDates` in `syncChanges`, with an integration test that checks the real format. Old copies download everything again. |
| 13.4 | Resolved | Projections (API and phone) exclude the accounts outside the total. |
| 14.1 | Resolved | Copies encrypted with AES-GCM. |
| 14.2 | Resolved | A single notice per result. |
| 14.3 | Resolved | The status query runs only with a network and with the app open. |
| 14.4 | Resolved | A folder per user and orphan cleanup. |
| 15.1 | Resolved | `readItemOrThrow`: the key is never replaced if reading it failed. |
| 15.2 | Resolved | `AFTER_FIRST_UNLOCK` for what the background task needs. |
| 15.4 | Resolved | A background launch doesn't sign out. |
| 15.5 | Resolved | Other users' copies without pending changes are deleted. |
| 16.1, 16.2, 16.3 | Resolved | The version comes from the page, `guard.own` exists, and the version is read at save time if it was missing. |
| 16.4 | Mitigated | Today each use wraps an idempotent action (`createdRule`). |
| 17.3 | Resolved | "Already reviewed" counts as applied. |
| 17.4 | Not applicable | The app doesn't ask for the statement's lines. |
| 18.1 | Resolved | Block 17 of the test plan and the corrected list of what needs a connection. |

---

# Second review (whole PR against main)

The whole branch was reviewed against `main` after the fixes. 6 more findings came out, all confirmed and fixed in the commit after `6088669`.

| # | Sev. | Finding | Status |
|---|---|---|---|
| R1 | 🟠 | **Changes that stayed "sending" forever.** If the app died during a push, nothing put those changes back to pending: they weren't resent and the row's following changes didn't wait for them. It existed since the first engine. | Resolved: `recoverInterrupted` at the start of each push, and the rows of what's being sent wait. With a test. |
| R2 | 🟠 | **The third consecutive offline edit of a row gave a false conflict.** On retrying, the rewritten base was stored instead of the one the device sent. | Resolved: `sentBase` is kept on retry. An integration test that fails without the fix. |
| R3 | 🟠 | **The web asked about a conflict when only something derived changed** (an account's balance, a goal's savings, a debt payment). It happened more since the page's version is used. | Resolved: `editedSince` compares the row the page showed (`loaded`) or the one read on opening; if no field the user edits changed, it saves on the new version without asking. |
| R4 | 🟠 | **An attachment's name stayed on the phone when its movement became private.** Only the movement was resent. | Resolved: migration `20261203090000_attachment_privacy_sync` (a trigger on `isPrivate` and `aliasId`), and changing an alias's privacy also resends its attachments. Integration test. |
| R5 | 🟠 | **Restoring a reached goal brought it back at 0.** | Resolved: the savings are restored even if they reach the goal. Integration test. |
| R6 | 🟡 | **`docs/product/prd.md` wasn't updated** (CLAUDE.md's DoD requires it). | Resolved: the Scope Implemented section has the offline scope (API, app and web). |
