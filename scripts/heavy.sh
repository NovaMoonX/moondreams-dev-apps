#!/bin/bash
# heavy.sh <command…>: at most two heavy commands at a time on this machine; safe when called inside itself.
# The second slot opens only with 4 GB free. A command stops after 25 minutes, a wait after 50 (exit 75).
[ $# -eq 0 ] && { echo "usage: bash scripts/heavy.sh <command…>" >&2; exit 64; }
[ -n "$HEAVY_LOCK_HELD" ] && exec "$@"
export HEAVY_LOCK_HELD=1
locks="${TMPDIR:-/tmp}/moondreams-heavy"
mkdir -p "$locks"
exec 8>"$locks/a.lock" 9>"$locks/b.lock"
free_mb() { awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo; }
for _ in $(seq 1500); do
  flock -n 8 && { exec 9>&-; exec timeout 1500 "$@"; }
  [ "$(free_mb)" -gt 4000 ] && flock -n 9 && { exec 8>&-; exec timeout 1500 "$@"; }
  sleep 2
done
echo "heavy.sh: no turn after 50 minutes" >&2
exit 75
