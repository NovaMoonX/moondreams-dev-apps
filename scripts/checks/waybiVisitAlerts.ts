import assert from 'node:assert/strict';

import { mayHearAbout } from '../../functions/src/apps/waybi/blocks.ts';
import {
  byWording,
  LATE_AFTER_MS,
  TOO_LATE_AFTER_MS,
  planVisitAlert,
  placeQuietEndedAt,
  quietEndedAt,
  stalePlaceQuietPaths,
  staleQuietPaths,
  visitPush,
  type VisitAlertStore,
} from '../../functions/src/apps/waybi/visitAlerts.ts';

// Who hears about an arrival or a departure (#1606), checked at send time, against an in-memory database on a fixed
// clock. Run: npm run check:waybi-visit-alerts

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed += 1;
  console.log(`ok   ${name}`);
};

const NOW = Date.UTC(2026, 11, 22, 23);
const HOME = 'place-home-1';
const ID = `${NOW - 60_000}-a-${HOME}`;

type World = {
  circles: Record<
    string,
    Record<string, { level: string; breakUntil?: number }>
  >;
  places: Record<string, Record<string, { name: string }>>;
  quiet?: string[];
  /** Each person's answer to being asked about arrivals; missing, they haven't answered. */
  arrivals?: Record<string, boolean>;
  alerts?: Record<string, { arrive?: boolean; leave?: boolean }>;
  /** `owner/person` for each block. */
  blocks?: string[];
  /** The person's visits by id, as `waybi/visits/{uid}`. */
  visits?: Record<string, Record<string, unknown>>;
  zones?: Record<string, unknown>;
  /** `waybi/visitQuiet/{uid}/{cid}`, by `uid/cid`. */
  quietUntil?: Record<string, number>;
  /** `waybi/placeQuietEnded/{uid}/{cid}/{pid}`, by `uid/cid/pid`. */
  placeQuietUntil?: Record<string, number>;
};

function store(w: World): VisitAlertStore {
  return {
    circlesOf: async (uid) =>
      Object.keys(w.circles).filter((cid) => uid in w.circles[cid]),
    member: async (cid, uid) => w.circles[cid]?.[uid] ?? null,
    memberIds: async (cid) => Object.keys(w.circles[cid] ?? {}),
    circlePlace: async (cid, pid) => w.places[cid]?.[pid] ?? null,
    isQuiet: async (uid, cid, pid) =>
      (w.quiet ?? []).includes(`${uid}/${cid}/${pid}`),
    arrivalsAnswer: async (uid) => w.arrivals?.[uid] ?? null,
    alertChoice: async (viewer, owner, pid) =>
      w.alerts?.[`${viewer}/${owner}/${pid}`] ?? null,
    unblocked: (owner, viewers) =>
      mayHearAbout(
        {
          read: async (path) =>
            (w.blocks ?? []).includes(path.replace('waybi/blocks/', ''))
              ? { at: 1 }
              : null,
        },
        owner,
        viewers,
      ),
    visitsAfter: async (uid, visitId) =>
      Object.entries(w.visits?.[uid] ?? {})
        .filter(([id]) => id > visitId)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([, v]) => v),
    zoneOf: async (uid) => w.zones?.[uid] ?? null,
    quietUntil: async (uid, cid) => w.quietUntil?.[`${uid}/${cid}`] ?? null,
    placeQuietUntil: async (uid, cid, pid) =>
      w.placeQuietUntil?.[`${uid}/${cid}/${pid}`] ?? null,
  };
}

const family = (): World => ({
  circles: {
    fam: {
      kai: { level: 'places' },
      mom: { level: 'live' },
      dad: { level: 'live' },
    },
  },
  places: { fam: { [HOME]: { name: 'Home' } } },
  alerts: {
    [`mom/kai/${HOME}`]: { arrive: true, leave: false },
    [`dad/kai/${HOME}`]: { arrive: true, leave: true },
  },
});
const arrived = { kind: 'arrived' as const, atMs: NOW - 60_000, pid: HOME };
const left = { kind: 'left' as const, atMs: NOW - 60_000, pid: HOME };

