#!/usr/bin/env bash
# Throwaway probe (#2022, Dec 30): per round, seconds from the network back to the database connected, to the pick
# confirmed by the server, and to the "Not sent yet" line gone, from the phone's log ($1). Prints the slowest too.
f=$1
python3 - "$f" <<'PY'
import re, sys, datetime
def t(line):
    m = re.match(r'(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)\.(\d+)', line)
    if not m: return None
    _, _, h, mi, s, ms = m.groups()
    return int(h)*3600 + int(mi)*60 + int(s) + int(ms[:3])/1000
rounds = []; cur = None
for line in open(sys.argv[1], errors='replace'):
    x = t(line)
    if x is None: continue
    if 'network back' in line:
        cur = {'back': x}; rounds.append(cur)
    elif cur is None: continue
    elif 'database connected' in line and 'db' not in cur: cur['db'] = x
    elif "Waybi's database: connected" in line and 'js' not in cur: cur['js'] = x
    elif 'confirmed by the server' in line and 'ok' not in cur: cur['ok'] = x
    elif 'not-sent line gone' in line and 'gone' not in cur: cur['gone'] = x
rows = [r for r in rounds if 'ok' in r or 'gone' in r]
def d(r, k): return f"{r[k]-r['back']:.1f}" if k in r else '-'
print("Round | database connected | app sees connected | pick confirmed | line gone (seconds after the network)")
worst = 0
for n, r in enumerate(rows, 1):
    print(f"{n} | {d(r,'db')} | {d(r,'js')} | {d(r,'ok')} | {d(r,'gone')}")
    if 'gone' in r: worst = max(worst, r['gone']-r['back'])
print(f"Rounds with a confirmation: {sum('ok' in r for r in rows)} of {len(rows)}; slowest line gone: {worst:.1f} s after the network.")
PY
