#!/usr/bin/env bash
# Stop hook: once a feature branch is pushed and clean at a new HEAD, works out
# what this push needs (from the files it changed and the PR's size) and asks
# for exactly that, so a docs push doesn't trigger a full review pass.
# The steps it names are in .claude/skills/pr-wrap-up/SKILL.md and
# .claude/skills/orchestrate/SKILL.md ("Sizing the review", "The PR status comment").

input=$(cat)

stop_hook_active=$(echo "$input" | jq -r '.stop_hook_active // "false"' 2>/dev/null)
if [[ "$stop_hook_active" == "true" ]]; then
  exit 0
fi

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0
[[ -n "$(git remote 2>/dev/null)" ]] || exit 0

default_branch=$(git symbolic-ref refs/remotes/origin/HEAD 2>/dev/null | sed 's@^refs/remotes/origin/@@')
if [[ -z "$default_branch" ]]; then
  for candidate in main master; do
    git rev-parse -q --verify "origin/$candidate" >/dev/null 2>&1 && default_branch=$candidate && break
  done
fi
[[ -n "$default_branch" ]] || exit 0
current_branch=$(git branch --show-current 2>/dev/null)
if [[ -z "$current_branch" || "$current_branch" == "$default_branch" ]]; then
  exit 0
fi

# A half-finished branch (unpushed, dirty) isn't ready for a pass yet.
git rev-parse -q --verify "origin/$current_branch" >/dev/null 2>&1 || exit 0
if ! git diff --quiet || ! git diff --cached --quiet; then
  exit 0
fi
unpushed=$(git rev-list "origin/$current_branch..HEAD" --count 2>/dev/null) || unpushed=0
[[ "$unpushed" -gt 0 ]] && exit 0

head_sha=$(git rev-parse HEAD 2>/dev/null)
git_dir=$(git rev-parse --git-dir 2>/dev/null)
marker_file="$git_dir/.pr-gate-last-sha"
last_sha=$(cat "$marker_file" 2>/dev/null || true)
[[ "$head_sha" == "$last_sha" ]] && exit 0

# A stale default branch makes a fresh branch look like a huge PR; a branch with
# no commits of its own has no PR to wrap up.
timeout 15 git fetch -q origin "$default_branch" >/dev/null 2>&1 || true
own_commits=$(git rev-list "origin/$default_branch..HEAD" --count 2>/dev/null) || own_commits=0
[[ "$own_commits" -gt 0 ]] || exit 0

base=$(git merge-base "origin/$default_branch" HEAD 2>/dev/null || echo "")
[[ -n "$base" ]] || exit 0
# A stacked PR (`branch.<head>.prBase`) is measured from the branch under it.
stack_base=$(git config "branch.$current_branch.prBase" 2>/dev/null || true)
if [[ -n "$stack_base" && "$stack_base" != "$default_branch" ]]; then
  timeout 15 git fetch -q origin "$stack_base" >/dev/null 2>&1 || true
  base=$(git merge-base "origin/$stack_base" HEAD 2>/dev/null || echo "$base")
fi
echo "$head_sha" > "$marker_file"

# The delta since the last pass, or the whole PR on the first one.
since="$base"
if [[ -n "$last_sha" ]] && git merge-base --is-ancestor "$last_sha" HEAD 2>/dev/null; then
  since="$last_sha"
fi
# Only the PR's own files count: a merge of the default branch brings in
# changes that are not this PR's to review.
pr_files=$(git diff --name-only "$base" HEAD)
delta_files=$(comm -12 <(git diff --name-only "$since" HEAD | sort) <(echo "$pr_files" | sort))
# A file the base merge touched counts only when the PR's own change to it
# differs from before the merge (a conflict resolved one way or the other).
if [[ "$since" != "$base" ]]; then
  last_base=$(git merge-base "$base" "$last_sha" 2>/dev/null || echo "")
  if [[ -n "$last_base" && "$last_base" != "$base" ]]; then
    own_change() { git diff -U0 "$1" "$2" -- "$3" | grep -E '^[+-]' | grep -vE '^(\+\+\+|---) '; }
    delta_files=$(echo "$delta_files" | while read -r f; do
      [[ -n "$f" ]] || continue
      [[ "$(own_change "$last_base" "$last_sha" "$f")" == "$(own_change "$base" HEAD "$f")" ]] || echo "$f"
    done)
  fi
