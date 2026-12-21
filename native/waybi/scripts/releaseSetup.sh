#!/usr/bin/env bash
# Sets up Waybi's releases: PR builds, TestFlight and Play internal testing, over-the-air updates and the update prompt
# (.github/workflows/mobile-*.yml, docs/conventions/mobile-release.md). Each step checks the real state first and skips what
# is done; a console step no command can read asks "already done?" once and remembers a yes. No secret is ever printed.
#   npm run release:setup                  picks up what is still missing
#   npm run release:setup -- --from 12     redoes step 12 onwards (redone even when it looks done; earlier steps are only checked)
#   npm run release:setup -- --restart     forgets every console step you confirmed and starts over
#   npm run release:check                  read-only: what is missing, whether a release would get past its checks, and whether releases are on
# Its last step turns the app's releases on (the WAYBI_RELEASES repository variable), only once everything else is in place;
# until then every mobile workflow skips the app with a notice.
set -Eeuo pipefail
SELF="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
cd "$(dirname "$0")/../../.."
ROOT="$(pwd)"
APP=waybi
APP_DIR="$ROOT/native/$APP"
source scripts/lib/copyFields.sh
source scripts/lib/setupState.sh
source scripts/lib/firebaseLogin.sh
source scripts/lib/gcloudLogin.sh

PROJECT=moondreams-dev-apps
REPO="${RELEASE_REPO:-NovaMoonX/moondreams-dev-apps}"
BUNDLE_ID=dev.moondreams.waybi
EXPO_ACCOUNT=novamoon
EXPO_FULL_NAME="@$EXPO_ACCOUNT/$APP"
PREFIX=WAYBI
DEPLOY_SECRET=FIREBASE_SERVICE_ACCOUNT_MOONDREAMS_DEV_APPS
PLAY_SA_NAME=eas-play-submit
TESTER_GROUP="Family & Friends"
LAST_STEP=19
SETUP_STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/moondreams/$APP-release-setup"

usage() { sed -n '5,8p' "$SELF" | sed 's/^# *//'; }
CHECK=0; FROM=0
while (( $# )); do
  case "$1" in
    --check) CHECK=1 ;;
    --restart) rm -rf "$SETUP_STATE_DIR" ;;
    --from)
      FROM="${2:-}"; shift
      if ! [[ "$FROM" =~ ^[0-9]+$ ]] || (( FROM < 1 || FROM > LAST_STEP )); then echo "✗ --from takes a step number from 1 to $LAST_STEP, like --from 12." >&2; exit 1; fi
      ;;
    -h|--help) usage; exit 0 ;;
    *) echo "✗ Unknown option $1." >&2; usage >&2; exit 1 ;;
  esac
  shift
done
# --from N forgets what steps N and later confirmed, so they are walked again.
if (( FROM > 0 )) && [[ -f "$SETUP_STATE_DIR/confirmed" ]]; then
  awk -v from="$FROM" '!(/^step-[0-9]+$/ && substr($0, 6) + 0 >= from)' "$SETUP_STATE_DIR/confirmed" >"$SETUP_STATE_DIR/confirmed.tmp"
  mv "$SETUP_STATE_DIR/confirmed.tmp" "$SETUP_STATE_DIR/confirmed"
fi

WORK="$(mktemp -d "${TMPDIR:-/tmp}/$APP-release-setup.XXXXXX")"
chmod 700 "$WORK"
CURRENT_STEP=0; CURRENT="checking the tools"
on_exit() {
  local status=$?
  rm -rf "$WORK"
  if (( status != 0 && ! CHECK )); then
    echo "✗ Stopped at step $CURRENT_STEP: $CURRENT." >&2
    echo "  Fix that and run npm run release:setup again: finished steps are skipped (add -- --from $CURRENT_STEP to redo this one)." >&2
  fi
}
trap on_exit EXIT

DONE_LIST=""; SKIPPED_LIST=""; PROBLEMS=""
add() { printf -v "$1" '%s%s\n' "${!1}" "$2"; }
ok() { echo "   ✓ $*"; }
info() { echo "   • $*"; }
problem() { echo "   ✗ $1"; [[ -n "${2:-}" ]] && echo "     → $2"; add PROBLEMS "$1${2:+ → $2}"; }
open_url() {
  echo "   $1"
  [[ -n "${SSH_CONNECTION:-}" ]] && return 0
  if [[ "$(uname)" == "Darwin" ]]; then open "$1" 2>/dev/null || true
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$1" >/dev/null 2>&1 || true; fi
}
# Waits for a console step; returns 1 when the owner types s to skip it for now.
wait_user() { local answer=""; printf '%s (Enter when done, s to skip for now) ' "$1"; read_reply answer; [[ ! "$answer" =~ ^[Ss] ]]; }
prompt_secret() { local answer=""; printf '%s (hidden) ' "$2"; read -rs answer || true; echo; printf -v "$1" '%s' "$answer"; }
# ask_until var "question" regex "what it wants, with an example": takes the first match in what was pasted, says it back.
ask_until() {
  local answer="" found=""
  while :; do
    printf '%s ' "$2"; read_reply answer
    [[ -z "$answer" ]] && { printf -v "$1" ''; return 0; }
    found="$(grep -oE "$3" <<<"$answer" | head -n1 || true)"
    if [[ -n "$found" ]]; then
      [[ "$found" != "$answer" ]] && echo "   Took $found from what you pasted."
      printf -v "$1" '%s' "$found"; return 0
    fi
    echo "   That isn't it: $4 (Enter to skip)."
  done
}
run_quiet() {
  local out
  out="$("$@" 2>&1)" || { grep -vE '★|is now available|npm install -g eas-cli|outdated version|^\s*$' <<<"$out" | tail -n 8 >&2; return 1; }
}
confirmed() { [[ -z "$(missing_from confirmed "step-$1")" ]]; }
confirm() { record confirmed "step-$1"; }
# A console step: "already done?" first, then the clicks. Returns 2 when skipped for now.
console_step() { # number clicks-function
  if ask_yes "   Already done?"; then confirm "$1"; return 0; fi
  "$2" || return $?
  confirm "$1"
}

# step number "title" detect run: detect returns 0 when done; --check stops there, setup runs run (2 = skipped for now).
step() {
  local n="$1" title="$2" detect="$3" run="$4" status=0 before="$PROBLEMS"
  CURRENT_STEP=$n; CURRENT="$title"
  FORCE=0; (( FROM > 0 && n >= FROM )) && FORCE=1
  echo
  echo "$n. $title"
  if (( ! FORCE || CHECK )) && "$detect"; then add DONE_LIST "$n. $title"; return 0; fi
  (( CHECK )) && return 0
  if (( FROM > 0 && n < FROM )); then
    info "Left for later: --from $FROM starts at step $FROM (npm run release:setup walks this one)."; add SKIPPED_LIST "$n. $title"; return 0
  fi
  "$run" || status=$?
  case $status in
    0) PROBLEMS="$before"; add DONE_LIST "$n. $title (set up now)" ;;
    2) info "Skipped for now."; add SKIPPED_LIST "$n. $title" ;;
    *) return "$status" ;;
  esac
}
console_done() { # number what
  if confirmed "$1"; then ok "Confirmed on an earlier run (npm run release:setup -- --from $1 to redo it)"; return 0; fi
  if (( CHECK )); then problem "$2 isn't confirmed yet" "npm run release:setup walks it"; else info "Not confirmed yet."; fi
  return 1
}

# ---------------------------------------------------------------- tools and sign-in

