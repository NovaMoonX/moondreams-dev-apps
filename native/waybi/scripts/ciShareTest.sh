#!/usr/bin/env bash
# Checks scripts/ciShare.sh: with every screen running, the three screens runners' light shares together hold every
# flow exactly once (home once on each, as each runner's first), for today's flows and for more flows added later.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=ciShare.sh
. "$here/ciShare.sh"
fails=0
check() { # name, then the flow names
  local label=$1; shift
  local all=() part got sizes=()
  for part in "${SCREENS_PARTS[@]}"; do
    mapfile -t got < <(screens_share "$part" "$@")
    if printf '%s\n' "$@" | grep -qx home; then
      [ "${got[0]:-}" = home ] || { echo "FAIL $label: $part doesn't start with home"; fails=$((fails+1)); }
    fi
    local c=0
    for n in "${got[@]}"; do [ "$n" = home ] || { all+=("$n"); c=$((c+1)); }; done
    sizes+=("$c")
  done
  # Even shares, so no runner gets far more than the others: their sizes differ by one at most.
  local lo hi; lo=$(printf '%s\n' "${sizes[@]}" | sort -n | head -1); hi=$(printf '%s\n' "${sizes[@]}" | sort -n | tail -1)
  [ $((hi - lo)) -le 1 ] || { echo "FAIL $label: uneven shares (${sizes[*]})"; fails=$((fails+1)); }
  local want; want="$(printf '%s\n' "$@" | grep -vx home | sort)"
  local have; have="$(printf '%s\n' "${all[@]}" | sed '/^$/d' | sort)"
  [ "$want" = "$have" ] || { echo "FAIL $label: the shares don't hold every flow exactly once"; diff <(echo "$want") <(echo "$have") | sed 's/^/    /'; fails=$((fails+1)); }
}
mapfile -t today < <(cd "$here/../.maestro/screens" && ls *.yaml | grep -v '\.after-theme\.yaml$' | sed 's/\.yaml$//' | sort)
today=(home $(printf '%s\n' "${today[@]}" | grep -vx home))
check "today's flows (${#today[@]})" "${today[@]}"
more=("${today[@]}"); for i in $(seq 1 25); do more+=("new-flow-$i"); done
check "25 more flows" "${more[@]}"
check "home alone" home
check "two flows" home a
check "no home" a b c d
SPREAD_SCREENS=true . "$here/ciShare.sh"
check "spread: today's flows over four runners" "${today[@]}"
check "spread: 25 more flows over four runners" "${more[@]}"
[ "${#SCREENS_PARTS[@]}" -eq 4 ] || { echo "FAIL: spread doesn't use four runners"; fails=$((fails+1)); }
[ -z "$(screens_share core a b)" ] || { echo "FAIL: a part that isn't a screens runner got flows"; fails=$((fails+1)); }
[ "$fails" -eq 0 ] || { echo "$fails case(s) failed"; exit 1; }
echo "ok: the three (and, spread, four) screens shares hold every light flow exactly once"
