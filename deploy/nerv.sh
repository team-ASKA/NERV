#!/usr/bin/env bash
# Runs NERV on your own server. Without a command it says what it can do.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
ENV_FILE=${NERV_ENV_FILE:-$PWD/.env.production}

red() { printf '\033[31m%s\033[0m\n' "$*" >&2; }
bold() { printf '\033[1m%s\033[0m\n' "$*"; }
die() { red "$*"; exit 1; }

help() {
  cat <<'TEXT'
Usage: bash deploy/nerv.sh <command>

First time
  init                    asks a few questions and writes .env.production
  up                      builds and starts everything
  admin <email> [name]    makes an administrator and prints a link to choose a password
  check                   tries every service once and says what is not ready

Later
  update                  backs up, gets the new version and security updates, starts it; goes back if it fails
  status                  what is running, and the latest backups
  logs [app|caddy|postgres|backup]
  stop, start, restart

People and content
  reset <email or mobile> [--second-factor]   a new password link
  content-import <file>   questions and lessons approved elsewhere
  content-export <file>
  approve-all <who>       approves every draft question, once somebody has read them all
  prepare                 writes the lessons and records the questions ahead of time
  demo [--remove]         a sample institute to show people

Backups
  backup                  makes one now
  test-restore            proves that the newest one works
  restore <file>          replaces the live database with a backup
  undo-restore            goes back to how it was before that
  psql                    opens the database
TEXT
}

setting() { sed -n "s/^$1=//p" "$ENV_FILE" | tail -1 | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/"; }
own_database() { [[ -z "$(setting DATABASE_URL)" ]]; }

compose() {
  [[ -f "$ENV_FILE" ]] || die "There is no $ENV_FILE yet. Run: bash deploy/nerv.sh init"
  local profile=()
  if own_database; then profile=(--profile database); fi
  BACKUP_USER=$(stat -c %u:%g "$(backup_dir)" 2>/dev/null || true) NERV_ENV_FILE=$ENV_FILE docker compose -f deploy/docker-compose.yml --env-file "$ENV_FILE" "${profile[@]}" "$@"
}
cli() { compose exec -T app node server-dist/cli.js "$@"; }

need_docker() {
  command -v docker >/dev/null || die 'Docker is not installed. Run first: sudo bash deploy/server-setup.sh'
  docker compose version >/dev/null 2>&1 || die 'Docker Compose is missing. Run first: sudo bash deploy/server-setup.sh'
  local version
  version=$(docker version --format '{{.Server.Version}}' 2>/dev/null) || die 'You may not use Docker, or it is not running. After the server setup, sign out and in again.'
  ((${version%%.*} >= 27)) || die "Docker $version is too old, 27 or later is needed. How to get it: https://docs.docker.com/engine/install/"
}
here() { own_database || die 'The database is not on this server. Use the tools of its provider for this.'; }

secret() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }
put() { # name value: replaces the line in the new settings file, or appends it if absent
  local name=$1 value=$2 line found=0
  # Compose would otherwise replace $words and stop at a #.
  if [[ ! "$value" =~ ^[A-Za-z0-9_./:@%+=,-]*$ ]]; then
    [[ "$value" != *"'"* ]] || die "The value for $name has a quote in it, which cannot be right."
    value="'$value'"
  fi
  while IFS= read -r line || [[ -n "$line" ]]; do
    if [[ "$line" == "$name="* || "$line" == "# $name="* ]]; then
      printf '%s=%s\n' "$name" "$value"
      found=1
    else
      printf '%s\n' "$line"
    fi
  done <"$ENV_FILE" >"$ENV_FILE.new"
  ((found)) || printf '%s=%s\n' "$name" "$value" >>"$ENV_FILE.new"
  mv "$ENV_FILE.new" "$ENV_FILE"
}

