#!/usr/bin/env python3
"""Someone removed from a Waybi circle, or blocked, stops seeing spots at once, on listeners that are already open.

Run by `npm run check:waybi-cut-off`, which starts the database emulator with this repo's rules. Nothing here runs the
sharing sync: the grants stay as they were, so each cut-off shown is the rules' own.
"""
import base64, json, os, sys, threading, time, urllib.error, urllib.request

HOST = os.environ['FIREBASE_DATABASE_EMULATOR_HOST']
PROJECT = os.environ.get('GCLOUD_PROJECT', 'demo-waybi-cut-off')
NS = f'{PROJECT}-default-rtdb'
NOW = int(time.time() * 1000)
WAIT_S = 5
SV = {'.sv': 'timestamp'}
failures = []


def token(uid):
    b64 = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip('=')
    now = int(time.time())
    return b64({'alg': 'none', 'typ': 'JWT'}) + '.' + b64({
        'iss': f'https://securetoken.google.com/{PROJECT}', 'aud': PROJECT, 'sub': uid, 'user_id': uid,
        'iat': now, 'exp': now + 3600, 'auth_time': now, 'firebase': {'sign_in_provider': 'google.com'}}) + '.'


def request(method, path, body=None, who=None, accept=None):
    url = f'http://{HOST}/{path}.json?ns={NS}' + (f'&auth={token(who)}' if who and who != 'admin' else '')
    headers = {'Content-Type': 'application/json', **({'Accept': accept} if accept else {}),
               **({'Authorization': 'Bearer owner'} if who == 'admin' else {})}
    return urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(), headers=headers, method=method)


def call(method, path, body=None, who=None):
    """(status, body) as the caller gets it."""
    try:
        with urllib.request.urlopen(request(method, path, body, who)) as r:
            return r.status, json.loads(r.read() or 'null')
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or 'null')


class Listener:
    """An open listener, as the app's map holds one. `events` is [(name, seconds since epoch)]."""
    def __init__(self, path, who):
        self.name, self.events = f'{who} on {path}', []
        self.res = urllib.request.urlopen(request('GET', path, None, who, 'text/event-stream'), timeout=60)
        threading.Thread(target=self.run, daemon=True).start()

    def run(self):
        try:
            for line in self.res:
                if line.startswith(b'event:'):
                    self.events.append((line.split(b':', 1)[1].strip().decode(), time.time()))
        except OSError:
            pass

    def seen(self, name, since=0.0, wait=WAIT_S):
        end = time.time() + wait
        while True:
            at = next((t for n, t in list(self.events) if n == name and t >= since), None)
            if at is not None or time.time() > end:
                return at
            time.sleep(0.02)


def check(name, ok, detail=''):
    print(f"{'ok  ' if ok else 'FAIL'} {name}{': ' + detail if detail else ''}")
    if not ok:
        failures.append(name)


def cut(listener, since):
    at = listener.seen('cancel', since)
    check(f'{listener.name} is cut off', at is not None, f'{(at - since) * 1000:.0f} ms after' if at else f'still open after {WAIT_S} s')


def spot():
    return {'lat': 1, 'lon': 2, 'accuracyM': 10, 'atMs': NOW, 'updatedAt': SV}