HAVE_GH=0; HAVE_EAS=0; HAVE_GCLOUD=0
EAS=(eas)
TSX="$ROOT/node_modules/.bin/tsx"
EXPO_TOKEN_VALUE="${EXPO_TOKEN:-}"
unset EXPO_TOKEN
eas_app() { (cd "$APP_DIR" && "${EAS[@]}" "$@"); }
release_tool() { (cd "$ROOT" && APP="$APP" "$TSX" "scripts/native/release/$1" "${@:2}"); }
secret_exists() { local names; names="$(gh secret list --repo "$REPO" --json name --jq '.[].name' 2>/dev/null || true)"; grep -qx "$1" <<<"$names"; }
variable_value() { gh variable get "$1" --repo "$REPO" 2>/dev/null || true; }
set_secret() { gh secret set "$1" --repo "$REPO" >/dev/null || { echo "✗ Couldn't save the $1 secret (gh secret set failed)." >&2; return 1; }; ok "Saved the $1 repository secret"; }

echo "Waybi release setup$( (( CHECK )) && echo ' (read-only check: nothing here changes anything)')"
echo
echo "Tools and sign-in"
command -v node >/dev/null 2>&1 || { echo "✗ Node.js isn't installed: https://nodejs.org (22 or newer)." >&2; exit 1; }
if ! command -v gh >/dev/null 2>&1; then problem "gh isn't installed" "brew install gh"
elif ! gh auth status --hostname github.com >/dev/null 2>&1; then
  if (( CHECK )); then problem "gh isn't signed in" "gh auth login"; else gh auth login; HAVE_GH=1; fi
else HAVE_GH=1; fi
if (( HAVE_GH )); then
  permission="$(gh repo view "$REPO" --json viewerPermission --jq .viewerPermission 2>/dev/null || true)"
  if [[ "$permission" == "ADMIN" ]]; then ok "gh can set secrets on $REPO"
  else problem "gh's account is ${permission:-not a collaborator} on $REPO; secrets need an admin" "gh auth switch, or gh auth refresh -h github.com -s repo,workflow"; HAVE_GH=0; fi
fi
command -v eas >/dev/null 2>&1 || { EAS=(npx --yes eas-cli@latest); info "eas isn't installed, so this uses npx eas-cli@latest (or: npm install -g eas-cli)"; }
who="$(eas_app whoami 2>/dev/null | grep -vE '^\s*$|eas-cli|upgrade|npm install|outdated|★' | head -n1 || true)"
if [[ -z "$who" || "$who" == *"Not logged in"* ]]; then
  if (( CHECK )); then problem "eas isn't signed in" "cd native/$APP && eas login"
  else eas_app login; HAVE_EAS=1; fi
else HAVE_EAS=1; ok "eas: signed in as $who"; fi
if command -v firebase >/dev/null 2>&1; then
  if (( ! CHECK )); then require_firebase_login; fi
  if firebase projects:list --json >/dev/null 2>&1; then ok "firebase can reach your projects"
  else problem "the firebase CLI is signed out or expired" "firebase login --reauth"; fi
else problem "the firebase CLI isn't installed" "npm install -g firebase-tools"; fi
if ! command -v gcloud >/dev/null 2>&1; then info "gcloud isn't installed: the IAM steps give the console clicks instead (or: brew install --cask google-cloud-sdk)."
elif (( CHECK )) && ! gcloud auth print-access-token >/dev/null 2>&1; then problem "gcloud is signed out or expired, so the IAM steps can't be checked" "gcloud auth login"
elif (( CHECK )) || require_gcloud_login; then HAVE_GCLOUD=1; ok "gcloud is signed in as $(gcloud config get-value account 2>/dev/null)"
else problem "gcloud still isn't signed in: the IAM steps give the console clicks instead" "gcloud auth login"; fi
if [[ ! -x "$TSX" ]]; then
  if (( CHECK )); then problem "The repo's packages aren't installed, so the access checks can't run" "npm ci (in the repo root)"
  else echo "   Installing the repo's packages (npm ci), which the checks use…"; (cd "$ROOT" && npm ci --silent); fi
fi
if ! (cd "$APP_DIR" && npm ls --depth=0 >/dev/null 2>&1); then
  if (( CHECK )); then problem "native/$APP's packages are missing or out of date, so eas can't read its config" "cd native/$APP && npm ci"
  else echo "   Installing Waybi's packages (npm ci in native/$APP)…"; (cd "$APP_DIR" && npm ci --silent); fi
fi
(( CHECK )) || [[ -t 0 ]] || { echo "✗ Run this in a terminal, so you can paste values and confirm console steps." >&2; exit 1; }

# ---------------------------------------------------------------- 1. Firebase config files

files_here_done() {
  local json="$APP_DIR/google-services.json" plist="$APP_DIR/GoogleService-Info.plist"
  if [[ -f "$json" && -f "$plist" ]] && grep -q "\"package_name\": *\"$BUNDLE_ID\"" "$json" && grep -q "<string>$BUNDLE_ID</string>" "$plist"; then
    ok "google-services.json and GoogleService-Info.plist are here, for $BUNDLE_ID (git ignores both)"; return 0
  fi
  problem "native/$APP is missing google-services.json or GoogleService-Info.plist for $BUNDLE_ID" "npm run firebase:config (after downloading them)"; return 1
}
files_here_run() {
  echo "   Download both from the Firebase console: Project settings → General → Your apps → the Android app"
  echo "   $BUNDLE_ID → google-services.json, then the iOS app $BUNDLE_ID → GoogleService-Info.plist."
  open_url "https://console.firebase.google.com/project/$PROJECT/settings/general"
  wait_user "   Downloaded to ~/Downloads?" || return 2
  (cd "$APP_DIR" && bash scripts/addFirebaseConfig.sh) || return 1
}

# ---------------------------------------------------------------- 2. EAS project

project_id() { node -e 'try{process.stdout.write(require(process.argv[1]).projectId||"")}catch{}' "$APP_DIR/eas-project.json"; }
eas_project_done() {
  local id info_out full
  id="$(project_id)"
  [[ -n "$id" ]] || { problem "native/$APP/eas-project.json has no EAS project id yet" "npm run release:setup links it"; return 1; }
  (( HAVE_EAS )) || { info "Can't check the link without a signed-in eas."; return 1; }
  info_out="$(eas_app project:info 2>/dev/null || true)"
  full="$(awk '/^fullName/ {print $2}' <<<"$info_out")"
  if [[ "$full" == "$EXPO_FULL_NAME" && "$(awk '/^ID/ {print $2}' <<<"$info_out")" == "$id" ]]; then ok "native/$APP is linked to $EXPO_FULL_NAME ($id)"; return 0; fi
  problem "eas-project.json says $id, but eas sees '${full:-nothing}'" "sign in to eas as a member of $EXPO_ACCOUNT, or redo: npm run release:setup -- --from 2"; return 1
}
eas_project_run() {
  local id=""
  echo "   Make the EAS project on expo.dev (menu names not checked against Expo's docs; the fields are what EAS needs):"
  open_url "https://expo.dev/accounts/$EXPO_ACCOUNT/projects"
  echo "   Create a project, with:"
  copy_each "Display name" "Waybi" "Slug" "$APP"
  echo "   Then copy the project's ID from its overview page (a long id like 3f2b1c9e-0a1d-4b8e-9c2f-1e2d3c4b5a69)."
  ask_until id "   Paste the project ID:" '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' "a project ID is 36 characters in five groups, like 3f2b1c9e-0a1d-4b8e-9c2f-1e2d3c4b5a69"
  [[ -n "$id" ]] || return 2
  printf '{ "projectId": "%s" }\n' "$id" >"$APP_DIR/eas-project.json"
  ok "Wrote native/$APP/eas-project.json (app.config.js reads it; it holds no secret, so it is committed)"
  eas_project_done || { echo "✗ eas can't read that project. Check the ID and that the project is under $EXPO_ACCOUNT." >&2; return 1; }
}

# ---------------------------------------------------------------- 3. EXPO_TOKEN secret

