#!/usr/bin/env python3
"""Which screens runs each screens runner takes, shared by measured time (Dec 28).

Before this, a spread run gave each of four runners one phone's whole pass over every changed flow, and #2020's 24
changed flows ran that pass past the 70-minute limit on three runners. Now every run, a (mode or phone, flow) pair, is
shared out by how long it took on today's runs (.maestro/screens/times.json), so a slow flow never fills one runner,
and there are only as many runners as the work needs: up to MAX_RUNNERS, aiming at BUDGET_MIN minutes of flows each.

The changes job asks for --count (how many screens runners), each runner for --part (its runs, in order), and the
closing check for --verify (every run ran exactly once). All three build the same plan from the same inputs:
  SCREENS_CHANGED  the PR's changed files (space separated), as mobile-qa.yml passes them
  ALL_SCREENS      true: every screens flow runs in light (all-screens label, a release or a test data change)
  DARK_SCREENS     true: each also runs dark
A run is written MODE|flow (light, dark) or PHONE|flow (fold-folded, fold-unfolded, three-button, oneplus-12).
Each runner starts with home in each mode, since it saves its test data after home (ciFlows.sh).
"""
import json
import math
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCREENS_DIR = HERE.parent / ".maestro" / "screens"
TIMES = SCREENS_DIR / "times.json"
# 11 to 14 minutes go to the build and the emulator before the first flow (#2020's six screens runners, Dec 28).
# Runners aren't equally fast: on #2022's run of Dec 30 (52687184154) one screens runner took 1.35 times its planned
# minutes for every flow alike, with no retries, and ran out of time with a run not started, while others took 0.83.
# So each share is sized for a runner 1.4 times slower than the times say: it must still end by ciFlows.sh's own
# deadline, 6 minutes before the 70-minute limit, which leaves the diagnostics room. A runner at the measured pace ends
# near minute 50 (END_BY_MIN).
SETUP_MIN = 14.0
DEADLINE_MIN = 70.0 - 6.0
SLOW_FACTOR = 1.4
BUDGET_MIN = (DEADLINE_MIN - SETUP_MIN) / SLOW_FACTOR
END_BY_MIN = SETUP_MIN + BUDGET_MIN
# Enough that every screens flow in light plus the changed ones on four phones fits with a slow runner (#2022 needs
# nine); the rest is room for more flows. The matrix (mobile-qa.yml) and ciParts.sh list the same parts.
MAX_RUNNERS = 11
# The screens parts' job limit is 70 minutes (Nova, Dec 23; mobile-qa.yml), build and emulator included: a share past
# this many minutes of flows can't finish in it.
HARD_MIN = 70.0 - SETUP_MIN
SWITCH_MIN = 0.4  # changing the emulator to another phone
# A flow with no measured time yet: counted high, since a new flow counted at 2.5 that took 3.5 to 7.5 sent a runner
# past the 70 minutes on #2022 (Dec 29). Once it has run, times.json gets its real time.
DEFAULT_MIN = 5.0
PHONES = ["fold-folded", "fold-unfolded", "three-button", "oneplus-12"]
AGAIN = "whats-new-again"  # five starts of .maestro/ci/whats-new-again.yaml on the unfolded Fold 8
PARTS = ["screens"] + [f"screens-{n}" for n in range(2, MAX_RUNNERS + 1)]


def flows_in_repo():
    return sorted(p.stem for p in SCREENS_DIR.glob("*.yaml") if not p.name.endswith(".after-theme.yaml"))


def changed_flows(changed):
    out = []
    for f in changed.split():
        name = Path(f).name
        if "/.maestro/screens/" not in f or "/lib/" in f or not name.endswith(".yaml"):
            continue
        flow = name[: -len(".after-theme.yaml")] if name.endswith(".after-theme.yaml") else name[: -len(".yaml")]
        if (SCREENS_DIR / f"{flow}.yaml").exists() and flow not in out:
            out.append(flow)
    return out


def inputs(env):
    changed = env.get("SCREENS_CHANGED", "")
    all_screens = env.get("ALL_SCREENS", "false") == "true"
    modes = ["light"] + (["dark"] if env.get("DARK_SCREENS", "false") == "true" else [])
    changed_list = changed_flows(changed)
    screens = flows_in_repo() if all_screens else list(changed_list)
    if not screens:
        return modes, [], []
    if (SCREENS_DIR / "home.yaml").exists():
        screens = ["home"] + [n for n in screens if n != "home"]
    device_screens = [n for n in screens if n in changed_list or n in ("home", "tab-bar")]
    return modes, screens, device_screens


def times():
    try:
        return {k: v for k, v in json.loads(TIMES.read_text()).items() if not k.startswith("_")}
    except (OSError, ValueError):
        return {}


def cost(item, table):
    kind, flow = item.split("|", 1)
    if flow == AGAIN:
        return 5 * 1.0
    entry = table.get(flow, {})
    light = entry.get("light")
    device = entry.get("device")
    if kind in ("light", "dark"):
        return light or device or DEFAULT_MIN
    return device or light or DEFAULT_MIN


def all_items(modes, screens, device_screens):
    """Every run but home's light and dark runs, which each runner makes once at its start."""
    items = [f"{m}|{n}" for m in modes for n in screens if n != "home"]
    for phone in PHONES:
        these = list(device_screens)
        if phone == "fold-folded" and (SCREENS_DIR / "keyboard-fields.yaml").exists() and "keyboard-fields" not in these:
            these.append("keyboard-fields")
        items += [f"{phone}|{n}" for n in these]
        if phone == "fold-unfolded" and "whats-new" in device_screens:
            items.append(f"{phone}|{AGAIN}")
    return items