await check(
  'only people who asked hear, for the kind they asked for',
  async () => {
    assert.deepEqual(
      await planVisitAlert(store(family()), 'kai', ID, arrived, NOW),
      {
        send: true,
        to: [
          { uid: 'mom', placeName: 'Home' },
          { uid: 'dad', placeName: 'Home' },
        ],
      },
    );
    assert.deepEqual(
      await planVisitAlert(store(family()), 'kai', ID, left, NOW),
      {
        send: true,
        to: [{ uid: 'dad', placeName: 'Home' }],
      },
    );
  },
);

await check('nobody asked: nothing is sent', async () => {
  const w = family();
  w.alerts = {};
  assert.deepEqual(await planVisitAlert(store(w), 'kai', ID, arrived, NOW), {
    send: false,
    reason: 'nobodyAsked',
  });
});

await check(
  'a break running, or Nothing, keeps the circle from hearing',
  async () => {
    const onBreak = family();
    onBreak.circles.fam.kai = { level: 'places', breakUntil: NOW + 3_600_000 };
    assert.deepEqual(
      await planVisitAlert(store(onBreak), 'kai', ID, arrived, NOW),
      { send: false, reason: 'noCircle' },
    );
    const ended = family();
    ended.circles.fam.kai = { level: 'places', breakUntil: arrived.atMs - 1 };
    assert.equal(
      (await planVisitAlert(store(ended), 'kai', ID, arrived, NOW)).send,
      true,
    );
    const nothing = family();
    nothing.circles.fam.kai = { level: 'nothing' };
    assert.deepEqual(
      await planVisitAlert(store(nothing), 'kai', ID, arrived, NOW),
      { send: false, reason: 'noCircle' },
    );
  },
);

await check(
  '"People can hear when I\'m here" turned off for the place keeps it quiet',
  async () => {
    const w = family();
    w.quiet = [`kai/fam/${HOME}`];
    assert.deepEqual(await planVisitAlert(store(w), 'kai', ID, arrived, NOW), {
      send: false,
      reason: 'noCircle',
    });
  },
);

await check(
  'a place no longer in the circle, or a person who left, sends nothing',
  async () => {
    const gone = family();
    gone.places = { fam: {} };
    assert.deepEqual(
      await planVisitAlert(store(gone), 'kai', ID, arrived, NOW),
      {
        send: false,
        reason: 'noCircle',
      },
    );
    const leftCircle = family();
    delete leftCircle.circles.fam.kai;
    assert.deepEqual(
      await planVisitAlert(store(leftCircle), 'kai', ID, arrived, NOW),
      { send: false, reason: 'noCircle' },
    );
  },
);

await check(
  'someone who left the circle stops hearing, even with alerts still on',
  async () => {
    const w = family();
    delete w.circles.fam.dad;
    assert.deepEqual(await planVisitAlert(store(w), 'kai', ID, left, NOW), {
      send: false,
      reason: 'nobodyAsked',
    });
  },
);

await check(
  'the visit hint is ignored: a circle that can still hear is checked even if the phone left it out',
  async () => {
    const w = family();
    w.circles.friends = { kai: { level: 'places' }, sam: { level: 'live' } };
    w.places.friends = { [HOME]: { name: 'Home' } };
    w.alerts![`sam/kai/${HOME}`] = { arrive: true };
    const plan = await planVisitAlert(
      store(w),
      'kai',
      ID,
      { ...arrived, cids: { fam: true } },
      NOW,
    );
    assert.ok(plan.send && plan.to.some((v) => v.uid === 'sam'));
  },
);

await check('someone in two circles with the person hears once', async () => {
  const w = family();
  w.circles.home2 = { kai: { level: 'places' }, mom: { level: 'live' } };
  w.places.home2 = { [HOME]: { name: 'Home' } };
  const plan = await planVisitAlert(store(w), 'kai', ID, arrived, NOW);
  assert.ok(plan.send);
  assert.deepEqual(
    plan.send && plan.to.filter((v) => v.uid === 'mom').map((v) => v.uid),
    ['mom'],
  );
});

await check('a broken visit sends nothing', async () => {
  assert.deepEqual(
    await planVisitAlert(
      store(family()),
      'kai',
      ID,
      { kind: 'here', atMs: NOW, pid: HOME },
      NOW,
    ),
    {
      send: false,
      reason: 'bad',
    },
  );
});