expo_token_works() { grep -q "$EXPO_FULL_NAME" <<<"$(EXPO_TOKEN="$1" eas_app project:info 2>/dev/null || true)"; }
expo_token_done() {
  (( HAVE_GH )) || { info "Can't check without gh."; return 1; }
  secret_exists EXPO_TOKEN || { problem "The EXPO_TOKEN repository secret is missing (every EAS build and submit from GitHub uses it)" "npm run release:setup"; return 1; }
  ok "EXPO_TOKEN secret exists (GitHub never shows it back; the CI dry run tests it)"
}
expo_token_run() {
  local token=""
  echo "   Make an access token for GitHub Actions. A robot keeps working if your password changes:"
  open_url "https://expo.dev/accounts/$EXPO_ACCOUNT/settings/access-tokens"
  local reuse=""
  ask_yes "   Is there already a github-actions robot on $EXPO_ACCOUNT (Angelia made one)?" && reuse=y || reuse=n
  if [[ "$reuse" =~ ^[Yy] ]]; then
    echo "   Robot users → github-actions → Create token, named for this repo (Expo shows a token once, so each repo gets its own):"
    copy_each "Token name" "moondreams-dev-apps"
  else
    echo "   Robot users → Add robot, then create its token:"
    copy_each "Robot name" "github-actions" "Role" "Developer"
  fi
  prompt_secret token "   Paste the token, or Enter to skip:"
  [[ -n "$token" ]] || return 2
  expo_token_works "$token" || { echo "✗ That token can't read $EXPO_FULL_NAME (mistyped, or another account). Nothing was saved." >&2; return 1; }
  printf %s "$token" | set_secret EXPO_TOKEN || return 1
  EXPO_TOKEN_VALUE="$token"
}

# ---------------------------------------------------------------- EAS credentials, read through the Expo API with a token

CREDS=""; CREDS_READ=0
expo_session() { node -e 'try{process.stdout.write(require(process.argv[1]).auth.sessionSecret||"")}catch{}' "$HOME/.expo/state.json"; }
read_creds() {
  local session=""
  CREDS=""; CREDS_READ=0
  [[ -x "$TSX" ]] || return 0
  [[ -n "$EXPO_TOKEN_VALUE" ]] || session="$(expo_session)"
  [[ -n "$EXPO_TOKEN_VALUE$session" ]] || return 0
  CREDS="$(EXPO_TOKEN="$EXPO_TOKEN_VALUE" EXPO_SESSION="$session" release_tool checkAccess.ts expo --keys 2>/dev/null || true)"
  grep -q '^@token=ok' <<<"$CREDS" && CREDS_READ=1
  return 0
}
cred() { grep "^@$1=" <<<"$CREDS" | head -n1 | cut -d= -f2-; }
creds_note() { info "Can't read the EAS credentials: sign in with eas login, or EXPO_TOKEN=<token> npm run release:check."; }

# ---------------------------------------------------------------- 4. and 5. Firebase config files on EAS and GitHub

