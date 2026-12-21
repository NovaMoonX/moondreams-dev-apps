#!/usr/bin/env bash
# Sets up Apple Wallet for Waypoint's trip card: walks the developer.apple.com clicks no command can do, makes the key and request on this machine, checks the certificate fits it, and saves everything as the Functions secret WAYPOINT_APPLE_PASS_SIGNING.
# Needs the Apple Developer Program ($99 a year). The Apple clicks follow Apple's "Create Wallet identifiers and certificates" help page:
# https://developer.apple.com/help/account/capabilities/create-wallet-identifiers-and-certificates
# It skips what is already done: a saved secret ends the run, and the console steps you confirmed are remembered. Safe to re-run.
#   npm run waypoint:wallet-setup                 picks up where the last run stopped
#   npm run waypoint:wallet-setup -- --from 2     redoes step 2 onwards
#   npm run waypoint:wallet-setup -- --restart    starts over from step 1
set -euo pipefail
cd "$(dirname "$0")/../.."
source scripts/lib/copyFields.sh
source scripts/lib/setupState.sh

PROJECT=moondreams-dev-apps
SECRET=WAYPOINT_APPLE_PASS_SIGNING
DEFAULT_PASS_TYPE=pass.dev.moondreams.waypoint
WWDR_URL=https://www.apple.com/certificateauthority/AppleWWDRCAG4.cer
IDENTIFIERS_PAGE=https://developer.apple.com/account/resources/identifiers/list
CERTIFICATES_PAGE=https://developer.apple.com/account/resources/certificates/list
LAST_STEP=4
# Holds only the last confirmed step, never a value.
SETUP_STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/moondreams/waypoint-wallet"
CURRENT="starting"
CURRENT_STEP=1
WORK=""
CSR_COPY=""

usage() { sed -n '5,7p' "$0" | sed 's/^# *//'; }
from=""
case "${1:-}" in
  "") ;;
  --restart) from=1 ;;
  --from)
    from="${2:-}"
    [[ "$from" =~ ^[1-9]$ ]] && (( from <= LAST_STEP )) || { echo "✗ --from takes a step number from 1 to $LAST_STEP." >&2; usage >&2; exit 1; }
    ;;
  -h|--help) usage; exit 0 ;;
  *) echo "✗ Unknown option $1." >&2; usage >&2; exit 1 ;;
esac

need() { command -v "$1" >/dev/null 2>&1 || { echo "✗ $1 isn't installed. $2" >&2; exit 1; }; }
need openssl "It ships with macOS and most Linux systems."
need curl "It ships with macOS and most Linux systems."
need node "Install it from https://nodejs.org"
need firebase "Install it with: npm install -g firebase-tools"

pause() { printf '%s' "$1"; read -r _ || true; }
confirmed_step() {
  local step
  step=$(cat "$SETUP_STATE_DIR/step" 2>/dev/null || true)
  [[ "$step" =~ ^[0-9]+$ ]] && echo "$step" || echo 0
}
remember_step() {
  (( $1 > $(confirmed_step) )) || return 0
  mkdir -p "$SETUP_STATE_DIR"
  echo "$1" >"$SETUP_STATE_DIR/step"
}
# The key never leaves this temp folder, and the folder goes with the script however it ends.
cleanup() { [[ -z "$WORK" ]] || rm -rf "$WORK"; [[ -z "$CSR_COPY" ]] || rm -f "$CSR_COPY"; }
trap 'status=$?; cleanup; (( status == 0 )) || { echo "✗ Stopped at step $CURRENT_STEP: $CURRENT. Nothing was saved to Firebase." >&2; echo "  Fix that and run npm run waypoint:wallet-setup again (add -- --from $CURRENT_STEP to redo this step, or -- --restart to start over)." >&2; }' EXIT

source scripts/lib/firebaseLogin.sh; require_firebase_login
source scripts/lib/functionsSecret.sh; exit_if_secret_saved "$SECRET" "$PROJECT"
[[ -t 0 ]] || { echo "✗ Run this in a terminal: it asks questions along the way." >&2; exit 1; }

