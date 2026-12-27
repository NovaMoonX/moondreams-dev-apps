#!/usr/bin/env bash
# Publishes the on-device text models: downloads them from Hugging Face, splits and hashes them, uploads the parts to
# Cloudflare R2 and rewrites src/lib/onDeviceText/manifest.json. Safe to re-run; what is done is skipped.
#   npm run models:publish                        both versions, picking up where the last run stopped
#   npm run models:publish -- light               one version
#   npm run models:publish -- --from 5            redoes step 5 on
# A newer copy of a model: set its "revision" in the manifest back to "main" and run it again.
#   npm run models:publish -- --restart           forgets every download and upload and starts over
set -euo pipefail
cd "$(dirname "$0")/../.."
source scripts/lib/setupState.sh

BUCKET=moondreams-models
MANIFEST=src/lib/onDeviceText/manifest.json
HELPER=scripts/onDeviceText/files.mjs
HF=https://huggingface.co
WORK="${XDG_CACHE_HOME:-$HOME/.cache}/moondreams/on-device-text"
SETUP_STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/moondreams/on-device-text"
CURRENT="starting"
CURRENT_STEP=1

usage() { sed -n '4,8p' "$0" | sed 's/^# *//'; }
START=1
restart=""
versions=()
while (( $# > 0 )); do
  case "$1" in
    --restart) restart=1 ;;
    --from)
      START="${2:-}"
      [[ "$START" =~ ^[1-7]$ ]] || { echo "✗ --from takes a step number from 1 to 7." >&2; usage >&2; exit 1; }
      shift
      ;;
    -h|--help) usage; exit 0 ;;
    light|standard) versions+=("$1") ;;
    *) echo "✗ Unknown option $1." >&2; usage >&2; exit 1 ;;
  esac
  shift
