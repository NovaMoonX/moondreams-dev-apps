#!/usr/bin/env bash
# Checks scripts/ciCpuSampler.sh with a made-up adb: it can't fail a part by itself (under the same set -euo pipefail as
# ciFlows.sh, with adb failing or hanging), it samples only in core and screens, it prints the samples around a moment,
# and it prints a native crash's abort message and first frames. And a crash still fails: phone_evidence still records
# Waybi closing, so report_app_closed still reports it, whatever the samples show.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
trap 'cpu_sampler_stop 2>/dev/null || true; rm -rf "$work"' EXIT
fails=0
fail() { echo "FAIL: $1"; fails=$((fails + 1)); }
OUT_ABS="$work/out"
mkdir -p "$OUT_ABS"
# shellcheck source=ciPhoneLog.sh
. "$here/ciPhoneLog.sh"
# shellcheck source=ciCpuSampler.sh
. "$here/ciCpuSampler.sh"

# A made-up adb on PATH (timeout runs programs, not shell functions), set by fake_adb to fail, hang or answer.
mkdir -p "$work/bin"; PATH="$work/bin:$PATH"
fake_adb() { printf '#!/usr/bin/env bash\n%s\n' "$1" > "$work/bin/adb"; chmod +x "$work/bin/adb"; }
# adb that fails outright: a sample still returns 0 and still has the runner's lines.
fake_adb 'exit 1'
out="$(cpu_sample)" || fail "a sample failed when adb failed"
grep -q "runner load" <<< "$out" || fail "no runner load when adb failed"
# adb that hangs: the sample gives up within its time limits.
fake_adb 'sleep 30'
start=$(date +%s); cpu_sample > /dev/null || fail "a sample failed when adb hung"
[ $(( $(date +%s) - start )) -le 10 ] || fail "a sample waited on a hung adb"
# adb that answers: the phone's load and processes.
fake_adb "printf 'load 3.10 2.40 1.90\\r\\n 45.0 dev.moondreams.waybi\\r\\n 30.0 system_server\\r\\n'"
out="$(cpu_sample)"
grep -q "phone load 3.10" <<< "$out" || fail "the phone's load is missing"
grep -q "phone  45.0 dev.moondreams.waybi" <<< "$out" || fail "the phone's busiest process is missing"

# Only core and screens sample.
PART=live cpu_sampler_start; [ -z "$CPU_PID" ] || fail "the live part started the sampler"
PART=places cpu_sampler_start; [ -z "$CPU_PID" ] || fail "the places part started the sampler"
CPU_EVERY=1 PART=screens-3 cpu_sampler_start
[ -n "$CPU_PID" ] || fail "a screens part didn't start the sampler"
sleep 3
cpu_sampler_stop
[ "$(grep -c "runner load" "$OUT_ABS/cpu/samples.txt")" -ge 2 ] || fail "the sampler wrote fewer than 2 samples in 3 seconds"
CPU_EVERY=1 PART=core cpu_sampler_start; [ -n "$CPU_PID" ] || fail "core didn't start the sampler"; cpu_sampler_stop

# The samples around a moment, and nothing outside it.
now=$(date +%s)
{ echo "== $((now - 300)) old runner load 9.9"; echo "== $((now - 30)) near runner load 4.2"; echo "== $((now + 5)) after runner load 4.4"; echo "== $((now + 100)) late runner load 7.7"; } > "$CPU_FILE"
out="$(cpu_around "Delete account" "$now")"
grep -q "near runner load 4.2" <<< "$out" || fail "a sample 30 seconds before is missing"
grep -q "after runner load 4.4" <<< "$out" || fail "a sample 5 seconds after is missing"
grep -qE "old|late" <<< "$out" && fail "a sample outside the window was printed"
: > "$CPU_FILE"; cpu_around "Nothing yet" > /dev/null || fail "cpu_around failed with no samples"
CPU_FILE=""; cpu_around "No file" > /dev/null || fail "cpu_around failed with no sampler"

# A native crash's report: the whole abort message and the crashed thread's first frames, 40 at most.
crash="12-30 00:08:48.918  6349  6349 F libc    : Fatal signal 6 (SIGABRT), code -6 (SI_TKILL) in tid 6349 (oondreams.waybi), pid 6349 (oondreams.waybi)
12-30 00:08:49.552  6458  6458 F DEBUG   : *** *** *** *** *** *** *** *** *** *** *** *** *** *** *** ***
12-30 00:08:49.552  6458  6458 F DEBUG   : pid: 6349, tid: 6349, name: oondreams.waybi  >>> dev.moondreams.waybi <<<
12-30 00:08:49.552  6458  6458 F DEBUG   : signal 6 (SIGABRT), code -6 (SI_TKILL), fault addr --------
12-30 00:08:49.552  6458  6458 F DEBUG   : Abort message: 'Caused HeapTaskDaemon failure : SuspendAll timeout: Unsuspended threads: Thread[1,tid=6349,Runnable,\"main\"], Info for Thread[1]: end-of-message'
12-30 00:08:49.552  6458  6458 F DEBUG   :     rax 00000000000000ca  rbx 0000000000000002
12-30 00:08:49.552  6458  6458 F DEBUG   : backtrace:"
for n in $(seq 0 60); do crash+=$'\n'"12-30 00:08:49.552  6458  6458 F DEBUG   :       #$(printf %02d "$n") pc 00000000000$n  /apex/libart.so (frame$n)"; done
crash+=$'\n'"12-30 00:08:49.600  6458  6458 F DEBUG   : memory near rax:"
out="$(printf '%s\n' "$crash" | main_frames)"
grep -q "end-of-message" <<< "$out" || fail "the abort message was cut"
grep -q "#00 pc" <<< "$out" || fail "the first frame is missing"
grep -q "(frame39)" <<< "$out" || fail "frame 39 is missing"
grep -q "(frame40)" <<< "$out" && fail "more than 40 frames were printed"
grep -q "memory near" <<< "$out" && fail "lines after the frames were printed"
[ -z "$(printf 'I ReactNativeJS: fine\n' | main_frames)" ] || fail "frames printed with no crash"

# A crash still fails: with the sampler's output in the job's log, phone_evidence still records Waybi closing.
printf '%s\n' "$crash" > "$work/crash.txt"
fake_adb "case \"\$*\" in *'-b crash'*) cat '$work/crash.txt' ;; *) : ;; esac"
CPU_FILE="$OUT_ABS/cpu/samples.txt"; echo "== $(date +%s) x runner load 1.0" > "$CPU_FILE"
out="$(phone_evidence "Delete account" "12-30 00:08:00.000")" || fail "phone_evidence failed with the sampler on"
grep -q "The crashed thread's first frames, Delete account" <<< "$out" || fail "no first frames for a crash"
grep -q "Runner and phone CPU around Delete account" <<< "$out" || fail "no CPU samples for a failed flow"
grep -q "crashed during Delete account" "$OUT_ABS/phone-logs/app-closed.txt" 2>/dev/null || fail "the crash wasn't recorded, so it wouldn't fail the part"
[ -n "$(report_app_closed | grep '::error title=Waybi closed::')" ] || fail "report_app_closed no longer reports the crash"

[ "$fails" -eq 0 ] || { echo "$fails case(s) failed"; exit 1; }
echo "ok: the CPU sampler can't fail a part, samples core and screens only, prints around a moment and a crash's first frames; a crash still fails"
