#!/usr/bin/env python3
"""Puts ready PRs together on one branch for one full phone run (a merge train), for the build lane.

The repo is a user's, so GitHub's merge queue isn't offered, and each merge otherwise puts every other open PR behind
main and costs it another phone run (Dec 28). This script only builds the branch and opens its PR: it never merges.

It refuses a PR, naming why, when:
- one of its items for Nova (a `- [ ]` line tagged `(who: owner)` or `(who: Nova)`, in its body or a status comment)
  is still unanswered, or ticked without her own words quoted on it (Nova, Dec 28: "..."), since the train copies
  answers from each PR as they stand and never fills one in;
- a check on its head failed, was cancelled or is still running;
- it changes the app but its phone checks never really ran on its head: only a passed `waybi-android-flows (core)`
  counts, never one named "skipped, not run" or "build only";
- it is a draft or closed.
A missing or stale design review is the `sections` check failing, so the second rule covers it.

Before it pushes, it runs the plain checks that need no packages on the merged branch (PLAIN_CHECKS) and stops if
one fails: a merge can drop a line that each PR had on its own (Dec 28, #1979 lost an import that way). The type
checks and lint need packages, so GitHub runs them: on a PR labelled merge-train, no phone part starts until they pass.

The train's PR lists each PR with the commit it was taken at, copies every answered item for Nova word for word, and
asks for every part of the phone checks (the merge-train, all-screens and live-closed labels). A label added after a
PR opens doesn't change its runs, so the labels go on before the train's full branch is pushed: the PR opens on the
first PR's merge alone, gets its labels, and then the whole train is pushed to it, which starts the run that counts
(and replaces the first one).

Run: python3 scripts/mergeTrain.py NAME PR... (prints the plan), add --open to build, check, push and open the PR.
     python3 scripts/mergeTrain.py --check (runs the plain checks on the branch checked out now)
     python3 scripts/mergeTrain.py --self-test
"""
import glob
import json
import re
import subprocess
import sys

REPO = 'NovaMoonX/moondreams-dev-apps'
APP_PATHS = ('native/waybi/', 'packages/native-ui/')
PHONE_CORE = 'waybi-android-flows (core)'
FAILED = {'failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure', 'stale'}
# A check that is expected to fail on a train's own parts and says nothing about them.
NOT_COUNTED = {'version-label'}
OWNER_BOX = re.compile(r'^\s*[-*]\s+\[([ xX])\]\s+(.*\(who:[^)]*\b(?:owner|nova)\b[^)]*\).*)$', re.I)
TRAIN_LABELS = ['merge-train', 'all-screens', 'live-closed', 'lane:ci']
# Checks that need no installed packages, run on the merged branch before it is pushed. Every Waybi check*.mjs is
# picked up by itself; scripts/checks/*.ts files go here only when they import nothing but Node's own modules.
PLAIN_CHECKS = [
    ['python3', 'scripts/checks/runInCi.py'],
    ['node', '--experimental-strip-types', '--no-warnings', 'scripts/checks/personPictures.ts'],
    ['bash', 'native/waybi/scripts/maestroLint.sh'],
    ['bash', 'native/waybi/scripts/ciPartsTest.sh'],
    ['bash', 'native/waybi/scripts/ciScreensPlanTest.sh'],
    ['bash', 'native/waybi/scripts/ciTimeBudgetTest.sh'],
    ['node', 'scripts/checks/tsSyntax.cjs'],
    ['node', '--experimental-strip-types', '--no-warnings', 'scripts/checks/fbDeployOutput.ts'],
    ['node', 'scripts/checks/mergeMarkers.cjs'],
]


def gh(path):
    out = subprocess.run(['gh', 'api', path], check=True, capture_output=True, text=True).stdout
    return json.loads(out)


def gh_pages(path):
    items, page = [], 1
    while True:
        sep = '&' if '?' in path else '?'
        got = gh(f'{path}{sep}per_page=100&page={page}')
        got = got.get('check_runs', got) if isinstance(got, dict) else got
        items += got
        if len(got) < 100:
            return items
        page += 1


