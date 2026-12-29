#!/usr/bin/env bash
# Proves that the deployment works, on a throwaway copy with its own name, ports
# and database. It touches nothing else and cleans up after itself.
#   bash deploy/drill.sh
# Needs Docker and about three minutes. It calls no AI service, so the keys are made up.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

export MSYS_NO_PATHCONV=1 # for Git Bash on Windows
WORK=$(mktemp -d)
WORK=$(cygpath -m "$WORK" 2>/dev/null || echo "$WORK")
export NERV_ENV_FILE=$WORK/env COMPOSE_PROJECT_NAME=nerv-proof NERV_VERSION=proof
PORT=18443
SITE=https://localhost:$PORT
nerv() { bash "$WORK/site/deploy/nerv.sh" "$@" </dev/null; }

finish() {
  local code=$?
  if ((code)); then
    printf '\n\033[31mFailed.\033[0m The last lines of the log:\n'
    tail -40 "$WORK/log" || true
  fi
  nerv compose down --volumes >/dev/null 2>&1 || true
  docker image rm nerv-app:proof nerv-app:proof-previous nerv-backup:proof >/dev/null 2>&1 || true
  rm -rf "$WORK" || true
}
trap finish EXIT

step() { # what should be true, then the command that shows it
  local name=$1 began=$SECONDS
  shift
  "$@" >>"$WORK/log" 2>&1 || { echo "  FAIL  $name"; exit 1; }
  printf '  ok    %s (%ss)\n' "$name" "$((SECONDS - began))"
}
fails() { ! "$@"; }
get() { curl --silent --show-error --insecure --max-time 10 "$@"; }
sql() { nerv compose exec -T postgres psql -U postgres -d nerv -tAc "$1" | tr -d '\r'; }
has() { [[ "$(sql "select count(*) from audit_log where action = '$1'")" == 1 ]]; }
says() { local want=$1; shift; local got; got=$("$@"); echo "$got"; [[ "$got" == *"$want"* ]]; }
newest() { nerv compose exec -T backup sh -c 'ls -1t /backups/nerv-*.dump | head -1' | tr -d '\r'; }

echo 'Copying this version'
mkdir -p "$WORK/site" "$WORK/backups"
: >"$WORK/log"
git ls-files -z --cached --others --exclude-standard | while IFS= read -r -d '' f; do [[ ! -f "$f" ]] || printf '%s\0' "$f"; done |
  tar --create --null --files-from=- | tar --extract --directory "$WORK/site"
secret() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }
{
  grep -vE '^(SITE_DOMAIN|APP_SECRET|POSTGRES_PASSWORD|DB_PASSWORD|BACKUP_PASSPHRASE|AWS_REGION|PG_)' .env.production.example
  printf 'SITE_DOMAIN=localhost\nPUBLIC_URL=%s\nAPP_SECRET=%s\nPOSTGRES_PASSWORD=%s\nDB_PASSWORD=%s\nBACKUP_PASSPHRASE=%s\n' "$SITE" "$(secret)" "$(secret)" "$(secret)" "$(secret)"
  printf 'AWS_REGION=ap-southeast-2\nHTTP_PORT=18080\nHTTPS_PORT=%s\nBACKUP_DIR=%s/backups\nPG_SHARED_BUFFERS=128MB\nPG_CACHE=512MB\n' "$PORT" "$WORK"
} >"$WORK/env"

echo 'Starting from nothing'
step 'everything starts' nerv up
step 'the site answers over HTTPS' says '{"ok":true}' get "$SITE/readyz"
step 'the pages are served' says '<div id="root">' get "$SITE/login"
step 'an unknown address of the API is refused properly' says '"code":"not_found"' get "$SITE/api/v1/nothing"
step 'the administrator pages are closed' says '"code":"unauthorized"' get "$SITE/api/v1/admin/health"
step 'the database cannot be reached from outside' fails curl --silent --max-time 2 telnet://localhost:5432
step 'an administrator can be made' says "$SITE/reset" nerv admin drill@example.com Drill

echo 'Backups'
sql "insert into audit_log (action) values ('drill.before')" >>"$WORK/log"
step 'a backup is made' nerv backup
file=$(newest)
step 'it can be restored' nerv test-restore
sql "insert into audit_log (action) values ('drill.after')" >>"$WORK/log"
step 'the site goes back to the backup' nerv restore "$(basename "$file")" --yes
step 'what was there then is there' has drill.before
step 'what came later is gone' fails has drill.after
step 'the restore can be undone' nerv undo-restore
step 'what came later is back' has drill.after
head -c 20000 /dev/urandom >"$WORK/backups/nerv-20990101T000000Z.dump"
step 'a damaged backup is refused' fails nerv restore nerv-20990101T000000Z.dump --yes
step 'and changes nothing' has drill.after
rm -f "$WORK/backups/nerv-20990101T000000Z.dump"

echo 'Updates'
echo '// the next version' >>"$WORK/site/server/index.ts"
sed -i 's/^PG_SHARED_BUFFERS=.*/PG_SHARED_BUFFERS=144MB/' "$WORK/env"
step 'an update of the app and the database goes through' nerv update
step 'the database has its new setting' says 144MB sql 'show shared_buffers'
sed -i '1i throw new Error("broken on purpose");' "$WORK/site/server/index.ts"
step 'a broken update is refused' fails nerv update
step 'and the site still answers' says '{"ok":true}' get "$SITE/readyz"
step 'with everything in it' has drill.after

printf '\n\033[1mThe deployment works.\033[0m\n'
