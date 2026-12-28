# Sourced by ciFlows.sh: which light-pass screens flows a screens runner takes when every screen runs (all-screens, a
# release, or a change to the test data). Three runners share them then: home first on each, since each runner saves
# its test data after home, and every other flow on exactly one runner, in turn. One runner ran past its 70-minute limit
# on 0.1.6's release (#1947, Dec 28), and two would pass it again once the screens flows in open PRs land.
# scripts/ciShareTest.sh checks that the shares together hold every flow exactly once.
SCREENS_PARTS=(screens screens-2 screens-3)
# Spread (five or more changed screens, scripts/ciParts.sh): four runners, each also taking one phone's device pass.
[ "${SPREAD_SCREENS:-false}" = true ] && SCREENS_PARTS=(screens screens-2 screens-3 screens-4)
# screens_share PART NAME...: prints the names PART takes, one a line.
screens_share() {
  local part=$1; shift
  local k n=${#SCREENS_PARTS[@]} i=0 name
  for k in "${!SCREENS_PARTS[@]}"; do [ "${SCREENS_PARTS[$k]}" = "$part" ] && break; done
  [ "${SCREENS_PARTS[$k]}" = "$part" ] || return 0
  for name in "$@"; do [ "$name" = home ] && echo home; done
  for name in "$@"; do
    [ "$name" = home ] && continue
    [ $((i % n)) -eq "$k" ] && echo "$name"
    i=$((i + 1))
  done
}