def owner_items(texts):
    """Every item for Nova in the PR's texts: (answered, the item as written, with the lines indented under it)."""
    found = []
    for text in texts:
        rows = (text or '').splitlines()
        for i, line in enumerate(rows):
            m = OWNER_BOX.match(line)
            if not m:
                continue
            depth = len(line) - len(line.lstrip())
            item = [m.group(2).strip()]
            for more in rows[i + 1:]:
                if not more.strip() or len(more) - len(more.lstrip()) <= depth or OWNER_BOX.match(more):
                    break
                item.append(more.strip())
            found.append((m.group(1) != ' ', ' '.join(item)))
    return found


# Her answer is her own words, quoted on the PR and named as hers (Nova, Dec 28: "..."). A ticked box without them is
# no answer: the train copies answers from the PR as they stand there and never fills one in.
HER_WORDS = re.compile(r'\bNova\b[^"\u201c\n]{0,80}["\u201c][^"\u201d]+["\u201d]')


def latest_runs(runs):
    """Each check's newest run only, so a re-run replaces the failure it re-ran."""
    kept = {}
    for run in runs:
        if run['name'] not in kept or run['id'] > kept[run['name']]['id']:
            kept[run['name']] = run
    return list(kept.values())


def refusals(pr, runs, texts, files):
    """Why the PR can't go on the train; empty when it can."""
    why = []
    if pr['state'] != 'open':
        why.append('it is closed')
    if pr.get('draft'):
        why.append('it is a draft')
    for answered, line in owner_items(texts):
        if not answered:
            why.append(f'an item for Nova is unanswered: "{line}"')
        elif not HER_WORDS.search(line):
            why.append(f'an item for Nova is ticked, but her words aren\'t quoted on it: "{line}"')
    latest = [r for r in latest_runs(runs) if r['name'] not in NOT_COUNTED]
    for run in latest:
        if run['status'] != 'completed':
            why.append(f'its check "{run["name"]}" is still running')
        elif run['conclusion'] in FAILED:
            why.append(f'its check "{run["name"]}" {run["conclusion"].replace("_", " ")}')
    if any(f.startswith(APP_PATHS) for f in files):
        # A failed core part is named above; this catches a core part that was skipped or never started.
        if not any(r['name'] == PHONE_CORE for r in latest):
            why.append('it changes the app, but its phone checks never really ran on its head commit')
    return why


def body(name, entries):
    lines = [
        f'Before: these {len(entries)} PRs each wait on their own phone run, and every merge puts the rest behind main again.',
        '',
        'After: one branch on current main with all of them, for one full phone run. It merges nothing by itself: the build '
        'lane merges it once the run is green.',
        '',
        'How: each PR merged in at the commit below, as it stands (scripts/mergeTrain.py). Every phone part runs: the '
        'all-screens and live-closed labels are on, and arriving at places runs whenever tracking changed.',
        '',
        "## What's in it",
    ]
    for pr, sha in entries:
        lines.append(f'- [#{pr["number"]}](https://github.com/{REPO}/pull/{pr["number"]}) at {sha[:8]}: {pr["title"]}')
    items = [(pr, line) for pr, _sha in entries for answered, line in pr['_items'] if answered]
    lines += ['', '## Items for Nova before merge', 'Each copied word for word from its PR, with her answer as it stands there.']
    if items:
        lines += [f'- [x] [#{pr["number"]}](https://github.com/{REPO}/pull/{pr["number"]}): {line}' for pr, line in items]
    else:
        lines.append('- None: no PR here has an item for Nova.')
    lines += ['', '🤖 Generated with [Claude Code](https://claude.com/claude-code)']
    return '\n'.join(lines)


def plain_checks(root='.'):
    """Every plain check that exists on this branch: the list above plus each native/waybi/scripts/check*.mjs."""
    from os.path import exists, join
    found = [c for c in PLAIN_CHECKS if exists(join(root, c[-1]))]
    found += [['node', '--experimental-strip-types', '--no-warnings', f]
              for f in sorted(glob.glob('native/waybi/scripts/check*.mjs', root_dir=root))]
    return found


