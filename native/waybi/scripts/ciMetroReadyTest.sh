#!/usr/bin/env bash
# Checks scripts/ciMetroReady.sh with a stand-in adb and curl: a flow starts only when Metro answers on the runner and
# from the phone. The first case is #2022's core part of Dec 30, where the runner check passed and the phone couldn't
# reach Metro.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
fails=0
fail() { echo "FAIL: $1"; fails=$((fails + 1)); }
mkdir -p "$work/bin"
# adb: airplane mode from $AIRPLANE, nc from $PHONE_NC (yes, no), Metro from the phone per try from $PHONE_ANSWERS
# (one word a try: up or down), each try counted in $work/tries.
cat > "$work/bin/adb" <<'SH'
#!/usr/bin/env bash
[ "$1" = shell ] || exit 0
case "$2" in
  settings) echo "${AIRPLANE:-0}" ;;
  cmd|ping) exit 0 ;;
  *command\ -v\ nc*)
    [ "${PHONE_NC:-yes}" = yes ] || { echo no-nc; exit 0; }
    n=$(( $(cat "$WORK/tries" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$WORK/tries"
    read -r -a answers <<< "${PHONE_ANSWERS:-up}"
    a="${answers[$((n - 1))]:-${answers[-1]}}"
    [ "$a" = up ] && printf 'packager-status:running\r\n'
    exit 0 ;;
esac
SH
cat > "$work/bin/curl" <<'SH'
#!/usr/bin/env bash
[ "${RUNNER_METRO:-up}" = up ] && echo packager-status:running || exit 7
SH
chmod +x "$work/bin/adb" "$work/bin/curl"
case_() { # name, runner Metro, phone nc, phone answers, expected status, expected text in the log ("" for none)
  local name=$1 runner=$2 nc=$3 answers=$4 want=$5 text=$6 out
  rm -f "$work/tries"
  out="$(PATH="$work/bin:$PATH" WORK="$work" RUNNER_METRO=$runner PHONE_NC=$nc PHONE_ANSWERS=$answers \
    METRO_PHONE_WAIT=0 RUNNER_TEMP="$work" bash -c '. "$1"; exec 3>&1; metro_ready "The smoke flow"; echo "status=$?"' _ \
    "$here/ciMetroReady.sh" 2>&1)"
  grep -q "status=$want" <<< "$out" || fail "$name: ${out##*status=}, expected $want. $(head -n 2 <<< "$out")"
  [ -z "$text" ] || grep -qF "$text" <<< "$out" || fail "$name: the log doesn't say \"$text\". $(head -n 2 <<< "$out")"
}
case_ "the phone can't reach Metro, the runner can (#2022 core, Dec 30)" up yes "down" 1 "the phone can't reach it at 10.0.2.2:8081"
case_ "the phone reaches Metro on its second try" up yes "down up" 0 ""
case_ "Metro answers on both" up yes "up" 0 ""
case_ "Metro isn't answering on the runner" down yes "up" 1 "isn't answering before The smoke flow"
case_ "the phone has no nc: warned, not failed" up no "down" 0 "wasn't checked"
[ "$fails" -eq 0 ] || { echo "$fails case(s) failed"; exit 1; }
echo "ok: a flow starts only when Metro answers on the runner and from the phone, else the setup is named (5 cases)"
