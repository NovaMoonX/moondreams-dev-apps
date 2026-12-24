#!/usr/bin/env bash
# Runs every npm script the PR workflows run, in their order, and lists each that failed.
# Usage: npm run check:ci -- [--keep-going] [--browser]
#   skips the checks only a mobile app's package.json has (its own workflow runs them there) and names them;
#   stops at the first failure unless --keep-going; the browser checks (which CI runs only when the diff touches what they guard) need --browser.
set -uo pipefail
cd "$(dirname "$0")/.."
keep_going=false
workflows=()
for arg in "$@"; do
  [[ "$arg" == "--keep-going" ]] && keep_going=true
  [[ "$arg" == "--browser" ]] && workflows+=(.github/workflows/browser-checks.yml)
done
for file in .github/workflows/*.yml; do
  [[ "$file" == *browser-checks.yml ]] || workflows+=("$file")
done
mapfile -t scripts < <(grep -hoE 'npm run (-s )?[a-zA-Z0-9:_-]+' "${workflows[@]}" \
  | awk '{print $NF}' | awk '!seen[$0]++' | grep -vE '^(build|fb:.*|cf:.*|deploy.*|seed.*|emulators)$')
has_script() { node -e 'process.exit(require(process.argv[1]).scripts?.[process.argv[2]] ? 0 : 1)' "$PWD/$1" "$2"; }
is_mobile_only() {
  has_script package.json "$1" && return 1
  for app in native/*/package.json; do has_script "$app" "$1" && return 0; done
  return 1
}
logs="$(mktemp -d)"
failed=()
skipped=()
for script in "${scripts[@]}"; do
  if is_mobile_only "$script"; then
    skipped+=("$script")
    continue
  fi
  if npm run -s "$script" >"$logs/$script.log" 2>&1; then
    echo "ok    $script"
  else
    echo "FAIL  $script (log: $logs/$script.log)"
    tail -n 15 "$logs/$script.log"
    failed+=("$script")
    $keep_going || break
  fi
done
if ((${#skipped[@]})); then
  echo "Skipped ${#skipped[@]} checks that only a mobile app has, run them in native/<app>: ${skipped[*]}"
fi
if ((${#failed[@]})); then
  echo "Failed: ${failed[*]}. Fix it, then run: npm run check:ci -- --keep-going"
  exit 1
fi
echo "All $((${#scripts[@]} - ${#skipped[@]})) workflow checks passed."
