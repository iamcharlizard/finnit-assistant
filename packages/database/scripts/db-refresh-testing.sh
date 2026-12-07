#!/usr/bin/env bash
# Replaces the testing database with a sanitized copy of production's, so the
# testing API (Finnit Dev / Beta) has the real data.
#
#   pnpm db:refresh-testing --check                 # only compare both; copies nothing
#   pnpm db:refresh-testing                         # copy production → testing
#   pnpm db:refresh-testing --allow-newer-schema    # production has migrations testing's code lacks
#   pnpm db:refresh-testing --list                  # earlier testing databases kept on the server
#   pnpm db:refresh-testing --rollback <database>   # put one of them back as testing
#   pnpm db:refresh-testing --keep-ipv6
#
# Testing is never overwritten in place:
#   1. testing is backed up to the Mac (packages/database/backups/testing/)
#   2. production is restored into a new database next to testing's, in the
#      testing container (<db>_incoming_<timestamp>); testing keeps running
#      meanwhile, and a failed restore leaves it untouched
#   3. the copy is checked (migrations, users) and sanitized
#      (lib/refresh-testing-sanitize.sql): no push devices, bank sync off,
#      no Syncfy users (testing's API can't delete real ones), every session
#      ended, offline-sync ids reset (every phone downloads testing again)
#      and a new offline-sync database id; testing's own feature flags
#      (FeatureFlag, FeatureFlagUser, saved before the copy) are put back
#   4. it is swapped in by renaming: testing becomes <db>_before_<timestamp>
#      (kept on the server) and the copy takes its name
# Going back is another rename: --rollback <db>_before_<timestamp>.
# Old copies stay until dropped by hand:
#   DROP DATABASE "<db>_before_<timestamp>";  (in the testing container)
#
# Settings: the same packages/database/.env.remote as db:pull and db:promote.
#
# Migrations: testing's API runs `prisma migrate deploy` on start, so
# migrations only testing has are applied when it restarts. If production
# has migrations testing's code doesn't know, the script stops unless
# --allow-newer-schema (merge main into testing and deploy it first, ideally).
#
# After the copy, restart the testing API in Dokploy and sign in again.

set -euo pipefail

DB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="$DB_DIR/backups"
STAMP="$(date +%Y%m%d_%H%M%S)"
TARGET=testing
SCRIPT_CMD="pnpm db:refresh-testing"
# shellcheck source=lib/remote-db.sh
source "$DB_DIR/scripts/lib/remote-db.sh"

CHECK_ONLY=false
LIST_ONLY=false
KEEP_IPV6=false
ALLOW_NEWER=false
ROLLBACK_DB=""

usage() {
  sed -n '2,35p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit "${1:-0}"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --check) CHECK_ONLY=true ;;
    --list) LIST_ONLY=true ;;
    --keep-ipv6) KEEP_IPV6=true ;;
    --allow-newer-schema) ALLOW_NEWER=true ;;
    --rollback)
      shift
      ROLLBACK_DB="${1:-}"
      [[ -n "$ROLLBACK_DB" ]] || fail "--rollback needs a database name (see --list)"
      ;;
    -h | --help) usage ;;
    *) fail "Unknown argument: $1 (see --help)" ;;
  esac
  shift
done

SANITIZE_SQL="$LIB_DIR/refresh-testing-sanitize.sql"
[[ -f "$SANITIZE_SQL" ]] || fail "Missing $SANITIZE_SQL"

# The sanitize step, as one transaction (SET LOCAL needs one).
sanitize_sql() {
  echo 'BEGIN;'
  cat "$SANITIZE_SQL"
  new_database_id_sql
  echo 'COMMIT;'
}

# Settings, SSH, IPv6, containers and the swap: lib/remote-db.sh.
remote_settings
install_cleanup

$KEEP_IPV6 || disable_ipv6

remote_databases

if $LIST_ONLY; then
  run_list
  exit 0
fi

if [[ -n "$ROLLBACK_DB" ]]; then
  run_rollback "$ROLLBACK_DB" "$STAMP"
  exit 0
fi

# --- Compare -----------------------------------------------------------------------

say "Production ($P_CONTAINER · $P_DB)"
p_sql "$P_DB" <<<"$SUMMARY_SQL" | sed 's/^/  /'
say "Testing ($T_CONTAINER · $T_DB)"
t_sql "$T_DB" <<<"$SUMMARY_SQL" | sed 's/^/  /'

[[ "$(p_sql "$P_DB" <<<"$PENDING_SQL")" == 0 ]] ||
  fail "Production has a migration that didn't finish: fix production first"

T_MIGRATIONS="$(t_sql "$T_DB" <<<"$MIGRATIONS_SQL")"
P_MIGRATIONS="$(p_sql "$P_DB" <<<"$MIGRATIONS_SQL")"
# comm needs both lists in its own sort order.
ONLY_TESTING="$(comm -23 <(echo "$T_MIGRATIONS" | LC_ALL=C sort) <(echo "$P_MIGRATIONS" | LC_ALL=C sort) | sed '/^$/d')"
ONLY_PRODUCTION="$(comm -13 <(echo "$T_MIGRATIONS" | LC_ALL=C sort) <(echo "$P_MIGRATIONS" | LC_ALL=C sort) | sed '/^$/d')"
if [[ -n "$ONLY_TESTING" ]]; then
  warn "Only testing has these migrations; its API applies them to the copy when it restarts:"
  echo "$ONLY_TESTING" | sed 's/^/    /' >&2
fi
if [[ -n "$ONLY_PRODUCTION" ]]; then
  warn "Only production has these migrations (testing's code may not know them):"
  echo "$ONLY_PRODUCTION" | sed 's/^/    /' >&2
  if ! $ALLOW_NEWER && ! $CHECK_ONLY; then
    fail "Deploy them to testing first, or pass --allow-newer-schema"
  fi