init() {
  [[ ! -e "$ENV_FILE" ]] || die "$ENV_FILE already exists. Edit it, or move it away to start again."
  local domain region support megabytes buffers
  read -rp 'Domain of the site, for example learn.example.com: ' domain
  [[ "$domain" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ || "$domain" == localhost ]] || die 'That is not a domain. Leave out https:// and any slash.'
  read -rp 'Email or phone for people who cannot sign in (may be empty): ' support
  read -rp 'AWS Region of the AI services, for example ap-southeast-2: ' region
  [[ "$region" =~ ^[a-z]{2}(-[a-z]+)+-[0-9]$ ]] || die 'That is not the name of a Region.'

  umask 077
  cp .env.production.example "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  put SITE_DOMAIN "$domain"
  put SUPPORT_CONTACT "$support"
  put AWS_REGION "$region"
  for name in APP_SECRET POSTGRES_PASSWORD DB_PASSWORD BACKUP_PASSPHRASE; do put "$name" "$(secret)"; done
  # An eighth of the memory for the database's own cache, up to 2 GB.
  megabytes=$(awk '/MemTotal/ { print int($2 / 1024) }' /proc/meminfo 2>/dev/null || echo 4096)
  buffers=$((megabytes / 8 > 2048 ? 2048 : megabytes / 8 < 128 ? 128 : megabytes / 8))
  put PG_SHARED_BUFFERS "${buffers}MB"
  put PG_CACHE "$((megabytes / 2))MB"
  # Keep 2 GB servers (t3.small / t4g.small) from swapping or hitting OOM under load.
  if ((megabytes <= 2500)); then
    put APP_MEMORY 1100m
    put NODE_OPTIONS --max-old-space-size=768
    put PG_WORK_MEM 8MB
    put PG_MAINT_MEM 64MB
    put PG_MAX_CONNECTIONS 40
    put PG_MAX_WAL_SIZE 1GB
    put REPORT_CONCURRENCY 2
  fi
  # Docker cannot make a network with IPv6 on a server where that is switched off.
  grep -qs . /proc/net/if_inet6 || put WEB_IPV6 false
  mkdir -p -m 700 "$(backup_dir)"
  bold "Wrote $ENV_FILE."
  echo 'Copy it now to somewhere that is not this server, such as a password manager.'
  echo 'Without BACKUP_PASSPHRASE nobody can open the backups that are sent away.'
  echo 'Next: bash deploy/nerv.sh up'
}

backup_dir() { local d; d=$(setting BACKUP_DIR); echo "${d:-$PWD/backups}"; }

