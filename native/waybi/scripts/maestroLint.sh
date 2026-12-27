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
echo "Maestro selectors: no unescaped pattern characters, no bare yes or no."
