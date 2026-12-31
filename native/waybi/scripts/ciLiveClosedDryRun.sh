#!/usr/bin/env bash
# A dry run of ciLiveClosed.sh with a stand-in phone, database and clock, for each LIVE_STAGES (closed, doze, all), so a
# slip in the script (an unset name, a stage that can't be reached, a part that runs the wrong stages) shows in
# seconds, before a phone run (Dec 30: the live part was split in two, live and live-doze, and the new paths had never
# run). The stand-ins answer what the script asks (adb, curl, date, sleep, timeout) from a made-up phone: Live spots
# keep reaching the server every 15 seconds, the service renews Live every 5 minutes, and the GPS fix follows the fed
# spots. A last run has Live stop after 8 minutes closed, and must fail.
# It proves the script runs the right stages to its end and fails when Live stops; it proves nothing about Waybi.
# Usage: ciLiveClosedDryRun.sh; run by `npm run live-closed:dry-run`.
set -uo pipefail
cd "$(dirname "$0")/.."
REAL_DATE=$(command -v date)
fails=0

# One run: $1 is LIVE_STAGES, $2 is "stops" to have Live stop. Prints the script's log; returns its exit.
dry_run() {
  local stages=$1 mode=${2:-keeps} sim rc
  sim=$(mktemp -d)
  mkdir -p "$sim/bin"
  "$REAL_DATE" +%s > "$sim/clock"
  cat "$sim/clock" > "$sim/start"
  echo "40.680000,-73.950000" > "$sim/fix"
  cat > "$sim/bin/sleep" <<EOF
#!/usr/bin/env bash
t=\$(cat "$sim/clock"); n=\${1%.*}; echo \$(( t + \${n:-1} )) > "$sim/clock"
EOF
  cat > "$sim/bin/date" <<EOF
#!/usr/bin/env bash
t=\$(cat "$sim/clock")
case "\$*" in
  +%s) echo "\$t" ;;
  *-d*) exec "$REAL_DATE" "\$@" ;;
  *) exec "$REAL_DATE" -d "@\$t" "\$@" ;;
esac
EOF
  cat > "$sim/bin/timeout" <<'EOF'
#!/usr/bin/env bash
shift; exec "$@"
EOF
  # The database: the test person, the server's copy of their level, and their Live record's last write: 15 s ago
  # while Live keeps going, or frozen 8 minutes after Waybi closed when it stops.
  cat > "$sim/bin/curl" <<EOF
