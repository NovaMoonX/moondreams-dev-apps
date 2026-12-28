#!/usr/bin/env bash
# How long Pip's cover adds to opening Waybi (src/versionGate/OpeningCover.tsx). Sourced by scripts/ciFlows.sh after the
# core flows, signed in, when a PR changes what stands between the tap and the first screen. The app says it itself,
# one "[opening]" line a start (src/versionGate/versionGate.ts). Fresh starts, four of each kind:
#   good   a good phone signal: 60 ms there and back, four of those to connect (scripts/ciSlowNet.py)
#   slow   a weak one: 300 ms there and back
#   none   no signal: the test servers are cut off (scripts/ciNetCut.sh)
# Before them, twice, a version that just became too old, on a good signal, with nothing about it saved on the phone: it must
# reach "Time for an update" and never open the app first (owner, Dec 28: the map flashed before that screen).
# A usual start with a good signal may add at most OPEN_ADD_MAX_MS. The other two are only reported. A development
# build loads slower than the one people get, so the app is ready later here and the wait shows smaller than it is:
# "open" is the time to compare with a real phone's own loading time.
OPEN_ADD_MAX_MS=${OPEN_ADD_MAX_MS:-500}
OPEN_STARTS=${OPEN_STARTS:-4}
SLOW_PORT=8098
SLOW_RULE="OUTPUT -d 10.0.2.2 -p tcp --dport 8080 -j DNAT --to-destination 10.0.2.2:$SLOW_PORT"

# The middle one of the numbers on stdin.
middle() { sort -n | awk '{ v[NR] = $1 } END { if (NR) print v[int((NR + 1) / 2)] }'; }

# Starts Waybi afresh, on Metro.
open_afresh() {
  adb shell am force-stop dev.moondreams.waybi
  sleep 2
  adb shell "am start -a android.intent.action.VIEW -d 'exp+waybi://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8081'" >/dev/null 2>&1
}
# What Waybi logged since it started: a fresh start has its own process, so nothing older is in it.
its_log() {
  local pid; pid="$(adb shell pidof dev.moondreams.waybi 2>/dev/null | tr -d '\r' | awk '{print $1}')"
  [ -z "$pid" ] || adb logcat -d --pid="$pid" 2>/dev/null
}

# One fresh start: prints "<ready> <open> <added> <why>", or nothing if Waybi never said.
open_once() {
  local line i
  open_afresh
  for i in $(seq 1 30); do
    sleep 2
    line="$(its_log | grep -oE '\[opening\] ready [0-9]+ ms, open [0-9]+ ms, added [0-9]+ ms, [a-z ]+' | tail -1)"
    [ -n "$line" ] && { sed -E 's/\[opening\] ready ([0-9]+) ms, open ([0-9]+) ms, added ([0-9]+) ms, (.*)/\1 \2 \3 \4/' <<< "$line"; return; }
  done
}

# The oldest version allowed, as the release writes it: "999.0.0" makes this build too old, "off" lets it open.
GATE_URL='http://127.0.0.1:8080/v1/projects/moondreams-dev-apps/databases/(default)/documents/appConfig/waybi'
gate_at() {
  if [ "$1" = off ]; then curl -s -o /dev/null --max-time 10 -X DELETE -H 'Authorization: Bearer owner' "$GATE_URL"; return; fi
  curl -sf -o /dev/null --max-time 10 --retry 2 -X PATCH -H 'Authorization: Bearer owner' -H 'Content-Type: application/json' \
    -d "{\"fields\":{\"androidVersion\":{\"stringValue\":\"$1\"}}}" "$GATE_URL"
}

# A start on a version that just became too old. "[opening]" in the log means the app itself showed.
old_version() {
  local n i seen rc=0
  for n in 1 2; do
    gate_at off
    # Opens once, so the phone's saved copy is the old answer.
    [ -n "$(open_once)" ] || { echo "::error::Waybi didn't open before the too-old check, start $n."; rc=1; continue; }
    adb shell am force-stop dev.moondreams.waybi
    gate_at 999.0.0 || { echo "::error::Couldn't set the oldest version allowed."; rc=1; break; }
    open_afresh
    seen=no
    for i in $(seq 1 20); do
      sleep 3
      adb shell uiautomator dump /sdcard/old.xml >/dev/null 2>&1 && adb exec-out cat /sdcard/old.xml 2>/dev/null | grep -q "Time for an update" && { seen=yes; break; }
    done
    if [ "$seen" = no ]; then echo "::error::A version that is too old never reached Time for an update, start $n."; rc=1
    elif its_log | grep -q '\[opening\] ready'; then echo "::error::A version that is too old showed the app before Time for an update, start $n."; rc=1
    else echo "Too old, start $n: straight to Time for an update."; fi
  done
  gate_at off
  return "$rc"
}

