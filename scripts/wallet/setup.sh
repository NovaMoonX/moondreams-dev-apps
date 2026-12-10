#!/usr/bin/env bash
# Sets up the Google Wallet card from nothing: the issuer account, the business profile, the Wallet API, a service account allowed to write passes,
# the GOOGLE_WALLET_CONFIG Functions secret, Runway's card class, the publishing-access request and who can add the card meanwhile.
# The service account's key lives in a temp file for the length of the run and is deleted on exit; it is never printed. Safe to re-run.
#   npm run wallet:setup                 picks up where the last run stopped
#   npm run wallet:setup -- --from 4     starts at step 4 (and redoes everything from there on)
#   npm run wallet:setup -- --restart    starts over from step 1
set -euo pipefail
cd "$(dirname "$0")/../.."

PROJECT=moondreams-dev-apps
SITE="https://apps.moondreams.dev"
CONSOLE="https://pay.google.com/business/console/"
API_NAME=walletobjects.googleapis.com
API_PAGE="https://console.cloud.google.com/apis/library/$API_NAME?project=$PROJECT"
ACCOUNT_ID=google-wallet
ACCOUNT_EMAIL="$ACCOUNT_ID@$PROJECT.iam.gserviceaccount.com"
SECRET=GOOGLE_WALLET_CONFIG
LAST_STEP=8
# Only the last step confirmed, the issuer id (an id, not a secret) and this file's numbering are kept between runs.
STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/moondreams/wallet-setup"
STATE_VERSION=2
CURRENT="starting"
CURRENT_STEP=1
KEY_FILE=""
CONFIG_FILE=""

usage() { sed -n '5,7p' "$0" | sed 's/^# *//'; }
from=""
case "${1:-}" in
  "") ;;
  --restart) from=1 ;;
  --from)
    from="${2:-}"
    [[ "$from" =~ ^[1-9]$ ]] && (( from <= LAST_STEP )) || { echo "✗ --from takes a step number from 1 to $LAST_STEP, and got \"${2:-nothing}\"." >&2; usage >&2; exit 1; }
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

# Asks a yes/no question until it gets one, saying why anything else was refused.
ask_yes() {
  local answer
  while true; do
    printf '%s [y/n] ' "$1"
    read -r answer || answer=""
    case "$(tr '[:upper:]' '[:lower:]' <<<"${answer//[[:space:]]/}")" in
      y|yes) return 0 ;;
      n|no) return 1 ;;
      "") echo "   Nothing typed: answer y for yes or n for no." ;;
      *) echo "   \"$answer\" isn't a yes or a no: type y or n." ;;
    esac
  done
}

