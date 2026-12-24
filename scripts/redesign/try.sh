#!/usr/bin/env bash
# Runs the redesign branch locally with the seeded test users, from a second folder beside your checkout (../moondreams-redesign), so your checkout is never touched. Safe to re-run.
#   npm run redesign:try                starts the emulators, seeds them and starts the dev server; Ctrl+C stops both
#   npm run redesign:try -- --phone     the same, reachable from a phone on your Wi-Fi
#   npm run redesign:try -- --reset     from a second terminal while it runs: fresh test data
# Also runs from stdin: git show FETCH_HEAD:scripts/redesign/try.sh | bash -s -- --phone
# Everything sits in functions so bash has read the whole script before running it (it may arrive on stdin).
set -euo pipefail

BRANCH=claude/magical-noether-elobuh-walkthrough
PORTS="5173 8080 9099 9000 5001 9199 4001"
EMULATORS_PID="" DEV_PID="" EMULATORS_TREE="" PID_FILE="" DIR=""

say() { printf '%s\n' "$*"; }
die() { printf '✗ %s\n' "$*" >&2; exit 1; }

fail_with_log() {
  printf '✗ %s The end of %s:\n' "$1" "$2" >&2
  tail -n 30 "$2" >&2
  exit 1
}

is_running() { [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; }
is_up() { curl --noproxy '*' -s -o /dev/null --max-time 3 "$1"; }

check_tools() {
  local missing="" version
  command -v curl >/dev/null 2>&1 || missing="$missing\n  - curl"
  command -v lsof >/dev/null 2>&1 || missing="$missing\n  - lsof"
  if command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1; then
    version=$(node -p 'process.versions.node.split(".")[0]')
    [ "$version" -ge 22 ] || missing="$missing\n  - Node 22 or newer (you have $version): brew install node@22"
  else
    missing="$missing\n  - Node 22 or newer, with npm: brew install node@22"
  fi
  version=$( (java -version 2>&1 || true) | sed -n 's/.*version "\([0-9][0-9]*\).*/\1/p' | head -n 1)
  [ "${version:-0}" -ge 21 ] || missing="$missing\n  - Java 21 or newer (for the emulators): brew install openjdk@21, then follow the PATH line it prints"
  command -v firebase >/dev/null 2>&1 || grep -q '"firebase-tools"' "$MAIN/package.json" || missing="$missing\n  - the firebase CLI: npm install -g firebase-tools"
  [ -z "$missing" ] || die "Missing:$(printf '%b' "$missing")"
}

update_folder() {
  local sha head
  if git -C "$MAIN" fetch --quiet origin "$BRANCH" </dev/null; then
    sha=$(git -C "$MAIN" rev-parse FETCH_HEAD)
  elif [ -e "$DIR/.git" ]; then
    say "  Couldn't fetch (offline?), so this runs what $DIR already has."
    sha=$(git -C "$DIR" rev-parse HEAD)
  else
    die "Couldn't fetch $BRANCH from origin (the error is above)."
  fi

  if [ ! -e "$DIR" ]; then
    git -C "$MAIN" worktree add --force --quiet --detach "$DIR" "$sha" </dev/null || die "Couldn't create $DIR (the error is above)."
    say "✓ 2/7 Created $DIR"
  else
    [ -e "$DIR/.git" ] && [ "$(cd "$DIR" && cd "$(git rev-parse --git-common-dir)" && pwd -P)" = "$(cd "$MAIN/.git" && pwd -P)" ] ||
      die "$DIR exists but isn't this script's folder. Move it somewhere else, then run this again."
    [ -z "$(git -C "$DIR" status --porcelain -- . ':(exclude,glob)functions/.env*')" ] ||
      die "$DIR has local changes, so nothing was touched. See them with: git -C \"$DIR\" status"
    head=$(git -C "$DIR" rev-parse HEAD)
    if [ "$head" != "$sha" ] && [ "$head" != "$(cat "$DIR/logs/last-head" 2>/dev/null || true)" ] &&
      ! git -C "$DIR" merge-base --is-ancestor "$head" "$sha" && [ -z "$(git -C "$DIR" for-each-ref --contains "$head")" ]; then
      die "$DIR has commits of its own ($head), so nothing was touched. Keep them with: git -C \"$DIR\" branch my-redesign-notes"
    fi
    git -C "$DIR" checkout --quiet --detach "$sha" </dev/null || die "Couldn't update $DIR (the error is above)."
    say "✓ 2/7 Updated $DIR to $(git -C "$DIR" rev-parse --short HEAD)"
  fi
  mkdir -p "$DIR/logs"
  git -C "$DIR" rev-parse HEAD >"$DIR/logs/last-head"
}

copy_settings() {
  local file relative copied=0
  for file in "$MAIN"/.env.local "$MAIN"/functions/.env* "$MAIN"/functions/.secret.local "$MAIN"/.lan-trusted.local; do
    relative=${file#"$MAIN"/}
    if [ -f "$file" ] && [ ! -e "$DIR/$relative" ]; then
      cp -p "$file" "$DIR/$relative"
      copied=$((copied + 1))
    fi
  done
  grep -qs '^VITE_FIREBASE_API_KEY=.' "$DIR/.env.local" "$DIR/.env" ||
    die "No Firebase web settings found. Put your .env.local (VITE_FIREBASE_*) in $MAIN, then run this again."
  if [ "$copied" -eq 0 ]; then say "✓ 3/7 Local settings already in place"; else say "✓ 3/7 Copied $copied local settings file(s)"; fi
}

install_packages() {
  local folder stamp lock installed=""
  for folder in "$DIR" "$DIR/functions"; do
    stamp="$folder/node_modules/.redesign-lock"
    lock=$(git hash-object "$folder/package-lock.json")
    if [ "$(cat "$stamp" 2>/dev/null || true)" != "$lock" ]; then
      say "  Installing packages in $folder (a few minutes)…"
      (cd "$folder" && npm ci --no-audit --no-fund) </dev/null >"$DIR/logs/install.log" 2>&1 ||
        fail_with_log "Installing packages failed." "$DIR/logs/install.log"
      mkdir -p "$folder/node_modules"
      printf '%s\n' "$lock" >"$stamp"
      installed=yes
    fi
  done
  if [ -n "$installed" ]; then say "✓ 4/7 Packages installed"; else say "✓ 4/7 Packages already installed"; fi
}

check_ports() {
  local port pid busy=""
  for port in $PORTS; do
    for pid in $(lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null || true); do
      busy="$busy\n  - port $port: $(ps -p "$pid" -o args= | cut -c 1-90 | tr '\134' '/') (process $pid)"
    done
  done
  [ -z "$busy" ] || die "These ports are already in use, and nothing was stopped:$(printf '%b' "$busy")
  Press Ctrl+C in the terminal running them, or quit that program. For emulators or a dev server left over from an earlier run: cd \"$DIR\" && npm run emulators:kill (dev server: kill the process number above). Then run this again."
  say "✓ 5/7 Ports are free"
}

check_phone() {
  local trusted
  [ "$(uname)" = Darwin ] || die "--phone works on macOS only."
  trusted=$(cd "$DIR" && npm run --silent lan:list </dev/null)
  case "$trusted" in *'(current)'*) return 0 ;; esac
  die "This Wi-Fi isn't trusted yet. At home, once, run: cd \"$DIR\" && npm run lan:trust -- Home
  Then run this again with --phone."
}

tree_of() {
  ps -axo pid=,ppid=,pgid= | awk -v root="$1" '
    { pid[NR] = $1; parent[$1] = $2; group[$1] = $3 }
    END {
      seen[root] = 1
      for (i = 1; i <= NR; i++) if (group[pid[i]] == root) seen[pid[i]] = 1
      do { more = 0
        for (i = 1; i <= NR; i++) if (!seen[pid[i]] && seen[parent[pid[i]]]) { seen[pid[i]] = 1; more = 1 }
      } while (more)
      for (i = 1; i <= NR; i++) if (seen[pid[i]]) print pid[i]
    }'
}

alive_of() {
  local pid
  for pid in "$@"; do if kill -0 "$pid" 2>/dev/null; then printf '%s ' "$pid"; fi; done
}

wait_for_exit() {
  local waited=0
  while [ -n "$(alive_of "$@")" ] && [ "$waited" -lt "$WAIT_SECONDS" ]; do
    sleep 1
    waited=$((waited + 1))
  done
}

# Only the deepest firebase process gets Ctrl+C: a second one makes it quit without stopping its own emulators.
interrupt_emulators() {
  local pid matches="" parents=" " sent=""
  for pid in "$@"; do
    case "$(ps -p "$pid" -o args= 2>/dev/null)" in
      *emulators:start*)
        matches="$matches $pid"
        parents="$parents$(ps -p "$pid" -o ppid= | tr -d ' ') "
        ;;
    esac
  done
  for pid in $matches; do
    case "$parents" in
      *" $pid "*) ;;
      *) kill -INT "$pid" 2>/dev/null && sent=yes ;;
    esac
  done
  [ -n "$sent" ] || kill -INT "$@" 2>/dev/null
}