open_time() {
  local kind n one all ready open added why most rc=0 slow_pid="" table
  table="### Opening Waybi: what the wait for the server adds
| Signal | Starts | App ready | Open | Added (middle) | Added (most) | How it ended |
| --- | --- | --- | --- | --- | --- | --- |"
  # shellcheck disable=SC2086
  slow_off() { while net_root iptables -t nat -C $SLOW_RULE >/dev/null 2>&1; do net_root iptables -t nat -D $SLOW_RULE >/dev/null 2>&1 || break; done; [ -z "$slow_pid" ] || kill "$slow_pid" 2>/dev/null; slow_pid=""; }
  if [ $(( DEADLINE - $(date +%s) )) -lt 240 ]; then echo "::warning::No time left for the check on a version that is too old."
  else
    python3 scripts/ciSlowNet.py "$SLOW_PORT" 8080 60 4 & slow_pid=$!
    sleep 1
    # shellcheck disable=SC2086
    if net_root iptables -t nat -I $SLOW_RULE; then old_version || rc=1; else echo "::error::Couldn't slow the phone's signal (iptables)."; rc=1; fi
    slow_off
  fi
  for kind in good none slow; do
    if [ $(( DEADLINE - $(date +%s) )) -lt 180 ]; then echo "::warning::No time left to time starts with this signal: $kind."; continue; fi
    metro_ready "Opening Waybi ($kind signal)" || { rc=1; break; }
    if [ "$kind" = none ]; then
      net_cut || { rc=1; break; }
    else
      python3 scripts/ciSlowNet.py "$SLOW_PORT" 8080 "$([ "$kind" = good ] && echo 60 || echo 300)" 4 & slow_pid=$!
      sleep 1
      # shellcheck disable=SC2086
      net_root iptables -t nat -I $SLOW_RULE || { echo "::error::Couldn't slow the phone's signal (iptables)."; rc=1; slow_off; break; }
    fi
    all=""
    for n in $(seq 1 "$OPEN_STARTS"); do
      [ $(( DEADLINE - $(date +%s) )) -ge 100 ] || break
      one="$(open_once)"
      echo "$kind signal, start $n: ${one:-Waybi never said it opened}"
      if [ -n "$one" ]; then all+="$one"$'\n'; continue; fi
      # Why it said nothing: what's on screen, and Waybi's last lines.
      adb shell uiautomator dump /sdcard/open.xml >/dev/null 2>&1 && adb exec-out cat /sdcard/open.xml 2>/dev/null | grep -o 'text="[^"]*"' | grep -v '=""' | head -12
      its_log | grep -E "ReactNativeJS|AndroidRuntime" | phone_log_clean | tail -n 15
      # Two in a row with nothing: the rest would only use up the time.
      [ "$n" -lt 2 ] || [ -n "$all" ] || break
    done
    if [ "$kind" = none ]; then net_restore || true; else slow_off; fi
    n=$(printf '%s' "$all" | grep -c .)
    if [ "$n" -lt 3 ]; then echo "::error::Only $n of $OPEN_STARTS starts with this signal ($kind) said how long opening took."; rc=1; continue; fi
    ready=$(printf '%s' "$all" | awk '{print $1}' | middle); open=$(printf '%s' "$all" | awk '{print $2}' | middle)
    added=$(printf '%s' "$all" | awk '{print $3}' | middle); most=$(printf '%s' "$all" | awk '{print $3}' | sort -n | tail -1)
    why=$(printf '%s' "$all" | cut -d' ' -f4- | sort | uniq -c | awk '{ c = $1; $1 = ""; printf "%s%s %d", (NR > 1 ? "," : ""), $0, c }')
    table+=$'\n'"| $kind | $n | $ready ms | $open ms | $added ms | $most ms |$why |"
    if [ "$kind" = good ] && [ "$added" -gt "$OPEN_ADD_MAX_MS" ]; then
      echo "::error::Opening Waybi with a good signal waits $added ms more than it needs to (limit $OPEN_ADD_MAX_MS)."; rc=1
    fi
  done
  adb shell am force-stop dev.moondreams.waybi
  echo "$table"
  [ -z "${GITHUB_STEP_SUMMARY:-}" ] || printf '%s\n' "$table" >> "$GITHUB_STEP_SUMMARY"
  return "$rc"
}