await check(
  'the message names the person and the place, opens their page and never shows late',
  () => {
    const p = visitPush(
      'Kai',
      'kai',
      { kind: 'arrived', atMs: NOW, pid: HOME },
      'Home',
    );
    assert.equal(p.title, 'Kai arrived at Home');
    assert.equal(p.path, '/person/kai');
    // Without its time, it expires before it could read as 5 or more minutes old.
    assert.equal(p.ttlSeconds, 300);
    assert.equal(
      visitPush('Kai', 'kai', { kind: 'arrived', atMs: NOW, pid: HOME }, 'Home', '', 4 * 60_000).ttlSeconds,
      60,
    );
    // With its time, it may still arrive within 30 minutes.
    assert.equal(
      visitPush('Kai', 'kai', { kind: 'arrived', atMs: NOW, pid: HOME }, 'Home', ' at 2:10 PM', 10 * 60_000).ttlSeconds,
      1800,
    );
    assert.equal(
      visitPush('', 'kai', { kind: 'left', atMs: NOW, pid: HOME }, 'Home')
        .title,
      'Someone left Home',
    );
  },
);

await check(
  "each person reads the place by their own circle's name for it",
  async () => {
    const w = family();
    w.circles = {
      friends: { kai: { level: 'places' }, sam: { level: 'live' } },
      ...w.circles,
    };
    w.places.friends = { [HOME]: { name: "Dr. Lee's clinic" } };
    w.alerts![`sam/kai/${HOME}`] = { arrive: true };
    const plan = await planVisitAlert(store(w), 'kai', ID, arrived, NOW);
    assert.ok(plan.send);
    const groups = plan.send ? byWording(plan.to) : [];
    assert.deepEqual(
      groups.map((g) => [g.placeName, g.uids]),
      [
        ["Dr. Lee's clinic", ['sam']],
        ['Home', ['mom', 'dad']],
      ],
    );
  },
);

await check(
  'a visit made during a break that has since ended stays quiet',
  async () => {
    const w = family();
    w.circles.fam.kai = { level: 'places', breakUntil: NOW - 30_000 };
    assert.deepEqual(await planVisitAlert(store(w), 'kai', ID, arrived, NOW), {
      send: false,
      reason: 'noCircle',
    });
  },
);

await check(
  'Hidden turned off, or a break ended early, after the visit keeps it quiet (set on another phone)',
  async () => {
    // Kai was Hidden, or on a break, when they got there; it has ended since, so the record looks open now.
    const w = family();
    w.quietUntil = { 'kai/fam': NOW - 10_000 };
    assert.deepEqual(await planVisitAlert(store(w), 'kai', ID, arrived, NOW), {
      send: false,
      reason: 'noCircle',
    });
    // Ended before they got there: they arrived while sharing, so it goes.
    w.quietUntil = { 'kai/fam': arrived.atMs - 1 };
    assert.equal(
      (await planVisitAlert(store(w), 'kai', ID, arrived, NOW)).send,
      true,
    );
    // A phone clock running ahead can't date the visit after the quiet ended: the server's own reckoning counts.
    w.quietUntil = { 'kai/fam': NOW - 10_000 };
    const ahead = {
      ...arrived,
      atMs: NOW + 60 * 60_000,
      sentAtMs: NOW + 60 * 60_000 + 30_000,
      recordedAt: NOW - 1_000,
    };
    assert.equal(
      (await planVisitAlert(store(w), 'kai', ID, ahead, NOW)).send,
      false,
    );
  },
);

await check(
  'the member trigger marks when Hidden or a running break ends, and nothing else',
  async () => {
    assert.equal(
      quietEndedAt({ level: 'nothing' }, { level: 'places' }, NOW),
      NOW,
    );
    assert.equal(
      quietEndedAt(
        { level: 'places', breakUntil: NOW + 60_000 },
        { level: 'places' },
        NOW,
      ),
      NOW,
    );
    assert.equal(quietEndedAt({ level: 'nothing' }, null, NOW), NOW);
    assert.equal(
      quietEndedAt({ level: 'places' }, { level: 'nothing' }, NOW),
      null,
    );
    assert.equal(
      quietEndedAt({ level: 'places' }, { level: 'live' }, NOW),
      null,
    );
    assert.equal(
      quietEndedAt({ level: 'nothing' }, { level: 'nothing' }, NOW),
      null,
    );
    // A break that ran out by itself is already over: its breakUntil stays and covers its visits.
    assert.equal(
      quietEndedAt(
        { level: 'places', breakUntil: NOW - 1 },
        { level: 'places' },
        NOW,
      ),
      null,
    );
    assert.equal(quietEndedAt(null, { level: 'places' }, NOW), null);
  },
);