# Reads the Issuer ID: digits only, found in whatever was pasted ("Issuer ID: 3388…" works), with a reason for every refusal.
read_issuer() {
  local raw digits runs
  while true; do
    printf '   Paste the Issuer ID and press Enter: ' >&2
    read -r raw || raw=""
    if [[ -z "${raw//[[:space:]]/}" ]]; then
      echo "   Nothing was pasted. The Issuer ID is the long number at the top right of the Google Wallet API page." >&2
      continue
    fi
    runs=$(grep -oE '[0-9]{10,}' <<<"$raw" || true)
    if [[ -z "$runs" && "$raw" =~ ^[[:space:]]*[0-9]+[[:space:]]*$ ]]; then
      echo "   That is only $(tr -cd 0-9 <<<"$raw" | wc -c | tr -d " ") digits. The Issuer ID is about 19, like 3388000000012345678: copy the whole number." >&2
      continue
    fi
    if [[ -z "$runs" ]]; then
      echo "   \"$raw\" has no long number in it. The Issuer ID is digits only, like 3388000000012345678." >&2
      continue
    fi
    if (( $(wc -l <<<"$runs") > 1 )); then
      echo "   That has more than one long number in it. Paste only the Issuer ID." >&2
      continue
    fi
    digits=$runs
    [[ "$digits" == "${raw//[[:space:]]/}" ]] || echo "   Took $digits from what you pasted." >&2
    if (( ${#digits} != 19 )) && ! ask_yes "   Issuer IDs are usually 19 digits and that one has ${#digits}. Use it anyway?" >&2; then
      continue
    fi
    echo "$digits"
    return 0
  done
}

# Reads a path to a downloaded key file, asking again (with the reason) until the file is there and is JSON.
read_key_path() {
  local path
  while true; do
    printf '   Drag that file into this terminal (or type its path) and press Enter: ' >&2
    read -r path || path=""
    path=${path//\'/}
    path=${path//\"/}
    path="${path#"${path%%[![:space:]]*}"}"
    path="${path%"${path##*[![:space:]]}"}"
    path=${path/#\~/$HOME}
    if [[ -z "$path" ]]; then
      echo "   Nothing was typed. Drag the downloaded .json file onto this window." >&2
    elif [[ -d "$path" ]]; then
      echo "   $path is a folder. Drag the .json file inside it instead." >&2
    elif [[ ! -f "$path" ]]; then
      echo "   There is no file at $path. Check the Downloads folder and drag the file in again." >&2
    elif [[ "$path" != *.json ]]; then
      echo "   $path isn't a .json file. Create the key as JSON (not P12)." >&2
    else
      echo "$path"
      return 0
    fi
  done
}

# A console step no command can read asks before it gives the clicks, except under --from, which redoes it.
already_done() {
  [[ -z "$from" ]] || return 1
  ask_yes "$1"
}

confirmed_step() {
  local step
  step=$(cat "$STATE_DIR/step" 2>/dev/null || true)
  [[ "$step" =~ ^[0-9]+$ ]] && echo "$step" || echo 0
}
remember_step() {
  (( $1 > $(confirmed_step) )) || return 0
  mkdir -p "$STATE_DIR"
  echo "$1" >"$STATE_DIR/step"
  echo "$STATE_VERSION" >"$STATE_DIR/version"
}
# An earlier version of this script had six steps; a run it saved resumes at the same place in these eight.
migrate_state() {
  [[ -f "$STATE_DIR/step" && ! -f "$STATE_DIR/version" ]] || return 0
  local old new
  old=$(confirmed_step)
  case "$old" in
    1) new=1 ;; 2) new=3 ;; 3) new=4 ;; 4) new=5 ;; 5) new=6 ;; 6) new=8 ;; *) new=0 ;;
  esac
  echo "$new" >"$STATE_DIR/step"
  echo "$STATE_VERSION" >"$STATE_DIR/version"
}
# A step before the starting point is skipped.
start_step() {
  CURRENT_STEP=$1
  CURRENT=$2
  echo
  (( $1 >= START )) || { echo "$1. ✓ $2: done on an earlier run, so it is skipped."; return 1; }
  echo "$1 of $LAST_STEP. $2"
}

need node "Install Node 20 or later."
need firebase "Install it with: npm install -g firebase-tools"
source scripts/lib/firebaseLogin.sh; require_firebase_login
source scripts/lib/copyFields.sh
[[ -t 0 ]] || { echo "✗ Run this in a terminal, so you can answer its questions." >&2; exit 1; }

[[ "${1:-}" == "--restart" ]] && rm -rf "$STATE_DIR"
migrate_state
START=${from:-$(( $(confirmed_step) + 1 ))}
if [[ -n "$from" ]] && (( $(confirmed_step) >= from )); then
  echo "$(( from - 1 ))" >"$STATE_DIR/step"
fi
if [[ -z "$from" ]] && (( START == 1 )) && secret_saved; then
  echo "$SECRET is already saved in Firebase, so Wallet was set up before. To redo it: npm run wallet:setup -- --restart"
  echo "To go to one step (say the publishing request, step 7): npm run wallet:setup -- --from 7"
  exit 0
fi
(( START > LAST_STEP )) && { echo "Every step is done. To redo one: npm run wallet:setup -- --from <1-$LAST_STEP>"; exit 0; }
(( START > 1 )) && echo "Picking up at step $START. To start over: npm run wallet:setup -- --restart   To go to a step: npm run wallet:setup -- --from <step>"

