# Sourced by ciFlows.sh. In the core and screens parts, how busy the runner and the phone are, every 5 seconds, so a
# failed flow or a Waybi crash can be told apart from a runner short of CPU (#2052's probe, Dec 30: Waybi aborted with
# ART's "SuspendAll timeout" 34 seconds after a start, with no CPU numbers in the log to say why).
# It only explains: nothing here fails a part, and a crash still fails its part whatever the samples show
# (ciPhoneLog.sh's report_app_closed). Every command has a short time limit and every error is ignored.
# Cost: one /proc/loadavg read and one ps on the runner, and one adb shell (loadavg and top -n 1 of 4 processes) on the
# phone, every 5 seconds; the same top the location-ask sampler has run every 3 seconds since Dec 28.
CPU_EVERY=${CPU_EVERY:-5}
CPU_FILE=""
CPU_PID=""

# One sample, as lines that start with "== <epoch>": the runner's load and busiest processes, then the phone's.
cpu_sample() {
  local now; now=$(date +%s)
  echo "== $now $(date -u +%H:%M:%S) runner load $(cut -d' ' -f1-3 /proc/loadavg 2>/dev/null)"
  # top for both, sorted by CPU now: ps's figure is each process's average since it started (qemu read 170% all run on
  # #2054, Dec 30), and the phone's top lost its sort with -o (every row 0.0).
  { timeout 3 top -b -n 1 -o %CPU 2>/dev/null | awk -v t="$now" 'f && n < 4 { printf "== %s   runner %5s%% %s\n", t, $9, $12; n++ } /^ *PID/ { f = 1 }'; } || true
  { timeout -k 1 4 adb shell 'echo "load $(cut -d" " -f1-3 /proc/loadavg)"; top -b -n 1 -m 4 2>/dev/null | tail -n 4' 2>/dev/null |
    tr -d '\r' | awk -v t="$now" 'NF { printf "== %s   phone %s\n", t, $0 }'; } || true
  return 0
}

# cpu_sampler_start: in core and screens parts only, writes samples to $OUT_ABS/cpu/samples.txt in the background.
cpu_sampler_start() {
  case "${PART:-all}" in core | screens | screens-* | all) ;; *) return 0 ;; esac
  mkdir -p "$OUT_ABS/cpu" 2>/dev/null || return 0
  CPU_FILE="$OUT_ABS/cpu/samples.txt"
  : > "$CPU_FILE" 2>/dev/null || { CPU_FILE=""; return 0; }
  # Started with the caller's EXIT trap set aside: a background job stopped before it began inherits that trap and runs
  # it (ciCpuSamplerTest.sh, Dec 30: a sampler stopped as soon as it started deleted the test's folder); in ciFlows.sh
  # that trap restores the network and stops the network helper, which only ciFlows.sh itself should do.
  local old_trap; old_trap="$(trap -p EXIT)"
  trap - EXIT
  export -f cpu_sample
  CPU_FILE="$CPU_FILE" CPU_EVERY="$CPU_EVERY" bash -c 'while :; do cpu_sample >> "$CPU_FILE" 2>/dev/null; sleep "$CPU_EVERY"; done' > /dev/null 2>&1 &
  CPU_PID=$!
  [ -n "$old_trap" ] && eval "$old_trap"
  return 0
}

cpu_sampler_stop() { [ -n "$CPU_PID" ] && kill "$CPU_PID" 2>/dev/null; CPU_PID=""; return 0; }

# cpu_around <name> [epoch]: the samples from 60 seconds before to 10 seconds after that moment (now by default).
cpu_around() {
  local name=$1 at=${2:-$(date +%s)}
  [ -n "$CPU_FILE" ] && [ -s "$CPU_FILE" ] || return 0
  echo "::group::Runner and phone CPU around $name (every ${CPU_EVERY} seconds; the phone has 2 cores, so load 2 is full)"
  awk -v from=$((at - 60)) -v to=$((at + 10)) '$1 == "==" && $2 >= from && $2 <= to { $1 = ""; $2 = ""; sub(/^  /, ""); print }' "$CPU_FILE" 2>/dev/null | cut -c1-200 | tail -n 150
  echo "::endgroup::"
  return 0
}

# main_frames <log>: from a native crash's report (the crash buffer), its abort message in full and the crashed thread's
# first 40 frames, which the 80 lines kept elsewhere cut off (#2052: only frames 54 on were in the job's log).
main_frames() {
  awk '
    /Fatal signal|\*\*\* \*\*\* \*\*\*/ { keep = 1; n = 0 }
    keep && /Abort message:|pid: [0-9]+, tid:|signal [0-9]+ \(/ { print; next }
    keep && /backtrace:/ { print; frames = 1; next }
    keep && frames && / #[0-9]+ pc / { if (n++ < 40) print; next }
    keep && frames && n > 0 && !/ #[0-9]+ pc / { frames = 0; keep = 0 }
  ' 2>/dev/null | sed -E 's/^.{0,80}(F DEBUG +: )/\1/' | fold -w 300 | head -n 70
  return 0
}