await check('a saved quiet end is removed once no alert can use it (3 hours)', async () => {
  assert.deepEqual(
    staleQuietPaths(
      {
        kai: { fam: NOW - TOO_LATE_AFTER_MS - 1, work: NOW - TOO_LATE_AFTER_MS },
        sam: { fam: 'bad' },
        ivy: 5,
      },
      NOW,
    ),
    ['waybi/visitQuiet/kai/fam', 'waybi/visitQuiet/sam/fam', 'waybi/visitQuiet/ivy'],
  );
  assert.deepEqual(staleQuietPaths(null, NOW), []);
});

await check(
  "a visit from while the place's switch was off stays quiet once it is back on",
  async () => {
    const w = family();
    w.placeQuietUntil = { [`kai/fam/${HOME}`]: NOW - 10_000 };
    assert.equal((await planVisitAlert(store(w), 'kai', ID, arrived, NOW)).send, false);
    // Turned back on before they got there: it goes.
    w.placeQuietUntil = { [`kai/fam/${HOME}`]: arrived.atMs - 1 };
    assert.equal((await planVisitAlert(store(w), 'kai', ID, arrived, NOW)).send, true);
    // Another place's switch changes nothing here.
    w.placeQuietUntil = { ['kai/fam/other']: NOW - 10_000 };
    assert.equal((await planVisitAlert(store(w), 'kai', ID, arrived, NOW)).send, true);
    assert.equal(placeQuietEndedAt(true, null, NOW), NOW);
    assert.equal(placeQuietEndedAt(true, false, NOW), NOW);
    assert.equal(placeQuietEndedAt(null, true, NOW), null);
    assert.equal(placeQuietEndedAt(null, null, NOW), null);
    assert.deepEqual(
      stalePlaceQuietPaths(
        { kai: { fam: { [HOME]: NOW - TOO_LATE_AFTER_MS - 1, b: NOW } }, ivy: 5 },
        NOW,
      ),
      [`waybi/placeQuietEnded/kai/fam/${HOME}`, 'waybi/placeQuietEnded/ivy'],
    );
  },
);

await check('a phone clock running fast still counts as on time', async () => {
  assert.equal(
    (
      await planVisitAlert(
        store(family()),
        'kai',
        ID,
        { ...arrived, atMs: NOW + 5 * 60_000 },
        NOW,
      )
    ).send,
    true,
  );
});

await check(
  'a phone clock an hour slow still sends a fresh visit, using its own send time',
  async () => {
    const slow = 60 * 60_000;
    const visit = {
      ...arrived,
      atMs: NOW - 60_000 - slow,
      sentAtMs: NOW - slow,
      recordedAt: NOW,
    };
    assert.equal(
      (await planVisitAlert(store(family()), 'kai', ID, visit, NOW)).send,
      true,
    );
  },
);

await check(
  'a visit that waited 40 minutes on the phone is late, whatever its clock says, and says so',
  async () => {
    const visit = {
      ...arrived,
      atMs: NOW + 5_000_000 - 40 * 60_000,
      sentAtMs: NOW + 5_000_000,
      recordedAt: NOW,
    };
    const plan = await planVisitAlert(store(family()), 'kai', ID, visit, NOW);
    assert.ok(plan.send && plan.to.every((v) => v.at === ' earlier'));
  },
);

// Late visits (owner, Dec 22 and Dec 25): under 5 minutes as is; 5 minutes to 3 hours always with the time; past 3 hours, or once a
// later visit to the same place is recorded, no alert.
const ago = (ms: number) => ({ ...arrived, atMs: NOW - ms });
const pt = { kai: 'America/Los_Angeles', mom: 'America/New_York' };

