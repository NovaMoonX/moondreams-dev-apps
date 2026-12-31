#!/usr/bin/env python3
"""Every phone flow and every check:* script is run by something in CI (Dec 28: visits-offline.yaml was written and
never ran, because no workflow, script or flow called it). Fails naming each one nothing runs, unless it is on the
allowed list below with its reason. Run: python3 scripts/checks/runInCi.py (--self-test for its own cases).

How it decides, from the repo alone:
- CI's starting points are the files in .github/workflows. A check:* script runs when a workflow, or a script a
  workflow runs, says `npm run <name>` (or `run <name>`); a package script that runs other package scripts passes it on.
- A phone flow under native/waybi/.maestro runs when a workflow or a script it runs names the flow's file, when another
  flow that runs points at it (runFlow, runScript), or when it is a screens flow, which scripts/ciFlows.sh runs by
  folder (.maestro/screens/*.yaml).
"""
import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
MAESTRO = 'native/waybi/.maestro'

# Each exception and why it isn't run in CI. Keep it short: a reason must say why CI can't or shouldn't run it.
ALLOWED = {
    'native/waybi/.maestro/device/location-phone-switch.yaml': 'needs two real phones; run by hand on the Mac',
    'check:ci': 'a local helper that runs the checks the workflows run; CI runs those checks itself',
}


def read(path):
    try:
        with open(os.path.join(ROOT, path), encoding='utf8') as f:
            return f.read()
    except (OSError, UnicodeDecodeError):
        return ''


def files_under(folder, exts):
    out = []
    for base, dirs, names in os.walk(os.path.join(ROOT, folder)):
        dirs[:] = [d for d in dirs if d not in ('node_modules', '.git', 'build', 'android', 'ios')]
        for n in names:
            if n.endswith(exts):
                out.append(os.path.relpath(os.path.join(base, n), ROOT))
    return sorted(out)


def package_scripts():
    """Every package.json's scripts, as {(package dir, name): command}."""
    found = {}
    for path in files_under('.', ('package.json',)):
        try:
            scripts = json.loads(read(path)).get('scripts', {})
        except ValueError:
            continue
        for name, cmd in scripts.items():
            found[(os.path.dirname(path), name)] = cmd
    return found


def reached(start_texts, scripts, script_files):
    """What CI reaches from its workflow texts: package scripts by name, and script files by path."""
    texts = list(start_texts)
    seen_scripts, seen_files = set(), set()
    while texts:
        text = texts.pop()
        for (pkg, name), cmd in scripts.items():
            if (pkg, name) in seen_scripts:
                continue
            if re.search(r'(?:npm|pnpm|yarn)(?:\s+--?\S+)*\s+(?:run(?:-script)?(?:\s+--?\S+)*\s+)?' + re.escape(name) + r'(?![\w:-])', text):
                seen_scripts.add((pkg, name))
                texts.append(cmd)
        for path in script_files:
            if path in seen_files:
                continue
            short = os.path.basename(path)
            rel = path.split('/', 2)[-1] if path.startswith('native/waybi/') else path
            if path in text or rel in text or re.search(r'(?<![\w.-])' + re.escape(short) + r'(?![\w.-])', text):
                seen_files.add(path)
                texts.append(read(path))
    return seen_scripts, seen_files


def code_only(text):
    """A text without its comments and a workflow's path filters, so a flow only named there doesn't count as run
    (Dec 28: visits-offline.yaml was named in mobile-qa.yml's paths, a ciFlows.sh comment and another flow's comment,
    and still passed once its real call was taken out)."""
    kept = []
    for line in text.splitlines():
        bare = line.strip()
        if bare.startswith(('#', '//')) or re.fullmatch(r"-\s*['\"]?[\w./*!-]+['\"]?", bare):
            continue
        kept.append(re.sub(r'\s(?:#|//).*$', '', line))
    return '\n'.join(kept)


def flows_run(start_texts, flows):
    """Flows that CI runs: named by a reached text, run by folder, or pointed at by a flow that runs."""
    run = {f for f in flows if re.match(re.escape(MAESTRO) + r'/screens/[^/]+\.yaml$', f)}
    texts = [code_only(t) for t in start_texts]
    pending = list(run)
    while texts or pending:
        if pending:
            flow = pending.pop()
            text, here = read(flow), os.path.dirname(flow)
            for ref in re.findall(r'(?:file|runFlow|runScript)\s*:\s*[\'"]?([\w./-]+\.(?:ya?ml|js))', text):
                target = os.path.normpath(os.path.join(here, ref))
                if target in flows and target not in run:
                    run.add(target)
                    pending.append(target)
            continue
        text = texts.pop()
        for f in flows:
            if f in run:
                continue
            inner = f[len(MAESTRO) + 1:]
            if inner in text or re.search(r'(?<![\w.-])' + re.escape(os.path.basename(f)) + r'(?![\w.-])', text):
                run.add(f)
                pending.append(f)
    return run