# Process lists are meant to split into words.
# shellcheck disable=SC2046,SC2086
cleanup() {
  local code=$? tree left
  set +e
  trap '' INT TERM HUP
  if [ -n "$DEV_PID$EMULATORS_PID" ]; then say "" && say "Stopping the dev server and emulators…"; fi
  if [ -n "$DEV_PID" ]; then
    tree=$(tree_of "$DEV_PID")
    kill -TERM $tree 2>/dev/null
    WAIT_SECONDS=10 wait_for_exit $tree
    kill -KILL $(alive_of $tree) 2>/dev/null
  fi
  if [ -n "$EMULATORS_PID" ]; then
    tree="$EMULATORS_TREE $(tree_of "$EMULATORS_PID")"
    interrupt_emulators $(alive_of $tree)
    WAIT_SECONDS=30 wait_for_exit $tree
    left=$(alive_of $tree)
    if [ -n "$left" ]; then
      kill -TERM $left 2>/dev/null
      WAIT_SECONDS=5 wait_for_exit $left
      kill -KILL $(alive_of $left) 2>/dev/null
    fi
  fi
  if [ -n "$DEV_PID$EMULATORS_PID" ]; then say "✓ Stopped."; fi
  if [ -n "$PID_FILE" ] && [ "$(cat "$PID_FILE" 2>/dev/null)" = "$$" ]; then rm -f "$PID_FILE"; fi
  exit "$code"
}

