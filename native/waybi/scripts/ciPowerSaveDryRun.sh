#!/usr/bin/env bash
# A dry run of ciPowerSave.sh's morning case with a stand-in phone, database and clock, so a slip in the script (an
# unset name, a step that can't be reached, a check that reads the wrong line) shows in seconds, before a phone run
# starts (#2051: three probe runs stopped at setup in a row, Dec 30). The stand-ins answer what the script asks
# (adb, curl, date, sleep) from a made-up phone: the spot fence goes up a minute after the mode ends, its event comes
# a minute later, Android allows the service for the geofence, a new spot reaches the server, and the service keeps
# finding fixes. It proves the script runs to its end and passes when the phone does what's wanted; it proves nothing
# about Waybi. Usage: ciPowerSaveDryRun.sh [still|moved]; run by `npm run power-save:dry-run` for both.
set -uo pipefail
cd "$(dirname "$0")/.."
CASE=${1:-still}
# stuck: the fused provider stays at Maestro's place (Dec 30); the script must stop at its start, saying so.
STUCK=no; [ "$CASE" = stuck ] && { STUCK=yes; CASE=still; }
SIM=$(mktemp -d)
trap 'rm -rf "$SIM"' EXIT
mkdir -p "$SIM/bin"
REAL_DATE=$(command -v date)
echo "$(date +%s)" > "$SIM/clock"
START=$(cat "$SIM/clock")
# The newest spot on the server: its key (ms) and latitude. The probe's B is 40.68.
echo "$(( START * 1000 )) 40.680000" > "$SIM/newest"

cat > "$SIM/bin/sleep" <<EOF
#!/usr/bin/env bash
t=\$(cat "$SIM/clock"); n=\${1%.*}; echo \$(( t + \${n:-1} )) > "$SIM/clock"
EOF
cat > "$SIM/bin/date" <<EOF
#!/usr/bin/env bash
t=\$(cat "$SIM/clock")
case "\$*" in
  +%s) echo "\$t" ;;
  +%s%N) echo "\${t}000000000" ;;
  *-d*) exec "$REAL_DATE" "\$@" ;;
  *) exec "$REAL_DATE" -d "@\$t" "\$@" ;;
