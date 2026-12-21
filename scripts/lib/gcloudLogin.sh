# Sourced by the owner-run scripts that call gcloud. `gcloud auth list` still shows an account after its token has expired, so this asks for a real token and offers a fresh sign-in when that fails. Returns 1 when gcloud is missing or still signed out, so a script that can fall back to console clicks carries on.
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