wait_until() {
  local seconds=$1 pid=$2 log=$3 name=$4
  shift 4
  while ! "$@"; do
    kill -0 "$pid" 2>/dev/null || fail_with_log "$name stopped before it was ready." "$log"
    [ "$seconds" -gt 0 ] || fail_with_log "$name never became ready." "$log"
    seconds=$((seconds - 1))
    sleep 1
  done
}

emulators_ready() { grep -q 'All emulators ready' "$DIR/logs/emulators.log"; }

start_all() {
  local is_phone=$1 emulators_script=emulators dev_script=dev

  if [ -n "$is_phone" ]; then emulators_script=emulators:lan dev_script=dev:lan; fi

  # Without local Plaid keys the emulator could fetch the production ones, which would link real banks.
  if ! grep -qsE '^[[:space:]]*(export[[:space:]]+)?(RUNWAY_PLAID_SECRET|LOCAL_FIXTURES)=' "$DIR/functions/.secret.local" "$DIR/functions/.env.local"; then
    export LOCAL_FIXTURES=plaid
  fi
  export VITE_USE_FIREBASE_EMULATORS=true
  export STORAGE_BUCKET_URL=moondreams-dev-apps.firebasestorage.app

  say "  Starting the emulators (the first time downloads them)…"
  : >"$DIR/logs/emulators.log"
  # Job control only here: each server gets its own process group, so Ctrl+C reaches this script alone.
  set -m
  (cd "$DIR" && exec npm run "$emulators_script") </dev/null >"$DIR/logs/emulators.log" 2>&1 &
  EMULATORS_PID=$!
  set +m
  wait_until 420 "$EMULATORS_PID" "$DIR/logs/emulators.log" "The emulators" emulators_ready
  EMULATORS_TREE=$(tree_of "$EMULATORS_PID")

  (cd "$DIR" && npm run seed:reset) </dev/null >"$DIR/logs/seed.log" 2>&1 ||
    fail_with_log "Seeding failed." "$DIR/logs/seed.log"
  say "✓ 6/7 Emulators running and test users seeded"

  set -m
  if [ -n "$is_phone" ]; then
    (cd "$DIR" && exec npm run "$dev_script") </dev/null >"$DIR/logs/dev.log" 2>&1 &
  else
    (cd "$DIR" && exec npm run "$dev_script" -- --port 5173 --strictPort) </dev/null >"$DIR/logs/dev.log" 2>&1 &
  fi
  DEV_PID=$!
  set +m
  wait_until 120 "$DEV_PID" "$DIR/logs/dev.log" "The dev server" is_up http://localhost:5173/@vite/client
}

