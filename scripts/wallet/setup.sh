#!/usr/bin/env bash
# Sets up the Google Wallet card's server side: the issuer account, the Wallet API, a service account allowed to write passes, and the GOOGLE_WALLET_CONFIG Functions secret.
# The service account's key lives in a temp file for the length of the run and is deleted on exit; it is never printed. Safe to re-run.
#   npm run wallet:setup                 picks up where the last run stopped
#   npm run wallet:setup -- --from 4     starts at step 4 (and redoes everything from there on)
#   npm run wallet:setup -- --restart    starts over from step 1
set -euo pipefail
cd "$(dirname "$0")/../.."

PROJECT=moondreams-dev-apps
CONSOLE="https://pay.google.com/business/console/"
API_NAME=walletobjects.googleapis.com
API_PAGE="https://console.cloud.google.com/apis/library/$API_NAME?project=$PROJECT"
ACCOUNT_ID=google-wallet
ACCOUNT_EMAIL="$ACCOUNT_ID@$PROJECT.iam.gserviceaccount.com"
SECRET=GOOGLE_WALLET_CONFIG
LAST_STEP=6
# Only the last step confirmed and the issuer id (an id, not a secret) are kept between runs.
STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/moondreams/wallet-setup"
CURRENT="starting"
CURRENT_STEP=1
KEY_FILE=""
CONFIG_FILE=""

usage() { sed -n '4,6p' "$0" | sed 's/^# *//'; }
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

cleanup() {
  local status=$?
  [[ -z "$KEY_FILE" ]] || rm -f "$KEY_FILE"
  [[ -z "$CONFIG_FILE" ]] || rm -f "$CONFIG_FILE"
  (( status == 0 )) || {
    echo "✗ Stopped at step $CURRENT_STEP: $CURRENT." >&2
    echo "  Fix that and run npm run wallet:setup again to pick up from step $CURRENT_STEP (or add -- --restart to start over)." >&2
  }
}
trap cleanup EXIT

need() { command -v "$1" >/dev/null 2>&1 || { echo "✗ $1 isn't installed. $2" >&2; exit 1; }; }
pause() { printf '%s' "$1"; read -r _ || true; }
have_gcloud() { command -v gcloud >/dev/null 2>&1 && [[ -n "$(gcloud config get-value account 2>/dev/null)" ]]; }
secret_saved() { firebase functions:secrets:get "$SECRET" --project "$PROJECT" >/dev/null 2>&1; }

confirmed_step() {
  local step
  step=$(cat "$STATE_DIR/step" 2>/dev/null || true)
  [[ "$step" =~ ^[0-9]+$ ]] && echo "$step" || echo 0
}
remember_step() {
  (( $1 > $(confirmed_step) )) || return 0
  mkdir -p "$STATE_DIR"
  echo "$1" >"$STATE_DIR/step"
}
# A step before the starting point is skipped.
start_step() {
  CURRENT_STEP=$1
  CURRENT=$2
  echo
  (( $1 >= START )) && return 0
  echo "$1. ✓ $2: done on an earlier run, so it is skipped."
  return 1
}

need node "Install Node 20 or later."
need firebase "Install it with: npm install -g firebase-tools"
source scripts/lib/firebaseLogin.sh; require_firebase_login
[[ -t 0 ]] || { echo "✗ Run this in a terminal, so you can answer its questions." >&2; exit 1; }

[[ "${1:-}" == "--restart" ]] && rm -rf "$STATE_DIR"
START=${from:-$(( $(confirmed_step) + 1 ))}
if [[ -z "$from" ]] && (( START == 1 )) && secret_saved; then
  echo "$SECRET is already saved in Firebase, so Wallet was set up before. To redo it: npm run wallet:setup -- --restart"
  exit 0
fi
(( START > 1 )) && echo "Picking up at step $START. To start over: npm run wallet:setup -- --restart   To go to a step: npm run wallet:setup -- --from <step>"

