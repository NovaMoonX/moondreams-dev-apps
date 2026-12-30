#!/bin/bash
# usage: publish-screenshots.sh <pr-number> <folder-with-pngs>
# Commits the PNGs to the `pr-screenshots` branch under pr-<n>/ (creating the branch the first time),
# pushes it, and prints raw <img> tags pinned to that commit so they never go stale. Keep each tag
# on its own line and file names short: the PR-edit tool backticked image URLs whose file name ran
# past about 50 characters, so the image showed as text.
# The PR's own branch is never touched, so its diff stays free of images.
set -euo pipefail
PR="$1"; SRC="$2"
SLUG=NovaMoonX/moondreams-dev-apps
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"
shopt -s nullglob
files=("$SRC"/*.png)
[ ${#files[@]} -gt 0 ] || { echo "no PNGs in $SRC" >&2; exit 1; }
long=()
for file in "${files[@]}"; do
  name="$(basename "$file")"
  [ ${#name} -le 40 ] || long+=("$name")
done
[ ${#long[@]} -eq 0 ] || { printf 'rename to 40 characters or fewer: %s\n' "${long[@]}" >&2; exit 1; }

# A throwaway bare repo that reads only the branch's file list, never the pictures already on it.
REPO="$(mktemp -d)"
trap 'rm -rf "$REPO"' EXIT
git init -q --bare "$REPO"
git -C "$REPO" remote add origin "$(git remote get-url origin)"
export GIT_INDEX_FILE="$REPO/screenshots-index"
export GIT_AUTHOR_NAME="$(git log -1 --format=%an)" GIT_AUTHOR_EMAIL="$(git log -1 --format=%ae)"
export GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME" GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"

SHA=""
for attempt in 1 2 3; do
  rm -f "$GIT_INDEX_FILE"
  parent=()
  if git ls-remote --exit-code --heads origin pr-screenshots >/dev/null; then
    git -C "$REPO" fetch -q --depth 1 --filter=blob:none origin pr-screenshots
    parent=(-p "$(git -C "$REPO" rev-parse FETCH_HEAD)")
    git -C "$REPO" read-tree FETCH_HEAD
  fi
  for file in "${files[@]}"; do
    blob="$(git -C "$REPO" hash-object -w "$(realpath "$file")")"
    git -C "$REPO" update-index --add --cacheinfo "100644,$blob,pr-$PR/$(basename "$file")"
  done
  tree="$(git -C "$REPO" write-tree --missing-ok)"
  commit="$(git -C "$REPO" commit-tree "$tree" "${parent[@]}" -m "Screenshots for PR #$PR")"
  if git -C "$REPO" push -q origin "$commit:refs/heads/pr-screenshots"; then
    SHA="$commit"
    break
  fi
done
[ -n "$SHA" ] || { echo "the push to pr-screenshots failed three times" >&2; exit 1; }

for file in "${files[@]}"; do
  name="$(basename "$file")"
  echo "<img alt=\"${name%.png}\" src=\"https://raw.githubusercontent.com/$SLUG/$SHA/pr-$PR/$name\" width=\"300\">"
done