def share(n, modes, screens, device_screens, table):
    """Longest first, each to the runner with the least so far; then each runner's runs in a fixed order."""
    home = [f"{m}|home" for m in modes] if "home" in screens else []
    loads = [sum(cost(i, table) for i in home) for _ in range(n)]
    parts = [[] for _ in range(n)]
    order = all_items(modes, screens, device_screens)
    rank = {item: k for k, item in enumerate(order)}
    for item in sorted(order, key=lambda i: (-cost(i, table), rank[i])):
        k = min(range(n), key=lambda r: (loads[r], r))
        parts[k].append(item)
        phone = item.split("|", 1)[0]
        new_phone = phone in PHONES and not any(x.split("|", 1)[0] == phone for x in parts[k][:-1])
        loads[k] += cost(item, table) + (SWITCH_MIN if new_phone else 0)
    # In each runner: home first, then each mode or phone's runs together (one switch each), longest first, with the
    # phone whose longest run is longest first, so a runner short of time leaves only its shortest runs unstarted.
    ordered = []
    for p in parts:
        groups = {}
        for item in p:
            groups.setdefault(item.split("|", 1)[0], []).append(item)
        for kind in groups:
            groups[kind].sort(key=lambda i: (-cost(i, table), rank[i]))
        light = [k for k in modes if k in groups]
        phones = sorted((k for k in groups if k not in modes), key=lambda k: (-cost(groups[k][0], table), PHONES.index(k)))
        ordered.append(home + [i for k in light + phones for i in groups[k]])
    return ordered, loads


def needed(modes, screens, device_screens, table):
    """How many runners would end every share by END_BY_MIN, with no cap (for the message when it's over the cap)."""
    for n in range(1, 4 * MAX_RUNNERS + 1):
        if max(share(n, modes, screens, device_screens, table)[1]) <= BUDGET_MIN:
            return n
    return None


def plan(env):
    modes, screens, device_screens = inputs(env)
    if not screens:
        return {}, []
    table = times()
    for n in range(1, MAX_RUNNERS + 1):
        parts, loads = share(n, modes, screens, device_screens, table)
        if max(loads) <= BUDGET_MIN or n == MAX_RUNNERS:
            return dict(zip(PARTS, parts)), loads
    raise AssertionError("unreachable")


def main(argv):
    env = os.environ
    if len(argv) >= 2 and argv[1] == "--count":
        parts, loads = plan(env)
        print(len(parts))
        if loads and max(loads) > BUDGET_MIN:
            modes, screens, device_screens = inputs(env)
            n = needed(modes, screens, device_screens, times())
            print(
                f"::warning::The screens runs need {n} runners to end by minute {END_BY_MIN:.0f}; with {MAX_RUNNERS},"
                f" the longest share is about {max(loads):.0f} minutes of flows, ending near minute"
                f" {max(loads) + SETUP_MIN:.0f} of the {70}.",
                file=sys.stderr,
            )
        if loads and max(loads) > HARD_MIN:
            runs = sum(len(v) for v in parts.values())
            print(
                f"::error::Too many screens runs for {MAX_RUNNERS} runners: {runs} runs, about {max(loads):.0f} minutes"
                f" of flows each, past the job's limit. Split the PR so fewer screens flows change at once.",
                file=sys.stderr,
            )
            return 3
        return 0
    if len(argv) >= 3 and argv[1] == "--part":
        parts = plan(env)[0]
        if argv[2] == "all":
            modes, screens, device_screens = inputs(env)
            items = parts and share(1, modes, screens, device_screens, times())[0][0]
            print("\n".join(items or []))
        else:
            print("\n".join(parts.get(argv[2], [])))
        return 0
    if len(argv) >= 2 and argv[1] == "--loads":
        parts, loads = plan(env)
        for part, load in zip(parts, loads):
            print(f"{part}: {len(parts[part])} runs, about {load:.0f} min of flows")
        return 0
    if len(argv) >= 3 and argv[1] == "--verify":
        # Each runner writes the runs it really made (ran-<part>.txt, ciFlows.sh). Every planned run must be there
        # exactly once, and nothing else.
        parts = plan(env)[0]
        folder = Path(argv[2])
        bad = []
        for part, items in parts.items():
            path = folder / f"ran-{part}.txt"
            ran = path.read_text().split("\n") if path.exists() else []
            ran = [r for r in ran if r]
            for item in items:
                if ran.count(item) != 1:
                    bad.append(f"{part}: {item} ran {ran.count(item)} times")
            for item in set(ran) - set(items):
                bad.append(f"{part}: {item} ran but wasn't in the plan")
        for extra in sorted(folder.glob("ran-*.txt")):
            if extra.stem[len("ran-"):] not in parts:
                bad.append(f"{extra.name}: a runner the plan doesn't have")
        for line in bad:
            print(f"::error::Screens run missing or doubled: {line}")
        if not bad:
            total = sum(len(v) for v in parts.values())
            print(f"Every planned screens run ran exactly once ({total} runs on {len(parts)} runners).")
        return 1 if bad else 0
    print("usage: ciScreensPlan.py --count | --part PART | --loads | --verify FOLDER", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
