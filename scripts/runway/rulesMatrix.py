#!/usr/bin/env python3
"""Runway rules matrix (beta tier).

Reads and writes every collection under apps/runway as the plan's owner, a second signed-in user and a
signed-out visitor, and records each HTTP status. The beta tier checks access, not shape: the owner may do
exactly what the app does to each collection, and nobody else may do anything.

  npm run check:runway-rules                       # every case behaves as expected
  npm run check:runway-rules -- --out after.json   # statuses, to diff against another rules file's run
"""
import argparse, json, os, sys, time, urllib.request, urllib.error

FS_HOST = os.environ['FIRESTORE_EMULATOR_HOST']
AUTH_HOST = os.environ['FIREBASE_AUTH_EMULATOR_HOST']
PROJECT = os.environ.get('GCLOUD_PROJECT', 'demo-rules-matrix')
ROOT = f'projects/{PROJECT}/databases/(default)/documents/'
FS = f'http://{FS_HOST}/v1/' + ROOT

NOW = int(time.time() * 1000)
DAY = 86400000
TODAY = NOW // DAY * DAY
SEAL = {'value': 'x', 'nonce': 'n', 'keyId': 'k', 'keyVersion': 1, 'algorithm': 'AES-256-GCM'}

# What the app does to each collection under a plan. The owner may create and read under any other name too (the
# plan's wildcard), but never update or delete there.
COLLECTIONS = {
    'items': {'update'},
    'versions': set(),
    'changes': set(),
    'days': {'update'},
    'purchases': {'update', 'delete'},
    'closings': {'update', 'delete'},
    'moves': set(),
    'cards': {'update'},
    'accounts': {'update'},
    'expenses': {'update', 'delete'},
    'rules': {'update', 'delete'},
    'alerts': {'update', 'delete'},
    'billReminders': {'update', 'delete'},
    'memories': {'delete'},
    'startedPayments': {'delete'},
    'doneForYou': {'update', 'delete'},
    'emailFilters': {'delete'},
    'emailSetup': {'update'},
}


def enc(v):
    if v is None: return {'nullValue': None}
    if isinstance(v, bool): return {'booleanValue': v}
    if isinstance(v, int): return {'integerValue': str(v)}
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


def put(path, data):
    return {'update': {'name': ROOT + path, 'fields': {k: enc(v) for k, v in data.items()}}}


def put_new(path, data):
    x = put(path, data)
    x['currentDocument'] = {'exists': False}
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


results = {}
mismatches = []