# Not run in CI when this check came in (Dec 28), each waiting on its lane to wire it up or to give it a reason above.
# The check fails on anything new, and on a line here once it does run, so this list only shrinks.
NOT_RUN_YET_FILE = 'scripts/checks/runInCi.notRunYet.txt'


def not_run_yet():
    return {line.strip() for line in read(NOT_RUN_YET_FILE).splitlines() if line.strip() and not line.startswith('#')}


def problems():
    workflows = [read(p) for p in files_under('.github/workflows', ('.yml', '.yaml'))]
    scripts = package_scripts()
    script_files = files_under('scripts', ('.sh', '.py', '.ts', '.mjs', '.js')) + files_under(
        'native/waybi/scripts', ('.sh', '.py', '.ts', '.mjs', '.js'))
    seen_scripts, seen_files = reached(workflows, scripts, script_files)
    start = workflows + [read(p) for p in seen_files] + [cmd for key, cmd in scripts.items() if key in seen_scripts]
    flows = files_under(MAESTRO, ('.yaml', '.yml', '.js'))
    run = flows_run(start, flows)
    found = []
    for (pkg, name), cmd in sorted(scripts.items()):
        # Also run when every check file the script runs is run by CI another way (a workflow calling tsx on it).
        files = [os.path.normpath(os.path.join(pkg, f)) for f in re.findall(r'(?:^|\s)((?:\./)?[\w./-]+\.(?:ts|mjs|js|py|sh))', cmd)]
        if files and all(f in seen_files for f in files):
            continue
        if name.startswith('check:') and (pkg, name) not in seen_scripts:
            label = f'{pkg}/package.json {name}' if pkg != '.' else name
            if label not in ALLOWED:
                found.append(label)
    found += [f for f in flows if f not in run and f not in ALLOWED]
    return found


def self_test():
    flows = [f'{MAESTRO}/ci/a.yaml', f'{MAESTRO}/ci/b.yaml', f'{MAESTRO}/screens/s.yaml', f'{MAESTRO}/ci/lone.yaml']
    global read
    real = read
    fake = {f'{MAESTRO}/ci/a.yaml': '- runFlow: b.yaml\n', f'{MAESTRO}/ci/b.yaml': '', f'{MAESTRO}/screens/s.yaml': '',
            f'{MAESTRO}/ci/lone.yaml': ''}
    read = lambda p: fake.get(p, '')
    try:
        run = flows_run(['maestro test a.yaml'], flows)
        assert run == {flows[0], flows[1], flows[2]}, run
        assert flows[3] not in run
    finally:
        read = real
    scripts = {('.', 'check:x'): 'tsx x.ts', ('.', 'check:all'): 'npm run check:y', ('.', 'check:y'): 'tsx y.ts',
               ('.', 'check:never'): 'tsx n.ts', ('.', 'check:x-more'): 'tsx z.ts'}
    seen, _ = reached(['run: npm run -s check:x && npm run check:all'], scripts, [])
    assert seen == {('.', 'check:x'), ('.', 'check:all'), ('.', 'check:y')}, seen
    read = lambda p: fake.get(p, '')
    try:
        named_only = ["paths:\n  - 'native/waybi/.maestro/ci/lone.yaml'\n# lone.yaml waits", 'echo hi  # lone.yaml', '// lone.yaml']
        assert flows[3] not in flows_run(named_only, flows)
        assert flows[3] in flows_run(['mtest "Lone" lone.yaml --x'], flows)
    finally:
        read = real
    print('run in CI: 5 cases pass.')


if __name__ == '__main__':
    if '--self-test' in sys.argv:
        self_test()
        sys.exit(0)
    if '--list' in sys.argv:
        print('\n'.join(problems()))
        sys.exit(0)
    found, known = problems(), not_run_yet()
    bad = False
    for item in found:
        if item not in known:
            bad = True
            print(f'::error::{item} is never run in CI. Run it from a workflow, a script one runs or a flow that runs, '
                  'or add it to ALLOWED in scripts/checks/runInCi.py with the reason.')
    for item in sorted(known - set(found)):
        bad = True
        print(f'::error::{item} now runs in CI (or is gone): take it off {NOT_RUN_YET_FILE}.')
    if bad:
        sys.exit(1)
    print(f'Every phone flow and check script is run in CI, apart from {len(known)} still waiting in {NOT_RUN_YET_FILE}.')