#!/usr/bin/env bash
t=\$(cat "$sim/clock")
case "\$*" in
  *accounts:lookup*) echo '{"users":[{"localId":"dry-run-person"}]}' ;;
  *waybi/stream/*updatedAt*)
    at=\$(( t - 15 ))
    if [ "$mode" = stops ] && [ -e "$sim/closed" ]; then c=\$(cat "$sim/closed"); [ "\$at" -gt \$(( c + 480 )) ] && at=\$(( c + 480 )); fi
    echo "\$(( at * 1000 ))" ;;
  *liveWanted*level*|*members*level*) echo '"stream"' ;;
  *shallow=true*) echo '{"a":true}' ;;
  *) echo '{}' ;;
esac
EOF
  # The phone: the fed spot becomes the GPS fix, Waybi is in recents until its task is removed, and the service's
  # liveCheck.renewed counter goes up every 5 minutes after Waybi closed.
  cat > "$sim/bin/adb" <<EOF
#!/usr/bin/env bash
t=\$(cat "$sim/clock")
args="\$*"
case "\$args" in
  *"emu geo fix"*) set -- \$args; echo "\$5,\$4" > "$sim/fix"; echo OK ;;
  *"set-test-provider-location"*) echo "\$args" | grep -oE -- '--location [-0-9.]+,[-0-9.]+' | cut -d' ' -f2 > "$sim/fix" ;;
  *"dumpsys location"*) echo "  last location=Location[gps \$(cat "$sim/fix") hAcc=5]" ;;
  *"dumpsys activity recents"*) [ -e "$sim/closed" ] || echo "  * Recent #0: Task{1a2b3c #42 type=standard A=10209:dev.moondreams.waybi}" ;;
  *"am stack remove"*) echo "\$t" > "$sim/closed" ;;
  *"shell pidof"*) echo 5229 ;;
  *"dumpsys activity activities"*) : ;;
  *"dumpsys activity services"*) echo "  * ServiceRecord{9 u0 dev.moondreams.waybi/.tracking.TrackingService}" ;;
  *"deviceidle get deep"*) echo IDLE ;;
  *"ls shared_prefs"*) echo "waybi_tracking.xml" ;;
  *"cat shared_prefs"*)
    n=0; [ -e "$sim/closed" ] && n=\$(( (t - \$(cat "$sim/closed")) / 300 ))
    echo "<string name=\"counters\">{&quot;liveCheck.renewed&quot;:\$n}</string>" ;;
  *) : ;;
esac
exit 0
EOF
  chmod +x "$sim/bin/"*
  PATH="$sim/bin:$PATH" LIVE_STAGES="$stages" RUNNER_TEMP="$sim" bash scripts/ciLiveClosed.sh > "$sim/out.txt" 2>&1
  rc=$?
  cat "$sim/out.txt"
  rm -rf "$sim"
  return "$rc"
}

# check <stages> <must have...> -- <must not have...>
check() {
  local stages=$1 out rc line; shift
  out=$(dry_run "$stages"); rc=$?
  if [ "$rc" -ne 0 ] || grep -qE "unbound variable|command not found|syntax error" <<< "$out"; then
    echo "$out" | tail -n 20; echo "FAIL: the $stages dry run didn't reach its end (exit $rc)."; fails=$((fails + 1)); return
  fi
  local want=1
  for line in "$@"; do
    [ "$line" = -- ] && { want=0; continue; }
    if [ "$want" = 1 ]; then grep -qF "$line" <<< "$out" || { echo "FAIL: the $stages dry run has no \"$line\"."; fails=$((fails + 1)); }
    else grep -qF "$line" <<< "$out" && { echo "FAIL: the $stages dry run ran \"$line\", which isn't its stage."; fails=$((fails + 1)); }
    fi
  done
  echo "ok: LIVE_STAGES=$stages runs to its end with a stand-in phone"
}
check closed "Closed, still: passed" "Closed, moving again: passed" "Live kept going with Waybi closed" "No new fix: passed" "Doze runs in the live-doze part" -- "Doze forced" "Closed, before Doze"
check doze "Closed, before Doze: passed" "Doze forced" "Doze: passed" -- "Closed, still" "No new fix" "liveCheck.renewed on the phone"
check all "Closed, still: passed" "No new fix: passed" "Doze: passed" -- "Closed, before Doze"
# Live stopping 8 minutes after Waybi closed must fail the check, in the live part's stages.
out=$(dry_run closed stops); rc=$?
if [ "$rc" -eq 0 ]; then echo "$out" | tail -n 10; echo "FAIL: the dry run passed though Live stopped."; fails=$((fails + 1))
elif ! grep -q "no Live spot for" <<< "$out"; then echo "$out" | tail -n 10; echo "FAIL: Live stopping failed for another reason."; fails=$((fails + 1))
else echo "ok: Live stopping with Waybi closed fails the check"; fi
LIVE_STAGES=bad bash scripts/ciLiveClosed.sh > /dev/null 2>&1 && { echo "FAIL: an unknown LIVE_STAGES ran."; fails=$((fails + 1)); }
[ "$fails" -eq 0 ] || { echo "ciLiveClosed dry run: $fails failed."; exit 1; }
echo "ciLiveClosed dry run: every stage choice runs; this proves the script, not Waybi."
