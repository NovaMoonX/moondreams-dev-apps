# Sourced by the owner-run setup scripts so a re-run never walks the owner through what is already set up.
# Set SETUP_STATE_DIR first: it lives outside the repo and holds only confirmations and the items a step covered, never a value.
# Reads one typed line into the named variable, trimmed. On a terminal it first drops whatever reached it before the
# question (an Enter pressed while a long command ran, a terminal's reply to a program's query), so only what is typed now counts.
read_reply() {
  local _reply="" _saved
  if [[ -t 0 ]] && _saved="$(stty -g 2>/dev/null)"; then
    stty -icanon min 0 time 0 2>/dev/null && while [[ -n "$(dd bs=256 count=1 2>/dev/null)" ]]; do :; done
    stty "$_saved" 2>/dev/null || true
  fi
  IFS= read -r _reply || true
  _reply="${_reply//$'\r'/}"; _reply="${_reply#"${_reply%%[![:space:]]*}"}"; _reply="${_reply%"${_reply##*[![:space:]]}"}"
  printf -v "$1" '%s' "$_reply"
}
# Asks until the answer is y, yes, n, no or Enter (the default), so a stray character is never taken as an answer.
ask_choice() {
  local default="$1" question="$2" hint answer=""
  [[ "$default" == y ]] && hint="[Y/n]" || hint="[y/N]"
  while true; do
    printf '%s %s ' "$question" "$hint"; read_reply answer
    case "$(tr '[:upper:]' '[:lower:]' <<<"$answer")" in
      y|yes) return 0 ;;
      n|no) return 1 ;;
      "") [[ "$default" == y ]]; return ;;
      *) printf '   That read as "%s". Type y or n, then Enter.\n' "$(printf '%s' "$answer" | LC_ALL=C tr -c '[:print:]' '?')" ;;
    esac
  done
}
ask_yes() { ask_choice n "$1"; }
# For a question whose expected answer is yes (the step isn't done and this is how it gets done).
ask_yes_default() { ask_choice y "$1"; }
# Whether a list's items were ever recorded, so a first run can ask "already done?" instead of walking every item.
has_record() { [[ -f "$SETUP_STATE_DIR/$1" ]]; }
# The items of a list not yet recorded under that name, one per line.
missing_from() {
  local file="$SETUP_STATE_DIR/$1" item
  shift
  for item in "$@"; do grep -qxF -- "$item" "$file" 2>/dev/null || echo "$item"; done
}
record() {
  local file="$SETUP_STATE_DIR/$1"
  shift
  mkdir -p "$SETUP_STATE_DIR"
  touch "$file"
  printf '%s\n' "$@" | sort -u - "$file" >"$file.tmp"
  mv "$file.tmp" "$file"
}
