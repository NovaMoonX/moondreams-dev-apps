#!/usr/bin/env bash
# Optional: saves the Google Maps server key as the Functions secret GOOGLE_MAPS_SERVER_KEY from the owner's own machine; the key is read hidden, checked against Google first, and never written to disk, argv or output. Without it, "time to a place" marks read Not known. The functions read it at run time, so nothing needs redeploying.
#   npm run maps:google-secret
set -euo pipefail

PROJECT=moondreams-dev-apps
KEYS_PAGE="https://console.cloud.google.com/apis/library/routes.googleapis.com?project=$PROJECT"

need() {
  command -v "$1" >/dev/null 2>&1 || { echo "✗ $1 isn't installed. $2" >&2; exit 1; }
}

need curl "It ships with macOS and most Linux systems."
need firebase "Install it with: npm install -g firebase-tools"
source "$(dirname "$0")/../lib/firebaseLogin.sh"; require_firebase_login
source "$(dirname "$0")/../lib/functionsSecret.sh"; exit_if_secret_saved GOOGLE_MAPS_SERVER_KEY "$PROJECT"
[[ -t 0 ]] || { echo "✗ Run this in a terminal, so you can paste the key." >&2; exit 1; }

echo "1. Open $KEYS_PAGE and click \"Enable\" for the Routes API."
echo "2. Under APIs & Services, Credentials, click \"Create credentials\", \"API key\", and restrict it to the Routes API."
printf '3. Paste the key here (it stays hidden) and press Enter: '
read -rs key || true
echo
key=${key//[[:space:]]/}
[[ -n "$key" ]] || { echo "✗ No key was entered; nothing was saved." >&2; exit 1; }

# One route between two fixed public places, asking for nothing but its index, reads only and stores nothing. The key goes to curl's stdin as a header file, never argv.
body='{"origins":[{"waypoint":{"location":{"latLng":{"latitude":47.6205,"longitude":-122.3493}}}}],"destinations":[{"waypoint":{"location":{"latLng":{"latitude":47.6097,"longitude":-122.3331}}}}],"travelMode":"DRIVE","routingPreference":"TRAFFIC_UNAWARE"}'
status=$(printf 'X-Goog-Api-Key: %s\nX-Goog-FieldMask: originIndex\nContent-Type: application/json\n' "$key" \
  | curl -s -o /dev/null -w '%{http_code}' -H @- -d "$body" "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix") || true
[[ "$status" == "200" ]] && echo "✓ Google accepted the key"
if [[ "$status" == "000" ]]; then
  echo "✗ Couldn't reach Google: check your connection and run this again. Nothing was saved." >&2
  exit 1
fi
if [[ "$status" != "200" ]]; then
  echo "✗ Google answered $status: the key is wrong, was pasted incompletely, or the Routes API isn't enabled for it. Nothing was saved." >&2
  exit 1
fi

printf %s "$key" | firebase functions:secrets:set GOOGLE_MAPS_SERVER_KEY --project "$PROJECT" --data-file=-
echo "✓ GOOGLE_MAPS_SERVER_KEY saved in Firebase (running this again adds a new version)"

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
grant_read GOOGLE_MAPS_SERVER_KEY

echo "Drive times for \"time to a place\" start showing on the next lookup."
