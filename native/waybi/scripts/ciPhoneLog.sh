# Sourced by ciFlows.sh. Whenever a flow fails, keep what the phone knew: its last screen, and the phone's log from the
# flow's start with crashes, not-responding and low-memory lines, in .qa/ci/phone-logs/ (the run's files). Waybi once
# closed by itself on a Fold 8 in #1918's run and nobody could tell why, and only 71 of 290 failed phone checks since
# Dec 23 kept what was on screen. When Waybi itself closed, the run says so plainly.
# The repo is public and so are the run's files: the phone has only test accounts and made-up places, and the saved
# lines drop anything shaped like a key or token (phone_log_clean). scripts/ciPhoneLogTest.sh checks both parts.
APP_ID=${APP_ID:-dev.moondreams.waybi}
# The phone's own clock when a flow starts, for logcat -T. adb shell joins its words with spaces and the phone's shell
# splits them again, so the format goes in one quoted word: unquoted, date got "%H:%M:%S.000" as a second word, printed
# nothing, and a failed flow saved the whole phone log, earlier flows included (the more part on #1996, Dec 28).
phone_clock() { adb shell "date '+%m-%d %H:%M:%S.000'" 2>/dev/null | tr -d '\r'; }
# Lines worth keeping from a log on stdin: the app's crashes and errors, Android's crash, not-responding, process-death
# and low-memory lines, React Native's own, and the Firebase database's own.
phone_log_keep() {
  grep -E "FATAL EXCEPTION|Fatal signal|AndroidRuntime|ANR in|Process $APP_ID|$APP_ID.*(died|Killing|kill|stop)|lowmemorykiller|lmkd|am_low_memory|Low on memory|onTrimMemory|ReactNativeJS|ReactNative:|PersistentConnection|RunLoop|WebSocket|RepoOperation|DEBUG +: |backtrace|#[0-9]{2} pc " || true
}
# Drops keys, tokens and long secrets from saved lines (the run's files are public).
phone_log_clean() {
  sed -E \
    -e 's/AIza[0-9A-Za-z_-]{20,}/[key removed]/g' \
    -e 's/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(\.[A-Za-z0-9_-]+)?/[token removed]/g' \
    -e 's/([Bb]earer|[Tt]oken|[Kk]ey|[Ss]ecret|[Pp]assword)([=:" ]+)[^ ",;]{8,}/\1\2[removed]/g' \
    -e 's/[A-Za-z0-9_-]{40,}/[long value removed]/g'
}
# How Waybi ended, from the flow's log: crashed, not responding, killed for memory, closed with no reason given, or
# running. A stop by the flow itself (Maestro's launchApp and stopApp force-stop it) isn't a close.
app_ending() {
  local log; log="$(cat)"
  # Waybi's own crash: Android names the process on the line after FATAL EXCEPTION ("Process: <id>"), and a native
  # crash names it on the Fatal signal line itself. Any other app's crash, with Waybi only named somewhere else in the
  # log, isn't Waybi's (#2022's counting run, Dec 29: "crashed" with no Waybi crash line in what the job's log showed).
  if grep -qE "Process: $APP_ID, PID|Fatal signal .*\($APP_ID\)|>>> $APP_ID <<<" <<< "$log"; then echo crashed; return; fi
  if grep -qE "ANR in $APP_ID" <<< "$log"; then echo "not responding"; return; fi
  if grep -qE "(lowmemorykiller|lmkd).*$APP_ID|$APP_ID.*(low memory|lowmem)" <<< "$log"; then echo "closed for low memory"; return; fi
  local died stopped
  died=$(grep -cE "Process $APP_ID \(pid [0-9]+\) has died" <<< "$log" || true)
  stopped=$(grep -cE "Force stopping $APP_ID" <<< "$log" || true)
  if [ "${died:-0}" -gt "${stopped:-0}" ]; then echo "closed with no crash line"; return; fi
  echo running
}
# phone_evidence <flow name> <phone clock at its start>: saves the screen and the log, and names an app close.
phone_evidence() {
  local name=$1 since=$2 slug dir raw ending
  slug="$(echo "$name" | tr -c 'A-Za-z0-9-' '-' | sed 's/--*/-/g; s/-$//')"
  dir="$OUT_ABS/phone-logs"; mkdir -p "$dir"
  adb exec-out screencap -p > "$dir/$slug.png" 2>/dev/null || true
  raw="$( { adb logcat -d -b crash ${since:+-T "$since"} 2>/dev/null; adb logcat -d -b main,system,events ${since:+-T "$since"} 2>/dev/null; } || true)"
  printf '%s\n' "$raw" | phone_log_keep | phone_log_clean | tail -n 400 > "$dir/$slug.log"
  # The end of it in the job's own log too: not everyone who fixes a check can open the run's files.
  echo "::group::The phone's log, $name"; tail -n 60 "$dir/$slug.log" | cut -c1-400; echo "::endgroup::"
  # Crash lines come first in the saved log (the crash buffer), so the 60 lines above can miss them: print them too.
  if grep -qE "FATAL EXCEPTION|Fatal signal" "$dir/$slug.log"; then
    echo "::group::Crash lines, $name"; grep -E -A 12 "FATAL EXCEPTION|Fatal signal" "$dir/$slug.log" | head -n 80 | cut -c1-400; echo "::endgroup::"
  fi
  # The crashed thread's first frames and the whole abort message, and how busy the runner and the phone were
  # (scripts/ciCpuSampler.sh, when ciFlows.sh started it). Both only explain the failure; neither changes the outcome.
  if declare -F main_frames > /dev/null && grep -qE "Fatal signal" "$dir/$slug.log"; then
    echo "::group::The crashed thread's first frames, $name"
    adb logcat -d -b crash ${since:+-T "$since"} 2>/dev/null | phone_log_clean | main_frames || true
    echo "::endgroup::"
  fi
  # Around the moment Waybi crashed or closed when the log names one (a flow can wait a minute or more before it fails),
  # else around the failure.
  if declare -F cpu_around > /dev/null; then
    local at="" stamp
    stamp="$(grep -m1 -E "Fatal signal|FATAL EXCEPTION|ANR in $APP_ID|Process $APP_ID \(pid [0-9]+\) has died" "$dir/$slug.log" | awk '{ print $1, $2 }')"
    [ -n "$stamp" ] && at="$(date -u -d "$(date -u +%Y)-${stamp%%.*}" +%s 2>/dev/null)" || true
    local label="$name"; [ -n "$at" ] && label="$name, when Waybi closed at ${stamp%%.*}"
    cpu_around "$label" ${at:+"$at"} || true
  fi
  ending="$(printf '%s\n' "$raw" | app_ending)"
  if [ "$ending" != running ]; then
    echo "Waybi itself $ending during $name (phone-logs/$slug)." >> "$dir/app-closed.txt"
  fi
}
# Call last: each time Waybi itself closed, said plainly in the run and on the PR, whatever the flow's own log was
# sent to. A flow's output often goes to its own log file, so phone_evidence only writes the list.
report_app_closed() {
  local f="$OUT_ABS/phone-logs/app-closed.txt" line
  [ -s "$f" ] || return 0
  while IFS= read -r line; do echo "::error title=Waybi closed::$line The phone's log and last screen are in the run's files."; done < "$f"
  mkdir -p "$OUT_ABS/screens"
  sed "s/^/Waybi closed: /" "$f" >> "$OUT_ABS/screens/failures-closed-${PART:-all}.txt"
}
