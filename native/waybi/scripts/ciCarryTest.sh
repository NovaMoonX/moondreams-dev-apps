#!/usr/bin/env bash
# Cases for scripts/ciCarry.sh, run by mobile-qa.yml's changes job: which changed files let a passed phone run carry,
# and that nothing the phones check reads from those paths (Dec 28).
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../../.." && pwd)"
fails=0
carries() { bash "$here/ciCarry.sh" paths "$@" || { echo "FAIL should carry: $*"; fails=$((fails + 1)); }; }
runs() { ! bash "$here/ciCarry.sh" paths "$@" || { echo "FAIL should run in full: $*"; fails=$((fails + 1)); }; }

carries docs/waybi/feedback-log.md
carries README.md CHANGELOG.md docs/conventions/copy.md
carries # nothing changed (a rerun of the same tree)
runs native/waybi/src/app/map.tsx
runs docs/waybi/faq.md native/waybi/app.config.js
runs native/waybi/README.md # Markdown below the root can sit next to code that reads it
runs scripts/checks/runInCi.py
runs .github/workflows/mobile-qa.yml
runs functions/src/connections/google/fixtures.ts
runs packages/native-ui/src/Sheet.tsx
runs package-lock.json
runs docsy/notes.md
runs native/waybi/scripts/ciCarry.sh

# Nothing the app, its functions, the shared packages or a workflow builds or runs may read from docs/ or root
# Markdown, or a change there could change what the phones check while the result carries.
hits="$(cd "$root" && git grep -n -E "(require|import|readFile|readFileSync|fs\.read|cat|cp|<) *\(? *['\"]?(\.\./)*docs/|(require|import)\(? *['\"](\.\./)+[A-Z][A-Za-z_-]*\.md" -- native packages functions .github 2> /dev/null)"
if [ -n "$hits" ]; then
  echo "FAIL these read from a path that lets phone results carry; take the path off ciCarry.sh or stop reading it:"
  printf '%s\n' "$hits" | sed 's/^/    /'
  fails=$((fails + 1))
fi

[ "$fails" -eq 0 ] && echo "ciCarry: all cases pass." || { echo "ciCarry: $fails failed."; exit 1; }