ENV_FILES=(GOOGLE_SERVICES_JSON:google-services.json GOOGLE_SERVICE_INFO_PLIST:GoogleService-Info.plist)
eas_env_names() { eas_app env:list --environment production 2>/dev/null | grep -oE '^[A-Z0-9_]+=' | tr -d '=' || true; }
eas_env_done() {
  (( HAVE_EAS )) || { info "Can't check without a signed-in eas."; return 1; }
  local names missing=() pair
  names="$(eas_env_names)"
  for pair in "${ENV_FILES[@]}"; do grep -qx "${pair%%:*}" <<<"$names" || missing+=("${pair%%:*}"); done
  (( ${#missing[@]} == 0 )) && { ok "EAS production has GOOGLE_SERVICES_JSON and GOOGLE_SERVICE_INFO_PLIST (file variables)"; return 0; }
  problem "EAS production is missing ${missing[*]} (store builds read the Firebase files from them)" "npm run release:setup"; return 1
}
eas_env_run() {
  local pair name file names force=()
  files_here_done >/dev/null || { echo "✗ Step 1's Firebase files aren't here yet." >&2; return 1; }
  names="$(eas_env_names)"
  for pair in "${ENV_FILES[@]}"; do
    name="${pair%%:*}"; file="${pair#*:}"; force=()
    if grep -qx "$name" <<<"$names"; then (( FORCE )) || continue; force=(--force); fi
    run_quiet eas_app env:create --environment production --name "$name" --type file --visibility sensitive --value "./$file" --non-interactive ${force[@]+"${force[@]}"} || return 1
    ok "Uploaded native/$APP/$file as $name (production, sensitive)"
  done
}
CI_FILES=("${PREFIX}_GOOGLE_SERVICES_JSON_B64:google-services.json" "${PREFIX}_GOOGLE_SERVICE_INFO_PLIST_B64:GoogleService-Info.plist")
ci_files_done() {
  (( HAVE_GH )) || { info "Can't check without gh."; return 1; }
  local entry missing=()
  for entry in "${CI_FILES[@]}"; do secret_exists "${entry%%:*}" || missing+=("${entry%%:*}"); done
  (( ${#missing[@]} == 0 )) && { ok "GitHub has both Firebase files for the workflows"; return 0; }
  problem "Missing repository secrets: ${missing[*]} (the workflows write the Firebase files from them)" "npm run release:setup"; return 1
}
ci_files_run() {
  local entry
  files_here_done >/dev/null || { echo "✗ Step 1's Firebase files aren't here yet." >&2; return 1; }
  for entry in "${CI_FILES[@]}"; do
    base64 <"$APP_DIR/${entry#*:}" | tr -d '\n' | set_secret "${entry%%:*}" || return 1
  done
}

# ---------------------------------------------------------------- 6. The deploy account writes the version gate

DEPLOY_SA=""
find_deploy_sa() { # the service account of the latest live Hosting release, which the site workflow makes with the same secret
  [[ -n "$DEPLOY_SA" ]] && return 0
  local token; token="$(gcloud auth print-access-token 2>/dev/null)" || return 1
  DEPLOY_SA="$(curl -sf -H "Authorization: Bearer $token" -H "x-goog-user-project: $PROJECT" \
    "https://firebasehosting.googleapis.com/v1beta1/sites/$PROJECT/channels/live/releases?pageSize=25" 2>/dev/null \
    | node -e 'let s="";process.stdin.on("data",(d)=>{s+=d}).on("end",()=>{try{process.stdout.write((JSON.parse(s).releases||[]).map((r)=>(r.releaseUser||{}).email||"").find((e)=>e.endsWith(".gserviceaccount.com"))||"")}catch{}})' || true)"
  [[ -n "$DEPLOY_SA" ]]
}
deploy_sa_roles() { gcloud projects get-iam-policy "$PROJECT" --flatten='bindings[].members' --filter="bindings.members:serviceAccount:$DEPLOY_SA" --format='value(bindings.role)' 2>/dev/null; }
gate_writer_done() {
  (( HAVE_GH )) || { info "Can't check without gh."; return 1; }
  secret_exists "$DEPLOY_SECRET" || { problem "$DEPLOY_SECRET is missing; the site's deploy uses it too, so set it up there first"; return 1; }
  if (( HAVE_GCLOUD )) && find_deploy_sa; then
    grep -qxE 'roles/(owner|editor|datastore\.user|datastore\.owner)' <<<"$(deploy_sa_roles)" \
      && { ok "$DEPLOY_SA (in $DEPLOY_SECRET) can write appConfig/$APP"; return 0; }
    problem "$DEPLOY_SA (in $DEPLOY_SECRET) can't write Firestore, so the update prompt can't be published" "npm run release:setup grants Cloud Datastore User"; return 1
  fi
  console_done 6 "Cloud Datastore User on the deploy account"
}
# GitHub never shows a secret back, so the account in DEPLOY_SECRET is read from who made the site's live release (the
# site workflow deploys with it) and confirmed by the owner, or pasted; the IAM change is shown and asked before it runs.
gate_writer_run() {
  local email=""
  if (( HAVE_GCLOUD )); then
    if find_deploy_sa; then
      echo "   The site's live release was deployed by $DEPLOY_SA, which should be the account in $DEPLOY_SECRET"
      echo "   (its client_email; GitHub never shows a secret back, so this can't read it)."
      ask_yes "   Is that the account in $DEPLOY_SECRET?" || DEPLOY_SA=""
    fi
    if [[ -z "$DEPLOY_SA" ]]; then
      ask_until email "   Paste the client_email from $DEPLOY_SECRET's JSON (Enter for the console steps instead):" \
        '[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com' "a service account email, like github-action-123@$PROJECT.iam.gserviceaccount.com"
      DEPLOY_SA="$email"
    fi
    if [[ -n "$DEPLOY_SA" ]]; then
      echo "   This adds one IAM role binding to the Google Cloud project $PROJECT:"
      echo "     member: serviceAccount:$DEPLOY_SA"
      echo "     role:   roles/datastore.user (Cloud Datastore User: read and write Firestore)"
      ask_yes "   Grant it?" || { info "Not granted; nothing changed."; return 2; }
      run_quiet gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$DEPLOY_SA" --role=roles/datastore.user --condition=None --quiet || return 1
      ok "Granted Cloud Datastore User to $DEPLOY_SA"; return 0
    fi
  fi
  console_step 6 gate_writer_clicks
}
gate_writer_clicks() {
  echo "   The site deploys as a service account; it also writes the update prompt, so it needs Firestore write access:"
  open_url "https://console.cloud.google.com/iam-admin/iam?project=$PROJECT"
  echo "   Find the account the site's GitHub deploy uses (usually github-action-…@$PROJECT.iam.gserviceaccount.com)"
  echo "   → the pencil (Edit principal) → Add another role → pick:"
  copy_each "Role" "Cloud Datastore User"
  echo "   → Save. (The CI dry run checks it for real.)"
  wait_user "   Saved?" || return 2
}

# ---------------------------------------------------------------- 7. EAS build credentials

build_creds_done() {
  (( CREDS_READ )) || { creds_note; return 1; }
  local lacking=0
  if [[ -n "$(cred iosBuild)" ]]; then ok "EAS has the iOS App Store certificate and profile"
  else problem "EAS has no iOS App Store build credentials" "npm run release:setup"; lacking=1; fi
  if [[ -n "$(cred androidKeystore)" ]]; then ok "EAS has the Android upload keystore"
  else problem "EAS has no Android keystore" "npm run release:setup"; lacking=1; fi
  return $lacking
}
build_creds_run() {
  if [[ -z "$(cred iosBuild)" ]]; then
    echo "   iOS (signs in to your Apple account, and registers $BUNDLE_ID with Apple). In the menu:"
    echo "   production → Build Credentials: Manage everything needed to build your project → All: Set up all the required credentials"
    eas_app credentials --platform ios || true
  fi
  if [[ -z "$(cred androidKeystore)" ]]; then
    echo "   Android. In the menu: production → Keystore: Manage everything needed to build your project → Set up a new keystore"
    eas_app credentials --platform android || true
  fi
  read_creds
  (( CREDS_READ )) || return 2
  build_creds_done
}

# ---------------------------------------------------------------- 8. App Store Connect app

asc_app_done() {
  (( HAVE_GH )) || { info "Can't check without gh."; return 1; }
  local id; id="$(variable_value "${PREFIX}_ASC_APP_ID")"
  [[ -n "$id" ]] && { ok "${PREFIX}_ASC_APP_ID is $id"; return 0; }
  problem "No ${PREFIX}_ASC_APP_ID repository variable (iOS submissions need the App Store Connect app)" "npm run release:setup"; return 1
}
asc_app_run() {
  local id=""
  if ! ask_yes "   Does App Store Connect already have the Waybi app ($BUNDLE_ID)?"; then
    echo "   Step 7 registered the bundle id with Apple. Now: My Apps → + → New App, with:"
    open_url "https://appstoreconnect.apple.com/apps"
    copy_each "Platforms" "iOS" "Name (shown on the App Store; Waybi with a short subtitle if Waybi is taken)" "Waybi" \
      "Primary Language" "English (U.S.)" "Bundle ID (pick it from the list)" "$BUNDLE_ID" "SKU" "$APP" "User Access" "Full Access"
    wait_user "   Created?" || return 2
  fi
  echo "   Its Apple ID: the app → App Information (under General) → Apple ID, a number."
  ask_until id "   Paste the Apple ID:" '[0-9]{9,12}' "the Apple ID is a number of about 10 digits, like 6741234567"
  [[ -n "$id" ]] || return 2
  run_quiet gh variable set "${PREFIX}_ASC_APP_ID" --repo "$REPO" --body "$id" || return 1
  ok "Set ${PREFIX}_ASC_APP_ID to $id"
}

# ---------------------------------------------------------------- 9. App Store Connect API key

asc_key_done() {
  (( HAVE_GH )) || { info "Can't check without gh."; return 1; }
  local name missing=()
  for name in ASC_API_KEY_ID ASC_API_ISSUER_ID ASC_API_KEY_P8; do secret_exists "$name" || missing+=("$name"); done
  (( ${#missing[@]} == 0 )) && { ok "ASC_API_KEY_ID, ASC_API_ISSUER_ID and ASC_API_KEY_P8 are set"; return 0; }
  problem "Missing ${missing[*]} (without the key the version gate can't check TestFlight, hand the release's build to testers or prompt iOS users)" "npm run release:setup"; return 1
}
asc_key_run() {
  local key_id="" issuer="" p8="" candidate=""
  local reuse="" newest=""
  newest="$(ls -t "$HOME"/Downloads/AuthKey_*.p8 2>/dev/null | head -n1 || true)"
  echo "   An App Store Connect API key. The Apple team is Angelia's, which already made one."
  open_url "https://appstoreconnect.apple.com/access/integrations/api"
  [[ -n "$newest" ]] && echo "   Found ${newest/#$HOME/~} (Key ID $(basename "$newest" .p8 | sed 's/^AuthKey_//'))."
  ask_yes "   Reuse Angelia's key (you have its .p8)?" && reuse=y || reuse=n
  if [[ "$reuse" =~ ^[Yy] ]]; then
    echo "   The Issuer ID is above the keys table on that page; the Key ID is in the file name."
  else
    echo "   Users and Access → Integrations → App Store Connect API → Team Keys → +"
    copy_each "Name" "GitHub release" "Access" "App Manager"
    echo "   → Generate → Download (the .p8 downloads only once). The Issuer ID is above the table; the Key ID is in the key's row."
    wait_user "   Have the Key ID, Issuer ID and .p8 file?" || return 2
  fi
  ask_until key_id "   Key ID:" '[A-Z0-9]{10}' "a Key ID is 10 capital letters and digits, like 2X9R4HXF34"
  [[ -n "$key_id" ]] || return 2
  ask_until issuer "   Issuer ID:" '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' "an Issuer ID is 36 characters, like 69a6de70-1f2b-47e3-e053-5b8c7c11a4d1"
  [[ -n "$issuer" ]] || return 2
  for candidate in "$HOME/Downloads/AuthKey_$key_id.p8" "$APP_DIR/AuthKey_$key_id.p8"; do [[ -f "$candidate" ]] && { p8="$candidate"; break; }; done
  while [[ -z "$p8" || ! -f "$p8" ]]; do
    printf '   Path to AuthKey_%s.p8: ' "$key_id"; read_reply p8; p8="${p8/#\~/$HOME}"
    [[ -z "$p8" ]] && return 2
    [[ -f "$p8" ]] || echo "   No file at $p8. Drag the .p8 into this window to paste its path."
  done
  ASC_API_KEY_ID="$key_id" ASC_API_ISSUER_ID="$issuer" ASC_API_KEY_P8_PATH="$p8" ASC_APP_ID="$(variable_value "${PREFIX}_ASC_APP_ID")" \
    release_tool checkAccess.ts asc || { echo "  Nothing was saved." >&2; return 1; }
  printf %s "$key_id" | set_secret ASC_API_KEY_ID || return 1
  printf %s "$issuer" | set_secret ASC_API_ISSUER_ID || return 1
  set_secret ASC_API_KEY_P8 <"$p8" || return 1
  ASC_P8="$p8"; ASC_KEY_ID="$key_id"
  echo "   Keep the .p8 in your password manager: App Store Connect won't let you download it again."
}

# ---------------------------------------------------------------- 10. App Store Connect key on EAS

ASC_P8=""; ASC_KEY_ID=""
eas_asc_done() {
  (( CREDS_READ )) || { creds_note; return 1; }
  [[ -n "$(cred ascKey)" ]] && { ok "EAS submits to TestFlight with key $(cred ascKey)"; return 0; }
  problem "EAS has no App Store Connect key for submissions (iOS builds can't reach TestFlight)" "npm run release:setup"; return 1
}
eas_asc_run() {
  echo "   EAS keeps its own copy of the key. In the menu: production → App Store Connect: Manage your API Key →"
  echo "   Set up your project to use an API Key for EAS Submit → pick the key above if listed, or add it:"
  echo "   ${ASC_P8:-the AuthKey_<KEY ID>.p8 path}, Key ID ${ASC_KEY_ID:-<KEY ID>}, and the Issuer ID."
  eas_app credentials --platform ios || true
  read_creds
  (( CREDS_READ )) || return 2
  eas_asc_done
}

# ---------------------------------------------------------------- 11. TestFlight testers (optional)

testflight_clicks() {
  echo "   Optional while your testers are on Android: the release hands each build to this group and waits for Beta App Review."
  echo "   Apple shows External Testing only once a build is in TestFlight (EAS's first submit also makes the internal"
  echo "   group Team (Expo); don't make your own). No build there yet? Answer s and come back after the first release."
  open_url "https://appstoreconnect.apple.com/apps"
  echo "   Waybi → TestFlight → Test Information: fill Beta App Description, Feedback Email and contact details → Save."
  echo "   Then the + next to External Testing → create a group named exactly:"
  copy_each "Group name" "$TESTER_GROUP"
  echo "   → Testers → + → Add New Testers → each person's email and name → Add."
  wait_user "   Group made?" || return 2
}
testflight_done() {
  confirmed 11 && { ok "Confirmed on an earlier run"; return 0; }
  info "Not set up (optional: the iOS builds still reach TestFlight; nobody outside your team gets them)."; return 1
}
testflight_run() { console_step 11 testflight_clicks; }

# ---------------------------------------------------------------- 12. Play Console app

play_app_clicks() {
  echo "   Play Console → Create app, with (the store name can change later; the package can't):"
  open_url "https://play.google.com/console"
  copy_each "App name" "Waybi" "Package name (permanent)" "$BUNDLE_ID" "Default language" "English (United States) – en-US" "App or game" "App" "Free or paid" "Free"
  echo "   Contact email: yours."
  echo "   Read and tick the Developer Program Policies, US export laws and Play App Signing declarations → Create app."
  wait_user "   Created?" || return 2
}
play_app_done() { console_done 12 "The Play Console app"; }
play_app_run() { console_step 12 play_app_clicks; }

# ---------------------------------------------------------------- 13. First Android build, uploaded by hand

first_upload_clicks() {
  echo "   Google takes an app's first build by hand; after that the workflows submit on their own."
  echo "   (Expo's docs say eas submit can create the first internal release too. If Play later answers 'package not found', redo this: -- --from 13.)"
  if ask_yes_default "   Build the first Android app bundle on EAS now (about 20 minutes)?"; then
    eas_app build --platform android --profile production || { echo "✗ The build failed; its log is linked above." >&2; return 1; }
  else
    echo "   Or later: cd native/$APP && eas build --platform android --profile production"
  fi
  echo "   Download the .aab from the build's page:"
  open_url "https://expo.dev/accounts/$EXPO_ACCOUNT/projects/$APP/builds"
  echo "   Play Console → Waybi → Test and release → Testing → Internal testing → Create new release"
  echo "   → Upload the .aab → Next → Save and publish (or Start rollout). Google manages the signing key on its own."
  echo "   Internal testing skips Google's review, so Play doesn't ask about background location or the foreground service yet;"
  echo "   it asks under App content before the first closed or production release."
  wait_user "   Is the release out to internal testing?" || return 2
}
# Google sign-in on Android only accepts an app whose signing key's fingerprint is on the Firebase app: Play re-signs
# every install with its own key, and builds straight from EAS carry the upload keystore, so both go on.
firebase_android_app() { firebase apps:list ANDROID --project "$PROJECT" --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",(d)=>{s+=d}).on("end",()=>{try{process.stdout.write((JSON.parse(s).result.find((a)=>a.packageName===process.argv[1])||{}).appId||"")}catch{}})' "$BUNDLE_ID"; }
add_sha() { # app-id hash
  local have; have="$(firebase apps:android:sha:list "$1" --project "$PROJECT" 2>/dev/null | tr 'A-F' 'a-f')"
  grep -q "$2" <<<"$have" && return 0
  run_quiet firebase apps:android:sha:create "$1" "$2" --project "$PROJECT" || return 1
}
# Play signs one install with a different key per Android version range (a quantum-ready one from API 37), so the
# installed copy, read for each range, is the only complete list.
signers_from_phone() { # firebase-app-id
  local adb="${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools/adb" apksigner serial apk hashes hash
  apksigner="$(ls -d "${ANDROID_HOME:-$HOME/Library/Android/sdk}"/build-tools/*/ 2>/dev/null | tail -n1)apksigner"
  [[ -x "$adb" && -x "$apksigner" ]] || return 1
  serial="$("$adb" devices | awk 'NR>1 && $2=="device" && $1 !~ /^emulator-/ {print $1; exit}')"
  [[ -n "$serial" ]] || { info "Plug in a phone with $APP installed from Play (USB debugging on) and this reads Play's keys from it."; return 1; }
  apk="$("$adb" -s "$serial" shell pm path "$BUNDLE_ID" 2>/dev/null | grep base.apk | sed 's/^package://' | tr -d '\r')"
  [[ -n "$apk" ]] || { info "The plugged-in phone doesn't have $APP yet: install it from Play's internal testing link first."; return 1; }
  "$adb" -s "$serial" pull "$apk" "$WORK/installed.apk" >/dev/null 2>&1 || return 1
  hashes="$( { "$apksigner" verify --print-certs --min-sdk-version 24 --max-sdk-version 36 "$WORK/installed.apk"; "$apksigner" verify --print-certs "$WORK/installed.apk"; } 2>/dev/null \
    | grep -vE 'Source Stamp|PQC' | grep -oE 'certificate SHA-(1|256) digest: [0-9a-f]+' | awk '{print $NF}' | sort -u)"
  [[ -n "$hashes" ]] || return 1
  for hash in $hashes; do add_sha "$1" "$hash" || return 1; done
  ok "Read Play's signing keys from the installed copy on $serial and put them on the Firebase app"
}
signing_keys_in_firebase() {
  local app sha1="" sha256="" hash
  app="$(firebase_android_app)"
  [[ -n "$app" ]] || { echo "✗ Firebase has no Android app for $BUNDLE_ID." >&2; return 1; }
  if (( CREDS_READ )); then
    for hash in "$(cred androidSha1)" "$(cred androidSha256)"; do [[ -z "$hash" ]] || add_sha "$app" "$hash" || return 1; done
    ok "EAS's upload key is on the Firebase app (builds installed from EAS can sign in with Google)"
  fi
  if signers_from_phone "$app"; then return 0; fi
  echo "   Play's own signing key, for installs from Play: Play Console → Waybi → Protected with Play → Play Store protection ⌄"
  echo "   → Manage Play app signing. Two keys: App signing key (Classical key column) and the row under Previous app"
  echo "   signing keys (⋮); phones up to Android 16 use the previous one. Paste each key's fingerprints in turn."
  ask_until sha1 "   Its SHA-1:" '([0-9A-Fa-f]{2}:){19}[0-9A-Fa-f]{2}|[0-9A-Fa-f]{40}' "20 pairs like 4F:1A:…, or 40 hex characters"
  ask_until sha256 "   Its SHA-256:" '([0-9A-Fa-f]{2}:){31}[0-9A-Fa-f]{2}|[0-9A-Fa-f]{64}' "32 pairs like 4F:1A:…, or 64 hex characters"
  for hash in "$sha1" "$sha256"; do
    [[ -z "$hash" ]] && continue
    add_sha "$app" "$(tr -d ':' <<<"$hash" | tr 'A-F' 'a-f')" || return 1
  done
  [[ -n "$sha1$sha256" ]] && ok "Play's signing key is on the Firebase app (installs from Play can sign in with Google)"
  return 0
}
first_upload_done() { console_done 13 "The first build on Play's internal track"; }
first_upload_run() { console_step 13 first_upload_clicks; }

# ---------------------------------------------------------------- 14. Internal testers

testers_clicks() {
  echo "   Play Console → Waybi → Test and release → Testing → Internal testing → Testers tab → Create email list:"
  copy_each "List name" "Moondreams testers"
  echo "   Email addresses: yours and your partner's (the Google accounts on your phones), separated by commas"
  echo "   → Save changes → Create. Back on Testers, tick the list, add your email as the feedback address,"
  echo "   Copy link (it can take a few hours to work the first time) → Save changes."
  echo "   Each tester opens that link on their phone, signed in to Google as the listed email, accepts, then installs Waybi"
  echo "   from Google Play. Every later version arrives as an ordinary Play update."
  wait_user "   List saved and link sent?" || return 2
}
testers_done() { console_done 14 "The internal testers list"; }
testers_run() { console_step 14 testers_clicks; }

# ---------------------------------------------------------------- 15. Play service account on EAS

eas_play_done() {
  (( CREDS_READ )) || { creds_note; return 1; }
  [[ -n "$(cred playKey)" ]] && { ok "EAS submits to Google Play as $(cred playKey)"; return 0; }
  problem "EAS has no Google Play key for submissions (Android builds can't reach internal testing)" "npm run release:setup"; return 1
}
eas_play_run() {
  local key="" email="$PLAY_SA_NAME@$PROJECT.iam.gserviceaccount.com" answer="" existing=""
  # A key EAS already holds is kept: a redo (--from) makes no new key unless asked.
  if [[ -n "$(cred playKey)" ]]; then
    ok "EAS already submits to Google Play as $(cred playKey)"
    ask_yes "   Replace that key with another one?" || return 0
  fi
  if [[ -n "$(cred accountPlayKeys)" ]]; then
    echo "   EAS already holds a Play key on $EXPO_ACCOUNT (another app's): $(cred accountPlayKeys)"
    if ask_yes_default "   Use it for $APP too?"; then
      echo "   Play Console → Users and permissions → that account → App permissions → Add app → Waybi → tick: Releases"
      echo "   (Release apps to testing tracks; Manage testing tracks and edit tester lists), Draft apps, App access (view) → Apply → Save."
      echo "   (Nothing to do there if it already has account-wide permissions.)"
      open_url "https://play.google.com/console/users-and-permissions"
      wait_user "   Done?" || return 2
      echo "   In the menu: production → Google Service Account → Manage your Google Service Account Key for Play Store"
      echo "   Submissions → Select an existing Google Service Account Key for Play Store Submissions → that key."
      eas_app credentials --platform android || true
      read_creds
      (( CREDS_READ )) || return 2
      eas_play_done; return
    fi
  fi
  printf '   Already have a JSON key for a service account with Play access? Its path (Enter to make one): '; read_reply key
  key="${key/#\~/$HOME}"
  if [[ -z "$key" ]]; then
    if (( HAVE_GCLOUD )); then
      run_quiet gcloud services enable androidpublisher.googleapis.com --project="$PROJECT" || return 1
      gcloud iam service-accounts describe "$email" --project="$PROJECT" >/dev/null 2>&1 \
        || run_quiet gcloud iam service-accounts create "$PLAY_SA_NAME" --project="$PROJECT" --display-name="EAS Submit to Google Play" || return 1
      existing="$(gcloud iam service-accounts keys list --iam-account="$email" --project="$PROJECT" --managed-by=user --format='value(name)' 2>/dev/null | wc -l | tr -d ' ')"
      if (( existing > 0 )); then
        echo "   $email already has $existing key(s). A key's JSON downloads only when it is made, so give that file's path above if you kept it."
        ask_yes "   Make another key anyway?" || return 2
      fi
      key="$WORK/play-key.json"
      run_quiet gcloud iam service-accounts keys create "$key" --iam-account="$email" --project="$PROJECT" || return 1
      ok "Made a key for $email (in a private temp folder, deleted when this script ends)"
    else
      echo "   Turn on the Google Play Android Developer API (Enable):"
      open_url "https://console.cloud.google.com/apis/library/androidpublisher.googleapis.com?project=$PROJECT"
      echo "   Then Service accounts → Create service account:"
      open_url "https://console.cloud.google.com/iam-admin/serviceaccounts?project=$PROJECT"
      copy_each "Service account name" "$PLAY_SA_NAME"
      echo "   → Create and continue → Done (no project role) → open it → Keys → Add key → Create new key → JSON → Create."
      wait_user "   Downloaded the JSON key?" || return 2
      printf '   Its path: '; read_reply key; key="${key/#\~/$HOME}"
    fi
  fi
  [[ -f "$key" ]] || { echo "✗ No file at $key." >&2; return 1; }
  email="$(node -e 'process.stdout.write(require(process.argv[1]).client_email||"")' "$key" 2>/dev/null || true)"
  echo "   Invite it in Play Console (Google offers this only there): Users and permissions → Invite new users"
  open_url "https://play.google.com/console/users-and-permissions"
  copy_each "Email address" "$email"
  echo "   → App permissions → Add app → Waybi → tick: Releases (Release apps to testing tracks; Manage testing tracks and edit"
  echo "     tester lists), Draft apps, App access (view) → Apply → Invite user."
  wait_user "   Invited?" || return 2
  until PLAY_KEY_PATH="$key" release_tool checkAccess.ts play; do
    printf '   A new invite can take a few minutes. Enter to try again, s to go on anyway, q to stop: '; read_reply answer
    [[ "$answer" =~ ^[Ss] ]] && break
    [[ "$answer" =~ ^[Qq] ]] && return 1
  done
  echo "   Give the key to EAS. In the menu: production → Google Service Account → Manage your Google Service Account Key for"
  echo "   Play Store Submissions → Set up a Google Service Account Key → Upload a new key → path: $key"
  echo "   (If EAS says it found a google-services.json, that's the app's Firebase file: type the path above anyway.)"
  eas_app credentials --platform android || true
  read_creds
  (( CREDS_READ )) || return 2
  eas_play_done
}

# ---------------------------------------------------------------- 16. Play's signing key in Firebase

signing_clicks() {
  echo "   Google signs the Play build with its own key, so Firebase must know that key, or Google sign-in and App Check"
  echo "   fail on the Play install."
  open_url "https://play.google.com/console"
  signing_keys_in_firebase || return 1
  echo "   Firebase → App Check → Apps → Android $BUNDLE_ID → Play Integrity → Save (it uses the SHA-256 just added);"
  echo "   iOS $BUNDLE_ID → App Attest → Save."
  open_url "https://console.firebase.google.com/project/$PROJECT/appcheck/apps"
  wait_user "   Done?" || return 2
  echo "   Updating google-services.json here, on EAS and on GitHub (it now carries the sign-in client for each key)…"
  firebase apps:sdkconfig ANDROID "$(firebase_android_app)" --project "$PROJECT" 2>/dev/null >"$WORK/google-services.json" \
    && node -e 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))' "$WORK/google-services.json" \
    && cp "$WORK/google-services.json" "$APP_DIR/google-services.json" || { echo "✗ Couldn't download google-services.json from Firebase." >&2; return 1; }
  FORCE=1
  eas_env_run || return 1
  ci_files_run || return 1
}
signing_done() { console_done 16 "Play's app signing key in Firebase"; }
signing_run() { console_step 16 signing_clicks; }

# ---------------------------------------------------------------- 17. Phone numbers in Firebase Authentication

auth_config() {
  local token
  (( HAVE_GCLOUD )) && token="$(gcloud auth print-access-token 2>/dev/null)" || return 1
  curl -sf -H "Authorization: Bearer $token" -H "x-goog-user-project: $PROJECT" \
    "https://identitytoolkit.googleapis.com/admin/v2/projects/$PROJECT/config"
}
# What phone sign-in still lacks, one line each; nothing when it is ready.
phone_gaps() {
  node -e 'let s="";process.stdin.on("data",(d)=>{s+=d}).on("end",()=>{const c=JSON.parse(s);const r=((c.smsRegionConfig||{}).allowlistOnly||{}).allowedRegions||[];
    const gaps=[!((c.signIn||{}).phoneNumber||{}).enabled&&"the Phone provider is off",
      !(r.length===1&&r[0]==="US")&&"texts aren'\''t limited to United States numbers",
      (c.signIn||{}).allowDuplicateEmails===true&&"accounts with the same email aren'\''t linked"].filter(Boolean);
    process.stdout.write(gaps.join("\n"))})'
}
phone_done() {
  local config gaps
  if config="$(auth_config)"; then
    gaps="$(phone_gaps <<<"$config")" || { info "Couldn't read Firebase's sign-in settings."; return 1; }
    if [[ -z "$gaps" ]]; then ok "Phone sign-in is on, texts go only to US numbers, and one email is one account"; return 0; fi
    if (( CHECK )); then problem "Phone sign-in isn't ready: $(tr '\n' ';' <<<"$gaps" | sed 's/;$//; s/;/; /g')" "npm run release:setup turns it on"
    else info "Not ready: $(tr '\n' ';' <<<"$gaps" | sed 's/;$//; s/;/; /g')."; fi
    return 1
  fi
  console_done 17 "Phone sign-in in Firebase Authentication"
}
phone_clicks() {
  open_url "https://console.firebase.google.com/project/$PROJECT/authentication/providers"
  echo "   Add new provider → Phone → Enable → Save."
  echo
  open_url "https://console.firebase.google.com/project/$PROJECT/authentication/settings"
  echo "   SMS region policy → Allow → United States only → Save."
  echo "   User account linking → Link accounts that use the same email (leave it if already picked)."
  wait_user "   Done?" || return 2
}
phone_run() {
  echo "   Firebase charges about \$0.01 a text in the US, and the first 10 a day are free."
  if ! auth_config >/dev/null; then console_step 17 phone_clicks; return; fi
  echo "   This turns on the Phone provider, allows texts only to United States numbers, and keeps one account per email."
  ask_yes_default "   Turn phone sign-in on now?" || return 2
  local token body='{"signIn":{"phoneNumber":{"enabled":true},"allowDuplicateEmails":false},"smsRegionConfig":{"allowlistOnly":{"allowedRegions":["US"]}}}'
  token="$(gcloud auth print-access-token 2>/dev/null)" || return 1
  curl -sf -X PATCH -H "Authorization: Bearer $token" -H "x-goog-user-project: $PROJECT" -H "Content-Type: application/json" \
    "https://identitytoolkit.googleapis.com/admin/v2/projects/$PROJECT/config?updateMask=signIn.phoneNumber.enabled,signIn.allowDuplicateEmails,smsRegionConfig" \
    -d "$body" >/dev/null || { echo "✗ Firebase refused the change (Identity Toolkit config). Nothing else was changed." >&2; return 1; }
  [[ -z "$(auth_config | phone_gaps)" ]] || { echo "✗ The change didn't stick; check Authentication → Sign-in method in the console." >&2; return 1; }
  ok "Phone sign-in is on, for US numbers only"
}

# ---------------------------------------------------------------- 18. APNs key in Firebase (iPhone phone sign-in)

apns_clicks() {
  echo "   Firebase sends an iPhone a silent push to check it before texting a sign-in code."
  echo "   Without this key, iPhones see a web check (reCAPTCHA) first."
  echo
  echo "   One APNs key serves every app on your Apple team, and Apple allows only two."
  echo "   So reuse the one you made for Angelia."
  local keys; keys="$(find "$HOME/Downloads" "$HOME/Desktop" "$HOME/Documents" -maxdepth 3 -name 'AuthKey_*.p8' 2>/dev/null || true)"
  if [[ -n "$keys" ]]; then echo "   Key files on this Mac:"; sed 's/^/     /' <<<"$keys"; fi
  echo
  open_url "https://developer.apple.com/account/resources/authkeys/list"
  echo "   Find the key whose Services column lists Apple Push Notifications service (APNs)."
  echo "   Its Key ID shows under its name, and is the part of its file name after AuthKey_."
  if ! ask_yes_default "   Is that key's .p8 file on this Mac?"; then
    echo "   Apple lets you download a key only once, so revoke that key (it stops Angelia's pushes until you upload the new one there too),"
    echo "   then make a new one: + → tick Apple Push Notifications service (APNs) → Configure"
    echo "   → Sandbox & Production, Team Scoped → Save → Continue → Confirm → Download → Done."
    copy_each "Key Name" "Moondreams push"
  fi
  echo
  open_url "https://console.firebase.google.com/project/$PROJECT/settings/cloudmessaging"
  echo "   Apple app configuration → $BUNDLE_ID → APNs authentication key → Upload."
  echo "   Pick the .p8, type its Key ID, and your Team ID if it asks."
  echo "   (Team ID: developer.apple.com/account → Membership details.)"
  wait_user "   Done?" || return 2
}
apns_done() { console_done 18 "The APNs key in Firebase"; }
apns_run() { console_step 18 apns_clicks; }

# ---------------------------------------------------------------- 19. Release preflight (read-only)

preflight() {
  local config_version constant_version tag out
  config_version="$(grep -oE "version: '[0-9]+\.[0-9]+\.[0-9]+'" "$APP_DIR/app.config.js" | head -1 | grep -oE '[0-9.]+[0-9]' || true)"
  constant_version="$(grep -oE "APP_VERSION = '[0-9]+\.[0-9]+\.[0-9]+'" "$APP_DIR/src/constants/version.ts" | grep -oE '[0-9.]+[0-9]' || true)"
  if [[ -n "$config_version" && "$config_version" == "$constant_version" ]]; then ok "app.config.js and APP_VERSION agree on $config_version"
  else problem "app.config.js ($config_version) and APP_VERSION ($constant_version) differ; the release stops at its first step" "make them match"; fi
  if [[ -x "$TSX" ]]; then
    if out="$(APP_VERSION="$config_version" release_tool checkWhatsNew.ts 2>&1)"; then ok "${out#✓ }"; else problem "${out#✗ }"; fi
  fi
  tag="$APP-mobile-v$config_version"
  if git ls-remote --exit-code --tags origin "refs/tags/$tag" >/dev/null 2>&1; then
    info "$tag is tagged: a merge now pools, or ships over the air with the ota label; bump the version to release."
  else
    info "$tag isn't tagged: the next merge touching native/$APP releases $config_version to TestFlight and Play internal testing."
  fi
  if git -C "$ROOT" fetch origin main --quiet 2>/dev/null && git -C "$ROOT" cat-file -e "origin/main:native/$APP/eas-project.json" 2>/dev/null; then
    ok "eas-project.json is on main"
  elif [[ -n "$(project_id)" ]]; then
    problem "native/$APP/eas-project.json isn't on main yet, so the workflows can't reach the EAS project" \
      "commit it in a PR and merge it: git switch -c $APP-eas-project origin/main && git add native/$APP/eas-project.json && git commit -m 'Waybi: link the EAS project' && gh pr create --fill"
    info "Merging that PR is the first release once everything above is set up."
  fi
  if (( HAVE_EAS )); then
    local platform
    for platform in ios android; do
      if eas_app config --platform "$platform" --profile production --non-interactive --json >/dev/null 2>"$WORK/config.err"; then ok "eas config resolves the production profile for $platform"
      else problem "eas config can't resolve production for $platform: $(grep -vE '^\s*$|eas-cli|upgrade|★' "$WORK/config.err" | head -n2 | tr '\n' ' ')"; fi
    done
  fi
}

# ---------------------------------------------------------------- run

step 1 "Firebase config files here" files_here_done files_here_run
step 2 "The EAS project ($EXPO_FULL_NAME)" eas_project_done eas_project_run
step 3 "EXPO_TOKEN GitHub secret" expo_token_done expo_token_run
if (( ! CHECK )) && [[ -z "$EXPO_TOKEN_VALUE" ]] && (( HAVE_EAS )) && [[ -z "$(expo_session)" ]]; then
  echo
  echo "The next checks read EAS's credentials with an Expo token for a moment (it isn't saved)."
  prompt_secret EXPO_TOKEN_VALUE "Paste one with access to $EXPO_FULL_NAME, or Enter to skip those checks:"
  [[ -z "$EXPO_TOKEN_VALUE" ]] || expo_token_works "$EXPO_TOKEN_VALUE" || { info "That token can't read $EXPO_FULL_NAME, so those checks are skipped."; EXPO_TOKEN_VALUE=""; }
fi
read_creds
step 4 "Firebase config files on EAS (production)" eas_env_done eas_env_run
step 5 "Firebase config files on GitHub" ci_files_done ci_files_run
step 6 "The deploy account can write the update prompt" gate_writer_done gate_writer_run
step 7 "EAS build credentials (iOS certificate, Android keystore)" build_creds_done build_creds_run
step 8 "The App Store Connect app and ${PREFIX}_ASC_APP_ID" asc_app_done asc_app_run
step 9 "The App Store Connect API key" asc_key_done asc_key_run
step 10 "The App Store Connect key on EAS" eas_asc_done eas_asc_run
step 11 "TestFlight group \"$TESTER_GROUP\" (optional)" testflight_done testflight_run
step 12 "The Play Console app" play_app_done play_app_run
step 13 "The first Android build, uploaded by hand" first_upload_done first_upload_run
step 14 "Internal testers on Google Play" testers_done testers_run
step 15 "The Google Play service account on EAS" eas_play_done eas_play_run
step 16 "Play's app signing key in Firebase (sign-in and App Check)" signing_done signing_run
step 17 "Phone sign-in in Firebase Authentication" phone_done phone_run
step 18 "The APNs key in Firebase (iPhone phone sign-in)" apns_done apns_run
CURRENT_STEP=19; CURRENT="the release preflight"
echo
echo "19. Release preflight"
preflight

# ---------------------------------------------------------------- 20. Releases on (last, only once everything else is in place)

DRY_RUN_CMD="gh workflow run mobile-release.yml --repo $REPO --ref main -f app=$APP -f dry_run=true"
workflow_on_main() { (( HAVE_GH )) && gh api "repos/$REPO/contents/.github/workflows/mobile-release.yml?ref=main" >/dev/null 2>&1; }
required_skipped() { [[ -n "$(grep -v -e '^11\. ' -e '^1[78]\. ' -e '^$' <<<"$SKIPPED_LIST" || true)" ]]; }
CURRENT_STEP=20; CURRENT="turning releases on"
echo
echo "20. Releases on (${PREFIX}_RELEASES)"
if (( ! HAVE_GH )); then
  problem "Can't read ${PREFIX}_RELEASES without gh" "brew install gh && gh auth login"
elif [[ "$(variable_value "${PREFIX}_RELEASES")" == on ]]; then
  ok "${PREFIX}_RELEASES is on: PRs touching native/$APP get store builds, and merges release or ship updates"
elif (( CHECK )); then
  problem "${PREFIX}_RELEASES isn't on, so the workflows skip $APP with a notice (green runs, nothing built or shipped)" \
    "npm run release:setup turns it on last, once everything above is in place"
elif [[ -n "$PROBLEMS" ]] || required_skipped; then
  info "Left off until everything above is done (the workflows skip $APP with a notice until then); run npm run release:setup again."
else
  if workflow_on_main; then
    echo "   Everything above is in place. First, a dry run on GitHub tests every secret and builds, submits and publishes nothing:"
    echo "   $DRY_RUN_CMD"
    if ask_yes "   Start that dry run now?"; then
      gh workflow run mobile-release.yml --repo "$REPO" --ref main -f app="$APP" -f dry_run=true
      sleep 5
      gh run watch --repo "$REPO" "$(gh run list --repo "$REPO" --workflow mobile-release.yml --limit 1 --json databaseId --jq '.[0].databaseId')" --exit-status \
        || { echo "✗ The dry run failed (its log is linked above), so releases stay off." >&2; exit 1; }
    fi
  fi
  echo "   Turning releases on means: the next ready PR touching native/$APP builds and submits to TestFlight and Play internal"
  echo "   testing, and the next merge touching it releases this version (or pools/ships an update once it is released)."
  if ask_yes "   Turn $APP releases on now (sets the ${PREFIX}_RELEASES repository variable to on)?"; then
    run_quiet gh variable set "${PREFIX}_RELEASES" --repo "$REPO" --body on || { echo "✗ Couldn't set ${PREFIX}_RELEASES (gh variable set failed)." >&2; exit 1; }
    ok "Set ${PREFIX}_RELEASES to on"; add DONE_LIST "20. Releases on (set up now)"
  else
    info "Left off. Run npm run release:setup again when you're ready; it asks again here."
  fi
fi

echo
echo "Summary"
[[ -n "$DONE_LIST" ]] && { echo "Done:"; printf '%s' "$DONE_LIST" | sed 's/^/  ✓ /'; }
[[ -n "$SKIPPED_LIST" ]] && { echo "Skipped for now (run npm run release:setup again to finish them):"; printf '%s' "$SKIPPED_LIST" | sed 's/^/  • /'; }
[[ -n "$PROBLEMS" ]] && { echo "Still open:"; printf '%s' "$PROBLEMS" | sed 's/^/  ✗ /'; }
if workflow_on_main; then
  echo "Test every secret from GitHub any time (builds, submits and publishes nothing, with releases on or off):"
  echo "  $DRY_RUN_CMD"
fi
echo "Check any time (read-only): npm run release:check"
if (( CHECK )); then [[ -z "$PROBLEMS" ]]; exit $?; fi
