#!/bin/bash
# The rule in ciReuseGreen.sh, on made-up comparisons (no GitHub reads): which incoming files let a green result stand.
# "maybe" means the files allow it and the script would go on to check the last run. Run by the phone checks' first steps.
set -u
dir=$(mktemp -d); trap 'rm -rf "$dir"' EXIT
here="$(dirname "$0")"; fail=0
case_() { # name, expected (false|maybe), files JSON
  printf '{"status":"ahead","files":%s}' "$3" > "$dir/c.json"
  got=$(BEFORE=a AFTER=b REPO=x/y COMPARE_JSON="$dir/c.json" GITHUB_OUTPUT="$dir/out" bash "$here/ciReuseGreen.sh" >/dev/null; grep -o 'reused=[a-z]*' "$dir/out" | cut -d= -f2)
  : > "$dir/out"
  if [ "$got" = "$2" ]; then echo "ok   $1"; else echo "FAIL $1: got $got, want $2"; fail=1; fi
}
case_ 'website and docs only' maybe '[{"filename":"src/apps/pinch/x.tsx"},{"filename":"docs/a.md"}]'
case_ 'a Waybi app file' false '[{"filename":"native/waybi/src/a.tsx"}]'
case_ 'the shared components' false '[{"filename":"packages/native-ui/src/a.tsx"}]'
case_ 'the workflow itself' false '[{"filename":".github/workflows/mobile-qa.yml"}]'
case_ 'a file moved out of the app' false '[{"filename":"docs/a.tsx","previous_filename":"native/waybi/src/a.tsx","status":"renamed"}]'
case_ 'a file moved into the app' false '[{"filename":"native/waybi/src/a.tsx","previous_filename":"docs/a.tsx","status":"renamed"}]'
printf '{"status":"diverged","files":[]}' > "$dir/c.json"
got=$(BEFORE=a AFTER=b REPO=x/y COMPARE_JSON="$dir/c.json" GITHUB_OUTPUT="$dir/out" bash "$here/ciReuseGreen.sh" >/dev/null; grep -o 'reused=[a-z]*' "$dir/out" | cut -d= -f2)
[ "$got" = false ] && echo "ok   a force-push" || { echo "FAIL a force-push: got $got"; fail=1; }
exit "$fail"
