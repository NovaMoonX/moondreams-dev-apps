import assert from 'node:assert/strict';

import {
  byPlaceName,
  LATE_AFTER_MS,
  lateLine,
  planVisitAlert,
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

type World = {
  circles: Record<
    string,
    Record<string, { level: string; breakUntil?: number }>
  >;
  places: Record<string, Record<string, { name: string }>>;
  quiet?: string[];
  alerts?: Record<string, { arrive?: boolean; leave?: boolean }>;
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
    alertChoice: async (viewer, owner, pid) =>
      w.alerts?.[`${viewer}/${owner}/${pid}`] ?? null,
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
const arrived = { kind: 'arrived', atMs: NOW - 60_000, pid: HOME };
const left = { kind: 'left', atMs: NOW - 60_000, pid: HOME };

await check(
  'only people who asked hear, for the kind they asked for',
  async () => {
    assert.deepEqual(
      await planVisitAlert(store(family()), 'kai', arrived, NOW),
      {
        send: true,
        to: [
          { uid: 'mom', placeName: 'Home', zone: null },
          { uid: 'dad', placeName: 'Home', zone: null },
        ],
        ageMs: 60_000,
      },
    );
    assert.deepEqual(await planVisitAlert(store(family()), 'kai', left, NOW), {
      send: true,
      to: [{ uid: 'dad', placeName: 'Home', zone: null }],
      ageMs: 60_000,
    });
  },
);

await check('nobody asked: nothing is sent', async () => {
  const w = family();
  w.alerts = {};
  assert.deepEqual(await planVisitAlert(store(w), 'kai', arrived, NOW), {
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
      await planVisitAlert(store(onBreak), 'kai', arrived, NOW),
      { send: false, reason: 'noCircle' },
    );
    const ended = family();
    ended.circles.fam.kai = { level: 'places', breakUntil: arrived.atMs - 1 };
    assert.equal(
      (await planVisitAlert(store(ended), 'kai', arrived, NOW)).send,
      true,
    );
    const nothing = family();
    nothing.circles.fam.kai = { level: 'nothing' };
    assert.deepEqual(
      await planVisitAlert(store(nothing), 'kai', arrived, NOW),
      { send: false, reason: 'noCircle' },
    );
  },
);

await check(
  '"People can hear when I\'m here" turned off for the place keeps it quiet',
  async () => {
    const w = family();
    w.quiet = [`kai/fam/${HOME}`];
    assert.deepEqual(await planVisitAlert(store(w), 'kai', arrived, NOW), {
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
    assert.deepEqual(await planVisitAlert(store(gone), 'kai', arrived, NOW), {
      send: false,
      reason: 'noCircle',
    });
    const leftCircle = family();
    delete leftCircle.circles.fam.kai;
    assert.deepEqual(
      await planVisitAlert(store(leftCircle), 'kai', arrived, NOW),
      { send: false, reason: 'noCircle' },
    );
  },
);

await check(
  'someone who left the circle stops hearing, even with alerts still on',
  async () => {
    const w = family();
    delete w.circles.fam.dad;
    assert.deepEqual(await planVisitAlert(store(w), 'kai', left, NOW), {
      send: false,
      reason: 'nobodyAsked',
    });
  },
);

await check(
  'late visits (owner, Dec 28): on time to 5 min, the real time after that, none after 3 hours',
  async () => {
    const MIN = 60_000;
    const zoned: VisitAlertStore = {
      ...store(family()),
      zoneOf: async (uid) => (uid === 'mom' ? 'America/New_York' : null),
    };
    const at = (ageMs: number) => ({ ...arrived, atMs: NOW - ageMs });
    const pushFor = async (ageMs: number) => {
      const plan = await planVisitAlert(zoned, 'kai', at(ageMs), NOW);
      if (!plan.send) return null;
      const mom = [...byPlaceName(plan.to).values()].find((g) => g.uids.includes('mom'))!;
      return visitPush('Kai', 'kai', at(ageMs), 'Home', { ageMs: plan.ageMs, nowMs: NOW, zone: mom.zone });
    };
    // 4 minutes: an ordinary alert, no time in it.
    const four = await pushFor(4 * MIN);
    assert.ok(four, '4 minutes late sent nothing');
    assert.equal(four.body, 'Tap to see them on the map.');
    assert.equal(four.ttlSeconds, 1800);
    // 6 minutes: says when, in the viewer's own time zone (NOW is 6 PM in New York).
    const six = await pushFor(6 * MIN);
    assert.ok(six, '6 minutes late sent nothing');
    assert.equal(six.title, 'Kai arrived at Home');
    assert.equal(six.body, 'This was at 5:54 PM. Tap to see where they are now.');
    // 2 hours 59 minutes: still sent, with the time, and it can't reach a phone past 3 hours.
    const late = await pushFor(179 * MIN);
    assert.ok(late, '2 hours 59 minutes late sent nothing');
    assert.equal(late.body, 'This was at 3:01 PM. Tap to see where they are now.');
    assert.ok(late.ttlSeconds <= 60, `ttl ${late.ttlSeconds}`);
    // 3 hours 1 minute: kept on the server, pushed to nobody.
    assert.deepEqual(await planVisitAlert(zoned, 'kai', at(181 * MIN), NOW), {
      send: false,
      reason: 'late',
    });
    assert.equal(LATE_AFTER_MS, 3 * 60 * MIN);
    // With no time zone saved, it says how long ago instead.
    assert.equal(lateLine(6 * MIN, NOW, null), 'This was 6 min ago.');
    assert.equal(lateLine(150 * MIN, NOW, null), 'This was about 3 hours ago.');
    assert.equal(lateLine(6 * MIN, NOW, 'Not/AZone'), 'This was 6 min ago.');
    // Across midnight in the viewer's zone.
    assert.equal(lateLine(19 * 60 * MIN, NOW, 'America/New_York'), 'This was yesterday at 11:00 PM.');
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
  const plan = await planVisitAlert(store(w), 'kai', arrived, NOW);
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
    assert.equal(p.ttlSeconds, 1800);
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
    const plan = await planVisitAlert(store(w), 'kai', arrived, NOW);
    assert.ok(plan.send);
    const names = new Map(
      [...(plan.send ? byPlaceName(plan.to).values() : [])].map((g) => [g.placeName, g.uids]),
    );
    assert.deepEqual(names.get('Home'), ['mom', 'dad']);
    assert.deepEqual(names.get("Dr. Lee's clinic"), ['sam']);
  },
);

await check(
  'a visit made during a break that has since ended stays quiet',
  async () => {
    const w = family();
    w.circles.fam.kai = { level: 'places', breakUntil: NOW - 30_000 };
    assert.deepEqual(await planVisitAlert(store(w), 'kai', arrived, NOW), {
      send: false,
      reason: 'noCircle',
    });
  },
);

await check('a phone clock running fast still counts as on time', async () => {
  assert.equal(
    (
      await planVisitAlert(
        store(family()),
        'kai',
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
      (await planVisitAlert(store(family()), 'kai', visit, NOW)).send,
      true,
    );
  },
);

await check(
  'a visit that waited over 3 hours on the phone is late, whatever its clock says',
  async () => {
    const visit = {
      ...arrived,
      atMs: NOW + 5_000_000 - 190 * 60_000,
      sentAtMs: NOW + 5_000_000,
      recordedAt: NOW,
    };
    assert.deepEqual(await planVisitAlert(store(family()), 'kai', visit, NOW), {
      send: false,
      reason: 'late',
    });
  },
);

console.log(`waybi visit alert checks passed (${passed})`);
