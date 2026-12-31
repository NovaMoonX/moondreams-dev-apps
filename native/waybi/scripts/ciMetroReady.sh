#!/usr/bin/env bash
# metro_ready <flow name>: before each flow, the phone's airplane mode is off, Metro (the test server the dev build loads
# Waybi from) answers on the runner, and the phone itself can reach it at 10.0.2.2:8081. Sourced by ciFlows.sh; writes
# its errors to fd 3, the job's own log. Returns 1 when a flow can't load the app, naming the setup, not Waybi.
# Dec 30 (#2022's fourth run, core): Metro answered on the runner before the smoke flow and before Delete account, but the
# phone couldn't reach 10.0.2.2:8081 for 8 minutes, so both flows sat on the dev client's server list and read as Waybi
# failures. The phone's own check below names that as the phone's route to the runner.
METRO_PHONE_TRIES=${METRO_PHONE_TRIES:-3}
METRO_PHONE_WAIT=${METRO_PHONE_WAIT:-5}
metro_on_phone() {
  # Asks Metro's /status from the phone with toybox's nc (no curl on the emulator image). Prints "running" when Metro
  # answered, "no-nc" when the phone has no nc to ask with.
  adb shell 'command -v nc >/dev/null 2>&1 || { echo no-nc; exit 0; }
    printf "GET /status HTTP/1.0\r\nHost: 10.0.2.2\r\n\r\n" | nc -w 5 10.0.2.2 8081 2>/dev/null | grep -o packager-status:running | head -n 1' \
    2>/dev/null | tr -d '\r'
}
metro_ready() {
  local name=$1 i answer
  if [ "$(adb shell settings get global airplane_mode_on 2>/dev/null | tr -d '\r')" = 1 ]; then
    echo >&3 "::warning::Airplane mode was still on before $name (a flow before it stopped midway): turning it off."
    adb shell cmd connectivity airplane-mode disable >/dev/null 2>&1 || true
    for i in $(seq 1 15); do adb shell ping -c 1 -W 1 10.0.2.2 >/dev/null 2>&1 && break; sleep 2; done
  fi
  if ! curl -sf --max-time 10 http://127.0.0.1:8081/status | grep -q running; then
    echo >&3 "::error::Metro, the server the test build loads Waybi from, isn't answering before $name: this run can't test the app, and says nothing about Waybi."
    tail -n 30 "${RUNNER_TEMP:-/tmp}/metro.log" >&3 2>/dev/null || true
    return 1
  fi
  for i in $(seq 1 "$METRO_PHONE_TRIES"); do
    answer="$(metro_on_phone)"
    case "$answer" in
      *running*) return 0 ;;
      *no-nc*)
        echo >&3 "::warning::The phone has no nc, so whether it can reach Metro before $name wasn't checked."
        return 0 ;;
    esac
    [ "$i" -lt "$METRO_PHONE_TRIES" ] && sleep "$METRO_PHONE_WAIT"
  done
  echo >&3 "::error::Metro answers on the runner, but the phone can't reach it at 10.0.2.2:8081 before $name ($METRO_PHONE_TRIES tries): the emulator's route to the runner failed, so this run can't load the app and says nothing about Waybi."
  return 1
}
