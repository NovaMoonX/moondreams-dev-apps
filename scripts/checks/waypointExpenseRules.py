#!/usr/bin/env python3
"""Waypoint expense rules matrix.

A personal expense (apps/waypoint/personalExpenses/{uid}/items/{id}) is its owner's alone and keeps the shape the app
writes, and a member's private to-dos and trip preferences are theirs alone; a shared expense's close-out field
(reopenedAt) is written only by whoever may change the expense. Each case runs as the owner, a second signed-in user
and a signed-out visitor (and the trip's roles for shared expenses), then again against the base branch's rules so
only the intended outcomes differ.

  npm run check:waypoint-expense-rules
"""
import argparse, json, os, subprocess, sys, time, urllib.request, urllib.error

FS_HOST = os.environ['FIRESTORE_EMULATOR_HOST']
AUTH_HOST = os.environ['FIREBASE_AUTH_EMULATOR_HOST']
PROJECT = os.environ.get('GCLOUD_PROJECT', 'demo-rules-matrix')
ROOT = f'projects/{PROJECT}/databases/(default)/documents/'
FS = f'http://{FS_HOST}/v1/' + ROOT
RULES_URL = f'http://{FS_HOST}/emulator/v1/projects/{PROJECT}:securityRules'

NOW = int(time.time() * 1000)
DAY = 86400000


def enc(v):
    if v is None: return {'nullValue': None}
    if isinstance(v, bool): return {'booleanValue': v}
    if isinstance(v, int): return {'integerValue': str(v)}
    if isinstance(v, float): return {'doubleValue': v}
    if isinstance(v, str): return {'stringValue': v}
    if isinstance(v, list): return {'arrayValue': {'values': [enc(x) for x in v]}}
    if isinstance(v, dict): return {'mapValue': {'fields': {k: enc(x) for k, x in v.items()}}}
    raise TypeError(v)


def post(url, body, tok=None):
    h = {'Content-Type': 'application/json'}
    if tok: h['Authorization'] = 'Bearer ' + tok
    try:
        return json.load(urllib.request.urlopen(urllib.request.Request(url, data=json.dumps(body).encode(), headers=h, method='POST')))
    except urllib.error.HTTPError as e:
        return e.code


def signup(tag):
    r = post(f'http://{AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake',
             {'email': f'{tag}-{NOW}@rules.test', 'password': 'password-1', 'returnSecureToken': True})
    return r['idToken'], r['localId']


def put(path, data, mask=None):
    x = {'update': {'name': ROOT + path, 'fields': {k: enc(v) for k, v in data.items()}}}
    if mask is not None: x['updateMask'] = {'fieldPaths': mask}
    return x


def put_new(path, data):
    x = put(path, data)
    x['currentDocument'] = {'exists': False}
    return x


def patch(path, data):
    x = put(path, data, list(data.keys()))
    x['currentDocument'] = {'exists': True}
    return x


def rm(path):
    return {'delete': ROOT + path}


def commit(tok, writes):
    r = post(FS.replace('/documents/', '/documents:commit'), {'writes': writes}, tok)
    return 200 if isinstance(r, dict) else r


def get(path, tok):
    h = {'Authorization': 'Bearer ' + tok} if tok else {}
    try:
        urllib.request.urlopen(urllib.request.Request(FS + path, headers=h)); return 200
    except urllib.error.HTTPError as e: return e.code


def admin(writes):
    assert commit('owner', writes) == 200, 'admin write failed'


def load_rules(text):
    req = urllib.request.Request(RULES_URL, data=json.dumps({'rules': {'files': [{'name': 'firestore.rules', 'content': text}]}}).encode(),
                                 headers={'Content-Type': 'application/json'}, method='PUT')
    urllib.request.urlopen(req).read()


PERSONAL = dict(id='p1', tripId='t1', dayIndex=1, title='Snacks', amount=1250, amountMin=None, amountMax=None, currency='USD',
                status='EXPECTED', category='FOOD', customCategoryLabel=None, note=None, reopenedAt=None, createdAt=NOW, lastEditedAt=NOW)
LEGACY = {k: v for k, v in PERSONAL.items() if k not in ('reopenedAt', 'amountMin', 'amountMax')}
RANGE = dict(PERSONAL, amount=None, amountMin=4000, amountMax=6000)


def shared_expense(payer, status):
    return dict(id='e1', tripId='t1', title='Cubs tickets', amount=12000, amountMin=None, amountMax=None, currency='USD',
                status=status, payerUid=payer, targetType='EVERYONE_CURRENT', targetMemberIds=[], dayIndex=1,
                createdBy=payer, earlyPayments={}, paidMemberStatus={}, linkedTo=None, reopenedAt=None,
                createdAt=NOW, lastEditedAt=NOW)