announce() {
  local is_phone=$1 base=http://localhost:5173 interface address=""

  if [ -n "$is_phone" ]; then
    interface=$(route -n get default 2>/dev/null | awk '/interface:/ { print $2 }')
    address=$(ipconfig getifaddr "$interface" 2>/dev/null || true)
    [ -n "$address" ] || die "Couldn't find this Mac's Wi-Fi address. Are you connected?"
    base="http://$address:5173"
  fi

  say "✓ 7/7 Ready: $base/runway"
  say ""
  say "  Alex (plans):        $base/runway?devAs=alex@example.test"
  say "  Taylor (tracks):     $base/runway?devAs=taylor@example.test"
  say "  Jamie (links a bank): $base/runway?devAs=jamie@example.test"
  say "  The account switcher at the top of the page changes user too."
  say ""
  if [ -n "$is_phone" ]; then say "  Open one of those on a phone on the same Wi-Fi."; fi
  say "  Fresh test data, from a second terminal: cd \"$DIR\" && bash scripts/redesign/try.sh --reset"
  say "  Logs: $DIR/logs    Stop: Ctrl+C here"
  if [ "$(uname)" = Darwin ]; then open "http://localhost:5173/runway?devAs=alex@example.test" || true; fi
}

reset_data() {
  is_running && is_up http://127.0.0.1:9099 || die "It isn't running, so there is nothing to reset. Starting it seeds fresh data."
  (cd "$DIR" && npm run seed:reset) </dev/null >"$DIR/logs/seed.log" 2>&1 ||
    fail_with_log "Seeding failed." "$DIR/logs/seed.log"
  say "✓ Fresh test data. Reload the page, and pick the user again if you're signed out."
}

main() {
  local is_phone="" is_reset="" flag common

  for flag in "$@"; do
    case "$flag" in
      --phone) is_phone=yes ;;
      --reset) is_reset=yes ;;
      -h | --help) say "Options: --phone (reachable from a phone on your Wi-Fi), --reset (fresh test data while it runs)." && return 0 ;;
      *) die "Unknown option $flag. Use --phone or --reset." ;;
    esac
  done

  command -v git >/dev/null 2>&1 || die "git isn't installed: xcode-select --install"
  common=$(git rev-parse --git-common-dir 2>/dev/null) || die "Run this from inside your moondreams-dev-apps checkout."
  MAIN=$(cd "$common/.." && pwd -P)
  grep -qs '"name": "moondreams-dev-apps"' "$MAIN/package.json" || die "Run this from inside your moondreams-dev-apps checkout."
  DIR="$(dirname "$MAIN")/moondreams-redesign"
  PID_FILE="$DIR/logs/running.pid"

  if [ -n "$is_reset" ]; then
    reset_data
    return 0
  fi
  is_running && die "It's already running (in another terminal). For fresh data: cd \"$DIR\" && bash scripts/redesign/try.sh --reset"

  trap cleanup EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM HUP

  check_tools
  say "✓ 1/7 Node, Java and the firebase CLI are here"
  update_folder
  copy_settings
  install_packages
  export PATH="$DIR/node_modules/.bin:$PATH"
  if [ -n "$is_phone" ]; then check_phone; fi
  check_ports
  printf '%s\n' "$$" >"$PID_FILE"
  start_all "$is_phone"
  announce "$is_phone"

  while kill -0 "$EMULATORS_PID" 2>/dev/null && kill -0 "$DEV_PID" 2>/dev/null; do sleep 2; done
  if kill -0 "$EMULATORS_PID" 2>/dev/null; then fail_with_log "The dev server stopped." "$DIR/logs/dev.log"; fi
  fail_with_log "The emulators stopped." "$DIR/logs/emulators.log"
}

main "$@"; exit
