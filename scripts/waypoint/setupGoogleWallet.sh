#!/usr/bin/env bash
# Sets up Google Wallet for Waypoint's trip card: turns on the API, lets the functions' account sign save links, walks the Google Pay & Wallet Console clicks no command can do, and saves the issuer as the Functions secret WAYPOINT_GOOGLE_WALLET.
# It skips what is already done: a saved secret ends the run, and the steps you confirmed are remembered. Safe to re-run.
#   npm run waypoint:google-wallet-setup                 picks up where the last run stopped
#   npm run waypoint:google-wallet-setup -- --from 2     redoes step 2 onwards
#   npm run waypoint:google-wallet-setup -- --restart    starts over from step 1
set -euo pipefail
cd "$(dirname "$0")/../.."
source scripts/lib/setupState.sh

PROJECT=moondreams-dev-apps
SECRET=WAYPOINT_GOOGLE_WALLET
API_PAGE="https://console.cloud.google.com/apis/library/walletobjects.googleapis.com?project=$PROJECT"
SETTINGS_PAGE="https://console.cloud.google.com/iam-admin/settings?project=$PROJECT"
SERVICE_ACCOUNTS_PAGE="https://console.cloud.google.com/iam-admin/serviceaccounts?project=$PROJECT"
WALLET_CONSOLE=https://pay.google.com/business/console
PUBLISHING_PAGE=https://developers.google.com/wallet/generic/test-and-go-live/request-publishing-access
LAST_STEP=6
# Holds only the last confirmed step and the account email, never a secret.
SETUP_STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/moondreams/waypoint-google-wallet"
CURRENT="starting"
CURRENT_STEP=1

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
need node "Install it from https://nodejs.org"
need firebase "Install it with: npm install -g firebase-tools"
HAS_GCLOUD=""
command -v gcloud >/dev/null 2>&1 && HAS_GCLOUD=1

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
# Functions read this secret at run time without binding it, so the runtime account needs read access to it.
grant_secret_read() {
  if [[ -n "$HAS_GCLOUD" ]]; then
    gcloud secrets add-iam-policy-binding "$SECRET" --project="$PROJECT" \
      --member="serviceAccount:$1" \
      --role="roles/secretmanager.secretAccessor" >/dev/null
    echo "✓ The functions can read $SECRET"
  else
    echo "• gcloud isn't installed, so give the functions read access in the browser (one time, skip it if done):"
    echo "  1. Open https://console.cloud.google.com/security/secret-manager/secret/$SECRET/permissions?project=$PROJECT"
    echo "  2. Grant access → New principal: $1"
    echo "  3. Role: Secret Manager Secret Accessor → Save"
  fi
}
trap 'status=$?; (( status == 0 )) || { echo "✗ Stopped at step $CURRENT_STEP: $CURRENT." >&2; echo "  Fix that and run npm run waypoint:google-wallet-setup again (add -- --from $CURRENT_STEP to redo this step, or -- --restart to start over)." >&2; }' EXIT

source scripts/lib/firebaseLogin.sh; require_firebase_login
# A run stopped between saving the secret and granting access would otherwise never grant it.
SAVED_ACCOUNT=$(cat "$SETUP_STATE_DIR/account" 2>/dev/null || true)
if [[ -n "$SAVED_ACCOUNT" ]] && firebase functions:secrets:get "$SECRET" --project "$PROJECT" >/dev/null 2>&1; then
  grant_secret_read "$SAVED_ACCOUNT"
fi
source scripts/lib/functionsSecret.sh; exit_if_secret_saved "$SECRET" "$PROJECT"
[[ -t 0 ]] || { echo "✗ Run this in a terminal: it asks questions along the way." >&2; exit 1; }

[[ "${1:-}" == "--restart" ]] && rm -rf "$SETUP_STATE_DIR"
START=${from:-$(( $(confirmed_step) + 1 ))}
[[ -n "$from" ]] && (( from < $(confirmed_step) + 1 )) && { mkdir -p "$SETUP_STATE_DIR"; echo $(( from - 1 )) >"$SETUP_STATE_DIR/step"; }
echo "Google Wallet is free; the card is saved through a link signed by the account the functions run as."
echo "Picking up at step $START of $LAST_STEP. To start over: npm run waypoint:google-wallet-setup -- --restart"
echo

if (( START <= 1 )); then
  CURRENT_STEP=1; CURRENT="turning on the Google Wallet API"
  echo "1. The Google Wallet API"
  if [[ -n "$HAS_GCLOUD" ]]; then
    gcloud services enable walletobjects.googleapis.com --project "$PROJECT"
    echo "✓ The Google Wallet API is on"
  else
    echo "   gcloud isn't installed, so turn it on in the browser: open $API_PAGE and click Enable."
    ask_yes "   Done?" || { echo "✗ Enable the API, then run this again." >&2; exit 1; }
  fi
  remember_step 1
  echo