if start_step 1 "the Google Wallet issuer account"; then
  echo "1. Open $CONSOLE and sign in with the Google account that owns Runway."
  echo "   Sign up as an issuer (any business name works; it is not shown on the card), then copy the Issuer ID from the top of the Wallet API page."
  issuer=""
  while [[ ! "$issuer" =~ ^[0-9]+$ ]]; do
    printf '   Paste the Issuer ID (digits only) and press Enter: '
    read -r issuer || true
    issuer=${issuer//[[:space:]]/}
  done
  mkdir -p "$STATE_DIR"
  echo "$issuer" >"$STATE_DIR/issuer"
  remember_step 1
fi

if start_step 2 "the Google Wallet API"; then
  if have_gcloud; then
    gcloud services enable "$API_NAME" --project "$PROJECT"
    echo "✓ $API_NAME is enabled on $PROJECT"
  else
    echo "2. gcloud isn't installed or signed in. Open $API_PAGE and click Enable."
    pause "   Press Enter once it says API enabled. "
  fi
  remember_step 2
fi

if start_step 3 "the service account"; then
  if have_gcloud; then
    if gcloud iam service-accounts describe "$ACCOUNT_EMAIL" --project "$PROJECT" >/dev/null 2>&1; then
      echo "✓ $ACCOUNT_EMAIL already exists"
    else
      gcloud iam service-accounts create "$ACCOUNT_ID" --display-name "Google Wallet cards" --project "$PROJECT"
      echo "✓ Created $ACCOUNT_EMAIL"
    fi
  else
    echo "3. Open https://console.cloud.google.com/iam-admin/serviceaccounts/create?project=$PROJECT"
    echo "   Name it \"$ACCOUNT_ID\" (so its email is $ACCOUNT_EMAIL), skip the optional steps and click Done."
    pause "   Press Enter once it is created. "
  fi
  remember_step 3
fi

if start_step 4 "letting the service account write passes"; then
  echo "4. Open $CONSOLE, then Users (left menu) > Invite a user."
  echo "   Email:  $ACCOUNT_EMAIL"
  echo "   Access: Developer"
  pause "   Press Enter once it is invited. "
  remember_step 4
fi

if start_step 5 "the key, the access check and the secret"; then
  issuer=$(cat "$STATE_DIR/issuer" 2>/dev/null || true)
  [[ "$issuer" =~ ^[0-9]+$ ]] || { echo "✗ The Issuer ID is missing: run npm run wallet:setup -- --from 1." >&2; exit 1; }
  KEY_FILE=$(mktemp)
  chmod 600 "$KEY_FILE"
  if have_gcloud; then
    rm -f "$KEY_FILE"
    gcloud iam service-accounts keys create "$KEY_FILE" --iam-account "$ACCOUNT_EMAIL" --project "$PROJECT" >/dev/null
    echo "✓ Created a key for $ACCOUNT_EMAIL (kept in a temp file until this run ends)"
  else
    echo "5. Open https://console.cloud.google.com/iam-admin/serviceaccounts/details/$ACCOUNT_EMAIL/keys?project=$PROJECT"
    echo "   Add key > Create new key > JSON, and note where the file downloads."
    printf '   Drag that file into this terminal (or type its path) and press Enter: '
    read -r path || true
    path=${path//\'/}
    path=${path/#\~/$HOME}
    [[ -f "$path" ]] || { echo "✗ No file at that path." >&2; exit 1; }
    cp "$path" "$KEY_FILE"
    echo "   You can delete the downloaded file now: this run keeps only its own copy and removes it at the end."
  fi
  # The config is built and sent to Google and Firebase from the key file: nothing here prints it.
  CONFIG_FILE=$(mktemp)
  chmod 600 "$CONFIG_FILE"
  ISSUER_ID="$issuer" KEY_PATH="$KEY_FILE" CONFIG_PATH="$CONFIG_FILE" node --input-type=module -e '
    import { readFileSync, writeFileSync } from "node:fs";
    import { JWT } from "google-auth-library";
    const key = JSON.parse(readFileSync(process.env.KEY_PATH, "utf8"));
    const config = { issuerId: process.env.ISSUER_ID, clientEmail: key.client_email, privateKey: key.private_key };
    const client = new JWT({ email: config.clientEmail, key: config.privateKey, scopes: ["https://www.googleapis.com/auth/wallet_object.issuer"] });
    const url = `https://walletobjects.googleapis.com/walletobjects/v1/genericClass?issuerId=${config.issuerId}`;
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      try {
        await client.request({ url });
        writeFileSync(process.env.CONFIG_PATH, JSON.stringify(config));
        console.log("✓ Google accepted the key: the service account can write passes for issuer " + config.issuerId);
        process.exit(0);
      } catch (error) {
        const status = error?.response?.status ?? error?.status ?? "no answer";
        const message = error?.response?.data?.error?.message ?? "";
        if (attempt === 6) {
          console.error(`✗ Google answered ${status}${message ? ": " + message : ""}.`);
          console.error("  403 usually means step 4 (the Developer invite) or step 2 (the API) is not done yet, or the Issuer ID is wrong.");
          process.exit(1);
        }
        // A new key or invite takes a few seconds to be known everywhere.
        await new Promise((resolve) => setTimeout(resolve, 5000));
      }
    }
  '
  [[ -s "$CONFIG_FILE" ]] || { echo "✗ Nothing was saved." >&2; exit 1; }
  output=$(firebase functions:secrets:set "$SECRET" --project "$PROJECT" --data-file="$CONFIG_FILE" 2>&1) || {
    echo "✗ Firebase couldn't save $SECRET. It said:" >&2
    sed 's/^/     /' <<<"$output" >&2
    exit 1
  }
  echo "✓ $SECRET saved in Firebase"
  remember_step 5
fi

if start_step 6 "who can add the card"; then
  echo "6. Until Google approves publishing access, only test accounts can save a card."
  echo "   Add each Google account that should try it (yours and anyone else's) at $CONSOLE > Google Wallet API > Test accounts."
  echo "   Accounts that are Admins or Developers on the issuer are already allowed; the Wallet app on Android needs the same account."
  pause "   Press Enter once the accounts are added. "
  remember_step 6
fi

echo
echo "Done. The Wallet functions bind $SECRET when they ship; nothing else to do."