fi

if $CHECK_ONLY; then
  say "Check done; nothing was copied"
  exit 0
fi

# --- Confirm -----------------------------------------------------------------------

cat <<EOF

$(say "This REPLACES TESTING's database with a copy of production's.")
  Everything in testing today is replaced: users, passwords, movements,
  bank connections. Testing's users get production's (real users' data).
  The copy is cleaned before it goes live: push devices removed (testing
  never notifies real phones), bank sync turned off in Configuración global
  (testing uses Syncfy's production key: keep it off), Syncfy user links
  removed (deleting an account in testing can't delete a real Syncfy user),
  every session ended, and every phone downloads testing again (its offline
  changes still waiting are sent afterwards).
  Files (statements, receipts, avatars) live in each environment's S3
  bucket: production's rows point at keys testing's bucket doesn't have.
  Testing is backed up to this Mac first, and its database stays on the
  server as ${T_DB}_before_$STAMP (pnpm db:refresh-testing --rollback).

EOF
read -r -p "Type 'testing' to continue: " answer
[[ "$answer" == "testing" ]] || fail "Cancelled"

# --- 1. Back up testing --------------------------------------------------------------

say "1/5 Backing up testing to this Mac"
T_BACKUP="$BACKUP_DIR/testing/testing-before-refresh-$STAMP.dump"
mkdir -p "$(dirname "$T_BACKUP")"
on_testing "$REMOTE_DOCKER exec $T_CONTAINER pg_dump -U $T_USER -d $T_DB -Fc --no-owner --no-privileges" >"$T_BACKUP"
[[ -s "$T_BACKUP" ]] || fail "Testing's backup came out empty"
echo "  $T_BACKUP ($(du -h "$T_BACKUP" | cut -f1); git-ignored)"
# Feature flags are per environment: testing keeps its own (put back in step 4).
T_FLAGS="$BACKUP_DIR/testing/testing-feature-flags-$STAMP.sql"
save_feature_flags "$T_FLAGS"

# --- 2. Copy production next to testing -----------------------------------------------

INCOMING="${T_DB}_incoming_$STAMP"
say "2/5 Copying production into $INCOMING (testing keeps running)"
t_sql postgres <<<"CREATE DATABASE \"$INCOMING\" OWNER \"$T_USER\";"
INCOMING_DB="$INCOMING"
DUMP="$REMOTE_DOCKER exec $P_CONTAINER pg_dump -U $P_USER -d $P_DB -Fc --no-owner --no-privileges"
RESTORE="$REMOTE_DOCKER exec -i $T_CONTAINER pg_restore -U $T_USER -d $INCOMING --no-owner --no-privileges --exit-on-error"
if [[ "$T_SSH" == "$P_SSH" ]]; then
  # Same server: container to container, nothing goes through this Mac.
  on_testing bash -s <<EOF
set -euo pipefail
$DUMP | $RESTORE
EOF
else
  on_production "$DUMP" | on_testing "$RESTORE"
fi

# --- 3. Check the copy ---------------------------------------------------------------

say "3/5 Checking the copy"
t_sql "$INCOMING" <<<"$SUMMARY_SQL" | sed 's/^/  /'
[[ "$(t_sql "$INCOMING" <<<"$MIGRATIONS_SQL")" == "$P_MIGRATIONS" ]] ||
  fail "The copy's migrations don't match production's"
[[ "$(t_sql "$INCOMING" <<<'SELECT count(*) FROM "User";')" == "$(p_sql "$P_DB" <<<'SELECT count(*) FROM "User";')" ]] ||
  fail "The copy's users don't match production's"

# --- 4. Sanitize it ------------------------------------------------------------------

say "4/5 Cleaning the copy for testing"
sanitize_sql | t_sql "$INCOMING" >/dev/null
t_sql "$INCOMING" <<SQL | sed 's/^/  /'
SELECT 'push devices: ' || count(*) FROM "PushDevice";
SELECT 'bank sync enabled: ' || coalesce(bool_or("bankSyncEnabled"), true) FROM "GlobalSettings";
SELECT 'Syncfy users: ' || count(*) FROM "BankProviderUser";
SELECT 'sync floor: ' || "tombstoneFloor" FROM "SyncRetention" WHERE "id" = 1;
SQL
[[ "$(t_sql "$INCOMING" <<<'SELECT count(*) FROM "PushDevice";')" == 0 ]] ||
  fail "The copy still has push devices"
[[ "$(t_sql "$INCOMING" <<<'SELECT count(*) FROM "GlobalSettings" WHERE "bankSyncEnabled";')" == 0 ]] ||
  fail "The copy still has bank sync on"
# Testing's feature flags (saved in step 1), not production's.
restore_feature_flags "$INCOMING" "$T_FLAGS"

# --- 5. Swap -------------------------------------------------------------------------

say "5/5 Swapping it in (testing's connections close for a moment)"
swap "$INCOMING" "${T_DB}_before_$STAMP"
INCOMING_DB=""

say "Testing now has:"
t_sql "$T_DB" <<<"$SUMMARY_SQL" | sed 's/^/  /'
cat <<EOF
  Previous testing: ${T_DB}_before_$STAMP on the server, and $T_BACKUP
  Go back with: pnpm db:refresh-testing --rollback ${T_DB}_before_$STAMP

EOF
say "Restart the testing API in Dokploy (its connections were closed; it applies testing's migrations)."
echo "  Then sign in again in Finnit Dev / Beta: every phone downloads testing's data again."
echo "  Leave bank sync off in Configuración global → Bancos: testing uses Syncfy's production key."