def run_matrix(t):
    results = {}

    def check(label, code):
        assert label not in results, label
        results[label] = 'allow' if code == 200 else 'deny'

    owner_uid = t['owner'][1]
    actors = {'owner': t['owner'][0], 'other': t['other'][0], 'signed out': None}
    base = f'apps/waypoint/personalExpenses/{owner_uid}/items'
    item = f'{base}/p1'
    for a, tok in actors.items():
        admin([put(item, PERSONAL), rm(f'{base}/legacy')])
        check(f'personal read [{a}]', get(item, tok))
        check(f'personal list [{a}]', get(base, tok))
        check(f'personal create [{a}]', commit(tok, [put_new(f'{base}/p2', dict(PERSONAL, id='p2'))]))
        check(f'personal create range [{a}]', commit(tok, [put_new(f'{base}/p3', dict(RANGE, id='p3'))]))
        admin([put(f'{base}/p3', dict(RANGE, id='p3'))])
        check(f'personal read range [{a}]', get(f'{base}/p3', tok))
        check(f'personal exact to range [{a}]', commit(tok, [patch(item, {'amount': None, 'amountMin': 4000, 'amountMax': 6000, 'lastEditedAt': NOW + 1})]))
        admin([rm(f'{base}/p3'), put(item, RANGE)])
        check(f'personal mark paid range without amount [{a}]', commit(tok, [patch(item, {'status': 'PAID', 'reopenedAt': None, 'lastEditedAt': NOW + 1})]))
        admin([put(item, PERSONAL)])
        check(f'personal mark paid [{a}]', commit(tok, [patch(item, {'status': 'PAID', 'reopenedAt': None, 'lastEditedAt': NOW + 1})]))
        check(f'personal put back [{a}]', commit(tok, [patch(item, {'reopenedAt': NOW + 2, 'lastEditedAt': NOW + 2})]))
        check(f'personal delete [{a}]', commit(tok, [rm(item)]))
        admin([put(item, PERSONAL), put(f'{base}/legacy', dict(LEGACY, id='legacy'))])
        check(f'legacy personal update [{a}]', commit(tok, [patch(f'{base}/legacy', {'status': 'PAID', 'lastEditedAt': NOW + 3})]))
        admin([rm(f'{base}/p2'), rm(f'{base}/legacy')])

    own = t['owner'][0]
    shaped = {
        'extra field': [put_new(f'{base}/x1', dict(PERSONAL, id='x1', sharedWith=['someone']))],
        'id not its own': [put_new(f'{base}/x2', dict(PERSONAL, id='other'))],
        'no title': [put_new(f'{base}/x3', dict(PERSONAL, id='x3', title=''))],
        'negative amount': [put_new(f'{base}/x4', dict(PERSONAL, id='x4', amount=-5))],
        'negative amountMin': [put_new(f'{base}/x7', dict(RANGE, id='x7', amountMin=-1))],
        'unknown status': [put_new(f'{base}/x5', dict(PERSONAL, id='x5', status='CLOSED'))],
        'reopenedAt text': [put_new(f'{base}/x6', dict(PERSONAL, id='x6', reopenedAt='yesterday'))],
        'update adds field': [patch(item, {'sharedWith': ['someone']})],
        'update changes id': [patch(item, {'id': 'other'})],
        'update reopenedAt text': [patch(item, {'reopenedAt': 'later'})],
    }
    for label, writes in shaped.items():
        admin([put(item, PERSONAL)])
        check(f'personal {label} [owner]', commit(own, writes))
        admin([rm(f'{base}/x{i}') for i in range(1, 8)])
    check('personal other folder [owner]', commit(own, [put_new(f'apps/waypoint/personalExpenses/{owner_uid}/other/o1', {'a': 1})]))

    todos = f'apps/waypoint/personalChecklist/{owner_uid}/items'
    for a, tok in actors.items():
        admin([put(f'{todos}/c1', {'id': 'c1', 'tripId': 't1', 'title': 'Passport'})])
        check(f'private to-do read [{a}]', get(f'{todos}/c1', tok))
        check(f'private to-do create [{a}]', commit(tok, [put_new(f'{todos}/c2', {'id': 'c2', 'tripId': 't1', 'title': 'Charger'})]))
        check(f'private to-do delete [{a}]', commit(tok, [rm(f'{todos}/c1')]))
        admin([rm(f'{todos}/c2')])

    prefs = f'apps/waypoint/tripPrefs/{owner_uid}/trips'
    for a, tok in actors.items():
        admin([put(f'{prefs}/t1', {'tripId': 't1', 'welcomeClosedAt': None, 'updatedAt': NOW}), rm(f'{prefs}/t2')])
        check(f'trip prefs read [{a}]', get(f'{prefs}/t1', tok))
        check(f'trip prefs create [{a}]', commit(tok, [put_new(f'{prefs}/t2', {'tripId': 't2', 'welcomeClosedAt': NOW, 'updatedAt': NOW})]))
        check(f'trip prefs close welcome [{a}]', commit(tok, [patch(f'{prefs}/t1', {'welcomeClosedAt': NOW, 'updatedAt': NOW})]))
        check(f'trip prefs delete [{a}]', commit(tok, [rm(f'{prefs}/t1')]))

    admin([put('apps/waypoint/trips/t1', {'members': {
        t['owner'][1]: {'role': 'ADMIN'}, t['editor'][1]: {'role': 'EDITOR'},
        t['viewer'][1]: {'role': 'VIEWER'}, t['payer'][1]: {'role': 'EDITOR'}}})])
    trip_actors = {'admin': t['owner'][0], 'editor': t['editor'][0], 'viewer': t['viewer'][0],
                   'payer': t['payer'][0], 'non-member': t['other'][0], 'signed out': None}
    expense = 'apps/waypoint/trips/t1/expenses/e1'
    for a, tok in trip_actors.items():
        admin([put(expense, shared_expense(t['payer'][1], 'EXPECTED'))])
        check(f'shared expected put back [{a}]', commit(tok, [patch(expense, {'reopenedAt': NOW, 'lastEditedAt': NOW})]))
        admin([put(expense, shared_expense(t['payer'][1], 'PAID'))])
        check(f'shared paid mark unpaid [{a}]', commit(tok, [patch(expense, {'status': 'EXPECTED', 'reopenedAt': NOW, 'lastEditedAt': NOW})]))
        admin([put(expense, shared_expense(t['payer'][1], 'PAID'))])
        check(f'shared paid link [{a}]', commit(tok, [patch(expense, {'linkedTo': {'kind': 'EVENT', 'id': 'ev1'}, 'lastEditedAt': NOW})]))
        settle = {'status': 'PAID', 'payerUid': None, 'amount': 9000, 'amountMin': None, 'amountMax': None, 'paidAmount': None,
                  'reopenedAt': None, 'lastEditedAt': NOW}
        admin([put(expense, dict(shared_expense(None, 'EXPECTED'), amount=None, amountMin=4000, amountMax=9000))])
        check(f'settle closed expected, each paid their own [{a}]', commit(tok, [patch(expense, settle)]))
        admin([put(expense, shared_expense(t['payer'][1], 'PAID'))])
        check(f'settle over one already paid by someone else [{a}]', commit(tok, [patch(expense, settle)]))
    return results


