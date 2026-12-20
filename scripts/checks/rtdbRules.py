#!/usr/bin/env python3
"""Realtime Database rules matrix: what signed-out callers, a member and another member may read and write.

Reads are denied at the root (database.rules.json), so every path is private until its own rule opens it.
Today only `appVersion` (the site's version check, read before sign-in), `status/$uid` (presence) and Waybi's own
`waybi/live/$uid` and `waybi/points/$uid` (a person's latest spot and kept points, the owner only until sharing lands)
are open.
Run by `npm run check:rtdb-rules`, which starts the database emulator with this repo's rules. The emulator accepts
unsigned tokens, so each caller is a token made here rather than an Auth emulator account.
"""
import base64, json, os, sys, time, urllib.request, urllib.error

DB_HOST = os.environ['FIREBASE_DATABASE_EMULATOR_HOST']
PROJECT = os.environ.get('GCLOUD_PROJECT', 'demo-rules-matrix')
NS = f'{PROJECT}-default-rtdb'
NOW = int(time.time() * 1000)


def call(method, path, body=None, tok=None):
    url = f'http://{DB_HOST}/{path}.json?ns={NS}'
    h = {'Content-Type': 'application/json'}
    # "owner" is the emulator's admin and goes in the header; a member's ID token goes in `auth=`, as the REST API takes it.
    if tok == 'owner': h['Authorization'] = 'Bearer owner'
    elif tok: url += '&auth=' + tok
    data = None if body is None else json.dumps(body).encode()
    try:
        urllib.request.urlopen(urllib.request.Request(url, data=data, headers=h, method=method)).read()
        return 'allow'
    except urllib.error.HTTPError as e:
        if e.code in (401, 403): return 'deny'
        raise


def token(uid):
    """An unsigned ID token for `uid`, which the database emulator accepts as a signed-in caller."""
    b64 = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip('=')
    now = int(time.time())
    claims = {'iss': f'https://securetoken.google.com/{PROJECT}', 'aud': PROJECT, 'sub': uid, 'user_id': uid,
              'iat': now, 'exp': now + 3600, 'auth_time': now, 'firebase': {'sign_in_provider': 'google.com'}}
    return f"{b64({'alg': 'none', 'typ': 'JWT'})}.{b64(claims)}."