def main():
    people = ('nia', 'alex', 'kai', 'mom')
    member = {'joinedAt': NOW, 'level': 'stream'}
    grant = {'via': 'circle-fam', 'from': 0}
    call('PUT', 'waybi', {
        'circles': {'circle-fam': {'meta': {'name': 'Family', 'createdBy': 'nia', 'createdAt': NOW},
                                   'members': {**{p: member for p in people}, 'mom': {**member, 'level': 'nothing'}}}},
        'userCircles': {p: {'circle-fam': True} for p in people},
        'circlePlaces': {'circle-fam': {'place-home-1': {'name': 'Home', 'createdBy': 'nia'}}},
        'access': {o: {v: {'spot': grant, 'stream': grant, 'places': grant} for v in people if v != o} for o in people},
        # What each may see of the others' choices, as the sharing trigger writes it (circleViews.ts).
        'circleViews': {'circle-fam': {v: {**{o: member for o in people}, v: {'joinedAt': NOW}, 'mom': {**member, 'level': 'nothing'}}
                                       for v in people}},
        'live': {p: spot() for p in people}, 'stream': {p: spot() for p in people},
    }, 'admin')

    print('\nRemoving alex from the circle')
    alex = [Listener(p, 'alex') for p in ('waybi/live/nia', 'waybi/stream/nia', 'waybi/live/kai', 'waybi/circleViews/circle-fam/alex', 'waybi/circlePlaces/circle-fam')]
    of_alex = [Listener('waybi/live/alex', 'nia'), Listener('waybi/stream/alex', 'kai')]
    kai = Listener('waybi/live/nia', 'kai')
    for l in (*alex, *of_alex, kai):
        assert l.seen('put'), f'{l.name} never opened'
    since = time.time()
    call('PATCH', 'waybi', {'circles/circle-fam/members/alex': None, 'userCircles/alex/circle-fam': None}, 'admin')
    for l in (*alex, *of_alex):
        cut(l, since)
    check('the old grant is still there, so the rules did this, not the sync', call('GET', 'waybi/access/nia/alex', None, 'admin')[1] is not None)
    check('alex cannot open it again', call('GET', 'waybi/live/nia', None, 'alex')[0] == 401)
    moved = time.time()
    call('PUT', 'waybi/live/nia', spot(), 'nia')
    check('kai, still in the circle, keeps getting spots', kai.seen('put', moved) is not None and kai.seen('cancel', since, 0) is None)
    check('alex gets nothing after the cut', all(l.seen('put', moved, 0.3) is None for l in alex))

    print('\nnia blocks kai')
    own_before = call('GET', 'waybi/access/kai', None, 'kai')
    live = Listener('waybi/stream/nia', 'kai')
    assert live.seen('put')
    since = time.time()
    status, body = call('PATCH', 'waybi', {'blocks/nia/kai': {'at': SV}, 'direct/nia/kai': None}, 'nia')
    check('nia can block', status == 200, str(body) if status != 200 else '')
    cut(kai, since)
    cut(live, since)
    blocked, hidden = call('GET', 'waybi/live/nia', None, 'kai'), call('GET', 'waybi/live/mom', None, 'kai')
    check('the refusal kai gets is word for word the one for someone Hidden', blocked == hidden and blocked[0] == 401, str(blocked))
    # The sync's own work, which no function does here: the grant goes, and kai's list says Hidden (circleViews.ts).
    call('PATCH', 'waybi', {'access/nia/kai': None, 'access/mom/kai': None,
                            'circleViews/circle-fam/kai/nia': {**member, 'level': 'nothing'}}, 'admin')
    reads = [f'waybi/{p}' for p in ('live/{0}', 'stream/{0}', 'access/{0}/kai', 'circles/circle-fam/members/{0}',
                                    'circles/circle-fam/members/{0}/level', 'circles/circle-fam/members/{0}/breakUntil',
                                    'circleViews/circle-fam/kai/{0}', 'circleViews/circle-fam/{0}/kai')]
    for path in reads:
        check(f'kai reads the same of nia, who blocked them, as of mom, who is Hidden: {path}',
              call('GET', path.format('nia'), None, 'kai') == call('GET', path.format('mom'), None, 'kai'))
    check("kai's own list of who sees them is unchanged", call('GET', 'waybi/access/kai', None, 'kai') == own_before)
    check('kai can still share with nia for a while, so no refusal gives it away',
          call('PUT', 'waybi/direct/kai/nia', {'until': NOW + 3600000, 'createdAt': SV}, 'kai')[0] == 200)
    check('kai cannot read the block', call('GET', 'waybi/blocks/nia/kai', None, 'kai')[0] == 401)
    check('kai asking for a block that is not there gets the same answer', call('GET', 'waybi/blocks/nia/kai', None, 'kai') == call('GET', 'waybi/blocks/mom/kai', None, 'kai'))
    check('kai cannot lift the block', call('DELETE', 'waybi/blocks/nia/kai', None, 'kai')[0] == 401)
    check('kai cannot block in someone else\'s name', call('PUT', 'waybi/blocks/mom/kai', {'at': SV}, 'kai')[0] == 401)
    check('nia reads their own list', call('GET', 'waybi/blocks/nia', None, 'nia')[0] == 200)
    check('nia cannot block themselves', call('PUT', 'waybi/blocks/nia/nia', {'at': SV}, 'nia')[0] == 401)
    check('nia unblocks', call('DELETE', 'waybi/blocks/nia/kai', None, 'nia')[0] == 200)
    call('PUT', 'waybi/access/nia/kai', {'spot': grant, 'stream': grant, 'places': grant}, 'admin')  # the sync's work again
    check('kai sees nia again', call('GET', 'waybi/live/nia', None, 'kai')[0] == 200)

    print(f"\n{len(failures)} failed" if failures else '\nall passed')
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()
