import assert from 'node:assert/strict';

import {
  LATE_AFTER_MS,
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
        to: ['mom', 'dad'],
        placeName: 'Home',
      },
    );
    assert.deepEqual(await planVisitAlert(store(family()), 'kai', left, NOW), {
      send: true,
      to: ['dad'],
      placeName: 'Home',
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
    ended.circles.fam.kai = { level: 'places', breakUntil: NOW - 1 };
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
  'a visit more than 30 minutes late is kept but not pushed',
  async () => {
    const late = { ...arrived, atMs: NOW - LATE_AFTER_MS - 1 };
    assert.deepEqual(await planVisitAlert(store(family()), 'kai', late, NOW), {
      send: false,
      reason: 'late',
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
      { ...arrived, cids: { fam: true } },
      NOW,
    );
    assert.ok(plan.send && plan.to.includes('sam'));
  },
);

await check('someone in two circles with the person hears once', async () => {
  const w = family();
  w.circles.home2 = { kai: { level: 'places' }, mom: { level: 'live' } };
  w.places.home2 = { [HOME]: { name: 'Home' } };
  const plan = await planVisitAlert(store(w), 'kai', arrived, NOW);
  assert.ok(plan.send);
  assert.deepEqual(plan.send && plan.to.filter((v) => v === 'mom'), ['mom']);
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

console.log(`waybi visit alert checks passed (${passed})`);
