# `gcloud auth list` keeps listing an account after its token expires, so only a real token proves a sign-in.
require_gcloud_login() {
  [[ "${GCLOUD_LOGIN_CHECKED:-}" == "1" ]] && return 0
  command -v gcloud >/dev/null 2>&1 || return 1
  if ! gcloud auth print-access-token >/dev/null 2>&1; then
    [[ -t 0 ]] || { echo "✗ gcloud is signed out or expired. Run: gcloud auth login" >&2; return 1; }
    echo "   gcloud is signed out or expired; signing in…"
    gcloud auth login --quiet || true
    gcloud auth print-access-token >/dev/null 2>&1 || { echo "✗ gcloud still isn't signed in. Run: gcloud auth login" >&2; return 1; }
  fi
  export GCLOUD_LOGIN_CHECKED=1
}