start_and_wait() {
  local go=(up -d --wait --wait-timeout 180 "$@") plan
  # Read inside the containers by other users than the one who owns them.
  chmod a+r deploy/Caddyfile deploy/postgres/*.sh 2>/dev/null || true
  # When the database is replaced too, Compose stops it before the app, which can then not save what people were just
  # saying. So the new app comes first, and lives through the restart of the database. Only a change of the network has
  # to be made in one go, and there Compose stops the app first by itself.
  if plan=$(compose --dry-run up -d "$@" 2>&1) && grep -q 'postgres.*Recreate' <<<"$plan" && ! grep -q 'Network.*Removing' <<<"$plan"; then
    compose "${go[@]}" --no-deps app || true
  fi
  if compose "${go[@]}" --remove-orphans; then return 0; fi
  red 'It did not start. The last lines of the app:'
  compose logs --no-log-prefix --tail 40 app >&2 || true
  return 1
}

up() {
  mkdir -p -m 700 "$(backup_dir)"
  compose build --pull
  start_and_wait
  bold "Running at https://$(setting SITE_DOMAIN)"
  echo 'New here? Make an administrator:  bash deploy/nerv.sh admin you@example.com "Your name"'
  echo 'Then see what is not ready yet:    bash deploy/nerv.sh check'
}

update() {
  local had_old='' image=nerv-app:${NERV_VERSION:-latest} code=0
  if [[ "${1:-}" != --fetched ]]; then
    if own_database && [[ -n "$(compose ps -q --status running backup)" ]]; then
      bold 'Backing up first'
      compose exec -T backup nerv-backup || code=$?
      case $code in
        0) ;;
        3) red 'So the only copy is on this server. The update goes on.' ;;
        *) die 'Without a backup nothing is changed.' ;;
      esac
    fi
    if git rev-parse --abbrev-ref '@{upstream}' >/dev/null 2>&1; then
      bold 'Getting the new version'
      git pull --ff-only
    else
      echo 'This folder is not connected to a git remote, so what is in it now is used.'
    fi
    # The new version knows best how to start itself.
    exec bash deploy/nerv.sh update --fetched
  fi
  if docker image inspect "$image" >/dev/null 2>&1; then
    docker tag "$image" "$image-previous"
    had_old=1
  fi
  bold 'Building'
  compose build --pull
  # Postgres and Caddy come ready made. Without this they would stay as they were on the first day.
  compose pull --quiet --ignore-buildable || echo 'The database and the web server could not be refreshed, so they stay as they are.'
  bold 'Starting'
  if start_and_wait; then
    docker image prune -f >/dev/null
    docker builder prune -f --filter "until=24h" >/dev/null || true
    bold 'Updated.'
    return
  fi
  [[ -n "$had_old" ]] || exit 1
  red 'Going back to the version that worked.'
  docker tag "$image-previous" "$image"
  start_and_wait --no-build && red 'The old version is running again. The new one needs a look before you try again.'
  exit 1
}

status() {
  compose ps --format 'table {{.Service}}\t{{.Status}}'
  if own_database; then
    echo
    echo "Latest backups in $(backup_dir):"
    # shellcheck disable=SC2012
    ls -1t "$(backup_dir)"/nerv-*.dump 2>/dev/null | head -5 | while read -r f; do printf '  %s  %s\n' "$(basename "$f")" "$(du -h "$f" | cut -f1)"; done
  fi
  echo
  df -h "$PWD" | awk 'NR == 2 { print "Disk: " $4 " free of " $2 }'
}

restore() {
  local file=${1:-} answer
  [[ -n "$file" ]] || { status; die 'Which one? Example: bash deploy/nerv.sh restore nerv-20270115T020000Z.dump'; }
  # A name from the list, or any file on this server, also an encrypted copy (.gpg).
  [[ -f "$file" ]] || file=$(backup_dir)/$(basename "$file")
  [[ -f "$file" ]] || die "There is no file ${1}."
  red "This replaces everything on the live site with $(basename "$file")."
  if [[ "${2:-}" != --yes ]]; then
    read -rp 'Type restore to go on: ' answer
    [[ "$answer" == restore ]] || die 'Nothing was changed.'
  fi
  bold 'Keeping a copy of how it is now'
  compose exec -T backup nerv-backup || echo 'That did not work. The live database itself is still kept, see undo-restore.'
  compose stop app
  if ! compose exec -T backup nerv-restore "$(basename "$file")" --yes <"$file"; then
    compose start app
    die 'The backup could not be restored. The live database was not changed.'
  fi
  start_and_wait
  bold 'The site is open again. If this was a mistake: bash deploy/nerv.sh undo-restore'
}

undo_restore() {
  compose stop app
  compose exec -T backup nerv-restore --undo || { compose start app; exit 1; }
  start_and_wait
}

command=${1:-help}
shift || true
case "$command" in
  init) init ;;
  up) need_docker; up ;;
  update) need_docker; update "$@" ;;
  status) need_docker; status ;;
  start) need_docker; start_and_wait ;;
  stop) need_docker; compose stop ;;
  restart) need_docker; compose restart "${@:-app}" ;;
  logs) need_docker; compose logs --follow --tail 200 "$@" ;;
  admin | reset | demo | check | migrate | approve-all | prepare) need_docker; cli "$command" "$@" ;;
  content-import) need_docker; [[ -f "${1:-}" ]] || die 'Which file?'; cli content-import - <"$1" ;;
  content-export) need_docker; [[ -n "${1:-}" ]] || die 'Which file?'; cli content-export - >"$1"; echo "Wrote $1." ;;
  backup) need_docker; here; compose exec -T backup nerv-backup ;;
  test-restore) need_docker; here; compose exec -T backup nerv-restore-test ;;
  restore) need_docker; here; restore "$@" ;;
  undo-restore) need_docker; here; undo_restore ;;
  psql) need_docker; here; compose exec postgres psql -U nerv nerv ;;
  compose) need_docker; compose "$@" ;;
  help | -h | --help) help ;;
  *) help; echo; die "There is no command called $command." ;;
esac
