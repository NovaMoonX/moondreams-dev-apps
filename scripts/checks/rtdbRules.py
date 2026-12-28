#!/usr/bin/env python3
"""Realtime Database rules matrix: what signed-out callers, a member and another member may read and write.

Reads are denied at the root (database.rules.json), so every path is private until its own rule opens it.
Today only `appVersion` (the site's version check, read before sign-in), `status/$uid` (presence) and Waybi's paths
are open: `waybi/live/$uid` (a person's latest spot: the owner, a viewer of an unexpired direct share, or a circle
member the owner shares On the map or Live with and isn't on a break from), `waybi/stream/$uid` (the Live record:
the same, but only through a circle the owner keeps on Live, or for the one person a running Look is for: the
function-written `waybi/looks`, mirrored at `waybi/lookOut`, beside each person's own `waybi/lookSettings`),
`waybi/points/$uid` (the owner only), circles and their
members, each person's circle list, direct shares, and the function-written `waybi/access` and `waybi/directTo`
(`waybi/circleTombstones` has no client read or write: it retires a removed circle's id; nor have `waybi/invites`,
`waybi/circleInvites` and `waybi/inviteMisses`, which only the invite callables use, nor `waybi/problemReports` and
`waybi/reportSends`, which only the report functions use), `waybi/myReports/$uid` (a person's own reports, read by them), `waybi/deletions/$uid`
(a pending account deletion: its owner reads it, only the deletion callables write it, and while it stands nobody
else reads the person's spot and their phone adds no spot or day history), places: each
person's own (`waybi/userPlaces/$uid`), a circle's (`waybi/circlePlaces/$cid`, its members; changed by its maker, or by
anyone there once the maker has left it with the circle) and each member's quiet switches (`waybi/placeQuiet/$uid`), and each person's block list (`waybi/blocks/$owner`, theirs alone; it shuts the people on it out of `live` and `stream`), and each person's photo (`waybi/myPhoto/$uid`, theirs alone; a copy per circle at `waybi/circlePhotos/$cid/$uid`, read by its members), and a circle's own picture (`waybi/circlePicture/$cid`: its members read it and only the one who made the circle changes it).
anyone there once the maker has left it with the circle), each member's quiet switches (`waybi/placeQuiet/$uid`),
each person's photo (`waybi/myPhoto/$uid`, theirs alone; a copy per circle at `waybi/circlePhotos/$cid/$uid`, read by its
members), and day history: `waybi/history/$uid` (the owner's full days), `waybi/historyShared/$uid` (the copy with breaks cut,
read through a circle's `history` grant), `waybi/historyOff/$uid` (the owner's switches) and `waybi/breaks` (server only).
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


def seed_sharing(me, live, point, stream):
    """Waybi's sharing: one owner per situation, each sharing (or not) with `me`, seeded as the Admin SDK
    writes it: membership by the invite callable, `access` by the sharing trigger. A stale `access` node stands for the
    seconds before the trigger catches up, and must never let a read through on its own."""
    s = {k: f'{k}-{NOW}' for k in ('blockedMe', 'blockedDirect', 'live', 'stream', 'streamBreak', 'goLive', 'goLiveOver', 'goLiveNothing',
                                   'goLiveBreak', 'goLiveBreakOver', 'places', 'nothing', 'onBreak', 'breakOver', 'removedMe',
                                   'ownerLeft', 'histOffMe', 'histOffCircle', 'direct', 'expired', 'stranger', 'leave', 'breakOne', 'pending',
                                   'notStarted', 'startLate', 'yesMe', 'yesMeOff', 'look', 'lookOver', 'lookAsk', 'lookDeclined')}
    c = {k: f'c-{k}-{NOW}' for k in ('blockedMe', 'live', 'stream', 'streamBreak', 'goLive', 'goLiveOver', 'goLiveNothing',
                                     'goLiveBreak', 'goLiveBreakOver', 'places', 'nothing', 'onBreak', 'breakOver', 'removedMe',
                                     'ownerLeft', 'histOffMe', 'histOffCircle', 'leave', 'pending',
                                     'notStarted', 'startLate', 'yesMe', 'yesMeOff', 'look', 'lookOver', 'lookAsk', 'lookDeclined')}
    hour = 3600000
    member = lambda level, **extra: {'joinedAt': NOW, 'level': level, **extra}
    rosters = {
        'live': {s['live']: member('live', name='Ash'), me: member('live')},
        'stream': {s['stream']: member('stream'), me: member('live')},
        'streamBreak': {s['streamBreak']: member('stream', breakUntil=NOW + hour), me: member('live')},
        # Go Live for a while, from Arrive & leave: running, ended, from Nothing, and during a break.
        'goLive': {s['goLive']: member('places', goLive={'until': NOW + hour, 'startedAt': NOW, 'note': 'Hike'}), me: member('live')},
        'goLiveOver': {s['goLiveOver']: member('places', goLive={'until': NOW - 1000, 'startedAt': NOW - hour}), me: member('live')},
        'goLiveNothing': {s['goLiveNothing']: member('nothing', goLive={'until': NOW + hour, 'startedAt': NOW}), me: member('live')},
        'goLiveBreak': {s['goLiveBreak']: member('live', breakUntil=NOW + hour, goLive={'until': NOW + hour, 'startedAt': NOW}), me: member('live')},
        'goLiveBreakOver': {s['goLiveBreakOver']: member('live', breakUntil=NOW - 60000, goLive={'until': NOW + hour, 'startedAt': NOW - hour}), me: member('live')},
        'places': {s['places']: member('places'), me: member('live')},
        'nothing': {s['nothing']: member('nothing'), me: member('live')},
        'onBreak': {s['onBreak']: member('live', breakUntil=NOW + hour), me: member('live')},
        'breakOver': {s['breakOver']: member('live', breakUntil=NOW - 60000), me: member('live')},
        'removedMe': {s['removedMe']: member('live')},
        'ownerLeft': {me: member('live')},
        # Day history turned off by the owner: for `me`, and for the circle they share with `me`.
        'histOffMe': {s['histOffMe']: member('live'), me: member('live')},
        'histOffCircle': {s['histOffCircle']: member('live'), me: member('live')},
        # Shares Live with `me` in a circle and directly, and has asked for their account to be deleted.
        'pending': {s['pending']: member('stream'), me: member('live')},
        # Shares Live with `me` in a circle, with the grant still there, and has blocked them.
        'blockedMe': {s['blockedMe']: member('stream'), me: member('live')},
        # Look now (#1784): each owner shares On the map with `me`; their record for `me` is a running Look, one that
        # has ended, an ask not yet answered, and a no.
        'look': {s['look']: member('live'), me: member('live')},
        'lookOver': {s['lookOver']: member('live'), me: member('live')},
        'lookAsk': {s['lookAsk']: member('live'), me: member('live')},
        'lookDeclined': {s['lookDeclined']: member('live'), me: member('live')},
        # Day history off until the owner says yes (owner, Dec 25): never said yes; said yes on Dec 23; turned it off for
        # the circle they share with `me` but said yes to `me`'s ask on Dec 22; the same, also off for `me` themselves.
        'notStarted': {s['notStarted']: member('live'), me: member('live')},
        'startLate': {s['startLate']: member('live'), me: member('live')},
        'yesMe': {s['yesMe']: member('live'), me: member('live')},
        'yesMeOff': {s['yesMeOff']: member('live'), me: member('live')},
        # Where `me` leaves during the run: a member at Live with `me` until then.
        'leave': {s['leave']: member('live'), me: member('live')},
    }
    for k, roster in rosters.items():
        call('PUT', f'waybi/circles/{c[k]}', {'meta': {'name': k, 'createdBy': me, 'createdAt': NOW}, 'members': roster}, 'owner')
        for uid in roster:
            call('PUT', f'waybi/userCircles/{uid}/{c[k]}', True, 'owner')
        # Each of these owners once shared Live with `me`, so each grant still points at the circle: the ones who have
        # since moved to Places only or Nothing, left, or removed `me` hold a stale grant the rule must see through.
        # Every grant also carries a stale Live part: only a circle still on Live, with no break, may honour it.
        grant = {'via': c[k], 'from': NOW + hour if k in ('onBreak', 'streamBreak', 'goLiveBreak') else 0}
        call('PUT', f'waybi/access/{s[k]}/{me}', {'stream': grant, 'goLive': {'via': c[k], 'from': 0}, 'spot': grant, 'places': grant,
                                                  'history': grant}, 'owner')
    # A break is per circle (#1599): this owner is on a break from one circle and still On the map in another they
    # share with `me`, so the trigger points the grant at the other circle and the spot stays readable there.
    for k, level in (('breakOne', member('live', breakUntil=NOW + hour)), ('breakOneOther', member('live'))):
        c[k] = f'c-{k}-{NOW}'
        call('PUT', f'waybi/circles/{c[k]}', {'meta': {'name': k, 'createdBy': me, 'createdAt': NOW},
                                              'members': {s['breakOne']: level, me: member('live')}}, 'owner')
        for uid in (s['breakOne'], me):
            call('PUT', f'waybi/userCircles/{uid}/{c[k]}', True, 'owner')
    other = {'via': c['breakOneOther'], 'from': 0}
    call('PUT', f'waybi/access/{s["breakOne"]}/{me}', {'spot': other, 'places': other}, 'owner')
    call('PUT', f'waybi/direct/{s["direct"]}/{me}', {'until': NOW + hour, 'createdAt': NOW}, 'owner')
    call('PUT', f'waybi/direct/{s["expired"]}/{me}', {'until': NOW - 1000, 'createdAt': NOW - hour}, 'owner')
    call('PUT', f'waybi/directTo/{me}/{s["direct"]}', {'until': NOW + hour}, 'owner')
    call('PUT', f'waybi/direct/{s["pending"]}/{me}', {'until': NOW + hour, 'createdAt': NOW}, 'owner')
    call('PUT', f'waybi/direct/{s["blockedDirect"]}/{me}', {'until': NOW + hour, 'createdAt': NOW}, 'owner')
    for k in ('blockedMe', 'blockedDirect'):
        call('PUT', f'waybi/blocks/{s[k]}/{me}', {'at': NOW, 'name': 'Me'}, 'owner')
    # Looks as the Look callables write them: under the owner (read by the rules) and mirrored under the viewer.
    looks = {
        'blockedMe': {'askedAt': NOW, 'state': 'allowed', 'untilMs': NOW + hour, 'answeredAt': NOW},
        'look': {'askedAt': NOW, 'state': 'allowed', 'untilMs': NOW + hour, 'answeredAt': NOW},
        'lookOver': {'askedAt': NOW - hour, 'state': 'allowed', 'untilMs': NOW - 1000, 'answeredAt': NOW - hour},
        'lookAsk': {'askedAt': NOW, 'state': 'ask', 'untilMs': NOW + hour},
        'lookDeclined': {'askedAt': NOW, 'state': 'declined', 'untilMs': NOW + hour, 'answeredAt': NOW},
    }
    for k, record in looks.items():
        call('PUT', f'waybi/looks/{s[k]}/{me}', record, 'owner')
        call('PUT', f'waybi/lookOut/{me}/{s[k]}', record, 'owner')
    # Only the deletion callable writes this; the rules hide the person while it stands.
    call('PUT', f'waybi/deletions/{s["pending"]}', {'requestedAt': NOW, 'deleteAt': NOW + 14 * 86400000}, 'owner')
    # A circle the sharing trigger removed once nobody was left in it: only its tombstone remains.
    c['removed'] = f'c-removed-{NOW}'
    call('PUT', f'waybi/circleTombstones/{c["removed"]}', True, 'owner')
    # An invite as the invite callable writes it: only the server reads and writes codes.
    call('PUT', 'waybi/invites/K7Q4MD', {'cid': c['live'], 'createdBy': me, 'inviterName': 'Me', 'createdAt': NOW,
                                         'expiresAt': NOW + 7 * 24 * hour, 'usesLeft': 20}, 'owner')
    call('PUT', f'waybi/circleInvites/{c["live"]}', {'code': 'K7Q4MD', 'expiresAt': NOW + 7 * 24 * hour}, 'owner')
    call('PUT', f'waybi/historyOff/{s["histOffMe"]}', {'people': {me: True}}, 'owner')
    call('PUT', f'waybi/historyOff/{s["histOffCircle"]}', {'circles': {c['histOffCircle']: True}}, 'owner')
    for k in ('yesMe', 'yesMeOff'):
        call('PUT', f'waybi/historyOff/{s[k]}', {'circles': {c[k]: True}, **({'people': {me: True}} if k == 'yesMeOff' else {})}, 'owner')
        call('PUT', f'waybi/historyYes/{s[k]}/{me}', {'day': '2026-12-22', 'at': NOW}, 'owner')
    for uid in s.values():
        if uid == s['notStarted']:
            continue
        call('PUT', f'waybi/historyStart/{uid}', {'day': '2026-12-23' if uid == s['startLate'] else '2026-12-01', 'at': NOW}, 'owner')
    day = {'zone': 'UTC', 'entries': [{'kind': 'unknown', 'fromMs': NOW - 3600000, 'toMs': NOW}], 'computedAt': NOW, 'throughKey': NOW}
    for uid in s.values():
        call('PUT', f'waybi/history/{uid}/days/2026-12-22', day, 'owner')
        call('PUT', f'waybi/historyShared/{uid}/days/2026-12-22', day, 'owner')
        call('PUT', f'waybi/historyShared/{uid}/days/2026-12-21', day, 'owner')
        call('PUT', f'waybi/breaks/{uid}/{c["live"]}/{NOW - 7200000}', NOW - 3600000, 'owner')
    for uid in s.values():
        call('PUT', f'waybi/live/{uid}', live, 'owner')
        call('PUT', f'waybi/stream/{uid}', stream, 'owner')
        call('PUT', f'waybi/points/{uid}/{NOW}', point, 'owner')
    return {'s': s, 'c': c, 'live': live, 'point': point, 'stream': stream}


def sharing_cases(me, me_tok, sharing):
    s, c = sharing['s'], sharing['c']
    live, point, stream_rec = sharing['live'], sharing['point'], sharing['stream']
    tok = {k: token(uid) for k, uid in s.items()}
    sv = {'.sv': 'timestamp'}
    hour, day = 3600000, 86400000
    new_cid = f'c-new-{NOW}'
    meta = {'name': 'Home', 'createdBy': me, 'createdAt': sv}
    mine = {'joinedAt': sv, 'level': 'live'}
    # The share that ends while the matrix runs: written by the phone a few seconds before it is read.
    ends_at = int(time.time() * 1000) + 4000
    return [
        # Reading someone's latest spot (the map's listener on `waybi/live/<them>`).
        ('sharing: circle member at Live reads the spot', 'GET', f'waybi/live/{s["live"]}', None, me_tok, 'allow'),
        ('sharing: circle member at Places only cannot read the spot (even with a stale Live grant)', 'GET', f'waybi/live/{s["places"]}', None, me_tok, 'deny'),
        ('sharing: circle member at Nothing cannot read the spot (even with a stale grant)', 'GET', f'waybi/live/{s["nothing"]}', None, me_tok, 'deny'),
        ('sharing: owner on a break from the circle cannot be read', 'GET', f'waybi/live/{s["onBreak"]}', None, me_tok, 'deny'),
        ('sharing: a break from one circle leaves the spot readable through another circle', 'GET', f'waybi/live/{s["breakOne"]}', None, me_tok, 'allow'),
        ('sharing: owner whose break has ended is read again', 'GET', f'waybi/live/{s["breakOver"]}', None, me_tok, 'allow'),
        ('sharing: a direct share before its end reads the spot', 'GET', f'waybi/live/{s["direct"]}', None, me_tok, 'allow'),
        ('sharing: a direct share past its end cannot read', 'GET', f'waybi/live/{s["expired"]}', None, me_tok, 'deny'),
        ('sharing: a removed member cannot read while a stale grant remains', 'GET', f'waybi/live/{s["removedMe"]}', None, me_tok, 'deny'),
        ('sharing: cannot read an owner who left the circle while a stale grant remains', 'GET', f'waybi/live/{s["ownerLeft"]}', None, me_tok, 'deny'),
        ('sharing: a stranger cannot read a shared spot', 'GET', f'waybi/live/{s["live"]}', None, tok['stranger'], 'deny'),
        ('sharing: signed out cannot read a shared spot', 'GET', f'waybi/live/{s["live"]}', None, None, 'deny'),
        # Look now (#1784): an allowed Look lets only the person who asked read the Live record, and only until it ends.
        ('look: the asker reads the Live record during a Look', 'GET', f'waybi/stream/{s["look"]}', None, me_tok, 'allow'),
        ('look: a Look never lets anyone but the asker read the Live record', 'GET', f'waybi/stream/{s["look"]}', None, tok['stranger'], 'deny'),
        ('look: an ended Look cannot be read Live, with no cleanup run', 'GET', f'waybi/stream/{s["lookOver"]}', None, me_tok, 'deny'),
        ('look: an ask not yet answered cannot be read Live', 'GET', f'waybi/stream/{s["lookAsk"]}', None, me_tok, 'deny'),
        ('look: a no cannot be read Live', 'GET', f'waybi/stream/{s["lookDeclined"]}', None, me_tok, 'deny'),
        ('look: block: a running Look cannot reach past a block', 'GET', f'waybi/stream/{s["blockedMe"]}', None, me_tok, 'deny'),
        ('look: block: the asker still reads their own ask, as any asker does', 'GET', f'waybi/looks/{s["blockedMe"]}/{me}', None, me_tok, 'allow'),
        ('look: the asker reads their Look', 'GET', f'waybi/looks/{s["look"]}/{me}', None, me_tok, 'allow'),
        ('look: the looked-at person reads every Look at them', 'GET', f'waybi/looks/{s["look"]}', None, tok['look'], 'allow'),
        ('look: the asker reads every Look at that person', 'GET', f'waybi/looks/{s["look"]}', None, me_tok, 'deny'),
        ('look: someone else reads a Look', 'GET', f'waybi/looks/{s["look"]}/{me}', None, tok['stranger'], 'deny'),
        ('look: the asker reads their own Looks list', 'GET', f'waybi/lookOut/{me}', None, me_tok, 'allow'),
        ('look: someone reads another person\'s Looks list', 'GET', f'waybi/lookOut/{me}', None, tok['stranger'], 'deny'),
        ('look: the asker writes a Look for themselves', 'PUT', f'waybi/looks/{s["lookAsk"]}/{me}', {'askedAt': NOW, 'state': 'allowed', 'untilMs': NOW + hour}, me_tok, 'deny'),
        ('look: the looked-at person writes a Look', 'PUT', f'waybi/looks/{s["lookAsk"]}/{me}', {'askedAt': NOW, 'state': 'allowed', 'untilMs': NOW + hour}, tok['lookAsk'], 'deny'),
        ('look: the asker writes to their Looks list', 'PUT', f'waybi/lookOut/{me}/{s["lookAsk"]}', {'askedAt': NOW, 'state': 'allowed'}, me_tok, 'deny'),
        ('look: the asker clears a no', 'DELETE', f'waybi/looks/{s["lookDeclined"]}/{me}', None, me_tok, 'deny'),
        ('look: a person sets Always allow for someone', 'PUT', f'waybi/lookSettings/{s["look"]}/{me}', 'always', tok['look'], 'allow'),
        ('look: a person sets Never for someone', 'PUT', f'waybi/lookSettings/{s["look"]}/{me}', 'never', tok['look'], 'allow'),
        ('look: a person goes back to Ask me by clearing it', 'DELETE', f'waybi/lookSettings/{s["look"]}/{me}', None, tok['look'], 'allow'),
        ('look: a choice that isn\'t one', 'PUT', f'waybi/lookSettings/{s["look"]}/{me}', 'sometimes', tok['look'], 'deny'),
        ('look: a choice for yourself', 'PUT', f'waybi/lookSettings/{s["look"]}/{s["look"]}', 'always', tok['look'], 'deny'),
        ('look: someone gives themselves Always allow', 'PUT', f'waybi/lookSettings/{s["look"]}/{me}', 'always', me_tok, 'deny'),
        # Owner, Dec 23: a Never shows to the asker as asking turned off, so each person reads the choice made about them.
        ('look: someone reads the choice made about them', 'GET', f'waybi/lookSettings/{s["look"]}/{me}', None, me_tok, 'allow'),
        ('look: someone reads the choice made about another person', 'GET', f'waybi/lookSettings/{s["look"]}/{me}', None, tok['stranger'], 'deny'),
        ('look: someone reads every choice a person made', 'GET', f'waybi/lookSettings/{s["look"]}', None, me_tok, 'deny'),
        ('look: a person reads their own choices', 'GET', f'waybi/lookSettings/{s["look"]}', None, tok['look'], 'allow'),
        # Live: the owner's `waybi/stream` record, read only through a circle still on Live or a running direct share.
        ('live: circle member reads the Live record of someone on Live', 'GET', f'waybi/stream/{s["stream"]}', None, me_tok, 'allow'),
        ('live: circle member reads the spot of someone on Live', 'GET', f'waybi/live/{s["stream"]}', None, me_tok, 'allow'),
        ('live: someone On the map cannot be read Live (even with a stale Live grant)', 'GET', f'waybi/stream/{s["live"]}', None, me_tok, 'deny'),
        ('live: Arrive & leave cannot be read Live', 'GET', f'waybi/stream/{s["places"]}', None, me_tok, 'deny'),
        ('live: Nothing cannot be read Live', 'GET', f'waybi/stream/{s["nothing"]}', None, me_tok, 'deny'),
        ('live: someone on Live taking a break cannot be read Live', 'GET', f'waybi/stream/{s["streamBreak"]}', None, me_tok, 'deny'),
        ('live: someone on Live taking a break hides the spot too', 'GET', f'waybi/live/{s["streamBreak"]}', None, me_tok, 'deny'),
        ('live: a removed member cannot read Live', 'GET', f'waybi/stream/{s["removedMe"]}', None, me_tok, 'deny'),
        ('live: an owner who left cannot be read Live', 'GET', f'waybi/stream/{s["ownerLeft"]}', None, me_tok, 'deny'),
        ('live: a direct share before its end reads Live', 'GET', f'waybi/stream/{s["direct"]}', None, me_tok, 'allow'),
        ('live: a direct share past its end cannot read Live', 'GET', f'waybi/stream/{s["expired"]}', None, me_tok, 'deny'),
        ('live: a stranger cannot read Live', 'GET', f'waybi/stream/{s["stream"]}', None, tok['stranger'], 'deny'),
        ('live: signed out cannot read Live', 'GET', f'waybi/stream/{s["stream"]}', None, None, 'deny'),
        ('live: a member reads every Live record', 'GET', 'waybi/stream', None, me_tok, 'deny'),
        ('go live: a circle member reads the Live record during a Go Live from Arrive & leave', 'GET', f'waybi/stream/{s["goLive"]}', None, me_tok, 'allow'),
        ('go live: a circle member reads the Go Live note', 'GET', f'waybi/circles/{c["goLive"]}/members', None, me_tok, 'allow'),
        ('go live: a stranger cannot read the Go Live note', 'GET', f'waybi/circles/{c["goLive"]}/members', None, tok['stranger'], 'deny'),
        ('go live: an ended Go Live cannot be read Live, with no cleanup run', 'GET', f'waybi/stream/{s["goLiveOver"]}', None, me_tok, 'deny'),
        ('go live: a Go Live never reaches a circle set to Nothing', 'GET', f'waybi/stream/{s["goLiveNothing"]}', None, me_tok, 'deny'),
        ('go live: a Go Live never reaches a circle on a break', 'GET', f'waybi/stream/{s["goLiveBreak"]}', None, me_tok, 'deny'),
        ('go live: a Go Live is read again once a break inside it ends', 'GET', f'waybi/stream/{s["goLiveBreakOver"]}', None, me_tok, 'allow'),
        ('go live: a Go Live grant alone never reads a circle on On the map as Live once it ends', 'GET', f'waybi/stream/{s["live"]}', None, me_tok, 'deny'),
        ('go live: a Go Live gives no On the map spot to Arrive & leave', 'GET', f'waybi/live/{s["goLive"]}', None, me_tok, 'deny'),
        ('go live: a member starts a Go Live for an hour with a note', 'PATCH', f'waybi/circles/{c["live"]}/members/{me}/goLive', {'until': NOW + hour, 'startedAt': sv, 'note': 'Out until midnight'}, me_tok, 'allow'),
        ('go live: a member stops their Go Live', 'DELETE', f'waybi/circles/{c["live"]}/members/{me}/goLive', None, me_tok, 'allow'),
        ('go live: a member starts a Go Live for more than a day', 'PATCH', f'waybi/circles/{c["live"]}/members/{me}/goLive', {'until': NOW + 25 * hour, 'startedAt': sv}, me_tok, 'deny'),
        ('go live: a member starts a Go Live that already ended', 'PATCH', f'waybi/circles/{c["live"]}/members/{me}/goLive', {'until': NOW - 1000, 'startedAt': sv}, me_tok, 'deny'),
        ('go live: a note longer than 80 characters', 'PATCH', f'waybi/circles/{c["live"]}/members/{me}/goLive', {'until': NOW + hour, 'startedAt': sv, 'note': 'x' * 81}, me_tok, 'deny'),
        ('go live: a member starts a Go Live for someone else', 'PATCH', f'waybi/circles/{c["goLive"]}/members/{s["goLive"]}/goLive', {'until': NOW + hour, 'startedAt': sv}, me_tok, 'deny'),
        ('go live: a member changes their level while a Go Live runs', 'PATCH', f'waybi/circles/{c["goLive"]}/members/{s["goLive"]}', {'level': 'live'}, tok['goLive'], 'allow'),
        ('live: a member sets their own level to Live', 'PATCH', f'waybi/circles/{c["live"]}/members/{me}', {'level': 'stream'}, me_tok, 'allow'),
        ('live: a member sets their own level back to On the map', 'PATCH', f'waybi/circles/{c["live"]}/members/{me}', {'level': 'live'}, me_tok, 'allow'),
        ('sharing: kept points stay the owner\'s alone, even for a Live viewer', 'GET', f'waybi/points/{s["live"]}', None, me_tok, 'deny'),
        ('sharing: a direct viewer cannot read kept points', 'GET', f'waybi/points/{s["direct"]}', None, me_tok, 'deny'),
        # Day history (#1607, owner Dec 22): everyone in a circle with the person where they share more than Nothing reads
        # the copy with breaks cut out, re-checked at read time like the spot; never on a break, never once the person
        # turned it off for them or that circle; the full day stays the owner's.
        ('day history: a circle member at On the map reads the shared day', 'GET', f'waybi/historyShared/{s["live"]}/days/2026-12-22', None, me_tok, 'allow'),
        ('day history: a circle member at Arrive & leave does not get the whole day', 'GET', f'waybi/historyShared/{s["places"]}/days/2026-12-22', None, me_tok, 'deny'),
        ('day history: a circle member at Live reads the shared day', 'GET', f'waybi/historyShared/{s["stream"]}/days/2026-12-22', None, me_tok, 'allow'),
        ('day history: someone who shares Nothing cannot be read (even with a stale grant)', 'GET', f'waybi/historyShared/{s["nothing"]}/days/2026-12-22', None, me_tok, 'deny'),
        ('day history: someone on a break from the circle cannot be read', 'GET', f'waybi/historyShared/{s["onBreak"]}/days/2026-12-22', None, me_tok, 'deny'),
        ('day history: a break that has ended is read again', 'GET', f'waybi/historyShared/{s["breakOver"]}/days/2026-12-22', None, me_tok, 'allow'),
        ('day history: turned off for this person cannot be read', 'GET', f'waybi/historyShared/{s["histOffMe"]}/days/2026-12-22', None, me_tok, 'deny'),
        ('day history: turned off for this circle cannot be read', 'GET', f'waybi/historyShared/{s["histOffCircle"]}/days/2026-12-22', None, me_tok, 'deny'),
        ('day history: a member who was removed cannot read', 'GET', f'waybi/historyShared/{s["removedMe"]}/days/2026-12-22', None, me_tok, 'deny'),
        ('day history: after the owner left the circle it cannot be read', 'GET', f'waybi/historyShared/{s["ownerLeft"]}/days/2026-12-22', None, me_tok, 'deny'),
        ('day history: a one-to-one share does not give the day', 'GET', f'waybi/historyShared/{s["direct"]}/days/2026-12-22', None, me_tok, 'deny'),
        ('day history: block: someone the owner blocked cannot read the shared day, even with the grant still there', 'GET', f'waybi/historyShared/{s["blockedMe"]}/days/2026-12-22', None, me_tok, 'deny'),
        ('day history: a stranger cannot read the shared day', 'GET', f'waybi/historyShared/{s["live"]}/days/2026-12-22', None, tok['stranger'], 'deny'),
        ('day history: signed out cannot read the shared day', 'GET', f'waybi/historyShared/{s["live"]}/days/2026-12-22', None, None, 'deny'),
        ('day history: a viewer cannot list every shared day at once', 'GET', f'waybi/historyShared/{s["live"]}/days', None, me_tok, 'deny'),
        # Off until the owner says yes, and nothing from before their yes (owner, Dec 25).
        ('day history: an owner who never said yes cannot be read', 'GET', f'waybi/historyShared/{s["notStarted"]}/days/2026-12-22', None, me_tok, 'deny'),
        ('day history: a day before the owner\'s yes cannot be read', 'GET', f'waybi/historyShared/{s["startLate"]}/days/2026-12-22', None, me_tok, 'deny'),
        # A yes to one person's ask: through a circle the day is off for, from that day on, ended by a switch for them.
        ('day history: a yes to my ask reads through a circle the day is off for', 'GET', f'waybi/historyShared/{s["yesMe"]}/days/2026-12-22', None, me_tok, 'allow'),
        ('day history: a yes to my ask does not reach days before it', 'GET', f'waybi/historyShared/{s["yesMe"]}/days/2026-12-21', None, me_tok, 'deny'),
        ('day history: a yes to my ask ends once it is turned off for me', 'GET', f'waybi/historyShared/{s["yesMeOff"]}/days/2026-12-22', None, me_tok, 'deny'),
        ('day history: the circle reads days from before my own yes', 'GET', f'waybi/historyShared/{s["live"]}/days/2026-12-21', None, me_tok, 'allow'),
        # Asks to see a day: written only by the server; the owner and that asker read it.
        ('day history: the asker reads their ask', 'GET', f'waybi/historyAsks/{s["live"]}/{me}', None, me_tok, 'allow'),
        ('day history: the owner reads the asks to them', 'GET', f'waybi/historyAsks/{me}', None, me_tok, 'allow'),
        ('day history: someone reads another person\'s ask', 'GET', f'waybi/historyAsks/{s["live"]}/{s["stream"]}', None, me_tok, 'deny'),
        ('day history: someone writes an ask', 'PUT', f'waybi/historyAsks/{s["live"]}/{me}', {'askedAt': NOW}, me_tok, 'deny'),
        ('day history: the owner answers by writing the ask', 'PUT', f'waybi/historyAsks/{me}/{s["live"]}', {'askedAt': NOW, 'answer': 'yes'}, me_tok, 'deny'),
        # A yes to one person: the owner writes and reads it, that person reads it.
        ('day history: says yes to one person', 'PUT', f'waybi/historyYes/{me}/{s["live"]}', {'day': '2026-12-25', 'at': NOW}, me_tok, 'allow'),
        ('day history: ends a yes to one person', 'DELETE', f'waybi/historyYes/{me}/{s["live"]}', None, me_tok, 'allow'),
        ('day history: the person said yes to reads it', 'GET', f'waybi/historyYes/{s["yesMe"]}/{me}', None, me_tok, 'allow'),
        ('day history: reads who else got a yes', 'GET', f'waybi/historyYes/{s["yesMe"]}', None, me_tok, 'deny'),
        ('day history: gives oneself a yes', 'PUT', f'waybi/historyYes/{s["notStarted"]}/{me}', {'day': '2026-12-01', 'at': NOW}, me_tok, 'deny'),
        ('day history: a yes to oneself', 'PUT', f'waybi/historyYes/{me}/{me}', {'day': '2026-12-25', 'at': NOW}, me_tok, 'deny'),
        ('day history: a yes with a day that is not one', 'PUT', f'waybi/historyYes/{me}/{s["live"]}', {'day': 'today', 'at': NOW}, me_tok, 'deny'),
        ('day history: a yes with more in it', 'PUT', f'waybi/historyYes/{me}/{s["live"]}', {'day': '2026-12-25', 'at': NOW, 'all': True}, me_tok, 'deny'),
        # The first yes to sharing one's day: written once by the owner (or removed), read by the owner alone.
        ('day history: first yes to sharing one\'s day', 'PUT', f'waybi/historyStart/{me}', {'day': '2026-12-25', 'at': NOW}, me_tok, 'allow'),
        ('day history: moves the first yes back to share older days', 'PUT', f'waybi/historyStart/{me}', {'day': '2026-11-01', 'at': NOW}, me_tok, 'deny'),
        ('day history: reads own first yes', 'GET', f'waybi/historyStart/{me}', None, me_tok, 'allow'),
        ('day history: reads another person\'s first yes', 'GET', f'waybi/historyStart/{s["live"]}', None, me_tok, 'deny'),
        ('day history: writes another person\'s first yes', 'PUT', f'waybi/historyStart/{s["notStarted"]}', {'day': '2026-12-25', 'at': NOW}, me_tok, 'deny'),
        ('day history: takes back the first yes', 'DELETE', f'waybi/historyStart/{me}', None, me_tok, 'allow'),
        ('day history: a viewer cannot read the full day', 'GET', f'waybi/history/{s["live"]}/days', None, me_tok, 'deny'),
        ('day history: the owner reads their full day', 'GET', f'waybi/history/{s["live"]}/days/2026-12-22', None, tok['live'], 'allow'),
        ('day history: the owner reads the copy others see', 'GET', f'waybi/historyShared/{s["live"]}/days', None, tok['live'], 'allow'),
        ('day history: the owner writes the shared copy', 'PUT', f'waybi/historyShared/{s["live"]}/days/2026-12-22', {'zone': 'UTC'}, tok['live'], 'deny'),
        ('day history: a viewer writes the shared copy', 'PUT', f'waybi/historyShared/{s["live"]}/days/2026-12-22', {'zone': 'UTC'}, me_tok, 'deny'),
        ('day history: reads every shared day', 'GET', 'waybi/historyShared', None, me_tok, 'deny'),
        ('day history: the owner reads their kept breaks', 'GET', f'waybi/breaks/{s["live"]}', None, tok['live'], 'deny'),
        ('day history: someone writes a break', 'PUT', f'waybi/breaks/{me}/{c["live"]}/{NOW}', NOW + 1000, me_tok, 'deny'),
        # The owner's switches: only `true` under a person's or a circle's id, written and read by the owner alone.
        ('day history: turns it off for one person', 'PUT', f'waybi/historyOff/{me}/people/{s["live"]}', True, me_tok, 'allow'),
        ('day history: turns it off for one circle', 'PUT', f'waybi/historyOff/{me}/circles/{c["live"]}', True, me_tok, 'allow'),
        ('day history: reads own switches', 'GET', f'waybi/historyOff/{me}', None, me_tok, 'allow'),
        ('day history: turns it back on for the person', 'DELETE', f'waybi/historyOff/{me}/people/{s["live"]}', None, me_tok, 'allow'),
        ('day history: a switch set to false', 'PUT', f'waybi/historyOff/{me}/people/{s["live"]}', False, me_tok, 'deny'),
        ('day history: a switch set to a string', 'PUT', f'waybi/historyOff/{me}/circles/{c["live"]}', 'yes', me_tok, 'deny'),
        ('day history: a switch for a circle id that is not one', 'PUT', f'waybi/historyOff/{me}/circles/x', True, me_tok, 'deny'),
        ('day history: a switch for a person id with a tilde', 'PUT', f'waybi/historyOff/{me}/people/a~b', True, me_tok, 'deny'),
        ('day history: a switch for oneself', 'PUT', f'waybi/historyOff/{me}/people/{me}', True, me_tok, 'deny'),
        ('day history: something else under the switches', 'PUT', f'waybi/historyOff/{me}/everyone', True, me_tok, 'deny'),
        ('day history: turns it off for someone else', 'PUT', f'waybi/historyOff/{s["live"]}/people/{me}', True, me_tok, 'deny'),
        ('day history: turns it back on for someone else', 'DELETE', f'waybi/historyOff/{s["histOffMe"]}/people/{me}', None, me_tok, 'deny'),
        ('day history: reads another person\'s switches', 'GET', f'waybi/historyOff/{s["histOffMe"]}', None, me_tok, 'deny'),
        # A pending account deletion: nobody else sees the person, and their phone can't add a spot or day history.
        ('deletion: a circle member at Live with a running direct share cannot read the spot of someone whose deletion is pending', 'GET', f'waybi/live/{s["pending"]}', None, me_tok, 'deny'),
        ('deletion: a circle member cannot read the Live record of someone whose deletion is pending', 'GET', f'waybi/stream/{s["pending"]}', None, me_tok, 'deny'),
        ('deletion: the phone writes a Live record while the deletion is pending', 'PUT', f'waybi/stream/{s["pending"]}', stream_rec, tok['pending'], 'deny'),
        ('deletion: the person reads their own spot while their deletion is pending', 'GET', f'waybi/live/{s["pending"]}', None, tok['pending'], 'allow'),
        ('deletion: the phone uploads a batch while the deletion is pending', 'PATCH', 'waybi',
         {f'points/{s["pending"]}/{NOW + 1}': point, f'live/{s["pending"]}': live}, tok['pending'], 'deny'),
        ('deletion: the phone writes a latest spot while the deletion is pending', 'PUT', f'waybi/live/{s["pending"]}', live, tok['pending'], 'deny'),
        ('deletion: the person clears their own day history while the deletion is pending', 'DELETE', f'waybi/points/{s["pending"]}', None, tok['pending'], 'allow'),
        ('deletion: the person reads their own deletion request', 'GET', f'waybi/deletions/{s["pending"]}', None, tok['pending'], 'allow'),
        ('deletion: someone else reads a person\'s deletion request', 'GET', f'waybi/deletions/{s["pending"]}', None, me_tok, 'deny'),
        ('deletion: someone reads every deletion request', 'GET', 'waybi/deletions', None, me_tok, 'deny'),
        ('deletion: the person cancels by deleting the request themselves', 'DELETE', f'waybi/deletions/{s["pending"]}', None, tok['pending'], 'deny'),
        ('deletion: the person moves their own deletion date', 'PATCH', f'waybi/deletions/{s["pending"]}', {'deleteAt': NOW + 60000}, tok['pending'], 'deny'),
        ('deletion: someone asks for their own deletion by writing the request', 'PUT', f'waybi/deletions/{me}', {'requestedAt': NOW, 'deleteAt': NOW + 60000}, me_tok, 'deny'),
        ('deletion: someone marks another person for deletion', 'PUT', f'waybi/deletions/{s["live"]}', {'requestedAt': NOW, 'deleteAt': NOW}, me_tok, 'deny'),
        # Blocking: one person's own list, which shuts the other out of their spot and tells them nothing.
        ('block: a blocked circle member cannot read the spot, even with the grant still there', 'GET', f'waybi/live/{s["blockedMe"]}', None, me_tok, 'deny'),
        ('block: a blocked circle member cannot read the Live record', 'GET', f'waybi/stream/{s["blockedMe"]}', None, me_tok, 'deny'),
        ('block: a one-to-one share cannot reach past a block', 'GET', f'waybi/live/{s["blockedDirect"]}', None, me_tok, 'deny'),
        ('block: a one-to-one share cannot reach past a block, Live', 'GET', f'waybi/stream/{s["blockedDirect"]}', None, me_tok, 'deny'),
        ('block: the person who blocked still reads their own spot', 'GET', f'waybi/live/{s["blockedMe"]}', None, tok['blockedMe'], 'allow'),
        ('block: a blocked person reads whether they are blocked', 'GET', f'waybi/blocks/{s["blockedMe"]}/{me}', None, me_tok, 'deny'),
        ('block: a blocked person reads the list they are on', 'GET', f'waybi/blocks/{s["blockedMe"]}', None, me_tok, 'deny'),
        ('block: someone reads every block', 'GET', 'waybi/blocks', None, me_tok, 'deny'),
        ('block: signed out reads a block list', 'GET', f'waybi/blocks/{s["blockedMe"]}', None, None, 'deny'),
        ('block: a blocked person lifts the block', 'DELETE', f'waybi/blocks/{s["blockedMe"]}/{me}', None, me_tok, 'deny'),
        ('block: someone blocks in another person\'s name', 'PUT', f'waybi/blocks/{s["live"]}/{me}', {'at': sv}, me_tok, 'deny'),
        ('block: someone blocks themselves', 'PUT', f'waybi/blocks/{me}/{me}', {'at': sv}, me_tok, 'deny'),
        ('block: someone blocks with a made-up time', 'PUT', f'waybi/blocks/{me}/{s["stranger"]}', {'at': 1}, me_tok, 'deny'),
        ('block: someone blocks with an extra field', 'PUT', f'waybi/blocks/{me}/{s["stranger"]}', {'at': sv, 'why': 'x'}, me_tok, 'deny'),
        ('block: someone blocks with a name past 60 characters', 'PUT', f'waybi/blocks/{me}/{s["stranger"]}', {'at': sv, 'name': 'x' * 61}, me_tok, 'deny'),
        ('block: someone blocks a person and ends what they share with them alone', 'PATCH', 'waybi',
         {f'blocks/{me}/{s["stranger"]}': {'at': sv, 'name': 'Sam'}, f'direct/{me}/{s["stranger"]}': None}, me_tok, 'allow'),
        ('block: someone reads their own list', 'GET', f'waybi/blocks/{me}', None, me_tok, 'allow'),
        ('block: someone unblocks', 'DELETE', f'waybi/blocks/{me}/{s["stranger"]}', None, me_tok, 'allow'),
        # The derived grants: only the sharing function writes them.
        ('sharing: a viewer writes their own grant', 'PUT', f'waybi/access/{s["stranger"]}/{me}', {'spot': {'via': c['live'], 'from': 0}}, me_tok, 'deny'),
        ('sharing: an owner writes a grant to someone', 'PUT', f'waybi/access/{me}/{s["stranger"]}', {'spot': {'via': c['live'], 'from': 0}}, me_tok, 'deny'),
        ('sharing: an owner deletes a grant', 'DELETE', f'waybi/access/{s["live"]}/{me}', None, tok['live'], 'deny'),
        ('sharing: an owner reads who can see them', 'GET', f'waybi/access/{s["live"]}', None, tok['live'], 'allow'),
        ('sharing: a viewer reads their own grant', 'GET', f'waybi/access/{s["live"]}/{me}', None, me_tok, 'allow'),
        ('sharing: a viewer reads everyone the owner shares with', 'GET', f'waybi/access/{s["live"]}', None, me_tok, 'deny'),
        ('sharing: a stranger reads someone\'s grant', 'GET', f'waybi/access/{s["live"]}/{me}', None, tok['stranger'], 'deny'),
        # Circles: what members see and change.
        ('circles: a member reads the circle\'s name', 'GET', f'waybi/circles/{c["live"]}/meta', None, me_tok, 'allow'),
        ('circles: a member reads the member list', 'GET', f'waybi/circles/{c["live"]}/members', None, me_tok, 'allow'),
        # The name each member shows the circle, which the map and the member list read.
        ('circles: a member reads another member\'s name', 'GET', f'waybi/circles/{c["live"]}/members/{s["live"]}/name', None, me_tok, 'allow'),
        ('circles: a non-member reads a member\'s name', 'GET', f'waybi/circles/{c["live"]}/members/{s["live"]}/name', None, tok['stranger'], 'deny'),
        ('circles: a removed member reads a member\'s name', 'GET', f'waybi/circles/{c["removedMe"]}/members/{s["removedMe"]}/name', None, me_tok, 'deny'),
        ('circles: a non-member reads the circle\'s name', 'GET', f'waybi/circles/{c["live"]}/meta', None, tok['stranger'], 'deny'),
        ('circles: a non-member reads the member list', 'GET', f'waybi/circles/{c["live"]}/members', None, tok['stranger'], 'deny'),
        ('circles: a removed member reads the member list', 'GET', f'waybi/circles/{c["removedMe"]}/members', None, me_tok, 'deny'),
        ('circles: a member reads every circle', 'GET', 'waybi/circles', None, me_tok, 'deny'),
        ('circles: a member reads their own circle list', 'GET', f'waybi/userCircles/{me}', None, me_tok, 'allow'),
        ('circles: a member reads someone else\'s circle list', 'GET', f'waybi/userCircles/{s["live"]}', None, me_tok, 'deny'),
        ('circles: a member changes another member\'s level', 'PATCH', f'waybi/circles/{c["live"]}/members/{s["live"]}', {'level': 'nothing'}, me_tok, 'deny'),
        ('circles: a member puts another member on a break', 'PATCH', f'waybi/circles/{c["live"]}/members/{s["live"]}', {'breakUntil': NOW + hour}, me_tok, 'deny'),
        ('circles: a member removes another member', 'DELETE', f'waybi/circles/{c["live"]}/members/{s["live"]}', None, me_tok, 'deny'),
        ('circles: a member adds someone else to a circle', 'PUT', f'waybi/circles/{c["live"]}/members/{s["stranger"]}', mine, me_tok, 'deny'),
        ('circles: someone adds themselves to a circle uninvited', 'PUT', f'waybi/circles/{c["live"]}/members/{s["stranger"]}', mine, tok['stranger'], 'deny'),
        ('circles: a removed member adds themselves back', 'PUT', f'waybi/circles/{c["removedMe"]}/members/{me}', mine, me_tok, 'deny'),
        ('circles: a member renames the circle', 'PATCH', f'waybi/circles/{c["live"]}/meta', {'name': 'Mine now'}, me_tok, 'deny'),
        ('circles: a member lists a circle they are not in', 'PUT', f'waybi/userCircles/{me}/{c["removedMe"]}', True, me_tok, 'deny'),
        ('circles: a member sets their own level to Places only', 'PATCH', f'waybi/circles/{c["live"]}/members/{me}', {'level': 'places'}, me_tok, 'allow'),
        ('circles: a member takes a timed break', 'PATCH', f'waybi/circles/{c["live"]}/members/{me}', {'breakUntil': NOW + hour}, me_tok, 'allow'),
        ('circles: a member takes a break until they say they\'re back', 'PATCH', f'waybi/circles/{c["live"]}/members/{me}', {'breakUntil': 8_640_000_000_000_000}, me_tok, 'allow'),
        ('circles: a member writes a break that has no end time', 'PATCH', f'waybi/circles/{c["live"]}/members/{me}', {'breakUntil': 0}, me_tok, 'deny'),
        ('circles: a member ends their break early', 'DELETE', f'waybi/circles/{c["live"]}/members/{me}/breakUntil', None, me_tok, 'allow'),
        ('circles: a member sets a level that doesn\'t exist', 'PATCH', f'waybi/circles/{c["live"]}/members/{me}', {'level': 'invisible'}, me_tok, 'deny'),
        ('circles: a member rewrites when they joined', 'PATCH', f'waybi/circles/{c["live"]}/members/{me}', {'joinedAt': 1}, me_tok, 'deny'),
        ('circles: a member adds an unknown field to their record', 'PATCH', f'waybi/circles/{c["live"]}/members/{me}', {'note': 'x'}, me_tok, 'deny'),
        ('circles: a member leaves (their record and their list entry together)', 'PATCH', 'waybi',
         {f'circles/{c["ownerLeft"]}/members/{me}': None, f'userCircles/{me}/{c["ownerLeft"]}': None}, me_tok, 'allow'),
        # Leaving takes effect on the very next read, before the sharing trigger has cleared the grant.
        ('leaving: before leaving, a member at Live is read', 'GET', f'waybi/live/{s["leave"]}', None, me_tok, 'allow'),
        ('leaving: a member leaves (their record and their list entry together)', 'PATCH', 'waybi',
         {f'circles/{c["leave"]}/members/{me}': None, f'userCircles/{me}/{c["leave"]}': None}, me_tok, 'allow'),
        ('leaving: right after leaving, the other member\'s spot is refused', 'GET', f'waybi/live/{s["leave"]}', None, me_tok, 'deny'),
        ('leaving: right after leaving, the one who left is refused to the other member', 'GET', f'waybi/live/{me}', None, tok['leave'], 'deny'),
        ('leaving: right after leaving, the member list is refused', 'GET', f'waybi/circles/{c["leave"]}/members', None, me_tok, 'deny'),
        ('leaving: right after leaving, the circle\'s name is refused', 'GET', f'waybi/circles/{c["leave"]}/meta', None, me_tok, 'deny'),
        ('leaving: the one who left writes themselves back in', 'PUT', f'waybi/circles/{c["leave"]}/members/{me}', mine, me_tok, 'deny'),
        # Names on member records, which the circle's members see.
        ('circles: a member sets the name the circle sees', 'PATCH', f'waybi/circles/{c["live"]}/members/{me}', {'name': 'Nova'}, me_tok, 'allow'),
        ('circles: a member sets a name past 60 characters', 'PATCH', f'waybi/circles/{c["live"]}/members/{me}', {'name': 'x' * 61}, me_tok, 'deny'),
        ('circles: a member renames another member', 'PATCH', f'waybi/circles/{c["live"]}/members/{s["live"]}', {'name': 'Mine'}, me_tok, 'deny'),
        # Invite codes: only the invite callable reads or writes them.
        ('invites: a member reads an invite code', 'GET', 'waybi/invites/K7Q4MD', None, me_tok, 'deny'),
        ('invites: someone lists every invite code', 'GET', 'waybi/invites', None, me_tok, 'deny'),
        ('invites: someone writes an invite code', 'PUT', 'waybi/invites/ABCDEF', {'cid': c['live'], 'usesLeft': 99}, tok['stranger'], 'deny'),
        ('invites: someone gives an invite more uses', 'PATCH', 'waybi/invites/K7Q4MD', {'usesLeft': 99}, me_tok, 'deny'),
        ('invites: a member reads their circle\'s current code', 'GET', f'waybi/circleInvites/{c["live"]}', None, me_tok, 'deny'),
        ('invites: someone clears their own wrong guesses', 'DELETE', f'waybi/inviteMisses/{me}', None, me_tok, 'deny'),
        # Problem reports: the server keeps them; a person reads only their own list.
        ('reports: a person reads their own list', 'GET', f'waybi/myReports/{me}', None, me_tok, 'allow'),
        ('reports: someone else in the circle reads a person\'s list', 'GET', f'waybi/myReports/{me}', None, tok['live'], 'deny'),
        ('reports: someone signed out reads a person\'s list', 'GET', f'waybi/myReports/{me}', None, None, 'deny'),
        ('reports: a person changes their own list', 'PUT', f'waybi/myReports/{me}/WB-1/status', 'fixed', me_tok, 'deny'),
        ('reports: the person who made a report reads what the server keeps', 'GET', 'waybi/problemReports/WB-1', None, me_tok, 'deny'),
        ('reports: someone lists every report', 'GET', 'waybi/problemReports', None, me_tok, 'deny'),
        ('reports: someone writes a report themselves', 'PUT', 'waybi/problemReports/WB-9', {'uid': me, 'words': 'hi'}, me_tok, 'deny'),
        ('reports: someone clears how many they sent today', 'DELETE', f'waybi/reportSends/{me}', None, me_tok, 'deny'),
        ('circles: someone makes a circle with only themselves in it, named', 'PATCH', 'waybi',
         {f'circles/{new_cid}n/meta': meta, f'circles/{new_cid}n/members/{me}': {**mine, 'name': 'Nova'}, f'userCircles/{me}/{new_cid}n': True}, me_tok, 'allow'),
        ('circles: someone makes a circle with only themselves in it', 'PATCH', 'waybi',
         {f'circles/{new_cid}/meta': meta, f'circles/{new_cid}/members/{me}': mine, f'userCircles/{me}/{new_cid}': True}, me_tok, 'allow'),
        ('circles: someone makes a circle and puts another person in it', 'PATCH', 'waybi',
         {f'circles/{new_cid}x/meta': meta, f'circles/{new_cid}x/members/{me}': mine, f'circles/{new_cid}x/members/{s["stranger"]}': mine}, me_tok, 'deny'),
        ('circles: someone makes a circle with nobody in it', 'PUT', f'waybi/circles/{new_cid}y/meta', meta, me_tok, 'deny'),
        ('circles: someone makes a circle in another person\'s name', 'PATCH', 'waybi',
         {f'circles/{new_cid}z/meta': {**meta, 'createdBy': s['stranger']}, f'circles/{new_cid}z/members/{me}': mine}, me_tok, 'deny'),
        ('circles: someone makes a circle under an id that isn\'t one', 'PATCH', 'waybi',
         {'circles/x/meta': meta, f'circles/x/members/{me}': mine}, me_tok, 'deny'),
        ('circles: someone "makes" a circle that already exists to join it', 'PATCH', 'waybi',
         {f'circles/{c["removedMe"]}/meta': meta, f'circles/{c["removedMe"]}/members/{me}': mine}, me_tok, 'deny'),
        # A removed circle's id stays retired: its tombstone is Admin-only and the create rule refuses the id.
        ('circles: someone makes a circle again under the id of one that was removed', 'PATCH', 'waybi',
         {f'circles/{c["removed"]}/meta': meta, f'circles/{c["removed"]}/members/{me}': mine, f'userCircles/{me}/{c["removed"]}': True}, me_tok, 'deny'),
        ('circles: someone writes only their own record into a removed circle', 'PUT', f'waybi/circles/{c["removed"]}/members/{me}', mine, me_tok, 'deny'),
        ('circles: someone reads which circles were removed', 'GET', 'waybi/circleTombstones', None, me_tok, 'deny'),
        ('circles: someone reads one removed circle\'s tombstone', 'GET', f'waybi/circleTombstones/{c["removed"]}', None, me_tok, 'deny'),
        ('circles: someone clears a tombstone to reuse the id', 'DELETE', f'waybi/circleTombstones/{c["removed"]}', None, me_tok, 'deny'),
        ('circles: someone writes a tombstone over another person\'s circle', 'PUT', f'waybi/circleTombstones/{c["live"]}', True, me_tok, 'deny'),
        # Direct shares: the owner's own, for a set time.
        ('direct: an owner shares with one person for two hours', 'PUT', f'waybi/direct/{me}/{s["stranger"]}', {'until': NOW + 2 * hour, 'createdAt': sv}, me_tok, 'allow'),
        ('direct: an owner Goes Live with one person, with a note', 'PUT', f'waybi/direct/{me}/{s["stranger"]}', {'until': NOW + 2 * hour, 'createdAt': sv, 'note': 'Going on a hike'}, me_tok, 'allow'),
        ('direct: a note longer than 80 characters', 'PUT', f'waybi/direct/{me}/{s["stranger"]}', {'until': NOW + 2 * hour, 'createdAt': sv, 'note': 'x' * 81}, me_tok, 'deny'),
        ('direct: the viewer reads the share', 'GET', f'waybi/direct/{me}/{s["stranger"]}', None, tok['stranger'], 'allow'),
        ('direct: the viewer reads the owner\'s spot', 'GET', f'waybi/live/{me}', None, tok['stranger'], 'allow'),
        ('direct: someone else reads the share', 'GET', f'waybi/direct/{me}/{s["stranger"]}', None, tok['live'], 'deny'),
        ('direct: an owner reads everyone they share with', 'GET', f'waybi/direct/{me}', None, me_tok, 'allow'),
        ('direct: an owner ends the share early', 'DELETE', f'waybi/direct/{me}/{s["stranger"]}', None, me_tok, 'allow'),
        ('direct: the viewer reads the spot after the share ended early', 'GET', f'waybi/live/{me}', None, tok['stranger'], 'deny'),
        ('direct: an owner shares for eight days', 'PUT', f'waybi/direct/{me}/{s["stranger"]}', {'until': NOW + 8 * day, 'createdAt': sv}, me_tok, 'deny'),
        ('direct: an owner shares until a time already past', 'PUT', f'waybi/direct/{me}/{s["stranger"]}', {'until': NOW - 1000, 'createdAt': sv}, me_tok, 'deny'),
        ('direct: an owner shares with themselves', 'PUT', f'waybi/direct/{me}/{me}', {'until': NOW + hour, 'createdAt': sv}, me_tok, 'deny'),
        ('direct: someone writes a share in another person\'s name', 'PUT', f'waybi/direct/{s["live"]}/{me}', {'until': NOW + hour, 'createdAt': sv}, me_tok, 'deny'),
        ('direct: the viewer lengthens a share made to them', 'PATCH', f'waybi/direct/{s["direct"]}/{me}', {'until': NOW + 2 * hour}, me_tok, 'deny'),
        ('direct: the viewer reads who shares with them', 'GET', f'waybi/directTo/{me}', None, me_tok, 'allow'),
        ('direct: someone reads who shares with another person', 'GET', f'waybi/directTo/{me}', None, tok['stranger'], 'deny'),
        ('direct: a viewer writes to who shares with them', 'PUT', f'waybi/directTo/{me}/{s["stranger"]}', {'until': NOW + hour}, me_tok, 'deny'),
        ('direct: an owner shares for a few seconds', 'PUT', f'waybi/direct/{me}/{s["stranger"]}', {'until': ends_at, 'createdAt': sv}, me_tok, 'allow'),
        ('direct: the viewer reads the spot before the end time', 'GET', f'waybi/live/{me}', None, tok['stranger'], 'allow'),
        ('(wait for the end time)', 'WAIT', '', ends_at, None, None),
        ('direct: the viewer reads the spot after the end time, with no cleanup run', 'GET', f'waybi/live/{me}', None, tok['stranger'], 'deny'),
    ]


def visit_cases(me, me_tok, other, other_tok):
    """Arrivals and departures (#1605) as the phone sends them: one write per visit, each taken once."""
    pid = f'place{NOW}'
    vid = f'{NOW}-a-{pid}'
    visit = {'kind': 'arrived', 'atMs': NOW, 'pid': pid, 'cids': {'c1': True}, 'sentAtMs': NOW + 1000,
             'recordedAt': {'.sv': 'timestamp'}}
    left = {**visit, 'kind': 'left'}
    return [
        ('visits: the phone sends an arrival', 'PUT', f'waybi/visits/{me}/{vid}', visit, me_tok, 'allow'),
        ('visits: the same visit again is refused (the alert fires once)', 'PUT', f'waybi/visits/{me}/{vid}', visit, me_tok, 'deny'),
        ('visits: the person reads their own visits', 'GET', f'waybi/visits/{me}', None, me_tok, 'allow'),
        ('visits: someone else reads them', 'GET', f'waybi/visits/{me}', None, other_tok, 'deny'),
        ('visits: someone else writes one', 'PUT', f'waybi/visits/{me}/{NOW}-l-{pid}', left, other_tok, 'deny'),
        ('visits: the person deletes one', 'DELETE', f'waybi/visits/{me}/{vid}', None, me_tok, 'deny'),
        ('visits: a departure whose id says arrival', 'PUT', f'waybi/visits/{me}/{NOW + 1}-a-{pid}', {**left, 'atMs': NOW + 1}, me_tok, 'deny'),
        ('visits: an id that does not match its time', 'PUT', f'waybi/visits/{me}/{NOW + 2}-l-{pid}', left, me_tok, 'deny'),
        ('visits: a departure with a matching id', 'PUT', f'waybi/visits/{me}/{NOW}-l-{pid}', left, me_tok, 'allow'),
        ('visits: a visit with coordinates', 'PUT', f'waybi/visits/{me}/{NOW + 3}-a-{pid}', {**visit, 'atMs': NOW + 3, 'lat': 40.7}, me_tok, 'deny'),
        ('visits: a made-up recorded time', 'PUT', f'waybi/visits/{me}/{NOW + 4}-a-{pid}', {**visit, 'atMs': NOW + 4, 'recordedAt': 1}, me_tok, 'deny'),
        ('visits: a time that is not 13 digits', 'PUT', f'waybi/visits/{me}/99-a-{pid}', {**visit, 'atMs': 99}, me_tok, 'deny'),
        ('visits: a place id that is not one', 'PUT', f'waybi/visits/{me}/{NOW + 5}-a-x', {**visit, 'atMs': NOW + 5, 'pid': 'x'}, me_tok, 'deny'),
        ('visits: a visit with no circles (the person\'s own day only)', 'PUT', f'waybi/visits/{me}/{NOW + 6}-a-{pid}',
         {k: v for k, v in {**visit, 'atMs': NOW + 6}.items() if k != 'cids'}, me_tok, 'allow'),
        ('visits: a visit with no send time', 'PUT', f'waybi/visits/{me}/{NOW + 7}-a-{pid}',
         {k: v for k, v in {**visit, 'atMs': NOW + 7}.items() if k != 'sentAtMs'}, me_tok, 'deny'),
        ('visits: a send time that is not 13 digits', 'PUT', f'waybi/visits/{me}/{NOW + 8}-a-{pid}',
         {**visit, 'atMs': NOW + 8, 'sentAtMs': 5}, me_tok, 'deny'),
        ('visits: a phone clock an hour fast still sends', 'PUT', f'waybi/visits/{me}/{NOW + 3600000}-a-{pid}',
         {**visit, 'atMs': NOW + 3600000}, me_tok, 'allow'),
    ]


def seed_places(me):
    """Waybi's places: a circle `me` shares with its maker, one whose maker has left it there, and one `me` isn't in."""
    u = {k: f'{k}-{NOW}' for k in ('mom', 'gone', 'outsider')}
    c = {k: f'c-places-{k}-{NOW}' for k in ('family', 'other')}
    p = {k: f'place-{k}-{NOW}' for k in ('mom', 'left', 'other', 'mine')}
    member = {'joinedAt': NOW, 'level': 'live'}
    rosters = {'family': {me: member, u['mom']: member}, 'other': {u['mom']: member}}
    for k, roster in rosters.items():
        call('PUT', f'waybi/circles/{c[k]}', {'meta': {'name': k, 'createdBy': u['mom'], 'createdAt': NOW}, 'members': roster}, 'owner')
        for uid in roster:
            call('PUT', f'waybi/userCircles/{uid}/{c[k]}', True, 'owner')
    place = lambda maker, name: {'name': name, 'kind': 'school', 'lat': 40.7, 'lng': -74.0, 'radiusM': 150, 'createdBy': maker,
                                 'addedByName': name, 'createdAt': NOW, 'updatedAt': NOW, 'updatedBy': maker}
    call('PUT', f'waybi/circlePlaces/{c["family"]}/{p["mom"]}', place(u['mom'], 'School'), 'owner')
    call('PUT', f'waybi/circlePlaces/{c["family"]}/{p["left"]}', place(u['gone'], 'Trailhead'), 'owner')
    call('PUT', f'waybi/circlePlaces/{c["other"]}/{p["other"]}', place(u['mom'], 'Office'), 'owner')
    mom_own = {k: v for k, v in place(u['mom'], 'School').items() if k not in ('createdBy', 'addedByName', 'updatedBy')}
    call('PUT', f'waybi/userPlaces/{u["mom"]}/{p["mom"]}', {**mom_own, 'circles': {c['family']: True}}, 'owner')
    return {'u': u, 'c': c, 'p': p}


def places_cases(me, me_tok, places):
    u, c, p = places['u'], places['c'], places['p']
    tok = {k: token(uid) for k, uid in u.items()}
    sv = {'.sv': 'timestamp'}
    fam, other = c['family'], c['other']
    own = {'name': 'Gym', 'kind': 'gym', 'lat': 40.71, 'lng': -74.01, 'radiusM': 150, 'createdAt': sv, 'updatedAt': sv}
    shared = {**{k: v for k, v in own.items()}, 'createdBy': me, 'addedByName': 'Nova', 'updatedBy': me}
    mine = p['mine']
    edit = lambda who: {'name': 'Renamed', 'updatedAt': sv, 'updatedBy': who}
    photo = {'jpeg': '/9j/' + 'A' * 200, 'updatedAt': sv}
    return [
        # Who reads a circle's places, and a person's own.
        ('places: a member reads the circle\'s places', 'GET', f'waybi/circlePlaces/{fam}', None, me_tok, 'allow'),
        ('places: someone outside the circle reads its places', 'GET', f'waybi/circlePlaces/{fam}', None, tok['outsider'], 'deny'),
        ('places: signed out reads a circle\'s places', 'GET', f'waybi/circlePlaces/{fam}', None, None, 'deny'),
        ('places: a member reads the places of a circle they aren\'t in', 'GET', f'waybi/circlePlaces/{other}', None, me_tok, 'deny'),
        ('places: someone reads every circle\'s places', 'GET', 'waybi/circlePlaces', None, me_tok, 'deny'),
        ('places: the maker reads their own places', 'GET', f'waybi/userPlaces/{u["mom"]}', None, tok['mom'], 'allow'),
        ('places: a circle member reads the maker\'s own list (places not added anywhere)', 'GET', f'waybi/userPlaces/{u["mom"]}', None, me_tok, 'deny'),
        # Adding a place: the person's own copy and a circle's copy in one update.
        ('places: someone saves a place only they see', 'PUT', f'waybi/userPlaces/{me}/{mine}', own, me_tok, 'allow'),
        ('places: someone adds their place to a circle (both copies together)', 'PATCH', 'waybi',
         {f'userPlaces/{me}/{mine}/circles/{fam}': True, f'userPlaces/{me}/{mine}/updatedAt': sv, f'circlePlaces/{fam}/{mine}': shared}, me_tok, 'allow'),
        ('places: someone writes a circle copy with no copy of their own listing that circle', 'PUT', f'waybi/circlePlaces/{fam}/{p["other"]}', shared, me_tok, 'deny'),
        ('places: someone lists their place in a circle they aren\'t in', 'PUT', f'waybi/userPlaces/{me}/{mine}/circles/{other}', True, me_tok, 'deny'),
        ('places: someone adds a place to a circle they aren\'t in', 'PUT', f'waybi/circlePlaces/{other}/{mine}', shared, me_tok, 'deny'),
        ('places: someone adds a place in another member\'s name', 'PUT', f'waybi/circlePlaces/{fam}/{mine}x1', {**shared, 'createdBy': u['mom']}, me_tok, 'deny'),
        ('places: someone saves a place smaller than 60 m (200 ft)', 'PUT', f'waybi/userPlaces/{me}/{mine}x2', {**own, 'radiusM': 50}, me_tok, 'deny'),
        ('places: someone saves a 60 m place, the smallest', 'PUT', f'waybi/userPlaces/{me}/{mine}small', {**own, 'radiusM': 60}, me_tok, 'allow'),
        ('places: someone saves a place larger than 500 m', 'PUT', f'waybi/userPlaces/{me}/{mine}x3', {**own, 'radiusM': 600}, me_tok, 'deny'),
        ('places: someone saves a place with a 41-letter name', 'PUT', f'waybi/userPlaces/{me}/{mine}x4', {**own, 'name': 'x' * 41}, me_tok, 'deny'),
        ('places: someone saves a place with its address', 'PUT', f'waybi/userPlaces/{me}/{mine}x7', {**own, 'address': '12 Oak St, Springfield'}, me_tok, 'allow'),
        ('places: someone saves a place with a 201-letter address', 'PUT', f'waybi/userPlaces/{me}/{mine}x8', {**own, 'address': 'x' * 201}, me_tok, 'deny'),
        ('places: someone saves a place with an empty address', 'PUT', f'waybi/userPlaces/{me}/{mine}x9', {**own, 'address': ''}, me_tok, 'deny'),
        ('places: someone saves a place with an extra field', 'PUT', f'waybi/userPlaces/{me}/{mine}x5', {**own, 'note': 'x'}, me_tok, 'deny'),
        ('places: someone saves a place under an id that isn\'t one', 'PUT', f'waybi/userPlaces/{me}/x', own, me_tok, 'deny'),
        ('places: someone writes into another person\'s own places', 'PUT', f'waybi/userPlaces/{u["mom"]}/{mine}', own, me_tok, 'deny'),
        ('places: someone adds a circle place with a made-up update time', 'PUT', f'waybi/circlePlaces/{fam}/{mine}x6', {**shared, 'updatedAt': 1}, me_tok, 'deny'),
        # Changing a circle place: its maker, while they are in the circle.
        ('places: a member renames another member\'s place', 'PATCH', f'waybi/circlePlaces/{fam}/{p["mom"]}', edit(me), me_tok, 'deny'),
        ('places: a member removes another member\'s place from the circle', 'DELETE', f'waybi/circlePlaces/{fam}/{p["mom"]}', None, me_tok, 'deny'),
        ('places: the maker renames their place in the circle', 'PATCH', f'waybi/circlePlaces/{fam}/{p["mom"]}', edit(u['mom']), tok['mom'], 'allow'),
        ('places: the maker signs an edit as someone else', 'PATCH', f'waybi/circlePlaces/{fam}/{p["mom"]}', edit(me), tok['mom'], 'deny'),
        ('places: the maker hands their place to another member', 'PATCH', f'waybi/circlePlaces/{fam}/{p["mom"]}', {**edit(u['mom']), 'createdBy': me}, tok['mom'], 'deny'),
        ('places: the maker changes the name shown as who added it', 'PATCH', f'waybi/circlePlaces/{fam}/{p["mom"]}', {**edit(u['mom']), 'addedByName': 'Someone'}, tok['mom'], 'deny'),
        ('places: a member resizes a place its maker left with the circle', 'PATCH', f'waybi/circlePlaces/{fam}/{p["left"]}', {'radiusM': 300, 'updatedAt': sv, 'updatedBy': me}, me_tok, 'allow'),
        ('places: someone outside the circle changes a place left with it', 'PATCH', f'waybi/circlePlaces/{fam}/{p["left"]}', {'radiusM': 300, 'updatedAt': sv, 'updatedBy': u['outsider']}, tok['outsider'], 'deny'),
        # Each member's own "People can hear when I'm here" switch.
        ('places: a member turns off people hearing when they\'re at a place', 'PUT', f'waybi/placeQuiet/{me}/{fam}/{p["mom"]}', True, me_tok, 'allow'),
        ('places: a member reads their own switches', 'GET', f'waybi/placeQuiet/{me}', None, me_tok, 'allow'),
        ('places: a member reads another member\'s switches', 'GET', f'waybi/placeQuiet/{me}', None, tok['mom'], 'deny'),
        ('places: a member sets another member\'s switch', 'PUT', f'waybi/placeQuiet/{u["mom"]}/{fam}/{p["mom"]}', True, me_tok, 'deny'),
        ('places: a member sets a switch for a place the circle doesn\'t have', 'PUT', f'waybi/placeQuiet/{me}/{fam}/place-missing-{NOW}', True, me_tok, 'deny'),
        # A person's photo: their own copy, and a copy in each circle they're in, read only by that circle's members.
        ('photo: someone saves their own photo', 'PUT', f'waybi/myPhoto/{me}', photo, me_tok, 'allow'),
        ('photo: someone reads their own photo', 'GET', f'waybi/myPhoto/{me}', None, me_tok, 'allow'),
        ('photo: someone else reads a person\'s own photo', 'GET', f'waybi/myPhoto/{me}', None, tok['mom'], 'deny'),
        ('photo: someone saves a photo in another person\'s name', 'PUT', f'waybi/myPhoto/{u["mom"]}', photo, me_tok, 'deny'),
        ('photo: someone puts their photo in a circle they\'re in', 'PUT', f'waybi/circlePhotos/{fam}/{me}', photo, me_tok, 'allow'),
        ('photo: a member of the circle reads the photos there', 'GET', f'waybi/circlePhotos/{fam}', None, tok['mom'], 'allow'),
        ('photo: someone outside the circle reads its photos', 'GET', f'waybi/circlePhotos/{fam}', None, tok['outsider'], 'deny'),
        ('photo: signed out reads a circle\'s photos', 'GET', f'waybi/circlePhotos/{fam}', None, None, 'deny'),
        ('photo: someone reads every circle\'s photos', 'GET', 'waybi/circlePhotos', None, me_tok, 'deny'),
        ('photo: someone puts their photo in a circle they aren\'t in', 'PUT', f'waybi/circlePhotos/{other}/{me}', photo, me_tok, 'deny'),
        ('photo: a member puts a photo under another member', 'PUT', f'waybi/circlePhotos/{fam}/{u["mom"]}', photo, me_tok, 'deny'),
        ('photo: someone saves something that isn\'t a JPEG', 'PUT', f'waybi/myPhoto/{me}', {**photo, 'jpeg': 'iVBOR' + 'A' * 200}, me_tok, 'deny'),
        ('photo: someone saves a photo over 60,000 characters', 'PUT', f'waybi/myPhoto/{me}', {**photo, 'jpeg': '/9j/' + 'A' * 60000}, me_tok, 'deny'),
        ('photo: someone saves a photo with a made-up time', 'PUT', f'waybi/myPhoto/{me}', {**photo, 'updatedAt': 1}, me_tok, 'deny'),
        ('photo: someone saves a photo with an extra field', 'PUT', f'waybi/myPhoto/{me}', {**photo, 'note': 'x'}, me_tok, 'deny'),
        ('photo: someone takes their photo out of a circle', 'DELETE', f'waybi/circlePhotos/{fam}/{me}', None, me_tok, 'allow'),
        ('photo: someone removes their own photo', 'DELETE', f'waybi/myPhoto/{me}', None, me_tok, 'allow'),
        # A circle's own picture: read by its members, changed only by the member who made the circle (here mom).
        ('circle picture: the circle\'s maker picks a ready-made one', 'PUT', f'waybi/circlePicture/{fam}', {'pic': 'family', 'updatedAt': sv}, tok['mom'], 'allow'),
        ('circle picture: another member reads it', 'GET', f'waybi/circlePicture/{fam}', None, me_tok, 'allow'),
        ('circle picture: a member who didn\'t make the circle picks one', 'PUT', f'waybi/circlePicture/{fam}', {'pic': 'trip', 'updatedAt': sv}, me_tok, 'deny'),
        ('circle picture: a member who didn\'t make the circle gives it a photo', 'PUT', f'waybi/circlePicture/{fam}', {**photo, 'by': me}, me_tok, 'deny'),
        ('circle picture: a member who didn\'t make the circle removes it', 'DELETE', f'waybi/circlePicture/{fam}', None, me_tok, 'deny'),
        ('circle picture: the circle\'s maker gives it a photo', 'PUT', f'waybi/circlePicture/{fam}', {**photo, 'by': u['mom']}, tok['mom'], 'allow'),
        ('circle picture: another member swaps only the photo inside it', 'PUT', f'waybi/circlePicture/{fam}/jpeg', '/9j/' + 'B' * 200, me_tok, 'deny'),
        ('circle picture: another member swaps the photo and the time, keeping the maker\'s name on it', 'PATCH', f'waybi/circlePicture/{fam}', {'jpeg': '/9j/' + 'B' * 200, 'updatedAt': sv}, me_tok, 'deny'),
        ('circle picture: the circle\'s maker goes back to a ready-made one', 'PUT', f'waybi/circlePicture/{fam}', {'pic': 'home', 'updatedAt': sv}, tok['mom'], 'allow'),
        ('circle picture: someone outside the circle reads it (an invite link alone doesn\'t show it)', 'GET', f'waybi/circlePicture/{fam}', None, tok['outsider'], 'deny'),
        ('circle picture: signed out reads it', 'GET', f'waybi/circlePicture/{fam}', None, None, 'deny'),
        ('circle picture: someone reads every circle\'s picture', 'GET', 'waybi/circlePicture', None, me_tok, 'deny'),
        ('circle picture: a member reads a circle they aren\'t in', 'GET', f'waybi/circlePicture/{other}', None, me_tok, 'deny'),
        ('circle picture: someone outside the circle changes it', 'PUT', f'waybi/circlePicture/{fam}', {'pic': 'trip', 'updatedAt': sv}, tok['outsider'], 'deny'),
        ('circle picture: signed out changes it', 'PUT', f'waybi/circlePicture/{fam}', {'pic': 'trip', 'updatedAt': sv}, None, 'deny'),
        ('circle picture: someone outside the circle removes it', 'DELETE', f'waybi/circlePicture/{fam}', None, tok['outsider'], 'deny'),
        ('circle picture: the maker adds a photo in another member\'s name', 'PUT', f'waybi/circlePicture/{fam}', {**photo, 'by': me}, tok['mom'], 'deny'),
        ('circle picture: a photo without who added it', 'PUT', f'waybi/circlePicture/{fam}', photo, tok['mom'], 'deny'),
        ('circle picture: a photo and a ready-made one at once', 'PUT', f'waybi/circlePicture/{fam}', {**photo, 'by': u['mom'], 'pic': 'family'}, tok['mom'], 'deny'),
        ('circle picture: neither a photo nor a ready-made one', 'PUT', f'waybi/circlePicture/{fam}', {'updatedAt': sv}, tok['mom'], 'deny'),
        ('circle picture: something that isn\'t a JPEG', 'PUT', f'waybi/circlePicture/{fam}', {**photo, 'by': u['mom'], 'jpeg': 'iVBOR' + 'A' * 200}, tok['mom'], 'deny'),
        ('circle picture: a photo over 60,000 characters', 'PUT', f'waybi/circlePicture/{fam}', {**photo, 'by': u['mom'], 'jpeg': '/9j/' + 'A' * 60000}, tok['mom'], 'deny'),
        ('circle picture: a ready-made name that isn\'t one', 'PUT', f'waybi/circlePicture/{fam}', {'pic': 'https://x', 'updatedAt': sv}, tok['mom'], 'deny'),
        ('circle picture: a made-up time', 'PUT', f'waybi/circlePicture/{fam}', {'pic': 'family', 'updatedAt': 1}, tok['mom'], 'deny'),
        ('circle picture: an extra field', 'PUT', f'waybi/circlePicture/{fam}', {'pic': 'family', 'updatedAt': sv, 'note': 'x'}, tok['mom'], 'deny'),
        ('circle picture: a picture for a circle that doesn\'t exist', 'PUT', f'waybi/circlePicture/circle-missing-{NOW}', {'pic': 'family', 'updatedAt': sv}, me_tok, 'deny'),
        ('places: someone sets a switch in a circle they aren\'t in', 'PUT', f'waybi/placeQuiet/{me}/{other}/{p["other"]}', True, me_tok, 'deny'),
        ('places: a member writes something other than on into a switch', 'PUT', f'waybi/placeQuiet/{me}/{fam}/{p["mom"]}', 'off', me_tok, 'deny'),
        ('places: a member removes a place its maker left with the circle', 'DELETE', f'waybi/circlePlaces/{fam}/{p["left"]}', None, me_tok, 'allow'),
        # Leaving and taking your places: membership, the circle's copies and your switches go in one update.
        ('places: a member leaves and takes their places with them', 'PATCH', 'waybi',
         {f'circles/{fam}/members/{me}': None, f'userCircles/{me}/{fam}': None, f'circlePlaces/{fam}/{mine}': None,
          f'userPlaces/{me}/{mine}/circles/{fam}': None, f'placeQuiet/{me}/{fam}': None}, me_tok, 'allow'),
        ('places: after leaving, the person reads the circle\'s places', 'GET', f'waybi/circlePlaces/{fam}', None, me_tok, 'deny'),
        ('circle picture: after leaving, the person reads it', 'GET', f'waybi/circlePicture/{fam}', None, me_tok, 'deny'),
        ('circle picture: after leaving, the person changes it', 'PUT', f'waybi/circlePicture/{fam}', {'pic': 'trip', 'updatedAt': sv}, me_tok, 'deny'),
        ('places: after leaving, the person adds a place to the circle again', 'PUT', f'waybi/circlePlaces/{fam}/{mine}', shared, me_tok, 'deny'),
        ('places: someone still in the circle reads the places left there', 'GET', f'waybi/circlePlaces/{fam}/{p["mom"]}', None, tok['mom'], 'allow'),        ('circle picture: the circle\'s maker leaves', 'DELETE', f'waybi/circles/{fam}/members/{u["mom"]}', None, tok['mom'], 'allow'),
        ('circle picture: after leaving, the circle\'s maker changes it', 'PUT', f'waybi/circlePicture/{fam}', {'pic': 'trip', 'updatedAt': sv}, tok['mom'], 'deny'),
    ]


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
    stream = {'lat': 40.7, 'lon': -74.0, 'accuracyM': 8, 'atMs': NOW, 'speedMps': 3.1, 'headingDeg': 90,
              'batteryPct': 64, 'moving': True, 'updatedAt': {'.sv': 'timestamp'}}
    sharing = seed_sharing(me, live, point, stream)
    places = seed_places(me)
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
        # Waybi: with no share, a person's latest spot and kept points are theirs alone.
        ('waybi uploads a batch (multi-path update of points and the latest spot)', 'PATCH', 'waybi',
         {f'points/{me}/{at}': point, f'live/{me}': live}, me_tok, 'allow'),
        # How far off the phone's clock is (#1842): written with each batch, read only by its owner (and the server).
        ('waybi uploads a batch with its clock mark', 'PATCH', 'waybi',
         {f'points/{me}/{at}': point, f'live/{me}': live,
          f'clock/{me}/{at}': {'fromMs': NOW, 'sentAtMs': NOW, 'updatedAt': {'.sv': 'timestamp'}}}, me_tok, 'allow'),
        ('waybi reads own clock marks', 'GET', f'waybi/clock/{me}', None, me_tok, 'allow'),
        ('waybi reads another member\'s clock marks', 'GET', f'waybi/clock/{other}', None, me_tok, 'deny'),
        ('waybi reads every clock mark', 'GET', 'waybi/clock', None, me_tok, 'deny'),
        ('waybi writes a clock mark for another member', 'PUT', f'waybi/clock/{other}/{at}',
         {'fromMs': NOW, 'sentAtMs': NOW, 'updatedAt': {'.sv': 'timestamp'}}, me_tok, 'deny'),
        ('waybi writes a clock mark with a made-up server time', 'PUT', f'waybi/clock/{me}/{at}',
         {'fromMs': NOW, 'sentAtMs': NOW, 'updatedAt': 1}, me_tok, 'deny'),
        ('waybi writes a clock mark with an extra field', 'PUT', f'waybi/clock/{me}/{at}',
         {'fromMs': NOW, 'sentAtMs': NOW, 'updatedAt': {'.sv': 'timestamp'}, 'lat': 1}, me_tok, 'deny'),
        ('waybi writes a clock mark under a key that is not a time', 'PUT', f'waybi/clock/{me}/abc',
         {'fromMs': NOW, 'sentAtMs': NOW, 'updatedAt': {'.sv': 'timestamp'}}, me_tok, 'deny'),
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
        ('waybi writes own Live record', 'PUT', f'waybi/stream/{me}', stream, me_tok, 'allow'),
        ('waybi writes own Live record, paused for low battery', 'PUT', f'waybi/stream/{me}', {**stream, 'paused': 'battery'}, me_tok, 'allow'),
        ('waybi writes a Live record that is only a pause, before any fix', 'PUT', f'waybi/stream/{me}', {'paused': 'locationOff', 'updatedAt': {'.sv': 'timestamp'}}, me_tok, 'allow'),
        ('waybi writes a Live record with neither a fix nor a pause', 'PUT', f'waybi/stream/{me}', {'batteryPct': 50, 'updatedAt': {'.sv': 'timestamp'}}, me_tok, 'deny'),
        ('waybi writes a Live record paused for a reason that isn\'t one', 'PUT', f'waybi/stream/{me}', {**stream, 'paused': 'tired'}, me_tok, 'deny'),
        ('waybi writes a Live record with a battery past 100', 'PUT', f'waybi/stream/{me}', {**stream, 'batteryPct': 101}, me_tok, 'deny'),
        ('waybi writes a Live record with an extra field', 'PUT', f'waybi/stream/{me}', {**stream, 'note': 'x'}, me_tok, 'deny'),
        ('waybi writes a Live record with a made-up update time', 'PUT', f'waybi/stream/{me}', {**stream, 'updatedAt': 1}, me_tok, 'deny'),
        ('waybi writes another member\'s Live record', 'PUT', f'waybi/stream/{other}', stream, me_tok, 'deny'),
        ('waybi reads own Live record', 'GET', f'waybi/stream/{me}', None, me_tok, 'allow'),
        # Why a spot stopped moving: the app marks its own spot when a permission is turned off, and the tracker's
        # next upload, which replaces the whole spot, carries the mark while tracking stays stopped.
        ('waybi marks its own spot stopped because location is off (the app\'s update of `stopped`)', 'PATCH', f'waybi/live/{me}', {'stopped': 'location-off'}, me_tok, 'allow'),
        ('waybi marks its own spot stopped because precise location is off', 'PATCH', f'waybi/live/{me}', {'stopped': 'precise-off'}, me_tok, 'allow'),
        ('waybi marks its own spot stopped because location is only while using', 'PATCH', f'waybi/live/{me}', {'stopped': 'background-off'}, me_tok, 'allow'),
        ('waybi uploads a batch that keeps the stopped mark on the latest spot', 'PATCH', 'waybi',
         {f'points/{me}/{int(at) + 1}': point, f'live/{me}': {**live, 'atMs': int(at) + 1, 'stopped': 'location-off'}}, me_tok, 'allow'),
        ('waybi clears the stopped mark (the app\'s update of `stopped` to null)', 'PATCH', f'waybi/live/{me}', {'stopped': None}, me_tok, 'allow'),
        ('waybi marks its own spot stopped with a reason the app never sends', 'PATCH', f'waybi/live/{me}', {'stopped': 'battery-low'}, me_tok, 'deny'),
        ('waybi uploads a batch whose latest spot has an unknown stopped reason', 'PATCH', 'waybi',
         {f'points/{me}/{int(at) + 2}': point, f'live/{me}': {**live, 'atMs': int(at) + 2, 'stopped': 'x'}}, me_tok, 'deny'),
        ('waybi marks another member\'s spot stopped', 'PATCH', f'waybi/live/{other}', {'stopped': 'location-off'}, me_tok, 'deny'),
        ('waybi signed out marks a spot stopped', 'PATCH', f'waybi/live/{me}', {'stopped': 'location-off'}, None, 'deny'),
        ('waybi marks a spot that was never uploaded (nothing to mark yet)', 'PATCH', f'waybi/live/fresh-{NOW}', {'stopped': 'location-off'}, token(f'fresh-{NOW}'), 'deny'),
        ('waybi writes a point with no reason', 'PUT', f'waybi/points/{me}/{at}', {k: v for k, v in point.items() if k != 'reason'}, me_tok, 'deny'),
        # Push devices (#1606): each phone keeps its own token under its account; only the owner reads or writes them.
        ('waybi devices: saves this phone\'s token', 'PUT', f'waybi/devices/{me}/install-abc123', {'token': 'fcm-token', 'platform': 'android', 'updatedAt': {'.sv': 'timestamp'}}, me_tok, 'allow'),
        # A Firebase installation ID is URL-safe base64, so about a third of phones have one with an underscore: their
        # token was refused, and no push reached them (seen on the emulator, Dec 24).
        ('waybi devices: saves this phone\'s Waybi version beside its token', 'PUT', f'waybi/devices/{me}/install-abc123', {'token': 'fcm-token', 'platform': 'android', 'appVersion': '0.1.7', 'updatedAt': {'.sv': 'timestamp'}}, me_tok, 'allow'),
        ('waybi devices: refuses a version that is not three numbers', 'PUT', f'waybi/devices/{me}/install-abc123', {'token': 'fcm-token', 'platform': 'android', 'appVersion': '0.1.7; x', 'updatedAt': {'.sv': 'timestamp'}}, me_tok, 'deny'),
        ('waybi devices: saves a token under an installation ID with an underscore', 'PUT', f'waybi/devices/{me}/cA1b_C2d-E3f_G4h5I6j7K', {'token': 'fcm-token', 'platform': 'android', 'updatedAt': {'.sv': 'timestamp'}}, me_tok, 'allow'),
        ('waybi devices: an installation ID too short to be one', 'PUT', f'waybi/devices/{me}/c_1', {'token': 'fcm-token', 'platform': 'android', 'updatedAt': {'.sv': 'timestamp'}}, me_tok, 'deny'),
        ('waybi devices: reads own devices', 'GET', f'waybi/devices/{me}', None, me_tok, 'allow'),
        ('waybi devices: removes own device', 'DELETE', f'waybi/devices/{me}/install-abc123', None, me_tok, 'allow'),
        ('waybi devices: reads another person\'s devices', 'GET', f'waybi/devices/{other}', None, me_tok, 'deny'),
        ('waybi devices: saves a token under another person', 'PUT', f'waybi/devices/{other}/install-abc123', {'token': 'x', 'platform': 'ios', 'updatedAt': {'.sv': 'timestamp'}}, me_tok, 'deny'),
        ('waybi devices: a made-up platform', 'PUT', f'waybi/devices/{me}/install-abc123', {'token': 'x', 'platform': 'web', 'updatedAt': {'.sv': 'timestamp'}}, me_tok, 'deny'),
        ('waybi devices: a made-up update time', 'PUT', f'waybi/devices/{me}/install-abc123', {'token': 'x', 'platform': 'ios', 'updatedAt': 1}, me_tok, 'deny'),
        ('waybi devices: an extra field', 'PUT', f'waybi/devices/{me}/install-abc123', {'token': 'x', 'platform': 'ios', 'updatedAt': {'.sv': 'timestamp'}, 'name': 'x'}, me_tok, 'deny'),
        ('waybi devices: an install id too short to be one', 'PUT', f'waybi/devices/{me}/ab', {'token': 'x', 'platform': 'ios', 'updatedAt': {'.sv': 'timestamp'}}, me_tok, 'deny'),
        ('waybi devices: removes another person\'s device', 'DELETE', f'waybi/devices/{other}/install-abc123', None, me_tok, 'deny'),
        ('waybi devices: writes the whole device list at once (one install at a time only)', 'PUT', f'waybi/devices/{me}', {'install-abc123': {'token': 'x', 'platform': 'ios', 'updatedAt': {'.sv': 'timestamp'}}}, me_tok, 'deny'),
        ('waybi devices: a token longer than FCM makes', 'PUT', f'waybi/devices/{me}/install-abc123', {'token': 'x' * 4097, 'platform': 'ios', 'updatedAt': {'.sv': 'timestamp'}}, me_tok, 'deny'),
        # Ask to check in (#1679): written only by functions; the asked person and the asker read it.
        ('waybi check-ins: the asked person reads an ask', 'GET', f'waybi/checkIns/{me}/{other}', None, me_tok, 'allow'),
        ('waybi check-ins: the asker reads their ask', 'GET', f'waybi/checkIns/{other}/{me}', None, me_tok, 'allow'),
        ('waybi check-ins: someone else reads an ask', 'GET', f'waybi/checkIns/{other}/someone-else', None, me_tok, 'deny'),
        ('waybi check-ins: reads every ask to a person', 'GET', f'waybi/checkIns/{other}', None, me_tok, 'deny'),
        ('waybi check-ins: the app writes an ask', 'PUT', f'waybi/checkIns/{other}/{me}', {'askedAt': 1}, me_tok, 'deny'),
        ('waybi check-ins: the app answers an ask', 'PUT', f'waybi/checkIns/{me}/{other}', {'askedAt': 1, 'answer': 'ok'}, me_tok, 'deny'),
        # The last day's ask times (`asks`) sit on the same record: read by the same two people, written by functions alone.
        ('waybi check-ins: the asker reads their ask times', 'GET', f'waybi/checkIns/{other}/{me}/asks', None, me_tok, 'allow'),
        ('waybi check-ins: the asked person reads one asker\'s ask times', 'GET', f'waybi/checkIns/{me}/{other}/asks', None, me_tok, 'allow'),
        ('waybi check-ins: someone else reads ask times', 'GET', f'waybi/checkIns/{other}/someone-else/asks', None, me_tok, 'deny'),
        ('waybi check-ins: the asker adds an ask time', 'PUT', f'waybi/checkIns/{other}/{me}/asks/1766444400000', True, me_tok, 'deny'),
        ('waybi check-ins: the asker clears their ask times', 'DELETE', f'waybi/checkIns/{other}/{me}/asks', None, me_tok, 'deny'),
        ('waybi check-ins: the asked person clears an asker\'s ask times', 'DELETE', f'waybi/checkIns/{me}/{other}/asks', None, me_tok, 'deny'),
        # Alerts (#1606): what a viewer asked to hear about someone's place; only that viewer reads or writes it.
        ('waybi alerts: turns on arrive alerts for someone\'s place', 'PUT', f'waybi/alertsFor/{me}/{other}/place-home-1', {'arrive': True, 'leave': False, 'updatedAt': {'.sv': 'timestamp'}}, me_tok, 'allow'),
        ('waybi alerts: reads own alert choices', 'GET', f'waybi/alertsFor/{me}', None, me_tok, 'allow'),
        ('waybi alerts: reads another viewer\'s alert choices', 'GET', f'waybi/alertsFor/{other}', None, me_tok, 'deny'),
        ('waybi alerts: writes another viewer\'s choice', 'PUT', f'waybi/alertsFor/{other}/{me}/place-home-1', {'arrive': True, 'leave': True, 'updatedAt': {'.sv': 'timestamp'}}, me_tok, 'deny'),
        ('waybi alerts: alerts about yourself', 'PUT', f'waybi/alertsFor/{me}/{me}/place-home-1', {'arrive': True, 'leave': True, 'updatedAt': {'.sv': 'timestamp'}}, me_tok, 'deny'),
        ('waybi alerts: a choice that is not yes or no', 'PUT', f'waybi/alertsFor/{me}/{other}/place-home-1', {'arrive': 'yes', 'leave': False, 'updatedAt': {'.sv': 'timestamp'}}, me_tok, 'deny'),
        ('waybi alerts: turns alerts off', 'DELETE', f'waybi/alertsFor/{me}/{other}/place-home-1', None, me_tok, 'allow'),
        ('waybi devices: reads who owns an install', 'GET', 'waybi/meta/deviceOwners/install-abc123', None, me_tok, 'deny'),
        # Day history (#1607): worked out by a function; the owner sets their time zone and reads their own days.
        # Live kept going with Waybi closed: the person's own level per circle, mirrored by the server for their phone.
        ('live wanted: a person reads their own', 'GET', f'waybi/liveWanted/{me}', None, me_tok, 'allow'),
        ('live wanted: someone else reads it', 'GET', f'waybi/liveWanted/{other}', None, me_tok, 'deny'),
        ('live wanted: a person writes their own', 'PUT', f'waybi/liveWanted/{me}/c1', {'level': 'stream'}, me_tok, 'deny'),
        # "I only want to see my people", kept on the account (#1759).
        ('watch mode: a person sets their own', 'PUT', f'waybi/watchMode/{me}', 'watching', me_tok, 'allow'),
        ('watch mode: a person reads their own', 'GET', f'waybi/watchMode/{me}', None, me_tok, 'allow'),
        ('watch mode: a value that isn\'t one', 'PUT', f'waybi/watchMode/{me}', 'sharing', me_tok, 'deny'),
        ('watch mode: "started" stays on the phone, never the account', 'PUT', f'waybi/watchMode/{me}', 'started', me_tok, 'deny'),
        ('watch mode: someone else reads it', 'GET', f'waybi/watchMode/{other}', None, me_tok, 'deny'),
        ('watch mode: someone else sets it', 'PUT', f'waybi/watchMode/{other}', 'watching', me_tok, 'deny'),
        ('waybi history: sets own time zone', 'PUT', f'waybi/history/{me}/zone', 'America/New_York', me_tok, 'allow'),
        ('waybi history: sets a zone with a plus sign', 'PUT', f'waybi/history/{me}/zone', 'Etc/GMT+5', me_tok, 'allow'),
        ('waybi history: a zone that is not a name', 'PUT', f'waybi/history/{me}/zone', 'New York; rm', me_tok, 'deny'),
        ('waybi history: a zone that is a number', 'PUT', f'waybi/history/{me}/zone', 5, me_tok, 'deny'),
        ('waybi history: sets another person\'s zone', 'PUT', f'waybi/history/{other}/zone', 'UTC', me_tok, 'deny'),
        ('waybi history: reads own days', 'GET', f'waybi/history/{me}/days', None, me_tok, 'allow'),
        ('waybi history: reads another person\'s days', 'GET', f'waybi/history/{other}/days', None, me_tok, 'deny'),
        ('waybi history: writes own days', 'PUT', f'waybi/history/{me}/days/2026-12-22', {'zone': 'UTC', 'entries': [], 'computedAt': NOW}, me_tok, 'deny'),
        ('waybi history: writes something else under own history', 'PUT', f'waybi/history/{me}/note', 'x', me_tok, 'deny'),
        ('waybi history: reads the history cursor', 'GET', f'waybi/meta/historyCursor/{me}', None, me_tok, 'deny'),
    ] + visit_cases(me, me_tok, other, other_tok) + sharing_cases(me, me_tok, sharing) + places_cases(me, me_tok, places)

    failures = 0
    checked = 0
    for name, method, path, body, tok, want in cases:
        if method == 'WAIT':
            time.sleep(max(0, body / 1000 - time.time()) + 0.5)
            continue
        checked += 1
        got = call(method, path, body, tok)
        ok = got == want
        failures += 0 if ok else 1
        print(f"{'ok  ' if ok else 'FAIL'} {name}: {got} (want {want})")
    print(f'{checked - failures}/{checked} cases passed')
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()
