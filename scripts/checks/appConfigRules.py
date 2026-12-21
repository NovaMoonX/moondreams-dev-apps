#!/usr/bin/env python3
"""Firestore rules matrix for a mobile app's version gate, `appConfig/{appId}`.

Anyone reads it (the app checks it before sign-in); no client writes it, the admin included, since only the release
workflows write it with the Admin SDK. Run by `npm run check:app-config-rules`, which starts the Firestore emulator with
this repo's rules. The emulator accepts unsigned tokens, so each caller is a token made here.
"""
import base64, json, os, sys, time, urllib.request, urllib.error

FS_HOST = os.environ['FIRESTORE_EMULATOR_HOST']
PROJECT = os.environ.get('GCLOUD_PROJECT', 'demo-rules-matrix')
DOCS = f'projects/{PROJECT}/databases/(default)/documents'
GATE = {'iosVersion': {'stringValue': '0.1.0'}, 'androidVersion': {'stringValue': '0.1.0'}}


def token(uid, email=None):
    """An unsigned ID token, which the Firestore emulator accepts as a signed-in caller."""
    b64 = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip('=')
    now = int(time.time())
    claims = {'iss': f'https://securetoken.google.com/{PROJECT}', 'aud': PROJECT, 'sub': uid, 'user_id': uid,
              'iat': now, 'exp': now + 3600, 'auth_time': now, 'firebase': {'sign_in_provider': 'google.com'}}
    if email: claims.update(email=email, email_verified=True)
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
    call('PATCH', 'appConfig/waybi', 'owner', GATE)  # as the release workflow's service account, which the rules never limit
    member, admin = token(f'member-{time.time_ns()}'), token('admin-uid', 'nova@moondreams.dev')
    raised = {'androidVersion': {'stringValue': '9.9.9'}}
    cases = [
        ('signed out reads the gate before sign-in (useVersionGate)', 'GET', 'appConfig/waybi', None, None, 'allow'),
        ('a member reads the gate', 'GET', 'appConfig/waybi', member, None, 'allow'),
        ('a member reads another app’s gate', 'GET', 'appConfig/another-app', member, None, 'allow'),
        ('signed out writes the gate', 'PATCH', 'appConfig/waybi', None, raised, 'deny'),
        ('a member raises the gate', 'PATCH', 'appConfig/waybi', member, raised, 'deny'),
        ('a member creates a gate for a new app', 'PATCH', 'appConfig/new-app', member, GATE, 'deny'),
        ('a member deletes the gate', 'DELETE', 'appConfig/waybi', member, None, 'deny'),
        ('the admin raises the gate from a client', 'PATCH', 'appConfig/waybi', admin, raised, 'deny'),
    ]
    failures = [f'{name}: got {got}, want {want}' for name, method, path, tok, fields, want in cases
                if (got := call(method, path, tok, fields)) != want]
    for failure in failures: print('✗', failure)
    if failures: sys.exit(1)
    print(f'appConfig rules OK: {len(cases)} cases.')


main()
