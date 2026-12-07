# shellcheck shell=bash
# Shared by db-promote.sh (testing → production) and db-refresh-testing.sh
# (production → testing): settings from .env.remote, SSH to the server, the
# database containers, IPv6 off while talking to it, and replacing one
# environment's database (the target) by renaming.
#
# The caller sets DB_DIR, TARGET (production | testing) and SCRIPT_CMD (for
# hints, e.g. "pnpm db:promote"), sources this file, then calls
# remote_settings, install_cleanup, (IPv6) and remote_databases.

LIB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

say() { printf '\033[1m▸ %s\033[0m\n' "$*"; }
warn() { printf '\033[33m! %s\033[0m\n' "$*" >&2; }
fail() {
  printf '\033[31m✗ %s\033[0m\n' "$*" >&2
  exit 1
}

case "$TARGET" in
  production) TARGET_TITLE=Production ;;
  testing) TARGET_TITLE=Testing ;;
  *) fail "Unknown target: $TARGET" ;;
esac

# --- Settings ----------------------------------------------------------------

env_value() { # env_value FILE NAME → value of NAME=... (quotes removed)
  [[ -f "$1" ]] || return 0
  sed -n "s/^$2=//p" "$1" | tail -1 | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
}

setting() { # setting NAME DEFAULT → environment, then .env.remote, then DEFAULT
  local value="${!1:-}"
  [[ -n "$value" ]] || value="$(env_value "$DB_DIR/.env.remote" "$1")"
  echo "${value:-$2}"
}

remote_settings() {
  SERVER_SSH="$(setting SERVER_SSH "")"
  T_SSH="$(setting TESTING_SSH "$SERVER_SSH")"
  P_SSH="$(setting PRODUCTION_SSH "$SERVER_SSH")"
  [[ -n "$T_SSH" && -n "$P_SSH" ]] ||
    fail "Set SERVER_SSH in $DB_DIR/.env.remote (see .env.remote.example)"
  T_RE="$(setting TESTING_DB_CONTAINER '^finnit-db-test-[a-z0-9]+([.]|$)')"
  P_RE="$(setting PRODUCTION_DB_CONTAINER '^finnit-db-[a-z0-9]+([.]|$)')"
  REMOTE_DOCKER="$(setting REMOTE_DOCKER docker)"
}

# -4: IPv4 even if IPv6 stays on.
ssh_to() { # ssh_to DEST COMMAND...
  local dest="$1"
  shift
  ssh -4 -o ConnectTimeout=15 "$dest" "$@"
}
on_testing() { ssh_to "$T_SSH" "$@"; }
on_production() { ssh_to "$P_SSH" "$@"; }

safe_name() { [[ "$1" =~ ^[A-Za-z0-9_.-]+$ ]] || fail "Unexpected name: $1"; }

find_container() { # find_container ENV REGEX → the one running container
  local env="$1" re="$2" names
  if [[ "$env" == testing ]]; then
    names="$(on_testing "$REMOTE_DOCKER ps --format '{{.Names}}'" | grep -E "$re" || true)"
  else
    names="$(on_production "$REMOTE_DOCKER ps --format '{{.Names}}'" | grep -E "$re" || true)"
  fi
  [[ -n "$names" ]] || fail "No running $env database container matches $re"
  # shellcheck disable=SC2086,SC2116 # one line with every name
  [[ "$(echo "$names" | wc -l | tr -d ' ')" == 1 ]] ||
    fail "Several $env containers match $re: $(echo $names)"
  safe_name "$names"
  echo "$names"
}

# --- IPv6 off while talking to the server (as db:pull does) ------------------

IPV6_TURNED_OFF=() # "service|mode" pairs to turn back on

