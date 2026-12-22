#!/usr/bin/env bash
# Maestro reads every text selector as a pattern. A bare ? ( ) [ + or * in one changes what it matches: "Sign out?"
# also matched the Sign out row, so a "not visible" check on the question could never pass (#1652). Escape them (\?).
# A deliberate .* or . stays allowed. Run: bash scripts/maestroLint.sh (mobile-qa.yml runs it before the build).
set -uo pipefail
bad=$(grep -rnP '^\s*-?\s*(tapOn|assertVisible|assertNotVisible|visible|notVisible|element|text):\s+(?!["{#])[^#]*?(?<![\\.])[?()+*\[]' .maestro --include='*.yaml' || true)
if [ -n "$bad" ]; then
  echo "$bad"
  echo "::error::A Maestro text selector has an unescaped ? ( ) [ + or *. Maestro reads it as a pattern: escape it with a backslash."
  exit 1
fi
echo "Maestro selectors: no unescaped pattern characters."
