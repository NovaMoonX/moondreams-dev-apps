#!/usr/bin/env python3
"""Every job in .github/workflows has a time limit (timeout-minutes).

A job with none runs up to GitHub's 6-hour default: on Dec 27 the browser checks hung for over an hour on #1880 and held a
runner while about 20 runs waited. A job that calls another workflow (`uses:`) takes its limits from there. Set each limit
from how long the job usually takes, a few times its slowest normal run.
"""
import glob
import sys

import yaml

missing = []
for path in sorted(glob.glob('.github/workflows/*.y*ml')):
    with open(path) as f:
        workflow = yaml.safe_load(f) or {}
    for name, job in (workflow.get('jobs') or {}).items():
        if 'uses' not in job and 'timeout-minutes' not in job:
            missing.append(f'{path}: job "{name}"')
if missing:
    print('These jobs have no timeout-minutes, so a stuck run holds a runner for up to 6 hours:')
    print('\n'.join(f'- {line}' for line in missing))
    sys.exit(1)
print('Every workflow job has a time limit.')