await check('just under 5 minutes late: the alert as it is', async () => {
  const plan = await planVisitAlert(
    store(family()),
    'kai',
    ID,
    ago(LATE_AFTER_MS - 1),
    NOW,
  );
  assert.ok(plan.send && plan.to.every((v) => v.at === undefined));
  assert.equal(
    visitPush('Kai', 'kai', arrived, 'Home').title,
    'Kai arrived at Home',
  );
});

await check(
  "exactly 5 minutes late: sent with the real time, in each viewer's own zone",
  async () => {
    const w = family();
    w.zones = pt;
    const visit = ago(LATE_AFTER_MS);
    const plan = await planVisitAlert(store(w), 'kai', ID, visit, NOW);
    // NOW is 23:00 UTC; 5 minutes before is 5:55 PM in New York, 2:55 PM in Los Angeles.
    assert.deepEqual(plan, {
      send: true,
      to: [
        { uid: 'mom', placeName: 'Home', at: ' at 5:55 PM' },
        { uid: 'dad', placeName: 'Home', at: ' at 2:55 PM' },
      ],
    });
    assert.equal(
      visitPush('Kai', 'kai', visit, 'Home', ' at 6:30 PM').title,
      'Kai arrived at Home at 6:30 PM',
    );
    assert.equal(
      visitPush('Kai', 'kai', { ...visit, kind: 'left' }, 'Home', ' at 6:30 PM')
        .title,
      'Kai left Home at 6:30 PM',
    );
  },
);

await check(
  'a viewer with no zone reads the person\'s zone; with neither, "earlier"',
  async () => {
    const w = family();
    w.zones = { kai: 'America/Los_Angeles', mom: 'Not/AZone' };
    const plan = await planVisitAlert(
      store(w),
      'kai',
      ID,
      ago(60 * 60_000),
      NOW,
    );
    assert.ok(plan.send);
    assert.deepEqual(plan.send && plan.to.map((v) => v.at), [
      ' at 2:00 PM',
      ' at 2:00 PM',
    ]);
    const none = await planVisitAlert(
      store(family()),
      'kai',
      ID,
      ago(60 * 60_000),
      NOW,
    );
    assert.ok(none.send && none.to.every((v) => v.at === ' earlier'));
    assert.equal(
      visitPush('Kai', 'kai', { ...arrived, kind: 'left' }, 'Home', ' earlier')
        .title,
      'Kai left Home earlier',
    );
  },
);

await check(
  'exactly 3 hours late still sends; a moment more does not',
  async () => {
    const w = family();
    w.zones = pt;
    const edge = await planVisitAlert(
      store(w),
      'kai',
      ID,
      ago(TOO_LATE_AFTER_MS),
      NOW,
    );
    assert.ok(edge.send && edge.to[0].at === ' at 3:00 PM');
    assert.deepEqual(
      await planVisitAlert(
        store(w),
        'kai',
        ID,
        ago(TOO_LATE_AFTER_MS + 1),
        NOW,
      ),
      { send: false, reason: 'tooLate' },
    );
  },
);

await check(
  'a late visit already followed by a later one at the same place is not pushed',
  async () => {
    const atMs = NOW - 90 * 60_000;
    const id = `${atMs}-a-${HOME}`;
    const leftLater = family();
    leftLater.visits = {
      kai: {
        [id]: { kind: 'arrived', atMs, pid: HOME },
        [`${NOW - 20 * 60_000}-l-${HOME}`]: {
          kind: 'left',
          atMs: NOW - 20 * 60_000,
          pid: HOME,
        },
      },
    };
    assert.deepEqual(
      await planVisitAlert(store(leftLater), 'kai', id, ago(90 * 60_000), NOW),
      { send: false, reason: 'superseded' },
    );
    // A later leave that came back too: the leave is superseded by arriving again.
    const leaveId = `${atMs}-l-${HOME}`;
    const back = family();
    back.visits = {
      kai: {
        [leaveId]: { kind: 'left', atMs, pid: HOME },
        [`${NOW - 10 * 60_000}-a-${HOME}`]: {
          kind: 'arrived',
          atMs: NOW - 10 * 60_000,
          pid: HOME,
        },
      },
    };
    assert.deepEqual(
      await planVisitAlert(store(back), 'kai', leaveId, { ...left, atMs }, NOW),
      { send: false, reason: 'superseded' },
    );
    // Earlier visits, and later ones somewhere else, don't count.
    const elsewhere = family();
    elsewhere.visits = {
      kai: {
        [`${atMs - 60_000}-l-${HOME}`]: {
          kind: 'left',
          atMs: atMs - 60_000,
          pid: HOME,
        },
        [id]: { kind: 'arrived', atMs, pid: HOME },
        [`${NOW - 5 * 60_000}-a-place-work`]: {
          kind: 'arrived',
          atMs: NOW - 5 * 60_000,
          pid: 'place-work',
        },
      },
    };
    assert.equal(
      (await planVisitAlert(store(elsewhere), 'kai', id, ago(90 * 60_000), NOW))
        .send,
      true,
    );
  },
);

