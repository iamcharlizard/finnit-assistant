#!/usr/bin/env bash
# Replaces the production database with a copy of testing's.
#
#   pnpm db:promote --check                 # only compare both; copies nothing
#   pnpm db:promote                         # copy testing → production
#   pnpm db:promote --allow-newer-schema    # testing has migrations production's code lacks
#   pnpm db:promote --list                  # earlier production databases kept on the server
#   pnpm db:promote --rollback <database>   # put one of them back as production
#   pnpm db:promote --keep-ipv6
#
# Production is never overwritten in place:
#   1. production is backed up to the Mac (packages/database/backups/production/)
#   2. testing is restored into a new database next to production's, in the
#      production container (<db>_incoming_<timestamp>); production keeps
#      running meanwhile, and a failed restore leaves it untouched
#   3. the new database is checked (migrations, users), gets a new offline
#      sync id (SyncRetention.databaseId: phones download everything again
#      instead of trusting cursors of the database it replaces), gets
#      production's own feature flags back (FeatureFlag, FeatureFlagUser,
#      saved in step 1; only users the copy has) and is
#      swapped in by renaming: production becomes <db>_before_<timestamp>
#      (kept on the server) and the new one takes its name. Connections to
#      production are closed for the swap, a moment.
# Going back is another rename: --rollback <db>_before_<timestamp>.
# Old copies stay until dropped by hand (they hold real users' data):
#   DROP DATABASE "<db>_before_<timestamp>";  (in the production container)
#
# Settings: the same packages/database/.env.remote as db:pull
# (SERVER_SSH or TESTING_SSH / PRODUCTION_SSH, <ENV>_DB_CONTAINER,
# <ENV>_DB_NAME / _USER, REMOTE_DOCKER). When both environments are on the
# same SSH destination the copy goes from container to container on the
# server; otherwise it streams through this Mac.
#
# Migrations: production's API runs `prisma migrate deploy` on start. If
# testing has migrations production's code doesn't know, the API would run
# on a newer schema than its code: the script stops unless
# --allow-newer-schema (deploy main with those migrations first, ideally).
# Migrations only production has are applied when its API restarts.
#
# After the copy, restart the production API in Dokploy.

set -euo pipefail

DB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="$DB_DIR/backups"
STAMP="$(date +%Y%m%d_%H%M%S)"
TARGET=production
SCRIPT_CMD="pnpm db:promote"
# shellcheck source=lib/remote-db.sh
source "$DB_DIR/scripts/lib/remote-db.sh"

CHECK_ONLY=false
LIST_ONLY=false
KEEP_IPV6=false
ALLOW_NEWER=false
ROLLBACK_DB=""