[[ "${1:-}" == "--restart" ]] && rm -rf "$SETUP_STATE_DIR"
START=${from:-$(( $(confirmed_step) + 1 ))}
[[ -n "$from" ]] && (( from < $(confirmed_step) + 1 )) && { mkdir -p "$SETUP_STATE_DIR"; echo $(( from - 1 )) >"$SETUP_STATE_DIR/step"; }
echo "Apple Wallet needs the Apple Developer Program (\$99 a year); the pass is signed with a certificate from your account."
echo "Picking up at step $START of $LAST_STEP. To start over: npm run waypoint:wallet-setup -- --restart"
echo

if (( START <= 1 )); then
  CURRENT_STEP=1; CURRENT="the Apple Developer Program"
  echo "1. The Apple Developer Program"
  if ask_yes "   Is your Apple Developer Program membership already active?"; then
    remember_step 1
  else
    echo "   Open https://developer.apple.com/programs/enroll/ and enrol (\$99 a year). Apple can take a day or two to approve."
    echo "   Run this again once the membership is active. Nothing was changed."
    exit 0
  fi
  echo
fi

if (( START <= 2 )); then
  CURRENT_STEP=2; CURRENT="the Pass Type ID"
  echo "2. The Pass Type ID (the name Apple knows Waypoint's passes by)"
  if ask_yes "   Have you already registered a Pass Type ID for Waypoint?"; then
    :
  else
    echo
    echo "   a. Open $IDENTIFIERS_PAGE and sign in (Identifiers is picked in the sidebar)."
    echo "   b. Click the add button (+) at the top left."
    echo "   c. Select \"Pass Type IDs\" and click Continue."
    echo "   d. Enter the description and identifier, click Continue, then Register:"
    copy_each "Description" "Waypoint trip card" "Identifier" "$DEFAULT_PASS_TYPE"
  fi
  remember_step 2
  echo
fi