def main():
    me, other = f'me-{NOW}', f'other-{NOW}'
    me_tok, other_tok = token(me), token(other)

    # Seed as the emulator's admin ("owner" bypasses rules), the way the deploy workflow and functions write.
    call('PUT', 'appVersion', '1.0.0', 'owner')  # production stores a plain string (scripts/publishAppVersion.ts)
    call('PUT', f'status/{other}', {'state': 'online', 'lastChanged': NOW}, 'owner')
    call('PUT', 'anythingElse', {'secret': True}, 'owner')
    call('PUT', 'locations/someone', {'lat': 1, 'lng': 2}, 'owner')

    presence = {'state': 'online', 'lastChanged': NOW}
    # Waybi's upload (native/waybi/modules/waybi-tracking): one multi-path update per batch, as the Android SDK sends it.
    at = str(NOW)
    live = {'lat': 40.7, 'lon': -74.0, 'accuracyM': 12, 'atMs': NOW, 'mode': 'MOVING', 'freshness': 'FRESH',
            'updatedAt': {'.sv': 'timestamp'}}
    point = {'lat': 40.7, 'lon': -74.0, 'accuracyM': 12, 'speedMps': 1.4, 'source': 'FUSED', 'reason': 'MOVING'}
    call('PUT', f'waybi/live/{other}', live, 'owner')
    call('PUT', f'waybi/points/{other}/{at}', point, 'owner')
    # (case, method, path, body, token, expected)
    cases = [
        ('signed out reads appVersion', 'GET', 'appVersion', None, None, 'allow'),
        ('signed out reads someone\'s status', 'GET', f'status/{other}', None, None, 'allow'),
        ('signed out reads the root', 'GET', '', None, None, 'deny'),
        ('signed out reads /anythingElse', 'GET', 'anythingElse', None, None, 'deny'),
        ('signed out reads /locations', 'GET', 'locations', None, None, 'deny'),
        ('signed out writes appVersion', 'PUT', 'appVersion', '9.9.9', None, 'deny'),
        ('signed out writes a status', 'PUT', f'status/{other}', presence, None, 'deny'),
        ('member reads appVersion', 'GET', 'appVersion', None, me_tok, 'allow'),
        ('member reads another member\'s status', 'GET', f'status/{other}', None, me_tok, 'allow'),
        ('member reads the root', 'GET', '', None, me_tok, 'deny'),
        ('member reads /anythingElse', 'GET', 'anythingElse', None, me_tok, 'deny'),
        ('member reads the status list', 'GET', 'status', None, me_tok, 'deny'),
        ('member writes own status', 'PUT', f'status/{me}', presence, me_tok, 'allow'),
        # The site's onDisconnect writes this offline entry; REST can't register an onDisconnect, but the server
        # checks that write against the same `.write` rule when the client registers it.
        ('member writes own offline entry (the onDisconnect payload)', 'PUT', f'status/{me}',
         {'state': 'offline', 'currentLocation': None, 'lastChanges': NOW}, me_tok, 'allow'),
        ('member deletes own status', 'DELETE', f'status/{me}', None, me_tok, 'allow'),
        ('member writes another member\'s status', 'PUT', f'status/{other}', presence, me_tok, 'deny'),
        ('member writes appVersion', 'PUT', 'appVersion', {'version': '9.9.9'}, me_tok, 'deny'),
        ('member writes /anythingElse', 'PUT', 'anythingElse', {'x': 1}, me_tok, 'deny'),
        ('other member writes their own status', 'PUT', f'status/{other}', presence, other_tok, 'allow'),
        # Waybi: a person's latest spot and kept points are theirs alone until sharing rules land (#1596).
        ('waybi uploads a batch (multi-path update of points and the latest spot)', 'PATCH', 'waybi',
         {f'points/{me}/{at}': point, f'live/{me}': live}, me_tok, 'allow'),
        ('waybi reads own latest spot', 'GET', f'waybi/live/{me}', None, me_tok, 'allow'),
        ('waybi reads own points', 'GET', f'waybi/points/{me}', None, me_tok, 'allow'),
        ('waybi deletes own points', 'DELETE', f'waybi/points/{me}', None, me_tok, 'allow'),
        ('waybi reads another member\'s latest spot', 'GET', f'waybi/live/{other}', None, me_tok, 'deny'),
        ('waybi reads another member\'s points', 'GET', f'waybi/points/{other}', None, me_tok, 'deny'),
        ('waybi reads every latest spot', 'GET', 'waybi/live', None, me_tok, 'deny'),
        ('waybi signed out reads someone\'s latest spot', 'GET', f'waybi/live/{other}', None, None, 'deny'),
        ('waybi writes another member\'s latest spot', 'PUT', f'waybi/live/{other}', live, me_tok, 'deny'),
        ('waybi writes a point into another member\'s points', 'PUT', f'waybi/points/{other}/{at}', point, me_tok, 'deny'),
        ('waybi writes a latest spot with a latitude past 90', 'PUT', f'waybi/live/{me}', {**live, 'lat': 91}, me_tok, 'deny'),
        ('waybi writes a latest spot with an extra field', 'PUT', f'waybi/live/{me}', {**live, 'note': 'x'}, me_tok, 'deny'),
        ('waybi writes a latest spot with a made-up update time', 'PUT', f'waybi/live/{me}', {**live, 'updatedAt': 1}, me_tok, 'deny'),
        ('waybi writes a point under a key that is not a time', 'PUT', f'waybi/points/{me}/abc', point, me_tok, 'deny'),
        # A phone whose clock runs fast still uploads: its fix times come from its own clock.
        ('waybi writes a latest spot measured by a clock an hour fast', 'PUT', f'waybi/live/{me}', {**live, 'atMs': NOW + 3600000}, me_tok, 'allow'),
        ('waybi writes a point with no reason', 'PUT', f'waybi/points/{me}/{at}', {k: v for k, v in point.items() if k != 'reason'}, me_tok, 'deny'),
    ]

    failures = 0
    for name, method, path, body, tok, want in cases:
        got = call(method, path, body, tok)
        ok = got == want
        failures += 0 if ok else 1
        print(f"{'ok  ' if ok else 'FAIL'} {name}: {got} (want {want})")
    print(f'{len(cases) - failures}/{len(cases)} cases passed')
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()