done
(( ${#versions[@]} )) || versions=(light standard)

trap 'status=$?; (( status == 0 )) || { echo "✗ Stopped at step $CURRENT_STEP: $CURRENT." >&2; echo "  Fix that and run npm run models:publish again; finished work is skipped (add -- --from $CURRENT_STEP to redo this step)." >&2; }' EXIT

step() { CURRENT_STEP=$1; CURRENT=$2; echo; echo "$1. $2"; }
from() { [[ "$START" != 1 ]] && (( START <= $1 )); }
node_helper() { node "$HELPER" "$@"; }

step 1 "the tools and the Cloudflare sign-in"
for tool in node curl npx; do
  command -v "$tool" >/dev/null 2>&1 || { echo "✗ $tool isn't installed." >&2; exit 1; }
done
if ! npx wrangler whoami 2>&1 | grep -qi "logged in"; then
  echo "   Signing in to Cloudflare (a browser opens)."
  npx wrangler login
  npx wrangler whoami
fi
echo "   ✓ Signed in"

[[ -n "$restart" ]] && rm -rf "$WORK" "$SETUP_STATE_DIR"
mkdir -p "$WORK" "$SETUP_STATE_DIR"

step 2 "the R2 bucket $BUCKET"
if npx wrangler r2 bucket info "$BUCKET" >/dev/null 2>&1; then
  echo "   ✓ Already there"
else
  npx wrangler r2 bucket create "$BUCKET"
fi

for id in "${versions[@]}"; do
  dir="$WORK/$id"
  mkdir -p "$dir"
  repo=$(node_helper field "$MANIFEST" "$id" repo)
  dtype=$(node_helper field "$MANIFEST" "$id" dtype)
  wanted=$(node_helper field "$MANIFEST" "$id" revision)

  step 3 "downloading $id from $repo"
  # The revision is fixed on the first run, so a re-run never mixes two of them. A changed repository starts again.
  if from 3 || [[ "$(cat "$dir/repo" 2>/dev/null || true)" != "$repo $wanted $dtype" ]]; then
    curl -fsS "$HF/api/models/$repo/revision/$wanted" -o "$dir/revision.json"
    sha=$(node_helper sha "$dir/revision.json")
    [[ "$sha" == "$(cat "$dir/sha" 2>/dev/null || true)" ]] || rm -rf "$dir/source" "$dir/parts"
    echo "$sha" >"$dir/sha"
    echo "$repo $wanted $dtype" >"$dir/repo"
  fi
  sha=$(cat "$dir/sha")
  curl -fsS "$HF/api/models/$repo/tree/$sha?recursive=true" -o "$dir/tree.json"
  node_helper list "$dir/tree.json" "$dtype" >"$dir/files.tsv"
  while IFS=$'\t' read -r path _ <&3; do
    target="$dir/source/$path"
    if [[ -f "$target" ]] && node_helper verify "$dir/tree.json" "$path" "$target"; then
      echo "   ✓ $path"
      continue
    fi
    mkdir -p "$(dirname "$target")"
    echo "   $path"
    # Resumes a partial download; a whole but wrong file is fetched again from the start.
    curl -fL --progress-bar -C - "$HF/$repo/resolve/$sha/$path" -o "$target" || { rm -f "$target"; curl -fL --progress-bar "$HF/$repo/resolve/$sha/$path" -o "$target"; }
    node_helper verify "$dir/tree.json" "$path" "$target" || { rm -f "$target"; echo "✗ $path did not match Hugging Face's size or hash." >&2; exit 1; }
  done 3<"$dir/files.tsv"

  step 4 "splitting and hashing $id"
  if ! from 4 && [[ -f "$dir/parts/parts.json" && "$(cat "$dir/parts/sha" 2>/dev/null || true)" == "$sha" ]]; then
    echo "   ✓ Already split"
  else
    rm -rf "$dir/parts"
    mkdir -p "$dir/parts"
    node_helper split "$dir/files.tsv" "$dir/source" "$dir/parts" "/models/v1/$id/$sha/"
    echo "$sha" >"$dir/parts/sha"
  fi

  step 5 "uploading $id"
  from 5 && rm -f "$SETUP_STATE_DIR/uploaded-$id"
  node_helper keys "$dir/parts/parts.json" >"$dir/keys.tsv"
  while IFS=$'\t' read -r key file <&3; do
    if [[ -n "$(missing_from "uploaded-$id" "$key")" ]]; then
      echo "   $key"
      npx wrangler r2 object put "$BUCKET/$key" --file "$file" --content-type application/octet-stream --remote </dev/null
      record "uploaded-$id" "$key"
    else
      echo "   ✓ $key"
    fi
  done 3<"$dir/keys.tsv"

  step 6 "writing $id into the manifest"
  node_helper write "$MANIFEST" "$id" "$sha" "$dir/parts/parts.json"
  # The next run reads the fixed revision back from the manifest.
  echo "$repo $sha $dtype" >"$dir/repo"
  echo "   ✓ $MANIFEST"
done

step 7 "the Worker's binding to the bucket"
if grep -q '^\[\[r2_buckets\]\]' wrangler.toml; then
  echo "   ✓ Already on"
else
  node -e '
    const fs = require("fs");
    const text = fs.readFileSync("wrangler.toml", "utf8");
    const next = text.replace(/^# (\[\[r2_buckets\]\]|binding = "MODELS"|bucket_name = .*)$/gm, "$1");
    if (next === text) { console.error("✗ wrangler.toml has no commented binding to turn on."); process.exit(1); }
    fs.writeFileSync("wrangler.toml", next);
  '
  echo "   ✓ Turned on in wrangler.toml"
fi

echo
echo "✓ Published. Commit src/lib/onDeviceText/manifest.json and wrangler.toml in a PR; the merge deploys both."
echo "  After the deploy, this should answer 200 with a Content-Length:"
echo "  curl -sI https://apps.moondreams.dev$(node -p "require('./$MANIFEST').versions.find((v) => v.isAvailable).files[0].url")"