esac
EOF
cat > "$SIM/bin/timeout" <<'EOF'
#!/usr/bin/env bash
shift; exec "$@"
EOF
cat > "$SIM/bin/curl" <<EOF
#!/usr/bin/env bash
case "\$*" in
  *accounts:lookup*) echo '{"users":[{"localId":"dry-run-person"}]}' ;;
  *waybi/points/*) read -r k lat < "$SIM/newest"; echo "{\"\$k\":{\"lat\":\$lat}}" ;;
  *waybi/devices/*) echo '{"install":{"powerSaveAt":1}}' ;;
  *) echo '{}' ;;
esac
EOF
# The phone. The morning starts when the script marks the log (log -t WaybiCI waybi-ci-morning-...): a minute later the
# fence goes up; 40 s after the mode a spot from the fallback request reaches the server, before the fence event
# (as on Dec 30); two minutes after the mode the event comes and Android allows the service for it, and from then on the service finds a fix every 5 minutes.
cat > "$SIM/bin/adb" <<EOF
#!/usr/bin/env bash
SIM="$SIM"; CASE="$CASE"; STUCK="$STUCK"
t=\$(cat "\$SIM/clock")
stamp() { "$REAL_DATE" -u -d "@\$1" '+%m-%d %H:%M:%S.000'; }
morning=\$(cat "\$SIM/morning" 2>/dev/null || echo "")
# Once the new spot is due, it's on the server.
# With the probes' short hold the last spot isn't stale, so in the still case no early spot comes (Dec 30).
if [ "\$CASE" = moved ] && [ -n "\$morning" ] && [ "\$t" -ge \$(( morning + 40 )) ] && [ ! -e "\$SIM/spot-sent" ]; then
  lat=40.680000; [ "\$CASE" = moved ] && lat=40.682700
  echo "\$(( (morning + 40) * 1000 )) \$lat" > "\$SIM/newest"; touch "\$SIM/spot-sent"
fi
args="\$*"
case "\$args" in
  *"shell log -t WaybiCI waybi-ci-morning-"*) echo "\$t" > "\$SIM/morning"; echo "\${args##* }" > "\$SIM/mark" ;;
  *"shell log -t WaybiCI"*) : ;;
  *"logcat -d"*)
    [ -e "\$SIM/mark" ] || exit 0
    echo "\$(stamp "\$morning") I WaybiCI: \$(cat "\$SIM/mark")"
    [ "\$t" -ge \$(( morning + 60 )) ] && echo "\$(stamp \$(( morning + 60 )))  1000  1000 I WaybiTimeline: 15-minute check: service missing"
    [ "\$t" -ge \$(( morning + 61 )) ] && echo "\$(stamp \$(( morning + 61 )))  1000  1000 I WaybiTimeline: spot fence up"
    if [ "\$t" -ge \$(( morning + 120 )) ]; then
      kind=enter; [ "\$CASE" = moved ] && kind=exit
      echo "\$(stamp \$(( morning + 120 )))  1000  1000 I WaybiTimeline: spot fence event: \$kind"
      echo "\$(stamp \$(( morning + 121 )))   558  1128 I ActivityManager: Background started FGS: Allowed [callingPackage: dev.moondreams.waybi; code:GEOFENCING; tempAllowListReason:<x>/u0,reasonCode:GEOFENCING,duration:20000>]"
      echo "\$(stamp \$(( morning + 122 )))  1000  1000 I WaybiTimeline: service running"
      echo "\$(stamp \$(( morning + 122 )))  1000  1000 I WaybiTimeline: spot fence removed: the service is back"
    fi ;;
  *"set-test-provider-location network"*) touch "\$SIM/network-fed"; l=\${args#*--location }; echo "\${l%%,*}" > "\$SIM/fused" ;;
  *"am stopservice"*) touch "\$SIM/stopped" ;;
  # The tracking service is still asked for, so its process keeps coming back until the script stops it (Dec 30).
  *"shell pidof"*) [ -e "\$SIM/stopped" ] || echo 5229 ;;
  *"shell date +%s%3N"*) echo "\${t}000" ;;
  *"shell id -u"*) echo 0 ;;
  *"ls shared_prefs"*) echo "waybi_tracking.xml" ;;
  *"cat shared_prefs"*)
    own=3; [ -n "\$morning" ] && [ "\$t" -gt \$(( morning + 122 )) ] && own=\$(( 3 + (t - morning - 122) / 300 ))
    echo "<string name=\"counters\">{&quot;samples.requested&quot;:\$own,&quot;service.stopped&quot;:1,&quot;spotFence.put&quot;:1}</string>" ;;
  *"dumpsys activity services"*) echo "isForeground=true" ;;
  *"dumpsys notification"*) echo "pkg=dev.moondreams.waybi tag=waybi-quiet icon=x" ;;
  # The fused provider follows the network feed, as it should once Maestro's setLocation is skipped (Dec 30).
  *"dumpsys location"*) printf 'fused provider:\n      last location=Location[fused %s,-73.950000 hAcc=30.0 mock]\n    gps provider:\n' "\$([ "\$STUCK" = yes ] && echo 40.682900 || cat "\$SIM/fused" 2>/dev/null || echo 40.680000)" ;;
  *) : ;;
esac
exit 0
EOF
chmod +x "$SIM/bin/"*
out=$(PATH="$SIM/bin:$PATH" PROBE_MORNING="$CASE" OUT_DIR="$SIM/out" bash scripts/ciPowerSave.sh 2>&1)
rc=$?
if [ "$STUCK" = yes ]; then
  grep -q "location isn't following" <<< "$out" && [ "$rc" -ne 0 ] \
    && { echo "ok: ciPowerSave.sh stops at its start when the phone's location doesn't follow"; exit 0; }
  echo "$out" | tail -n 15; echo "FAIL: the dry run (stuck): the script didn't stop at its location check."; exit 1
fi
if [ "$rc" -ne 0 ] || grep -qE "unbound variable|command not found|syntax error" <<< "$out"; then
  echo "$out" | tail -n 25
  echo "FAIL: ciPowerSave.sh's dry run ($CASE) didn't reach its end (exit $rc)."
  exit 1
fi
# Geofences go by network location, so the script must feed it (Dec 30).
[ -e "$SIM/network-fed" ] || { echo "FAIL: the dry run ($CASE): the script never fed network location, which Android's geofences use."; exit 1; }
grep -q "Probe ($CASE): a geofence event started the tracking service" scripts/../.qa/ci/power-save/proved.txt 2>/dev/null \
  || { echo "$out" | tail -n 25; echo "FAIL: the dry run ($CASE) ended without the probe's pass line."; exit 1; }
echo "ok: ciPowerSave.sh's morning case ($CASE) runs to its end with a stand-in phone"