fi
# Markdown and lockfiles never raise the size: docs moved between files count
# twice (deleted and added) without being any riskier to review.
pr_lines=$(git diff --shortstat "$base" HEAD -- . ':(exclude)*.md' ':(exclude)package-lock.json' ':(exclude)functions/package-lock.json' | awk '{print $4 + $6}')
pr_lines=${pr_lines:-0}

has() { echo "$1" | grep -qE "$2"; }
code_re='\.(ts|tsx|js|mjs|cjs|css|json|sh|py|html|kt|kts|swift|m|mm|h|gradle|plist|xml)$'
ui_re='^(src/.*\.(tsx|css)|src/apps/[^/]+/constants\.ts|src/.*copy.*\.ts|index\.html)$'
risky_re='^(firestore\.rules|storage\.rules|database\.rules\.json|firestore\.indexes\.json|functions/|cloudflare-worker\.js|src/(components|ui|hooks)/|src/index\.css)'
rules_re='^(firestore\.rules|storage\.rules|database\.rules\.json|firestore\.indexes\.json)'

# Which lane the PR is in: mobile (native/**, packages/native-ui/** and the mobile workflows), web (everything else),
# or both. A mobile-only PR carries no site version label and is shown on devices, not in a browser.
# The same test as pr-version-label.yml and the merge deploy, on both names of a moved file, so the two never disagree.
mobile_re='^(native/|packages/native-ui/|\.github/workflows/mobile-[^/]*\.yml$)'
lane_files=$(git diff --name-only --no-renames "$base" HEAD)
mobile_ui_re='^(native/[^/]+/src/.*\.tsx|packages/native-ui/.*\.tsx)$'
has_mobile=false; has_web=false
has "$lane_files" "$mobile_re" && has_mobile=true
[[ -n "$(echo "$lane_files" | grep -vE "$mobile_re" | grep -v '^$' || true)" ]] && has_web=true
lane="web"
$has_mobile && lane="mobile"
$has_mobile && $has_web && lane="web and mobile"

pr_code_files=$(echo "$pr_files" | grep -v '\.md$' || true)
size="S"
if [[ "$pr_lines" -gt 1500 ]] || has "$pr_code_files" "$risky_re"; then
  size="L"
elif [[ "$pr_lines" -gt 300 ]] || has "$pr_code_files" "$ui_re"; then
  size="M"
fi

# Freshness against the PR's base, from git with no model; bounded because it
# fetches over the network. A stacked PR records its base with
# `git config branch.<head>.prBase <base>`.
pr_base=$(git config "branch.$current_branch.prBase" 2>/dev/null || echo "$default_branch")
sync_script="$(git rev-parse --show-toplevel)/scripts/prSync.sh"
sync_line=""
if [[ -f "$sync_script" ]]; then
  sync_line=$(timeout 8 bash "$sync_script" "$current_branch:$pr_base" 2>/dev/null | head -1)
fi

# A push whose code lines are all comments counts like a docs-only push.
code_delta=$(echo "$delta_files" | grep -E "$code_re" || true)
if [[ -n "$code_delta" ]]; then
  changed_code=$(git diff -U0 "$since" HEAD -- $code_delta | grep -E '^[+-]' | grep -vE '^(\+\+\+|---) ' \
    | sed -E 's/^[+-][[:space:]]*//' | grep -vE '^$|^(//|/\*|\*|#)' || true)
  [[ -z "$changed_code" ]] && delta_files=$(echo "$delta_files" | grep -vE "$code_re" || true)
fi

if [[ "$lane" == "mobile" ]]; then
  steps=("Make sure an open pull request exists for '$current_branch'; if none, open it as a DRAFT with a 'Resolves #N' line per issue it delivers. It only changes a mobile app, so it carries no patch/minor label (native/README.md).")
else
  steps=("Make sure an open pull request exists for '$current_branch'; if none, open it as a DRAFT with its patch/minor label and a 'Resolves #N' line per issue it delivers.")