CURRENT_STEP=3; CURRENT="the certificate"
echo "3. The certificate that signs the pass"
printf '   Pass Type ID you registered [%s]: ' "$DEFAULT_PASS_TYPE"
read -r PASS_TYPE || true
PASS_TYPE=${PASS_TYPE:-$DEFAULT_PASS_TYPE}
echo "   Your Team ID is 10 letters and digits: open https://developer.apple.com/account and look under \"Membership details\"."
printf '   Team ID: '
read -r TEAM_ID || true
TEAM_ID=${TEAM_ID//[[:space:]]/}
[[ "$TEAM_ID" =~ ^[A-Z0-9]{10}$ ]] || { echo "✗ A Team ID is 10 capital letters and digits; nothing was saved." >&2; exit 1; }

WORK=$(mktemp -d)
chmod 700 "$WORK"
# Cards already on phones prove each update with a token derived from this key, so a renewal keeps the key.
KEPT_KEY=""
if firebase functions:secrets:get "$SECRET" --project "$PROJECT" >/dev/null 2>&1 \
  && ask_yes "   Keep the signing key you saved before? (Yes keeps cards already on phones updating.)"; then
  firebase functions:secrets:access "$SECRET" --project "$PROJECT" 2>/dev/null | WORK="$WORK" node -e '
let raw = ""; process.stdin.on("data", (c) => (raw += c)).on("end", () => {
  const key = JSON.parse(raw).privateKeyPem;
  if (typeof key !== "string" || !key.includes("PRIVATE KEY")) process.exit(1);
  require("fs").writeFileSync(`${process.env.WORK}/key.pem`, key.trim() + "\n", { mode: 0o600 });
});' || { echo "✗ Couldn't read the saved key from $SECRET; nothing was saved. Run again and answer No to make a new key." >&2; exit 1; }
  openssl req -new -key "$WORK/key.pem" -out "$WORK/request.csr" -subj "/CN=Waypoint pass/O=Moondreams" >/dev/null 2>&1
  KEPT_KEY=1
else
  openssl req -new -newkey rsa:2048 -nodes -keyout "$WORK/key.pem" -out "$WORK/request.csr" -subj "/CN=Waypoint pass/O=Moondreams" >/dev/null 2>&1
fi
CSR_COPY="${HOME}/Downloads/waypoint-pass-request.certSigningRequest"
[[ -d "${HOME}/Downloads" ]] || CSR_COPY="$PWD/waypoint-pass-request.certSigningRequest"
cp "$WORK/request.csr" "$CSR_COPY"
if [[ -n "$KEPT_KEY" ]]; then
  echo "✓ Made a request file from your saved signing key (the key stays in a folder this script deletes):"
else
  echo "✓ Made a signing key (it stays on this machine, in a folder this script deletes) and a request file:"
fi
echo "     $CSR_COPY"
echo
echo "   a. Open $CERTIFICATES_PAGE and click the add button (+) at the top left."
echo "   b. Under Services, select \"Pass Type ID Certificate\" and click Continue."
echo "   c. Pick your Pass Type ID (\"$PASS_TYPE\") and click Continue."
echo "   d. Click \"Choose File\", pick the request file above, and click Continue."
echo "   e. Click \"Download\" to get the .cer file."
echo
printf '   Drag the downloaded .cer file here and press Enter: '
read -r CER || true
CER=${CER//\'/}; CER=${CER//\"/}; CER=${CER%% }; CER=${CER//\\ / }
[[ -f "$CER" ]] || { echo "✗ I can't find a file at \"$CER\"; nothing was saved." >&2; exit 1; }
openssl x509 -inform DER -in "$CER" -out "$WORK/cert.pem" 2>/dev/null || openssl x509 -inform PEM -in "$CER" -out "$WORK/cert.pem" 2>/dev/null \
  || { echo "✗ That file isn't a certificate Apple issued; nothing was saved." >&2; exit 1; }
echo "✓ Read the certificate"
echo

CURRENT_STEP=4; CURRENT="checking and saving the keys"
echo "4. Checking and saving"
curl -fsSL "$WWDR_URL" -o "$WORK/wwdr.cer" || { echo "✗ Couldn't download Apple's intermediate certificate from $WWDR_URL; check your connection. Nothing was saved." >&2; exit 1; }
openssl x509 -inform DER -in "$WORK/wwdr.cer" -out "$WORK/wwdr.pem" 2>/dev/null || { echo "✗ What came from $WWDR_URL isn't a certificate; nothing was saved." >&2; exit 1; }
openssl x509 -noout -subject -in "$WORK/wwdr.pem" | grep -q "Worldwide Developer Relations" || { echo "✗ That isn't Apple's Worldwide Developer Relations certificate; nothing was saved." >&2; exit 1; }
echo "✓ Downloaded Apple's intermediate certificate"

cert_mod=$(openssl x509 -noout -modulus -in "$WORK/cert.pem" | openssl md5)
key_mod=$(openssl rsa -noout -modulus -in "$WORK/key.pem" 2>/dev/null | openssl md5)
[[ "$cert_mod" == "$key_mod" ]] || { echo "✗ That certificate wasn't made from this run's request file. Run again and upload the request file this run makes. Nothing was saved." >&2; exit 1; }
echo "✓ The certificate matches the signing key"

# The values go to firebase through stdin only; nothing is printed.
PASS_TYPE="$PASS_TYPE" TEAM_ID="$TEAM_ID" WORK="$WORK" node -e '
const fs = require("fs");
const read = (name) => fs.readFileSync(`${process.env.WORK}/${name}`, "utf8").trim();
process.stdout.write(JSON.stringify({
  passTypeIdentifier: process.env.PASS_TYPE,
  teamIdentifier: process.env.TEAM_ID,
  certificatePem: read("cert.pem"),
  privateKeyPem: read("key.pem"),
  wwdrPem: read("wwdr.pem"),
}));
' | firebase functions:secrets:set "$SECRET" --project "$PROJECT" --data-file=-
echo "✓ $SECRET saved in Firebase (running this again adds a new version)"

# Functions read this secret at run time without binding it, so the runtime account needs read access to it.
if command -v gcloud >/dev/null 2>&1; then
  number=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
  gcloud secrets add-iam-policy-binding "$SECRET" --project="$PROJECT" \
    --member="serviceAccount:${number}-compute@developer.gserviceaccount.com" \
    --role="roles/secretmanager.secretAccessor" >/dev/null
  echo "✓ The functions can read $SECRET"
else
  echo "• gcloud isn't installed, so give the functions read access in the browser (one time):"
  echo "  1. Open https://console.cloud.google.com/security/secret-manager/secret/$SECRET/permissions?project=$PROJECT"
  echo "  2. Grant access → New principal: the account ending in -compute@developer.gserviceaccount.com"
  echo "  3. Role: Secret Manager Secret Accessor → Save"
fi

remember_step 4
echo
echo "Add to Wallet now works for Apple on the next request; nothing needs redeploying. The certificate lasts a year: run this again then (-- --from 3) and keep the saved key, so cards already on phones keep updating."
echo "For Android, run: npm run waypoint:google-wallet-setup"