restore_ipv6() {
  local entry service mode
  for entry in ${IPV6_TURNED_OFF[@]+"${IPV6_TURNED_OFF[@]}"}; do
    service="${entry%|*}"
    mode="${entry##*|}"
    if [[ "$mode" == "LinkLocal" ]]; then
      sudo networksetup -setv6LinkLocal "$service" || warn "Could not turn IPv6 back on for $service"
    else
      sudo networksetup -setv6automatic "$service" || warn "Could not turn IPv6 back on for $service"
    fi
  done
  if [[ ${#IPV6_TURNED_OFF[@]} -gt 0 ]]; then
    say "IPv6 turned back on"
  fi
  IPV6_TURNED_OFF=()
}

disable_ipv6() {
  if [[ "$(uname)" != "Darwin" ]]; then
    warn "Not macOS: leaving IPv6 as it is"
    return
  fi
  say "Turning IPv6 off (sudo may ask for your password)"
  local service mode
  while IFS= read -r service; do
    [[ -z "$service" || "$service" == An\ asterisk* || "$service" == \** ]] && continue
    mode="$(networksetup -getinfo "$service" 2>/dev/null | sed -n 's/^IPv6: //p')"
    case "$mode" in
      Automatic | LinkLocal)
        sudo networksetup -setv6off "$service"
        IPV6_TURNED_OFF+=("$service|$mode")
        ;;
      Manual) warn "$service has a manual IPv6 setup: leaving it as it is" ;;
    esac
  done < <(networksetup -listallnetworkservices)
}

# --- State for cleanup ---------------------------------------------------------

INCOMING_DB="" # created in the target's container, not swapped in yet
SWAPPING=false
SWAP_OLD=""    # what the target's database was renamed to during a swap
SWAP_NEW=""    # what took the target's name

cleanup() {
  local status=$?
  if [[ $status -ne 0 ]]; then
    if $SWAPPING; then
      warn "The swap failed: checking $TARGET's database"
      recover_swap || warn "Check the databases by hand: $SCRIPT_CMD --list"
    elif [[ -n "$INCOMING_DB" ]]; then
      warn "Dropping the unfinished copy $INCOMING_DB ($TARGET was not touched)"
      target_sql postgres <<<"DROP DATABASE IF EXISTS \"$INCOMING_DB\" WITH (FORCE);" ||
        warn "Could not drop $INCOMING_DB: drop it by hand"
    fi
  fi
  restore_ipv6
  exit "$status"
}

install_cleanup() {
  trap cleanup EXIT
  trap 'exit 130' INT TERM
}

# --- Both databases ------------------------------------------------------------

t_env() { on_testing "$REMOTE_DOCKER exec $T_CONTAINER printenv $1" 2>/dev/null | tr -d '\r' || true; }
p_env() { on_production "$REMOTE_DOCKER exec $P_CONTAINER printenv $1" 2>/dev/null | tr -d '\r' || true; }

# SQL from stdin, unaligned output without headers.
t_sql() { on_testing "$REMOTE_DOCKER exec -i $T_CONTAINER psql -U $T_USER -d $1 -v ON_ERROR_STOP=1 -qtA"; }
p_sql() { on_production "$REMOTE_DOCKER exec -i $P_CONTAINER psql -U $P_USER -d $1 -v ON_ERROR_STOP=1 -qtA"; }

target_sql() {
  if [[ "$TARGET" == production ]]; then p_sql "$@"; else t_sql "$@"; fi
}

remote_databases() {
  say "Looking for the databases"
  T_CONTAINER="$(find_container testing "$T_RE")"
  P_CONTAINER="$(find_container production "$P_RE")"
  if [[ "$T_SSH" == "$P_SSH" && "$T_CONTAINER" == "$P_CONTAINER" ]]; then
    fail "Testing and production resolve to the same container ($T_CONTAINER)"
  fi

  T_USER="$(setting TESTING_DB_USER "")"
  [[ -n "$T_USER" ]] || T_USER="$(t_env POSTGRES_USER)"
  T_USER="${T_USER:-postgres}"
  T_DB="$(setting TESTING_DB_NAME "")"
  [[ -n "$T_DB" ]] || T_DB="$(t_env POSTGRES_DB)"
  T_DB="${T_DB:-$T_USER}"
  P_USER="$(setting PRODUCTION_DB_USER "")"
  [[ -n "$P_USER" ]] || P_USER="$(p_env POSTGRES_USER)"
  P_USER="${P_USER:-postgres}"
  P_DB="$(setting PRODUCTION_DB_NAME "")"
  [[ -n "$P_DB" ]] || P_DB="$(p_env POSTGRES_DB)"
  P_DB="${P_DB:-$P_USER}"
  local value
  for value in "$T_USER" "$T_DB" "$P_USER" "$P_DB"; do
    [[ "$value" =~ ^[A-Za-z0-9_-]+$ ]] || fail "Invalid database name or user: $value"
  done
  if [[ "$TARGET" == production ]]; then
    TARGET_DB="$P_DB"
    TARGET_USER="$P_USER"
    TARGET_CONTAINER="$P_CONTAINER"
  else
    TARGET_DB="$T_DB"
    TARGET_USER="$T_USER"
    TARGET_CONTAINER="$T_CONTAINER"
  fi
  [[ "$TARGET_DB" != postgres ]] || fail "Refusing to replace the 'postgres' database"
}

# shellcheck disable=SC2034 # used by the scripts that source this file
SUMMARY_SQL="
SELECT 'size: ' || pg_size_pretty(pg_database_size(current_database()));
SELECT 'users: ' || count(*) FROM \"User\";
SELECT 'transactions: ' || count(*) FROM \"Transaction\";
SELECT 'latest migration: ' || coalesce(max(migration_name), '-') FROM _prisma_migrations WHERE finished_at IS NOT NULL;"
# shellcheck disable=SC2034
MIGRATIONS_SQL="SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY 1;"
# shellcheck disable=SC2034
PENDING_SQL="SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL;"

# A new offline-sync database id for a restored copy (see new-database-id.sql).
new_database_id_sql() { cat "$LIB_DIR/new-database-id.sql"; }

# --- Feature flags (per environment) --------------------------------------------

# has_feature_flags DB → "t" when DB (on the target's server) has the table.
has_feature_flags() {
  target_sql "$1" <<<"SELECT to_regclass('\"FeatureFlag\"') IS NOT NULL;"
}

# save_feature_flags FILE: writes SQL that restores the target's feature
# flags (lib/feature-flags-dump.sql) into FILE. A target without the table
# has none: FILE only clears the copy's, so they stay off as they were.
save_feature_flags() {
  local file="$1"
  mkdir -p "$(dirname "$file")"
  if [[ "$(has_feature_flags "$TARGET_DB")" == t ]]; then
    target_sql "$TARGET_DB" <"$LIB_DIR/feature-flags-dump.sql" >"$file"
  else
    printf '%s\n' 'DELETE FROM "FeatureFlagUser";' 'DELETE FROM "FeatureFlag";' >"$file"
  fi
  echo "  $(grep -c '^INSERT INTO "FeatureFlag" ' "$file" || true) flags, $(grep -c '^INSERT INTO "FeatureFlagUser"' "$file" || true) flag users saved in $file"
}

# restore_feature_flags DB FILE: replaces DB's flags (the incoming copy) with
# the ones save_feature_flags kept, in one transaction. A copy without the
# table (older schema) can't take them: warn, the file stays for later.
restore_feature_flags() {
  local db="$1" file="$2"
  if [[ "$(has_feature_flags "$db")" != t ]]; then
    warn "The copy has no FeatureFlag table yet: once its API has migrated, run $file on it by hand"
    return 0
  fi
  { echo 'BEGIN;'; cat "$file"; echo 'COMMIT;'; } | target_sql "$db" >/dev/null
  target_sql "$db" <<<"SELECT 'feature flags: ' || count(*) || ' (' || coalesce(string_agg(\"key\" || '=' || \"mode\", ', ' ORDER BY \"key\"), '-') || ')' FROM \"FeatureFlag\";" | sed 's/^/  /'
}

# --- Swapping by rename ----------------------------------------------------------

db_exists() { # db_exists NAME → "1" or ""
  target_sql postgres <<<"SELECT 1 FROM pg_database WHERE datname = '$1';"
}

# swap NEW OLD: the target's database becomes OLD and NEW takes its name.
swap() {
  local new="$1" old="$2"
  SWAP_NEW="$new"
  SWAP_OLD="$old"
  SWAPPING=true
  # Nobody (the API included) can connect while the names change.
  target_sql postgres >/dev/null <<SQL
ALTER DATABASE "$TARGET_DB" WITH ALLOW_CONNECTIONS false;
SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE datname = '$TARGET_DB' AND pid <> pg_backend_pid();
ALTER DATABASE "$TARGET_DB" RENAME TO "$old";
ALTER DATABASE "$new" RENAME TO "$TARGET_DB";
ALTER DATABASE "$TARGET_DB" WITH ALLOW_CONNECTIONS true;
ALTER DATABASE "$old" WITH ALLOW_CONNECTIONS true;
SQL
  SWAPPING=false
}

# After a failed swap: make sure a database answers to the target's name.
recover_swap() {
  if [[ -n "$(db_exists "$TARGET_DB")" ]]; then
    target_sql postgres <<<"ALTER DATABASE \"$TARGET_DB\" WITH ALLOW_CONNECTIONS true;"
    warn "$TARGET_TITLE's database is in place"
  elif [[ -n "$(db_exists "$SWAP_OLD")" ]]; then
    target_sql postgres <<SQL
ALTER DATABASE "$SWAP_OLD" RENAME TO "$TARGET_DB";
ALTER DATABASE "$TARGET_DB" WITH ALLOW_CONNECTIONS true;
SQL
    warn "$TARGET_TITLE's previous database is back under its name"
  else
    return 1
  fi
}

# --- --list and --rollback -------------------------------------------------------

list_kept() {
  target_sql postgres <<SQL
SELECT datname || '  ' || pg_size_pretty(pg_database_size(datname))
FROM pg_database
WHERE datname LIKE '${TARGET_DB}\_before\_%' OR datname LIKE '${TARGET_DB}\_rolledback\_%' OR datname LIKE '${TARGET_DB}\_incoming\_%'
ORDER BY datname;
SQL
}

run_list() {
  say "Databases kept next to $TARGET ($TARGET_CONTAINER)"
  local kept
  kept="$(list_kept)"
  echo "${kept:-  none}"
}

run_rollback() { # run_rollback DB STAMP
  local db="$1" stamp="$2" answer
  safe_name "$db"
  [[ "$db" == "$TARGET_DB"_* ]] || fail "$db is not one of $TARGET's kept databases (see --list)"
  [[ -n "$(db_exists "$db")" ]] || fail "No database $db in $TARGET_CONTAINER (see --list)"
  say "$TARGET_TITLE now"
  target_sql "$TARGET_DB" <<<"$SUMMARY_SQL" | sed 's/^/  /'
  say "$db"
  target_sql "$db" <<<"$SUMMARY_SQL" | sed 's/^/  /'
  echo "  $TARGET_TITLE's current database is kept as ${TARGET_DB}_rolledback_$stamp."
  read -r -p "Type 'rollback' to put $db back as $TARGET: " answer
  [[ "$answer" == "rollback" ]] || fail "Cancelled"
  swap "$db" "${TARGET_DB}_rolledback_$stamp"
  say "Done: $db is $TARGET again. Restart the $TARGET API in Dokploy."
}