fi
if has "$delta_files" "$code_re" || has "$delta_files" "$rules_re" || has "$delta_files" '^functions/'; then
  steps+=("Run the validator agent over the PR.")
  if has "$delta_files" "$mobile_ui_re"; then
    steps+=("This push changed a mobile screen: take Android screenshots in light and dark with scripts/native/qa-run.sh (before and after), run the Maestro flows it touches, and say which platforms were checked; iOS is the owner's Mac (pr-wrap-up §1b).")
  fi
  if has "$delta_files" '^(native/|packages/native-ui/)'; then
    steps+=("In each touched app under native/: npm run typecheck and npm run react:check; if the PR is labelled ota, show that its native surface is unchanged (pr-wrap-up §1b).")
  fi
  if has "$delta_files" "$ui_re"; then
    steps+=("Re-take and re-publish the screenshots of every screen this push changed (pr-wrap-up §1), then run check-screenshots.sh on the saved body.")
    tap_opened=$(git diff -U0 "$since" HEAD -- $code_delta | grep -E '^\+[^+]' \
      | grep -oE '<(HelpTip|Popover|DetailSheet|DropdownMenu)\b|\b(help|infoLabel|badgeLabel)=' | sort -u | tr '\n' ' ' || true)
    [[ -n "$tap_opened" ]] && steps+=("This push adds something that opens on a tap ($tap_opened): open each one and shoot what it shows, on a phone and, where it differs, on a computer (pr-wrap-up §1 'What an info icon … opens gets its own shot').")
    root=$(git rev-parse --show-toplevel)
    scale_seeds=$(echo "$delta_files" | sed -nE 's#^src/apps/([^/]+)/.*#\1#p' | sort -u \
      | while read -r app; do grep -q "\"seed:$app-scale\"" "$root/package.json" && echo "npm run seed:$app-scale"; done | tr '\n' ',' | sed 's/,$//; s/,/, /g' || true)
    [[ -n "$scale_seeds" ]] && steps+=("Look at every list, row of pills and sheet this push changed on the app's scale fixture ($scale_seeds; seed:reset after), at 390 and 320, and put a shot of the longest one in the PR body; brief every reviewer with it (design-ux 'Design for 5 and for 50').")
  fi
  if has "$delta_files" "$rules_re"; then
    steps+=("Re-run the rules rows of the Regression check against the emulator, against the base rules too (pr-wrap-up §2).")
  else
    steps+=("Re-run any Regression check row whose area this push touched (pr-wrap-up §2).")
  fi
  steps+=("Review at size $size ($pr_lines changed lines of code in the PR) per orchestrate 'Sizing the review', covering only what changed since the last review if one ran.")
else
  steps+=("This push changed no code (docs, config or comments only): no screenshots or review agents; check the PR body still matches.")
fi
case "$sync_line" in
  *CONFLICTS*) steps+=("The branch conflicts with '$pr_base' ($sync_line): merge '$pr_base' in and resolve it by orchestrate 'Keeping your PRs current' (never rebase or force-push, never ask the owner to resolve it), validate, push, and say what you chose in the status comment.") ;;
  *behind*) steps+=("The branch is behind '$pr_base': run 'npm run prs:sync -- $current_branch:$pr_base' (merges and pushes on origin), then 'git pull --ff-only' so your local branch has the merge, and validate.") ;;
esac
stub_hits=$(git grep -l 'SCREENSHOT-STUB' HEAD -- src functions 2>/dev/null | sed 's/^HEAD://' | tr '\n' ' ')
[[ -n "$stub_hits" ]] && steps=("A screenshot stub is committed ($stub_hits): revert it in a new commit and push before anything else; stubs stay in the working tree only (pr-wrap-up 'A stub for screenshots never reaches a commit')." "${steps[@]}")
steps+=("Rewrite the PR's status comment (orchestrate 'The PR status comment') with what must and should be done, next moves and where the PR sits among the planned issues. Lane: $lane$([[ "$lane" != web ]] && echo "; say which of Android and iOS were built, run and shot, and what waits for the owner's Mac").")

{
  echo "Branch '$current_branch' is pushed and clean at ${head_sha:0:7}. Before ending this turn, without asking:"
  for i in "${!steps[@]}"; do
    echo "$((i + 1)). ${steps[$i]}"
  done
} >&2
exit 2
