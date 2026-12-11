#!/usr/bin/env bash
# Downloads USDA FoodData Central's Foundation Foods and SR Legacy files and rebuilds the server's food table.
# A newer Foundation release: pass its date as on https://fdc.nal.usda.gov/download-datasets (e.g. 2027-04-30).
set -euo pipefail
FOUNDATION_DATE="${1:-2026-10-29}"
BASE="https://fdc.nal.usda.gov/fdc-datasets"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
echo "Downloading Foundation Foods ($FOUNDATION_DATE) and SR Legacy…"
curl -fsSL -o "$WORK/foundation.zip" "$BASE/FoodData_Central_foundation_food_json_${FOUNDATION_DATE}.zip"
curl -fsSL -o "$WORK/legacy.zip" "$BASE/FoodData_Central_sr_legacy_food_json_2018-04.zip"
unzip -q -o "$WORK/foundation.zip" -d "$WORK/foundation"
unzip -q -o "$WORK/legacy.zip" -d "$WORK/legacy"
TSX_TSCONFIG_PATH=./tsconfig.app.json npx tsx scripts/foodData/buildFoodData.ts \
  "$(ls "$WORK"/foundation/*.json | head -1)" "$(ls "$WORK"/legacy/*.json | head -1)" "${FOUNDATION_DATE:0:7}"
