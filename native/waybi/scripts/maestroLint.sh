#!/usr/bin/env bash
# Maestro reads every text selector as a pattern. A bare ? ( ) [ + or * in one changes what it matches: "Sign out?"
# also matched the Sign out row, so a "not visible" check on the question could never pass (#1652). Escape them (\?).
# A deliberate .*, . or [A-Z0-9]{3}-style class stays allowed; quoting the text doesn't change how Maestro reads it. Escape in single quotes or unquoted text: in double quotes YAML refuses \?. Run: bash scripts/maestroLint.sh (mobile-qa.yml runs it before the build).
set -uo pipefail
cd "$(dirname "$0")/.."
bad=$(grep -rnP '^\s*-?\s*(tapOn|assertVisible|assertNotVisible|visible|notVisible|element|text|id):\s+(?![{#])[^#]*?((?<![\\.\])])[?+*]|(?<!\\)[()])' .maestro --include='*.yaml' || true)
if [ -n "$bad" ]; then
  echo "$bad"
  echo "::error::A Maestro text selector has an unescaped ? ( ) + or *. Maestro reads it as a pattern: escape it with a backslash (unquoted or in single quotes, never double quotes)."
  exit 1
fi
# YAML reads a bare Yes, No, On, Off, True or False as true or false, so "tapOn: Yes" looked for the text "true" (#1652).
bool=$(grep -rnP '^\s*-?\s*(tapOn|assertVisible|assertNotVisible|visible|notVisible|element|text|id):\s+(?i:yes|no|on|off|true|false|y|n)\s*(#.*)?$' .maestro --include='*.yaml' || true)
if [ -n "$bool" ]; then
  echo "$bool"
  echo "::error::A Maestro text selector is a bare Yes, No, On, Off, True or False, which YAML reads as true or false. Quote it: tapOn: \"Yes\"."
  exit 1
fi
# Every flow is valid YAML: an unquoted value with " : " in it (a ${...} expression with ? :) parses as a mapping, and
# Maestro stops before the flow's first step with "Parsing Failed" (the third group's first full run, Dec 28).
if python3 -c 'import yaml' 2>/dev/null; then
  if ! python3 - <<'PY'
import glob, sys, yaml
bad = 0
for path in sorted(glob.glob('.maestro/**/*.yaml', recursive=True)):
    try:
        list(yaml.safe_load_all(open(path)))
    except yaml.YAMLError as error:
        bad += 1
        print(f'{path}: {error}'.replace('\n', ' '))
sys.exit(1 if bad else 0)
PY
  then
    echo "::error::A Maestro flow isn't valid YAML, so Maestro can't open it. Quote a value that holds \" : \", such as a \${...} expression with ? and :."
    exit 1
  fi
else
  echo "::warning::PyYAML isn't installed here, so the flows weren't parsed as YAML."
fi
# After a sign-in, a flow can land on any of these. sign-in.yaml waits for them, so the rules step before it must too: it
# left out the location ask, so location-ask's second try, signed in as someone who had agreed on the first, could
# never pass (#2041's run, Dec 30).
landings='Your account|Start a circle or join one|Your circles|Map|Waybi keeps an eye out'
rules_wait=$(grep -m1 -P '^\s*visible: A few rules first\|' .maestro/ci/subflows/agree-to-rules.yaml || true)
if ! grep -qF "visible: $landings" .maestro/ci/sign-in.yaml; then
  echo "::error::sign-in.yaml's list of where a sign-in can land changed. Update it here and in subflows/agree-to-rules.yaml too."
  exit 1
fi
while IFS= read -r landing; do
  case "$rules_wait|" in
    *"|$landing|"*) ;;
    *) echo "::error::subflows/agree-to-rules.yaml doesn't wait for \"$landing\", where someone who already agreed can land."; exit 1 ;;
  esac
done <<< "${landings//|/$'\n'}"
# account.yaml only scrolls down, so it has to take Your account's sections in the screen's own order.
line_of() { grep -nm1 -F -- "$2" "$1" | cut -d: -f1; }
flow=.maestro/screens/account.yaml screen=src/app/account.tsx
flow_at=0 screen_at=0
while IFS='|' read -r in_flow in_screen; do
  f=$(line_of "$flow" "$in_flow") s=$(line_of "$screen" "$in_screen")
  if [ -z "$f" ] || [ -z "$s" ] || [ "$f" -le "$flow_at" ] || [ "$s" -le "$screen_at" ]; then
    echo "::error::account.yaml doesn't take \"$in_flow\" where Your account shows it ($in_screen). It only scrolls down, so put its sections in the screen's order, here too."
    exit 1
  fi
  flow_at=$f screen_at=$s
done <<'SECTIONS'
id: quiet-alerts-switch|<StoppedAlertsRows
id: place-ideas-switch|<PlaceIdeasRow
text: Kilometers and meters|['metric', 'Kilometers and meters']
id: sign-out|testID='sign-out'
SECTIONS
echo "Maestro selectors: no unescaped pattern characters, no bare yes or no; every flow parses; the rules step waits for every place a sign-in lands; Your account is taken in order."