fi

if (( START <= 2 )); then
  CURRENT_STEP=2; CURRENT="finding the functions' account"
  echo "2. The account the functions run as"
  if [[ -n "$HAS_GCLOUD" ]]; then
    NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
  else
    echo "   Open $SETTINGS_PAGE and find the \"Project number\"."
    printf '   Project number: '
    read -r NUMBER || true
    NUMBER=${NUMBER//[[:space:]]/}
  fi
  [[ "$NUMBER" =~ ^[0-9]+$ ]] || { echo "✗ A project number is digits only." >&2; exit 1; }
  ACCOUNT="${NUMBER}-compute@developer.gserviceaccount.com"
  ask_yes "   The functions run as $ACCOUNT. Is that right?" || { echo "✗ Nothing was saved. If your functions run as another account, tell the developer." >&2; exit 1; }
  mkdir -p "$SETUP_STATE_DIR"
  echo "$ACCOUNT" >"$SETUP_STATE_DIR/account"
  remember_step 2
  echo
fi

ACCOUNT=$(cat "$SETUP_STATE_DIR/account" 2>/dev/null || true)
[[ "$ACCOUNT" =~ ^[0-9]+-compute@developer\.gserviceaccount\.com$ ]] || { echo "✗ I don't have the account yet. Run again with -- --from 2." >&2; exit 1; }

if (( START <= 3 )); then
  CURRENT_STEP=3; CURRENT="letting the account sign for itself"
  echo "3. Letting that account sign save links"
  if [[ -n "$HAS_GCLOUD" ]]; then
    gcloud iam service-accounts add-iam-policy-binding "$ACCOUNT" \
      --member="serviceAccount:$ACCOUNT" \
      --role=roles/iam.serviceAccountTokenCreator \
      --project "$PROJECT" >/dev/null
    echo "✓ $ACCOUNT can sign for itself"
  else
    echo "   a. Open $SERVICE_ACCOUNTS_PAGE and click $ACCOUNT."
    echo "   b. Open the Permissions tab and click \"Grant access\"."
    echo "   c. In \"New principals\" paste: $ACCOUNT"
    echo "   d. Pick the role \"Service Account Token Creator\" and click Save."
    ask_yes "   Done?" || { echo "✗ Grant it, then run this again." >&2; exit 1; }
  fi
  remember_step 3
  echo
fi

if (( START <= 5 )); then
  CURRENT_STEP=4; CURRENT="the issuer in the Google Pay & Wallet Console"
  echo "4. The issuer in the Google Pay & Wallet Console"
  echo "   a. Open $WALLET_CONSOLE and sign in. If it asks you to create a business profile, do (any business name works), and pick Google Wallet API."
  echo "   b. On the Google Wallet API page, open Users and click \"Invite a user\"."
  echo "   c. Paste this email: $ACCOUNT"
  echo "   d. Set the access level to \"Developer\" and click Invite."
  echo "   e. Copy the Issuer ID, the long number at the top of the Google Wallet API page."
  printf '   Issuer ID: '
  read -r ISSUER || true
  ISSUER=${ISSUER//[[:space:]]/}
  [[ "$ISSUER" =~ ^[0-9]{5,30}$ ]] || { echo "✗ An Issuer ID is only digits (like 3388000000022012345); nothing was saved." >&2; exit 1; }
  echo

  CURRENT_STEP=5; CURRENT="saving the issuer"
  echo "5. Saving"
  # The value goes to firebase through stdin only; nothing is printed.
  ISSUER="$ISSUER" ACCOUNT="$ACCOUNT" node -e '
  process.stdout.write(JSON.stringify({
    issuerId: process.env.ISSUER,
    serviceAccountEmail: process.env.ACCOUNT,
  }));
  ' | firebase functions:secrets:set "$SECRET" --project "$PROJECT" --data-file=-
  echo "✓ $SECRET saved in Firebase (running this again adds a new version)"

  grant_secret_read "$ACCOUNT"
  remember_step 5
  echo
fi

CURRENT_STEP=6; CURRENT="what comes next"
echo "6. What's next"
echo "   Add to Google Wallet now works on Android for the test users on your issuer account (add them under Test users in the Google Wallet API page); their cards are marked \"[TEST ONLY]\". Nothing needs redeploying."
echo "   When it's ready for everyone, click \"Request publishing access\" in the same console: $PUBLISHING_PAGE"
remember_step 6