await check(
  'viewers are grouped by place name and time, one push per wording',
  () => {
    assert.deepEqual(
      byWording([
        { uid: 'mom', placeName: 'Home', at: ' at 6:30 PM' },
        { uid: 'dad', placeName: 'Home', at: ' at 3:30 PM' },
        { uid: 'sis', placeName: 'Home', at: ' at 6:30 PM' },
      ]),
      [
        { placeName: 'Home', at: ' at 6:30 PM', uids: ['mom', 'sis'] },
        { placeName: 'Home', at: ' at 3:30 PM', uids: ['dad'] },
      ],
    );
  },
);

await check(
  'a block either way keeps the two from being notified about each other, and nobody else',
  async () => {
    const both = await planVisitAlert(store(family()), 'kai', ID, arrived, NOW);
    assert.ok(both.send && both.to.length === 2);
    for (const blocks of [['kai/mom'], ['mom/kai']]) {
      const plan = await planVisitAlert(
        store({ ...family(), blocks }),
        'kai',
        ID,
        arrived,
        NOW,
      );
      assert.ok(plan.send);
      assert.deepEqual(
        plan.to.map((v) => v.uid),
        ['dad'],
      );
    }
  },
);

// Nova, Dec 29: "do we only respect a place for when its part of the users circle?" Yes: a place added to one circle is
// nothing to anyone else, whatever alert records or visits say.
const GYM = 'place-gym-1';
const twoCircles = (kaiIn: ('fam' | 'friends')[]): World => ({
  circles: {
    fam: {
      mom: { level: 'live' },
      sam: { level: 'live' },
      ...(kaiIn.includes('fam') ? { kai: { level: 'live' } } : {}),
    },
    friends: {
      alex: { level: 'live' },
      sam: { level: 'live' },
      ...(kaiIn.includes('friends') ? { kai: { level: 'live' } } : {}),
    },
  },
  arrivals: { kai: true },
  places: { friends: { [GYM]: { name: 'Gym' } } },
  alerts: Object.fromEntries(
    ['mom', 'sam', 'alex'].map((viewer) => [
      `${viewer}/kai/${GYM}`,
      { arrive: true, leave: true },
    ]),
  ),
});
const gymVisits = (['arrived', 'left'] as const).map((kind) => ({
  kind,
  atMs: NOW - 60_000,
  pid: GYM,
}));

await check(
  "someone in only one of two circles sends nothing about the other circle's place, not even to a person in both",
  async () => {
    for (const visit of gymVisits)
      assert.equal(
        (
          await planVisitAlert(
            store(twoCircles(['fam'])),
            'kai',
            `${NOW - 60_000}-a-${GYM}`,
            visit,
            NOW,
          )
        ).send,
        false,
      );
  },
);

await check(
  'someone in both circles is only told about by people in the circle the place was added to',
  async () => {
    for (const visit of gymVisits) {
      const plan = await planVisitAlert(
        store(twoCircles(['fam', 'friends'])),
        'kai',
        `${NOW - 60_000}-a-${GYM}`,
        visit,
        NOW,
      );
      assert.ok(plan.send);
      assert.deepEqual(plan.to.map(({ uid }) => uid).sort(), ['alex', 'sam']);
    }
  },
);

console.log(`waybi visit alert checks passed (${passed})`);
