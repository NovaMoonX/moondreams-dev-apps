#!/usr/bin/env python3
"""Firestore rules matrix for the owner's answers, `pipeline/ownerAnswers/prs/{pr}/items/{id}`.

The `Owner review` check trusts these records as proof that the owner answered on the admin dashboard, so no client reads
or writes them, the admin included: only the dashboard's callables write them with the Admin SDK, after checking the
owner's sign-in. Run by `npm run check:owner-answers-rules`, which starts the Firestore emulator with this repo's rules.
The emulator accepts unsigned tokens, so each caller is a token made here.
"""
import base64, json, os, sys, time, urllib.request, urllib.error

FS_HOST = os.environ['FIRESTORE_EMULATOR_HOST']
PROJECT = os.environ.get('GCLOUD_PROJECT', 'demo-rules-matrix')
DOCS = f'projects/{PROJECT}/databases/(default)/documents'
ITEM = 'pipeline/ownerAnswers/prs/42/items/' + 'a' * 32
RECORD = {'key': {'stringValue': 'should the map update live?'}, 'kind': {'stringValue': 'answered'},
          'at': {'integerValue': '1'}, 'uid': {'stringValue': 'admin-uid'}, 'prNumber': {'integerValue': '42'}}


def token(uid, email=None, admin=False):
    """An unsigned ID token, which the Firestore emulator accepts as a signed-in caller."""
    b64 = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip('=')
    now = int(time.time())
    claims = {'iss': f'https://securetoken.google.com/{PROJECT}', 'aud': PROJECT, 'sub': uid, 'user_id': uid,
              'iat': now, 'exp': now + 3600, 'auth_time': now, 'firebase': {'sign_in_provider': 'google.com'}}
    if email: claims.update(email=email, email_verified=True)
    if admin: claims['admin'] = True
    return f"{b64({'alg': 'none', 'typ': 'JWT'})}.{b64(claims)}."


def call(method, path, tok=None, fields=None):
    h = {'Content-Type': 'application/json'}
    if tok: h['Authorization'] = 'Bearer ' + tok
    data = None if fields is None else json.dumps({'fields': fields}).encode()
    try:
        urllib.request.urlopen(urllib.request.Request(f'http://{FS_HOST}/v1/{DOCS}/{path}', data=data, headers=h, method=method)).read()
        return 'allow'
    except urllib.error.HTTPError as e:
        if e.code in (401, 403): return 'deny'
        if e.code == 404 and method == 'GET': return 'allow'  # read allowed, no such document
        raise


def main():
    call('PATCH', ITEM, 'owner', RECORD)  # as the dashboard's callables, with the Admin SDK, which the rules never limit
    call('PATCH', 'pipeline/inbox', 'owner', {'prs': {'arrayValue': {}}})
    member = token(f'member-{time.time_ns()}')
    admin = token('admin-uid', 'nova@moondreams.dev')
    claimed = token('claimed-admin', admin=True)
    items = ITEM.rsplit('/', 1)[0]
    cases = [
        ('signed out reads a record', 'GET', ITEM, None, None, 'deny'),
        ('a member reads a record', 'GET', ITEM, member, None, 'deny'),
        ('the admin reads a record from a client', 'GET', ITEM, admin, None, 'deny'),
        ('the admin lists a PR’s records from a client', 'GET', items, admin, None, 'deny'),
        ('signed out writes a record', 'PATCH', ITEM, None, RECORD, 'deny'),
        ('a member writes a record', 'PATCH', ITEM, member, RECORD, 'deny'),
        ('the admin writes a record from a client', 'PATCH', ITEM, admin, RECORD, 'deny'),
        ('an admin-claim token writes a record', 'PATCH', ITEM, claimed, RECORD, 'deny'),
        ('the admin writes a record for a new PR', 'PATCH', 'pipeline/ownerAnswers/prs/7/items/' + 'b' * 32, admin, RECORD, 'deny'),
        ('the admin deletes a record from a client', 'DELETE', ITEM, admin, None, 'deny'),
        ('the admin writes the parent document', 'PATCH', 'pipeline/ownerAnswers', admin, RECORD, 'deny'),
        # The rule beside it is unchanged: the admin still reads the dashboard's documents, and nobody else does.
        ('the admin reads the inbox', 'GET', 'pipeline/inbox', admin, None, 'allow'),
        ('a member reads the inbox', 'GET', 'pipeline/inbox', member, None, 'deny'),
        ('the admin writes the inbox from a client', 'PATCH', 'pipeline/inbox', admin, {}, 'deny'),
    ]
    failures = [f'{name}: got {got}, want {want}' for name, method, path, tok, fields, want in cases
                if (got := call(method, path, tok, fields)) != want]
    for failure in failures: print('✗', failure)
    if failures: sys.exit(1)
    print(f'owner answers rules OK: {len(cases)} cases.')


main()