if start_step 1 "Your Google Wallet issuer account"; then
  if [[ -s "$STATE_DIR/issuer" ]] && ask_yes "   This computer has Issuer ID $(cat "$STATE_DIR/issuer") from an earlier run. Keep it?"; then
    :
  else
    if ask_yes "   Do you already have a Google Wallet issuer account (an Issuer ID)?"; then
      echo "   Open $CONSOLE, then Google Wallet API in the left menu."
    else
      echo "   Open $CONSOLE and sign in with the Google account that owns Runway."
      echo "   Choose Google Wallet API, then Get started. It asks for a public business name; paste:"
      copy_each "Public business name" "MoonDreams"
      echo "   Agree to the Google Wallet API terms, then click Create a pass > Build your first pass if it offers one (you can leave that page straight away)."
    fi
    echo "   The Issuer ID is the long number at the top right of the Google Wallet API page."
    issuer=$(read_issuer)
    mkdir -p "$STATE_DIR"
    echo "$issuer" >"$STATE_DIR/issuer"
    echo "✓ Issuer ID $issuer saved on this computer"
  fi
  remember_step 1
fi

if start_step 2 "Your business profile"; then
  echo "   Google wants one before it lets the card go to anyone but you."
  if already_done "   Does $CONSOLE > Business profile already show it as complete?"; then
    echo "✓ Business profile already complete"
  else
    echo "   Open $CONSOLE > Business profile (left menu). The field names below are what Google asked when this was written; it may word them differently."
    copy_each "Business name" "MoonDreams" \
      "Website" "$SITE" \
      "Business description (if asked)" "MoonDreams makes small personal apps on the web. Runway is a budgeting app; its Google Wallet card shows a person their own spending money and budget envelopes."
    echo "   Address and contact: your own. It also asks for a payments profile: pick Business (or the one you already have)."
    echo "   Google doesn't charge for Wallet passes; the payments profile only identifies the business."
    pause "   Press Enter once Business profile shows as complete. "
  fi
  remember_step 2
fi

if start_step 3 "The Google Wallet API on the Firebase project"; then
  if have_gcloud; then
    gcloud services enable "$API_NAME" --project "$PROJECT"
    echo "✓ $API_NAME is enabled on $PROJECT"
  else
    echo "   gcloud isn't installed or signed in, so this one is a click: open $API_PAGE and click Enable."
    pause "   Press Enter once it says API enabled. "
  fi
  remember_step 3
fi

if start_step 4 "The service account that writes the cards"; then
  if have_gcloud; then
    if gcloud iam service-accounts describe "$ACCOUNT_EMAIL" --project "$PROJECT" >/dev/null 2>&1; then
      echo "✓ $ACCOUNT_EMAIL already exists"
    else
      gcloud iam service-accounts create "$ACCOUNT_ID" --display-name "Google Wallet cards" --project "$PROJECT"
      echo "✓ Created $ACCOUNT_EMAIL"
    fi
  else
    echo "   Open https://console.cloud.google.com/iam-admin/serviceaccounts/create?project=$PROJECT"
    echo "   Paste the name below; its email then reads $ACCOUNT_EMAIL."
    copy_each "Service account name" "$ACCOUNT_ID"
    echo "   Skip the optional steps and click Done."
    pause "   Press Enter once it is created. "
  fi
  remember_step 4
fi

if start_step 5 "Letting the service account write passes"; then
  echo "   Open $CONSOLE, then Users (left menu) > Invite a user."
  echo "   Paste its email, then pick Access level: Developer. A service account accepts at once."
  copy_each "Email address" "$ACCOUNT_EMAIL"
  pause "   Press Enter once it is listed under Users. "
  remember_step 5
fi

