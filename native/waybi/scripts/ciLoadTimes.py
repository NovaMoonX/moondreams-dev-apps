#!/usr/bin/env python3
"""How long Waybi's screens took to show, from the app's own "[load]" lines (src/debug/loadTime.ts).

  ciLoadTimes.py check <log> <limits.json> [<out.json>]
      The tabs check (scripts/ciLoadTime.sh): the middle time of each screen's first open and of its returns. Fails
      (exit 1) when one is over its limit; says so, without failing, when one is much slower than the last release.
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


def loads(text):
    """{(screen, kind): [ms, ...]} in the order logged."""
    out = {}
    for name, kind, ms in LINE.findall(text):
        out.setdefault((name, kind), []).append(int(ms))
    return out


def middle(values):
    ordered = sorted(values)
    return ordered[(len(ordered) - 1) // 2]


def table(found, limits=None):
    rows = ["| Screen | Open | Times | Middle | Most | Limit | Last release |", "| --- | --- | --- | --- | --- | --- | --- |"]
    problems, notes = [], []
    release = (limits or {}).get("release", {})
    for (name, kind), values in sorted(found.items()):
        mid, most = middle(values), max(values)
        limit = (limits or {}).get("limitMs", {}).get(kind)
        before = release.get("loads", {}).get(f"{name} {kind}")
        if limit is not None and mid > limit:
            problems.append(f"{name}, {'going back' if kind == 'return' else 'first open'}: {mid} ms, over the {limit} ms limit")
        slower = (limits or {}).get("slowerThanRelease", {})
        if before and mid > before * slower.get("factor", 1.5) and mid - before > slower.get("addedMs", 300):
            notes.append(f"{name}, {'going back' if kind == 'return' else 'first open'}: {mid} ms, against {before} ms on {release.get('version', 'the last release')}")
        rows.append(
            f"| {name} | {'going back' if kind == 'return' else 'first'} | {len(values)} | {mid} ms | {most} ms | "
            f"{f'{limit} ms' if limit is not None else '-'} | {f'{before} ms' if before else '-'} |"
        )
    return "\n".join(rows), problems, notes


def main(argv):
    if len(argv) >= 3 and argv[1] == "table":
        found = loads(open(argv[2], encoding="utf-8", errors="replace").read())
        if found:
            print(table(found)[0])
        return 0
    if len(argv) >= 4 and argv[1] == "check":
        found = loads(open(argv[2], encoding="utf-8", errors="replace").read())
        limits = json.load(open(argv[3]))
        if not found:
            print("::error::Waybi logged no screen load times, so the tabs check couldn't run.")
            return 1
        missing = [want for want in limits.get("expect", []) if tuple(want.split(" ", 1)) not in found]
        text, problems, notes = table(found, limits)
        print(text)
        for want in missing:
            print(f"::error::No load time for {want}: the tabs flow never measured it.")
        for line in problems:
            print(f"::error::Too slow to show: {line}.")
        for line in notes:
            print(f"::warning::Much slower than the last release: {line}.")
        if len(argv) >= 5:
            json.dump({f"{n} {k}": middle(v) for (n, k), v in sorted(found.items())}, open(argv[4], "w"), indent=2)
        return 1 if problems or missing else 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