usage() {
  sed -n '2,40p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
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

say "Testing ($T_CONTAINER · $T_DB)"
t_sql "$T_DB" <<<"$SUMMARY_SQL" | sed 's/^/  /'
say "Production ($P_CONTAINER · $P_DB)"
p_sql "$P_DB" <<<"$SUMMARY_SQL" | sed 's/^/  /'

[[ "$(t_sql "$T_DB" <<<"$PENDING_SQL")" == 0 ]] ||
  fail "Testing has a migration that didn't finish: fix testing first"

T_MIGRATIONS="$(t_sql "$T_DB" <<<"$MIGRATIONS_SQL")"
P_MIGRATIONS="$(p_sql "$P_DB" <<<"$MIGRATIONS_SQL")"
# comm needs both lists in its own sort order.
ONLY_TESTING="$(comm -23 <(echo "$T_MIGRATIONS" | LC_ALL=C sort) <(echo "$P_MIGRATIONS" | LC_ALL=C sort) | sed '/^$/d')"
ONLY_PRODUCTION="$(comm -13 <(echo "$T_MIGRATIONS" | LC_ALL=C sort) <(echo "$P_MIGRATIONS" | LC_ALL=C sort) | sed '/^$/d')"
if [[ -n "$ONLY_PRODUCTION" ]]; then
  warn "Only production has these migrations; its API applies them again when it restarts:"
  echo "$ONLY_PRODUCTION" | sed 's/^/    /' >&2
fi
if [[ -n "$ONLY_TESTING" ]]; then
  warn "Only testing has these migrations (production's code may not know them):"
  echo "$ONLY_TESTING" | sed 's/^/    /' >&2
  if ! $ALLOW_NEWER && ! $CHECK_ONLY; then
    fail "Deploy main with them first, or pass --allow-newer-schema"
  fi
fi

if $CHECK_ONLY; then
  say "Check done; nothing was copied"
  exit 0
fi

# --- Confirm -----------------------------------------------------------------------

cat <<EOF

$(say "This REPLACES PRODUCTION's database with a copy of testing's.")
  Everything in production today is replaced: users, passwords, movements,
  bank connections. Production's users get testing's.
  Files (statements, receipts, avatars) live in each environment's S3
  bucket: testing's rows will point at keys production's bucket may not have.
  Sessions signed with another JWT secret stop working: users sign in again.
  Production is backed up to this Mac first, and its database stays on the
  server as ${P_DB}_before_$STAMP (pnpm db:promote --rollback).

EOF
read -r -p "Type 'production' to continue: " answer
[[ "$answer" == "production" ]] || fail "Cancelled"

# --- 1. Back up production ---------------------------------------------------------

say "1/4 Backing up production to this Mac"
P_BACKUP="$BACKUP_DIR/production/production-before-promote-$STAMP.dump"
mkdir -p "$(dirname "$P_BACKUP")"
on_production "$REMOTE_DOCKER exec $P_CONTAINER pg_dump -U $P_USER -d $P_DB -Fc --no-owner --no-privileges" >"$P_BACKUP"
[[ -s "$P_BACKUP" ]] || fail "Production's backup came out empty"
echo "  $P_BACKUP ($(du -h "$P_BACKUP" | cut -f1); real users' data, git-ignored)"
# Feature flags are per environment: production keeps its own (put back in step 3).
P_FLAGS="$BACKUP_DIR/production/production-feature-flags-$STAMP.sql"
save_feature_flags "$P_FLAGS"

# --- 2. Copy testing next to production --------------------------------------------

INCOMING="${P_DB}_incoming_$STAMP"
say "2/4 Copying testing into $INCOMING (production keeps running)"
p_sql postgres <<<"CREATE DATABASE \"$INCOMING\" OWNER \"$P_USER\";"
INCOMING_DB="$INCOMING"
DUMP="$REMOTE_DOCKER exec $T_CONTAINER pg_dump -U $T_USER -d $T_DB -Fc --no-owner --no-privileges"
RESTORE="$REMOTE_DOCKER exec -i $P_CONTAINER pg_restore -U $P_USER -d $INCOMING --no-owner --no-privileges --exit-on-error"
if [[ "$T_SSH" == "$P_SSH" ]]; then
  # Same server: container to container, nothing goes through this Mac.
  on_production bash -s <<EOF
set -euo pipefail
$DUMP | $RESTORE
EOF
else
  on_testing "$DUMP" | on_production "$RESTORE"
fi

# --- 3. Check the copy ---------------------------------------------------------------

say "3/4 Checking the copy"
p_sql "$INCOMING" <<<"$SUMMARY_SQL" | sed 's/^/  /'
[[ "$(p_sql "$INCOMING" <<<"$MIGRATIONS_SQL")" == "$T_MIGRATIONS" ]] ||
  fail "The copy's migrations don't match testing's"
[[ "$(p_sql "$INCOMING" <<<'SELECT count(*) FROM "User";')" == "$(t_sql "$T_DB" <<<'SELECT count(*) FROM "User";')" ]] ||
  fail "The copy's users don't match testing's"
# Cursors of today's production must not be trusted on the copy.
new_database_id_sql | p_sql "$INCOMING" >/dev/null
# Production's feature flags (saved in step 1), not testing's.
restore_feature_flags "$INCOMING" "$P_FLAGS"

# --- 4. Swap -------------------------------------------------------------------------

say "4/4 Swapping it in (production's connections close for a moment)"
swap "$INCOMING" "${P_DB}_before_$STAMP"
INCOMING_DB=""

say "Production now has:"
p_sql "$P_DB" <<<"$SUMMARY_SQL" | sed 's/^/  /'
cat <<EOF
  Previous production: ${P_DB}_before_$STAMP on the server, and $P_BACKUP
  Go back with: pnpm db:promote --rollback ${P_DB}_before_$STAMP
  Restart the production API in Dokploy (its connections were closed).
EOF