def run_checks():
    """Runs the plain checks on the branch checked out now; returns the ones that failed, with their last lines."""
    failed = []
    for cmd in plain_checks():
        got = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
        if got.returncode != 0:
            tail = (got.stdout + got.stderr).strip().splitlines()[-3:]
            failed.append(f'{" ".join(cmd[-1:])}: ' + ' / '.join(tail))
    return failed


def git(*args):
    return subprocess.run(['git', *args], check=True, capture_output=True, text=True).stdout.strip()


def main(argv):
    opening = '--open' in argv
    args = [a for a in argv if a != '--open']
    if len(args) < 2:
        print(__doc__)
        return 2
    name, numbers = args[0], [int(a.lstrip('#')) for a in args[1:]]
    entries, refused = [], {}
    for n in numbers:
        pr = gh(f'repos/{REPO}/pulls/{n}')
        sha = pr['head']['sha']
        runs = gh_pages(f'repos/{REPO}/commits/{sha}/check-runs')
        comments = [c['body'] for c in gh_pages(f'repos/{REPO}/issues/{n}/comments')]
        files = [f['filename'] for f in gh_pages(f'repos/{REPO}/pulls/{n}/files')]
        why = refusals(pr, runs, [pr.get('body')] + comments, files)
        pr['_items'] = owner_items([pr.get('body')] + comments)
        if why:
            refused[n] = why
        else:
            entries.append((pr, sha))
        print(f'#{n} at {sha[:8]}: ' + ('ready' if not why else 'refused: ' + '; '.join(why)))
    if refused:
        print(f'Not building {name}: {len(refused)} PR(s) refused. Take them out or settle them first.')
        return 1
    if not opening:
        print(f'All {len(entries)} ready. Add --open to build {name} on main, push it and open its PR.')
        return 0
    git('fetch', '-q', 'origin', 'main', *[f'pull/{pr["number"]}/head' for pr, _ in entries])
    git('checkout', '-q', '-B', name, 'origin/main')
    for pr, sha in entries:
        try:
            git('merge', '-q', '--no-ff', '--no-edit', '-m', f'Merge #{pr["number"]} at {sha[:8]} into {name}', sha)
        except subprocess.CalledProcessError:
            clash = git('diff', '--name-only', '--diff-filter=U')
            git('merge', '--abort')
            print(f'#{pr["number"]} clashes with the train so far ({clash.replace(chr(10), ", ")}): solve it by hand, or leave it out.')
            return 1
    failed = run_checks()
    if failed:
        print(f'Not pushing {name}: {len(failed)} plain check(s) failed on the merged branch:')
        for line in failed:
            print(f'- {line}')
        return 1
    # Open the PR on the first PR's merge alone and put its labels on, then push the whole train: a label added after
    # a PR opens doesn't change its runs, so the run that counts must start after the labels are there.
    first = git('rev-list', '--first-parent', '--reverse', 'origin/main..HEAD').splitlines()[0]
    git('push', '-q', '-u', 'origin', f'{first}:refs/heads/{name}')
    title = f'Waybi: merge train {name} ({", ".join("#" + str(pr["number"]) for pr, _ in entries)})'
    made = json.loads(subprocess.run(
        ['gh', 'api', f'repos/{REPO}/pulls', '-f', f'title={title}', '-f', f'head={name}', '-f', 'base=main',
         '-f', f'body={body(name, entries)}'], check=True, capture_output=True, text=True).stdout)
    subprocess.run(['gh', 'api', '-X', 'POST', f'repos/{REPO}/issues/{made["number"]}/labels',
                    *sum([['-f', f'labels[]={label}'] for label in TRAIN_LABELS], [])], check=True, capture_output=True)
    git('push', '-q', 'origin', f'HEAD:refs/heads/{name}')
    print(f'Opened {made["html_url"]}. It merges nothing: merge it once its full run is green.')
    return 0


