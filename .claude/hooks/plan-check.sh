#!/usr/bin/env bash
# PreToolUse hook on ExitPlanMode: sends a plan back before the owner sees it when
# it carries what the plan rules leave out (orchestrate "Writing a plan"). Plan
# mode's own template asks for files and verification, and it won once.

input=$(cat)

plan=$(echo "$input" | jq -r '.tool_input.plan // ""' 2>/dev/null)
if [[ -z "$plan" ]]; then
  newest=$(ls -t "$HOME"/.claude/plans/*.md 2>/dev/null | head -1)
  [[ -n "$newest" ]] || exit 0
  plan=$(cat "$newest")
fi

problems=()

if echo "$plan" | grep -qE '(^|[^A-Za-z])(src|docs|functions|scripts|\.claude|\.github)/|\.(tsx?|jsx?|json|sh|rules|css)\b'; then
  problems+=("names files or paths")
fi
if echo "$plan" | grep -q '`'; then
  problems+=("has code spans (code names belong in the PR, not the plan)")
fi
if echo "$plan" | grep -qiE '^#+ *(context|verification|build notes|files|critical files|implementation|testing|steps)\b'; then
  problems+=("has a section plan mode's template asks for (Context, Files, Verification, Build notes)")
fi
if echo "$plan" | grep -qE '^ {2,}[-*] '; then
  problems+=("has nested bullets")
fi
if ! echo "$plan" | grep -qiE "^#+ *How we.ll catch this next time" && (( $(echo "$plan" | wc -l) > 2 )); then
  problems+=("has no closing \"How we'll catch this next time\" section (the miss review: for each thing the owner raised, could a step have caught it, which, and what now does, each written for the general case with this one as its example; or one line saying nothing changes)")
fi
if ! echo "$plan" | grep -qiE '^[-*]? *\**platforms\**:' && (( $(echo "$plan" | wc -l) > 2 )); then
  problems+=("has no \"Platforms:\" line (web, mobile or both; for mobile, which of iOS and Android)")
fi
# A 🚩 question carries a worked example (a figure, a date or "for example") on its line or the three after it.
bare=$(echo "$plan" | awk '/🚩.*\?/ {flag=NR; text=$0; next} flag && NR<=flag+3 {text=text" "$0} flag && NR==flag+3 {if (text !~ /[0-9]|[Ff]or example|e\.g\./) n++; flag=0} END {if (flag && text !~ /[0-9]|[Ff]or example|e\.g\./) n++; print n+0}')
if (( bare > 0 )); then
  problems+=("has ${bare} 🚩 question(s) with no worked example of what the person sees under each answer (a figure, a date, \"for example\")")
fi
# The closing "How we'll catch this next time" section is required and doesn't count toward the limit.
words=$(echo "$plan" | sed -n "/^#\+ *How we'll catch this next time/q;p" | wc -w)
if (( words > 350 )); then
  problems+=("runs ${words} words (keep it under 350, readable in a minute)")
fi

(( ${#problems[@]} == 0 )) && exit 0

{
  echo "The plan isn't in the owner's shape yet. It:"
  printf -- '- %s\n' "${problems[@]}"
  echo "Rewrite it by orchestrate \"Writing a plan\": the idea, what the person will see or be able to do, the criteria when they matter, and 🚩 decisions with a recommendation, in plain words and flat bullets. A follow-up plan covers only the owner's last message. These rules replace plan mode's default template."
} >&2
exit 2