if start_step 6 "The key, the access check, the card class and the secret"; then
  issuer=$(cat "$STATE_DIR/issuer" 2>/dev/null || true)
  [[ "$issuer" =~ ^[0-9]+$ ]] || { echo "✗ This computer has no Issuer ID saved: run npm run wallet:setup -- --from 1." >&2; exit 1; }
  KEY_FILE=$(mktemp)
  chmod 600 "$KEY_FILE"
  if have_gcloud; then
    rm -f "$KEY_FILE"
    gcloud iam service-accounts keys create "$KEY_FILE" --iam-account "$ACCOUNT_EMAIL" --project "$PROJECT" >/dev/null
    echo "✓ Created a key for $ACCOUNT_EMAIL (kept in a temp file until this run ends)"
  else
    echo "   Open https://console.cloud.google.com/iam-admin/serviceaccounts/details/$ACCOUNT_EMAIL/keys?project=$PROJECT"
    echo "   Add key > Create new key > JSON, and note where the file downloads."
    path=$(read_key_path)
    cp "$path" "$KEY_FILE"
    echo "   You can delete the downloaded file now: this run keeps only its own copy and removes it at the end."
  fi
  # The config is built and sent to Google and Firebase from the key file: nothing here prints it.
  CONFIG_FILE=$(mktemp)
  chmod 600 "$CONFIG_FILE"
  echo "   Checking the key with Google (up to half a minute while a new key or invite spreads)…"
  ISSUER_ID="$issuer" KEY_PATH="$KEY_FILE" CONFIG_PATH="$CONFIG_FILE" npx --yes tsx scripts/wallet/checkAccess.ts
  [[ -s "$CONFIG_FILE" ]] || { echo "✗ Nothing was saved." >&2; exit 1; }
  output=$(firebase functions:secrets:set "$SECRET" --project "$PROJECT" --data-file="$CONFIG_FILE" 2>&1) || {
    echo "✗ Firebase couldn't save $SECRET. It said:" >&2
    sed 's/^/     /' <<<"$output" >&2
    exit 1
  }
  echo "✓ $SECRET saved in Firebase"
  remember_step 6
fi

if start_step 7 "Asking Google to let anyone add the card (publishing access)"; then
  echo "   Until Google approves this, only you and the people in step 8 can add the card."
  if already_done "   Does $CONSOLE > Google Wallet API already say \"In review\" or approved for publishing access?"; then
    echo "✓ Already requested. Google says review takes a few days and emails the account that owns the issuer."
  else
    echo "   Open $CONSOLE > Google Wallet API > Request publishing access. The questions below are what Google asked when this was written; match each answer to the closest field."
    copy_each "Pass type" "Generic pass" \
      "What do you plan on creating?" "A personal budget summary card for people who use Runway, our budgeting web app. The card shows the person their own spending money, a few budget envelopes they choose and what is due soon. Our server updates its text when their budget changes. It has no barcode, payment, ticket or loyalty function." \
      "How will people get the pass?" "From an Add to Google Wallet button in Runway at $SITE/runway, after they sign in and turn the card on. One card per person, only for themselves." \
      "How many passes do you expect?" "Fewer than 100 at first: one per person who turns the card on." \
      "Website" "$SITE"
    echo "   If it asks for screenshots, take them of the card in your own Google Wallet once you've added it (Runway's Settings > Wallet card)."
    pause "   Press Enter once it says \"In review\". "
  fi
  remember_step 7
fi

if start_step 8 "Who can add the card while Google reviews"; then
  echo "   You can already add it: every Admin and Developer on the issuer can, in demo mode, with a [TEST ONLY] mark on the card."
  echo "   For someone else to try it before approval, pick one:"
  echo "     a) Invite them as a Developer: $CONSOLE > Users > Invite a user, their Google account, Access level Developer."
  echo "        That also lets them see and change the issuer's Wallet settings, so only for someone you trust with that."
  echo "     b) Add them as a test account under Google Wallet API > Manage > Set up test accounts."
  echo "        It was missing on our console while the request was in review; if you don't see it either, use a) or wait."
  echo "     c) Wait: once Google approves, anyone can add it, and the [TEST ONLY] mark goes."
  echo "   Each person adds it on an Android phone signed in to the same Google account."
  pause "   Press Enter once you've chosen (nothing is saved either way). "
  remember_step 8
fi

echo
echo "Done. The Wallet functions bind $SECRET when they ship; nothing else to do."
