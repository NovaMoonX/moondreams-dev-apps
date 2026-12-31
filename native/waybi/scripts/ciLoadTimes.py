#!/usr/bin/env python3
"""How long Waybi's screens took to show, from the app's own "[load]" lines (src/debug/loadTime.ts).

  ciLoadTimes.py check <used.log> <fresh.log> <limits.json> [<out.json>]
      The tabs check (scripts/ciLoadTime.sh): the middle time of each tab's first open and of its returns, on a phone
      with weeks of data (used.log) and, in the same run, a fresh one (fresh.log). Fails (exit 1) when a used phone's
      middle is more than addedMs slower than the fresh one's (the same emulator, so its own speed cancels out), or
      over the loose limitMs; says so, without failing, when one is much slower than the last release.
      Prints a table for the job's summary and the PR's comment, and writes this run's middles to <out.json>, which a
      release copies into the limits file's "release" (docs/waybi/release-checklist.md).
  ciLoadTimes.py table <log>
      The same table for the screens flows' lines, with no limits: what a PR that changes a screen shows (its
      "**Load time:**" line, scripts/checks/waybiPrSections.ts).

Nova, Dec 31: "Tab loads or screen loads should never be slow." Going back to the Map tab was slow on 0.1.8.
"""
import json
import re
import sys

LINE = re.compile(r"\[load\] (\S+) (first|return) (\d+) ms")
# The Map tab's own line (src/debug/mapTiming.ts, #2078): to the map fully drawn, which the second frame after focus
# comes before, so it stands for the map where it's there.
MAP_LINE = re.compile(r"\[MapTiming\] (open|return) (\d+)ms")


def loads(text):
    """{(screen, kind): [ms, ...]} in the order logged."""
    out = {}
    for name, kind, ms in LINE.findall(text):
        out.setdefault((name, kind), []).append(int(ms))
    drawn = MAP_LINE.findall(text)
    if drawn:
        out = {key: v for key, v in out.items() if key[0] != "map"}
        returns = 0
        for kind, ms in drawn:
            # The first return comes straight after the open, before the map has been hidden long, and takes about
            # 0.3 s whatever the phone holds (#2078's runs, Dec 31): it says nothing, so it's left out.
            if kind == "return":
                returns += 1
                if returns == 1:
                    continue
            out.setdefault(("map", "first" if kind == "open" else "return"), []).append(int(ms))
    return out


def middle(values):
    ordered = sorted(values)
    return ordered[(len(ordered) - 1) // 2]


def going(kind):
    return "going back" if kind == "return" else "first open"


def table(found, limits=None, fresh=None):
    """The table, what fails and what's only named. fresh: the same run's times on a phone with no kept data."""
    limits = limits or {}
    head = "| Screen | Open | Times | Middle | Most |" + (" Fresh phone | Added |" if fresh is not None else "") + " Limit | Last release |"
    rows = [head, "|" + " --- |" * (head.count("|") - 1)]
    problems, notes = [], []
    release = limits.get("release", {})
    slower = limits.get("slowerThanRelease", {})
    for (name, kind), values in sorted(found.items()):
        mid, most = middle(values), max(values)
        limit = limits.get("limitMs", {}).get(kind)
        before = release.get("loads", {}).get(f"{name} {kind}")
        cells = [name, "going back" if kind == "return" else "first", str(len(values)), f"{mid} ms", f"{most} ms"]
        if fresh is not None:
            base = fresh.get((name, kind))
            added_max = limits.get("addedMs", {}).get(kind)
            if base:
                added = mid - middle(base)
                cells += [f"{middle(base)} ms", f"{added:+d} ms"]
                if added_max is not None and added > added_max:
                    # "addedFails": false names it in the run and the PR's comment without failing: for 0.1.9 the
                    # emulator's noise was as big as the gap (mobile-design.md "Screens show fast").
                    (problems if limits.get("addedFails", True) else notes).append(f"{name}, {going(kind)}: {added} ms slower with a used phone's data than a fresh phone's ({mid} against {middle(base)} ms), over the {added_max} ms allowed")
            else:
                cells += ["-", "-"]
        if limit is not None and mid > limit:
            problems.append(f"{name}, {going(kind)}: {mid} ms, over the {limit} ms limit")
        if before and mid > before * slower.get("factor", 1.5) and mid - before > slower.get("addedMs", 300):
            notes.append(f"{name}, {going(kind)}: {mid} ms, against {before} ms on {release.get('version', 'the last release')}")
        cells += [f"{limit} ms" if limit is not None else "-", f"{before} ms" if before else "-"]
        rows.append("| " + " | ".join(cells) + " |")
    return "\n".join(rows), problems, notes


def read(path):
    return loads(open(path, encoding="utf-8", errors="replace").read())


def main(argv):
    if len(argv) >= 3 and argv[1] == "table":
        found = read(argv[2])
        if found:
            print(table(found)[0])
        return 0
    if len(argv) >= 5 and argv[1] == "check":
        found, fresh, limits = read(argv[2]), read(argv[3]), json.load(open(argv[4]))
        if not found:
            print("::error::Waybi logged no screen load times, so the tabs check couldn't run.")
            return 1
        want = [tuple(w.split(" ", 1)) for w in limits.get("expect", [])]
        missing = [f"{n} {k} (used phone)" for n, k in want if (n, k) not in found]
        missing += [f"{n} {k} (fresh phone)" for n, k in want if k == "return" and (n, k) not in fresh]
        text, problems, notes = table(found, limits, fresh)
        print(text)
        for item in missing:
            print(f"::error::No load time for {item}: the tabs flow never measured it.")
        for line in problems:
            print(f"::error::Too slow to show: {line}.")
        for line in notes:
            kind = "Slower with a used phone's data" if "used phone" in line else "Much slower than the last release"
            print(f"::warning::{kind}: {line}.")
        if len(argv) >= 6:
            json.dump({f"{n} {k}": middle(v) for (n, k), v in sorted(found.items())}, open(argv[5], "w"), indent=2)
        return 1 if problems or missing else 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
