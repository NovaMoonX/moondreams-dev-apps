#!/usr/bin/env bash
# Cutting the phone off from the test servers, for flows about having no signal (level, not-sent, circle-badge, and
# visits-offline once it's on main). Sourced by scripts/ciFlows.sh.
#
# Airplane mode alone isn't enough on the emulator (#1979, Dec 28): the database connection can run through
# `adb reverse tcp:9000` (ciFlows.sh) or an already-open socket to 10.0.2.2, and neither is cut by airplane mode, so a
# change "made offline" still reached the server. This blocks the phone's own traffic to the Firebase emulators at the
# network: every port on 10.0.2.2 but Metro's 8081, and the phone's own 127.0.0.1:9000 that adb forwards, with a reset
# so open connections fail too. It catches the tracking service's own sending as well as the app's.
#
# A flow asks for it over HTTP (Maestro's runScript can call the runner): lib/net.js posts to NET_CUT_PORT, served by
# net_helper below, which runs the commands on the phone. Every flow ends with the network back (net_restore after
# each flow in ciFlows.sh, and onFlowComplete in the flows), whatever happened.

NET_CUT_PORT=${NET_CUT_PORT:-8099}
NET_CUT_RULES=(
  "OUTPUT -d 10.0.2.2 -p tcp ! --dport 8081 -j REJECT --reject-with tcp-reset"
  "OUTPUT -d 127.0.0.1 -p tcp --dport 9000 -j REJECT --reject-with tcp-reset"
)

# Runs one command as root on the phone (google_apis emulator images have su for the shell user).
net_root() { adb shell su 0 "$@"; }

net_cut() {
  local rule
  net_restore >/dev/null 2>&1 || true
  for rule in "${NET_CUT_RULES[@]}"; do
    # shellcheck disable=SC2086
    net_root iptables -I $rule || { echo "::error::Couldn't cut the phone off from the test servers (iptables)."; return 1; }
  done
  echo "Network: the phone is cut off from the test servers (Metro still reachable)."
}

net_restore() {
  local rule
  for rule in "${NET_CUT_RULES[@]}"; do
    # Remove every copy of the rule, in case a flow asked twice.
    # shellcheck disable=SC2086
    while net_root iptables -C $rule >/dev/null 2>&1; do net_root iptables -D $rule >/dev/null 2>&1 || break; done
  done
}

# Whether a cut is in place now: "cut" or "open".
net_state() {
  # shellcheck disable=SC2086
  if net_root iptables -C ${NET_CUT_RULES[0]} >/dev/null 2>&1; then echo cut; else echo open; fi
}

# A small HTTP server on the runner, for the flows: POST /cut, POST /restore, GET /state, and POST /cleared/<what>,
# which prints to the job log how long <what> took to clear after the last restore (a slow database reconnect is
# a known wait, #1990, so the flows wait long and the log keeps the real time). Started once per job.
net_helper() {
  NET_CUT_SCRIPT="${BASH_SOURCE[0]}" python3 - "$NET_CUT_PORT" <<'PY' &
import http.server, os, subprocess, sys, time
restored = [None]
port = int(sys.argv[1])
script = os.environ["NET_CUT_SCRIPT"]
def run(fn):
    out = subprocess.run(["bash", "-c", f"source '{script}' && {fn}"], capture_output=True, text=True)
    return out.returncode, (out.stdout + out.stderr).strip()
class Handler(http.server.BaseHTTPRequestHandler):
    def reply(self, code, text):
        body = text.encode()
        self.send_response(code); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_POST(self):
        if self.path.startswith("/cleared/"):
            what = self.path[len("/cleared/"):].replace("-", " ")
            took = "unknown" if restored[0] is None else f"{time.monotonic() - restored[0]:.1f} s"
            print(f"::notice::{what} cleared {took} after the signal came back", flush=True)
            return self.reply(200, took)
        if self.path == "/restore": restored[0] = time.monotonic()
        fn = {"/cut": "net_cut", "/restore": "net_restore && net_state"}.get(self.path)
        if not fn: return self.reply(404, "unknown")
        rc, out = run(fn)
        self.reply(200 if rc == 0 else 500, out.splitlines()[-1] if out else ("cut" if self.path == "/cut" else "open"))
    def do_GET(self):
        if self.path != "/state": return self.reply(404, "unknown")
        rc, out = run("net_state"); self.reply(200 if rc == 0 else 500, out)
    def log_message(self, *args): pass
http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
PY
  NET_HELPER_PID=$!
  sleep 1
}
