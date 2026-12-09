#!/usr/bin/env bash
# Optional: saves the FlightAware AeroAPI key as the Functions secret AEROAPI_KEY from the owner's own machine; the key is read hidden, checked against FlightAware first (a free call), and never written to disk, argv or output. Without it, Waypoint's flight lookup says it can't look flights up and nothing is fetched. The functions read it at run time, so nothing needs redeploying.
#   npm run waypoint:aeroapi-secret
set -euo pipefail

PROJECT=moondreams-dev-apps
PORTAL="https://www.flightaware.com/aeroapi/portal"

need() {
  command -v "$1" >/dev/null 2>&1 || { echo "✗ $1 isn't installed. $2" >&2; exit 1; }
}

need curl "It ships with macOS and most Linux systems."
need firebase "Install it with: npm install -g firebase-tools"
source "$(dirname "$0")/../lib/firebaseLogin.sh"; require_firebase_login
source "$(dirname "$0")/../lib/functionsSecret.sh"; exit_if_secret_saved AEROAPI_KEY "$PROJECT"
[[ -t 0 ]] || { echo "✗ Run this in a terminal, so you can paste the key." >&2; exit 1; }

echo "1. Open $PORTAL and sign in or create a FlightAware account."
echo "2. Choose the Personal tier (the first \$5 of usage each month is free; the app stops itself at \$4.50)."
echo "3. Under \"AeroAPI Keys\", click \"Create API key\" and copy it."
printf '4. Paste the key here (it stays hidden) and press Enter: '
read -rs key || true
echo
key=${key//[[:space:]]/}
[[ -n "$key" ]] || { echo "✗ No key was entered; nothing was saved." >&2; exit 1; }

# Account usage is free and stores nothing. The key goes to curl's stdin as a header file, never argv.
status=$(printf 'x-apikey: %s\n' "$key" \
  | curl -s -o /dev/null -w '%{http_code}' -H @- "https://aeroapi.flightaware.com/aeroapi/account/usage") || true
[[ "$status" == "200" ]] && echo "✓ FlightAware accepted the key"
if [[ "$status" == "000" ]]; then
  echo "✗ Couldn't reach FlightAware: check your connection and run this again. Nothing was saved." >&2
  exit 1
fi
if [[ "$status" != "200" ]]; then
  echo "✗ FlightAware answered $status: the key is wrong or was pasted incompletely. Nothing was saved." >&2
  exit 1
fi

printf %s "$key" | firebase functions:secrets:set AEROAPI_KEY --project "$PROJECT" --data-file=-
echo "✓ AEROAPI_KEY saved in Firebase (running this again adds a new version)"

# Functions read this secret at run time without binding it, so the runtime account needs read access to it.
grant_read() {
  local name="$1"
  if command -v gcloud >/dev/null 2>&1; then
    local number
    number=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
    gcloud secrets add-iam-policy-binding "$name" --project="$PROJECT" \
      --member="serviceAccount:${number}-compute@developer.gserviceaccount.com" \
      --role="roles/secretmanager.secretAccessor" >/dev/null
    echo "✓ The functions can read $name"
  else
    echo "• gcloud isn't installed, so give the functions read access in the browser (one time):"
    echo "  1. Open https://console.cloud.google.com/security/secret-manager/secret/$name/permissions?project=$PROJECT"
    echo "  2. Grant access → New principal: the account ending in -compute@developer.gserviceaccount.com"
    echo "  3. Role: Secret Manager Secret Accessor → Save"
  fi
}
grant_read AEROAPI_KEY

echo "Flight lookup and status refresh start working on the next request."