def self_test():
    ok = {'id': 1, 'name': 'sections', 'status': 'completed', 'conclusion': 'success'}
    core = {'id': 2, 'name': PHONE_CORE, 'status': 'completed', 'conclusion': 'success'}
    pr = {'state': 'open', 'draft': False}
    app = ['native/waybi/src/app/(tabs)/map.tsx']
    assert refusals(pr, [ok, core], ['- [x] Fine? (who: owner) Nova: "Yes"'], app) == []
    assert any('words aren' in w for w in refusals(pr, [ok, core], ['- [x] Fine? (who: owner) Suggested: yes'], app)), \
        'a box ticked without her quoted words is no answer'
    under = '- [x] Fine? (who: owner) Suggested: keep it.\n  Nova, Dec 28: "Okay, these all sound good."\n'
    assert refusals(pr, [ok, core], [under], app) == [], 'her words on the line under the item count'
    assert 'Okay, these all sound good.' in owner_items([under])[0][1]
    assert 'unanswered' in refusals(pr, [ok, core], ['- [ ] Fine? (who: Nova)'], app)[0]
    assert refusals(pr, [ok, core], ['- [ ] A note for the build lane (who: build lane)'], app) == []
    skipped = dict(core, name=PHONE_CORE + ', skipped, not run')
    assert any('never really ran' in w for w in refusals(pr, [ok, skipped], [], app))
    assert refusals(pr, [ok], [], ['scripts/checks/x.ts']) == [], 'a PR outside the app needs no phone run'
    failed = dict(ok, id=3, conclusion='failure')
    assert any('"sections" failure' in w for w in refusals(pr, [ok, failed, core], [], app))
    rerun = dict(ok, id=4)
    assert refusals(pr, [failed, rerun, core], [], app) == [], 'a passed re-run replaces the failure'
    label = {'id': 5, 'name': 'version-label', 'status': 'completed', 'conclusion': 'failure'}
    assert refusals(pr, [ok, core, label], [], app) == []
    running = dict(ok, id=6, name='typecheck', status='in_progress', conclusion=None)
    assert any('still running' in w for w in refusals(pr, [ok, core, running], [], app))
    assert refusals(dict(pr, draft=True), [ok, core], [], app) == ['it is a draft']
    entry = ({'number': 7, 'title': 'T', '_items': [(True, 'Fine? (who: owner) Nova: "Yes"'), (False, 'x')]}, 'a' * 40)
    text = body('train', [entry])
    assert '[#7](https://github.com/NovaMoonX/moondreams-dev-apps/pull/7) at aaaaaaaa' in text
    assert 'Fine? (who: owner) Nova: "Yes"' in text and '- [x] [#7]' in text
    import os
    import tempfile
    with tempfile.TemporaryDirectory() as root:
        os.makedirs(f'{root}/native/waybi/scripts')
        os.makedirs(f'{root}/scripts/checks')
        for f in ['native/waybi/scripts/checkA.mjs', 'native/waybi/scripts/notACheck.mjs', 'scripts/checks/runInCi.py']:
            open(f'{root}/{f}', 'w').close()
        names = [c[-1] for c in plain_checks(root)]
        assert 'native/waybi/scripts/checkA.mjs' in names and 'native/waybi/scripts/notACheck.mjs' not in names
        assert 'scripts/checks/runInCi.py' in names and 'scripts/checks/personPictures.ts' not in names, \
            'a listed check that is missing on this branch is left out, not failed'
    print('merge train: 16 cases pass.')


if __name__ == '__main__':
    if '--self-test' in sys.argv:
        self_test()
        sys.exit(0)
    if '--check' in sys.argv:
        failed = run_checks()
        print(f'{len(plain_checks())} plain checks, {len(failed)} failed.' + ''.join(f'\n- {line}' for line in failed))
        sys.exit(1 if failed else 0)
    sys.exit(main(sys.argv[1:]))
