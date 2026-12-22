#!/usr/bin/env bash
# Saves the Geoapify key as the Functions secret GEOAPIFY_API_KEY from the owner's own machine (skipped when it is already saved), then lets the functions read it. The key is read hidden, checked against Geoapify first, and never written to disk, argv or output. The functions read it at run time, so nothing needs redeploying.
#   npm run waybi:geoapify-secret
set -euo pipefail

PROJECT=moondreams-dev-apps
NAME=GEOAPIFY_API_KEY

need() {
  command -v "$1" >/dev/null 2>&1 || { echo "✗ $1 isn't installed. $2" >&2; exit 1; }
}

need curl "It ships with macOS and most Linux systems."
need firebase "Install it with: npm install -g firebase-tools"
source "$(dirname "$0")/../lib/firebaseLogin.sh"; require_firebase_login

if firebase functions:secrets:get "$NAME" --project "$PROJECT" >/dev/null 2>&1; then
  echo "✓ $NAME is already saved in Firebase, so only read access is checked."
else
  [[ -t 0 ]] || { echo "✗ Run this in a terminal, so you can paste the key." >&2; exit 1; }
  echo "1. Open https://myprojects.geoapify.com, open your project, then the API keys tab."
  printf '2. Copy the key, paste it here (it stays hidden) and press Enter: '
  read -rs key || true
  echo
  key=${key//[[:space:]]/}
  [[ -n "$key" ]] || { echo "✗ No key was entered; nothing was saved." >&2; exit 1; }
  # One search for a well-known place reads only. The key goes to curl through a config on stdin, never argv.
  status=$(printf 'url = "https://api.geoapify.com/v1/geocode/autocomplete?text=Paris&limit=1&apiKey=%s"\n' "$key" \
    | curl -s -o /dev/null -w '%{http_code}' -K -) || true
  if [[ "$status" == "000" ]]; then
    echo "✗ Couldn't reach Geoapify: check your connection and run this again. Nothing was saved." >&2
    exit 1
  fi
  if [[ "$status" != "200" ]]; then
    echo "✗ Geoapify answered $status: the key is wrong or was pasted incompletely. Nothing was saved." >&2
    exit 1
  fi
  echo "✓ Geoapify accepted the key"
  printf %s "$key" | firebase functions:secrets:set "$NAME" --project "$PROJECT" --data-file=-
  echo "✓ $NAME saved in Firebase"
fi

# Functions read this secret at run time without binding it, so the runtime account needs read access to it.
if command -v gcloud >/dev/null 2>&1; then
  number=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
  gcloud secrets add-iam-policy-binding "$NAME" --project="$PROJECT" \
    --member="serviceAccount:${number}-compute@developer.gserviceaccount.com" \
    --role="roles/secretmanager.secretAccessor" >/dev/null
  echo "✓ The functions can read $NAME"
else
  echo "• gcloud isn't installed, so give the functions read access in the browser (one time):"
  echo "  1. Open https://console.cloud.google.com/security/secret-manager/secret/$NAME/permissions?project=$PROJECT"
  echo "  2. Grant access → New principal: the account ending in -compute@developer.gserviceaccount.com"
  echo "  3. Role: Secret Manager Secret Accessor → Save"
fi
echo "Place search in Waybi works as soon as this finishes."