def check(label, code, allowed):
    assert label not in results, label
    results[label] = code
    if (code == 200) != allowed:
        mismatches.append(f'{label}: got {code}, expected {"allow" if allowed else "deny"}')


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--out'); args = ap.parse_args()
    o_tok, uid = signup('owner')
    x_tok, x_uid = signup('other')
    actors = {'o': o_tok, 'x': x_tok, 'a': None}
    base = f'apps/runway/plans/{uid}'
    plan = dict(uid=uid, createdAt=NOW, updatedAt=NOW, stance='middle', startDate=None, trackingPeriods=[], dirtyFrom=None, keyId='k1', sealed=SEAL)

    for a, tok in actors.items():
        admin([rm(base)])
        check(f'plan create [{a}]', commit(tok, [put_new(base, plan)]), a == 'o')
        admin([put(base, plan)])
        check(f'plan read [{a}]', get(base, tok), a == 'o')
        check(f'plan update [{a}]', commit(tok, [put(base, dict(plan, stance='optimistic'))]), a == 'o')
        check(f'plan delete [{a}]', commit(tok, [rm(base)]), False)
    check('plan create at another uid [o]', commit(o_tok, [put_new(f'apps/runway/plans/{x_uid}', dict(plan, uid=x_uid))]), False)

    admin([put(base, plan)])
    admin([put('featureGates/runway', dict(appId='runway', gates={'email-purchases': {'rollout': 'everyone'}}))])
    for c, ops in COLLECTIONS.items():
        path = f'{base}/{c}/{c}-1'
        doc = dict(id=f'{c}-1', createdAt=NOW, sealed=SEAL)
        for a, tok in actors.items():
            admin([rm(path)])
            check(f'{c} create [{a}]', commit(tok, [put_new(path, doc)]), a == 'o')
            admin([put(path, doc)])
            check(f'{c} read [{a}]', get(path, tok), a == 'o')
            check(f'{c} update [{a}]', commit(tok, [put(path, dict(doc, createdAt=NOW - DAY))]), a == 'o' and 'update' in ops)
            admin([put(path, doc)])
            check(f'{c} delete [{a}]', commit(tok, [rm(path)]), a == 'o' and 'delete' in ops)
            admin([put(path, doc)])
            check(f'{c} write twice by id [{a}]', commit(tok, [put(path, doc)]), a == 'o' and 'update' in ops)

    # Where each alert stands is written only by Functions: the owner reads it and never creates, changes or deletes it.
    state = f'{base}/alertStates/alert-1'
    sdoc = dict(id='alert-1', alertUpdatedAt=NOW, isBelow=False, lastFiredAt=None, heldSince=None, updatedAt=NOW)
    for a, tok in actors.items():
        admin([rm(state)])
        check(f'alertStates create [{a}]', commit(tok, [put_new(state, sdoc)]), False)
        admin([put(state, sdoc)])
        check(f'alertStates read [{a}]', get(state, tok), a == 'o')
        check(f'alertStates update [{a}]', commit(tok, [put(state, dict(sdoc, isBelow=True))]), False)
        check(f'alertStates delete [{a}]', commit(tok, [rm(state)]), False)
    admin([rm(state)])

    # An email filter is created only while the email-purchases switch is open for the person.
    filt = f'{base}/emailFilters/filter-gate'
    fdoc = dict(id='filter-gate', createdAt=NOW, sealed=SEAL)
    for setting, label in (({'rollout': 'off'}, 'closed'), ({'rollout': 'off', 'alwaysOnUids': [uid]}, 'on for them'), ({'rollout': 'everyone', 'alwaysOffUids': [uid]}, 'off for them')):
        admin([put('featureGates/runway', dict(appId='runway', gates={'email-purchases': setting}))])
        for a, tok in actors.items():
            admin([rm(filt)])
            check(f'emailFilters create, switch {label} [{a}]', commit(tok, [put_new(filt, fdoc)]), a == 'o' and label == 'on for them')
    admin([rm(filt), rm('featureGates/runway')])
    check('emailFilters create, no switch stored [o]', commit(o_tok, [put_new(filt, fdoc)]), False)
    admin([rm(filt)])

    # A rule written before conditions and `updatedAt` existed is only `{ id, createdAt, sealed }`; it reads, rewrites and goes like a new one.
    old = f'{base}/rules/rule-old'
    odoc = dict(id='rule-old', createdAt=NOW, sealed=SEAL)
    for a, tok in actors.items():
        admin([put(old, odoc)])
        check(f'legacy rule read [{a}]', get(old, tok), a == 'o')
        check(f'legacy rule rewritten with updatedAt [{a}]', commit(tok, [put(old, dict(odoc, updatedAt=NOW))]), a == 'o')
        admin([put(old, odoc)])
        check(f'legacy rule delete [{a}]', commit(tok, [rm(old)]), a == 'o')

    # A paid cost is a move with a deterministic id: one create, never a second on that id, never an update.
    paid = f'{base}/moves/paid_item-1_cost-1_{time.strftime("%Y%m%d", time.gmtime(TODAY / 1000))}'
    pdoc = dict(id=paid.rsplit('/', 1)[1], kind='costPaid', date=TODAY, refId='item-1', reversesMoveId=None, createdAt=NOW, sealed=SEAL)
    for a, tok in actors.items():
        admin([rm(paid)])
        check(f'costPaid create [{a}]', commit(tok, [put_new(paid, pdoc)]), a == 'o')
        admin([put(paid, pdoc)])
        check(f'costPaid second create on the same id [{a}]', commit(tok, [put_new(paid, pdoc)]), False)
        check(f'costPaid update [{a}]', commit(tok, [put(paid, dict(pdoc, sealed=dict(SEAL, value='y')))]), False)

    other = f'{base}/unlisted/doc-1'
    for a, tok in actors.items():
        admin([rm(other)])
        check(f'unlisted create [{a}]', commit(tok, [put_new(other, {'x': 1})]), a == 'o')
        admin([put(other, {'x': 1})])
        check(f'unlisted read [{a}]', get(other, tok), a == 'o')
        check(f'unlisted update [{a}]', commit(tok, [put(other, {'x': 2})]), False)
        check(f'unlisted delete [{a}]', commit(tok, [rm(other)]), False)

    # A purchase from a bank is made only by Functions: a client creates with no dedupeKey and a source that is not 'link',
    # and an update keeps both. A legacy purchase has neither key.
    bank = f'{base}/purchases/bank-1'
    pdoc2 = dict(id='bank-1', date=TODAY, source='manual', needsHome=False, createdAt=NOW, updatedAt=NOW, sealed=SEAL)
    for a, tok in actors.items():
        admin([rm(bank)])
        check(f'purchase create, legacy shape [{a}]', commit(tok, [put_new(bank, pdoc2)]), a == 'o')
        admin([rm(bank)])
        check(f'purchase create with a dedupeKey [{a}]', commit(tok, [put_new(bank, dict(pdoc2, dedupeKey='abc'))]), False)
        check(f'purchase create as a link purchase [{a}]', commit(tok, [put_new(bank, dict(pdoc2, source='link'))]), False)
        check(f'purchase create with a null dedupeKey [{a}]', commit(tok, [put_new(bank, dict(pdoc2, dedupeKey=None, status=None))]), a == 'o')
        admin([put(bank, dict(pdoc2, source='link', status='posted', needsHome=True, dedupeKey='abc'))])
        linked = dict(pdoc2, source='link', status='posted', needsHome=True, dedupeKey='abc')
        check(f'link purchase update keeping both [{a}]', commit(tok, [put(bank, dict(linked, needsHome=False))]), a == 'o')
        admin([put(bank, dict(linked, wasPending=False))])
        check(f'link purchase update leaving wasPending unchanged [{a}]', commit(tok, [put(bank, dict(linked, wasPending=False, needsHome=False))]), a == 'o')
        admin([put(bank, linked)])
        check(f'link purchase update changing dedupeKey [{a}]', commit(tok, [put(bank, dict(linked, dedupeKey='xyz'))]), False)
        check(f'link purchase update dropping dedupeKey [{a}]', commit(tok, [put(bank, {k: v for k, v in linked.items() if k != 'dedupeKey'})]), False)
        check(f'link purchase update changing source [{a}]', commit(tok, [put(bank, dict(linked, source='manual'))]), False)
        admin([put(bank, pdoc2)])
        check(f'legacy purchase update to a link source [{a}]', commit(tok, [put(bank, dict(pdoc2, source='link'))]), False)
        check(f'legacy purchase update adding a dedupeKey [{a}]', commit(tok, [put(bank, dict(pdoc2, dedupeKey='abc'))]), False)
    admin([rm(bank)])

    # A purchase read from an email is made only by Functions: a client creates none and never changes its source or
    # emailEventId, but may update emailWaiting. emailIntake and emailEvents are written by Functions; the app deletes an event.
    mail = f'{base}/purchases/mail-1'
    mdoc = dict(pdoc2, id='mail-1', source='email', status=None, emailEventId='ev-1', emailWaiting=True)
    for a, tok in actors.items():
        admin([rm(mail)])
        check(f'email purchase create [{a}]', commit(tok, [put_new(mail, mdoc)]), False)
        check(f'manual purchase create naming an email event [{a}]', commit(tok, [put_new(mail, dict(pdoc2, id='mail-1', emailEventId='ev-1'))]), False)
        admin([put(mail, mdoc)])
        check(f'email purchase read [{a}]', get(mail, tok), a == 'o')
        check(f'email purchase update emailWaiting [{a}]', commit(tok, [put(mail, dict(mdoc, emailWaiting=False))]), a == 'o')
        check(f'email purchase update changing emailEventId [{a}]', commit(tok, [put(mail, dict(mdoc, emailEventId='ev-2'))]), False)
        check(f'email purchase update dropping emailEventId [{a}]', commit(tok, [put(mail, {k: v for k, v in mdoc.items() if k != 'emailEventId'})]), False)
        check(f'email purchase update changing source [{a}]', commit(tok, [put(mail, dict(mdoc, source='manual'))]), False)
        check(f'email purchase delete [{a}]', commit(tok, [rm(mail)]), a == 'o')
    admin([rm(mail)])

    intake = f'{base}/emailIntake/address'
    idoc2 = dict(id='address', token='abcdefghijkl', createdAt=NOW, updatedAt=NOW, lastReceivedAt=None, confirmAt=None, sealed=None)
    event = f'{base}/emailEvents/ev-1'
    edoc = dict(id='ev-1', receivedAt=NOW, outcome='purchase', purchaseId=None, expiresAt=NOW, sealed=SEAL)
    for a, tok in actors.items():
        admin([rm(intake), rm(event)])
        check(f'emailIntake create [{a}]', commit(tok, [put_new(intake, idoc2)]), False)
        check(f'emailEvents create [{a}]', commit(tok, [put_new(event, edoc)]), False)
        admin([put(intake, idoc2), put(event, edoc)])
        check(f'emailIntake read [{a}]', get(intake, tok), a == 'o')
        check(f'emailEvents read [{a}]', get(event, tok), a == 'o')
        check(f'emailIntake update [{a}]', commit(tok, [put(intake, dict(idoc2, token='zzzzzzzzzzzz'))]), False)
        check(f'emailEvents update [{a}]', commit(tok, [put(event, dict(edoc, outcome='filtered'))]), False)
        check(f'emailEvents update purchaseId only [{a}]', commit(tok, [put(event, dict(edoc, purchaseId='purchases-9'))]), a == 'o')
        check(f'emailEvents update purchaseId to null [{a}]', commit(tok, [put(event, dict(edoc, purchaseId=None))]), False)
        check(f'emailEvents update purchaseId and outcome [{a}]', commit(tok, [put(event, dict(edoc, purchaseId='purchases-9', outcome='filtered'))]), False)
        linked = dict(edoc, purchaseId='purchases-gone')
        admin([put(event, linked), put(f'{base}/purchases/purchases-gone', dict(id='purchases-gone', createdAt=NOW, sealed=SEAL))])
        check(f'emailEvents mark removed while purchase exists [{a}]', commit(tok, [put(event, dict(linked, purchaseRemovedAt=NOW))]), False)
        admin([rm(f'{base}/purchases/purchases-gone')])
        check(f'emailEvents mark removed and repoint [{a}]', commit(tok, [put(event, dict(linked, purchaseRemovedAt=NOW, purchaseId='purchases-9'))]), False)
        check(f'emailEvents mark removed once purchase gone [{a}]', commit(tok, [put(event, dict(linked, purchaseRemovedAt=NOW))]), a == 'o')
        admin([put(event, edoc)])
        check(f'emailEvents answer notice [{a}]', commit(tok, [put(event, dict(edoc, noticeAnswer='dismissed', noticeAnsweredAt=NOW))]), a == 'o')
        check(f'emailEvents answer notice with another value [{a}]', commit(tok, [put(event, dict(edoc, noticeAnswer='other', noticeAnsweredAt=NOW))]), False)
        check(f'emailEvents answer notice and outcome [{a}]', commit(tok, [put(event, dict(edoc, noticeAnswer='dismissed', noticeAnsweredAt=NOW, outcome='filtered'))]), False)
        check(f'emailEvents answer notice without a time [{a}]', commit(tok, [put(event, dict(edoc, noticeAnswer='dismissed'))]), False)
        check(f'emailIntake delete [{a}]', commit(tok, [rm(intake)]), False)
        check(f'emailEvents delete [{a}]', commit(tok, [rm(event)]), a == 'o')
    admin([rm(intake), rm(event)])

    admin([put(f'{base}/purchases/purchases-1', dict(id='purchases-1', createdAt=NOW, sealed=SEAL))])
    img = f'{base}/purchases/purchases-1/receiptImages/img-1'
    idoc = dict(id='img-1', purchaseId='purchases-1', createdAt=NOW, bytes=10, sealed=SEAL)
    for a, tok in actors.items():
        admin([rm(img)])
        check(f'receipt image create [{a}]', commit(tok, [put_new(img, idoc)]), a == 'o')
        admin([put(img, idoc)])
        check(f'receipt image read [{a}]', get(img, tok), a == 'o')
        check(f'receipt image update [{a}]', commit(tok, [put(img, dict(idoc, bytes=11))]), False)
        check(f'receipt image delete [{a}]', commit(tok, [rm(img)]), a == 'o')

    rec = f'{base}/days/day-1/records/day-1_confirmed'
    rdoc = dict(id='day-1_confirmed', dayId='day-1', kind='confirmed', createdAt=NOW, sealed=SEAL)
    for a, tok in actors.items():
        admin([rm(rec)])
        check(f'record create [{a}]', commit(tok, [put_new(rec, rdoc)]), a == 'o')
        admin([put(rec, rdoc)])
        check(f'record read [{a}]', get(rec, tok), a == 'o')
        check(f'record update [{a}]', commit(tok, [put(rec, dict(rdoc, kind='proposed'))]), False)
        check(f'record delete [{a}]', commit(tok, [rm(rec)]), False)

    for p in ('apps/runway/server/keyring', 'apps/runway/keyChecks/latest', 'apps/runway/emailTokens/abcdefghijkl', f'apps/runway/server/{uid}/emailRate/2026112221'):
        admin([put(p, {'x': 1})])
        for a, tok in actors.items():
            check(f'{p} read [{a}]', get(p, tok), False)
            check(f'{p} write [{a}]', commit(tok, [put(p, {'x': 2})]), False)

    day = f'{base}/days/day-marks'
    old_day = dict(id='day-marks', status='confirmed', doneLineIds=['move:a'])
    marks = dict(old_day, handDoneLineIds=['move:a'], handUndoneLineIds=None)
    for a, tok in actors.items():
        admin([put(day, old_day)])
        check(f'day with no hand marks update [{a}]', commit(tok, [put(day, dict(old_day, doneLineIds=[]))]), a == 'o')
        admin([put(day, old_day)])
        check(f'day hand marks update [{a}]', commit(tok, [put(day, marks)]), a == 'o')

    if args.out:
        with open(args.out, 'w') as f: json.dump(dict(sorted(results.items())), f, indent=1)
    allowed = sum(1 for v in results.values() if v == 200)
    print(f'{len(results)} cases, {allowed} allowed, {len(results) - allowed} refused')
    for m in mismatches: print('EXPECTATION MISMATCH', m)
    print(f'{len(mismatches)} expectation mismatches')
    sys.exit(1 if mismatches else 0)


main()