SHARED_ALLOW = {'shared expected put back [admin]', 'shared expected put back [editor]', 'shared expected put back [payer]',
                'shared paid mark unpaid [payer]', 'shared paid link [admin]', 'shared paid link [editor]', 'shared paid link [payer]',
                'settle closed expected, each paid their own [admin]', 'settle closed expected, each paid their own [editor]',
                'settle closed expected, each paid their own [payer]', 'settle over one already paid by someone else [payer]'}
EXPECT_ALLOW = {f'personal {x} [owner]' for x in ('read', 'list', 'create', 'create range', 'read range', 'exact to range', 'mark paid', 'put back', 'delete')} \
    | {'legacy personal update [owner]'} | SHARED_ALLOW \
    | {f'private to-do {x} [owner]' for x in ('read', 'create', 'delete')} \
    | {f'trip prefs {x} [owner]' for x in ('read', 'create', 'close welcome', 'delete')}


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--base-ref', default='origin/main'); args = ap.parse_args()
    tokens = {k: signup(k) for k in ('owner', 'other', 'editor', 'viewer', 'payer')}

    current = run_matrix(tokens)
    mismatches = [f'{label}: got {got}' for label, got in current.items()
                  if got != ('allow' if label in EXPECT_ALLOW else 'deny')]
    for label, got in current.items(): print(f'  {got:5} {label}')
    print(f'{len(current)} cases, {sum(1 for v in current.values() if v == "allow")} allowed')

    shown = subprocess.run(['git', 'show', f'{args.base_ref}:firestore.rules'], capture_output=True, text=True)
    if shown.returncode != 0:
        print(f'Base rules ({args.base_ref}) not available here: comparison skipped')
    else:
        current_text = open('firestore.rules').read()
        load_rules(shown.stdout)
        try:
            base = run_matrix(tokens)
        finally:
            load_rules(current_text)
        differs = [label for label in current if current[label] != base[label]]
        print(f'Against the base rules ({args.base_ref}): {len(differs)} outcomes differ')
        for label in differs: print(f'  {label}: base {base[label]}, now {current[label]}')

    for m in mismatches: print('EXPECTATION MISMATCH', m)
    print(f'{len(mismatches)} expectation mismatches')
    sys.exit(1 if mismatches else 0)


main()
