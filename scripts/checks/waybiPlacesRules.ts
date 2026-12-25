import assert from 'node:assert/strict';

import {
  editLeftPlaceWrites,
  leavePlacesWrites,
  readOwnPlaces,
  removePlaceWrites,
  savePlaceWrites,
  type PlaceFields,
} from '../../native/waybi/src/places/placeModel.ts';

// Waybi's places against the database emulator: every write the phone builds is sent as the phone sends it, so a
// builder and the rules can't drift apart. Run by `npm run check:waybi-places-rules` (the emulator with this repo's
// rules); `npm run check:rtdb-rules` covers what nobody's phone should be able to do.

const HOST = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if (!HOST)
  throw new Error(
    'Run with the database emulator: npm run check:waybi-places-rules',
  );
const PROJECT = process.env.GCLOUD_PROJECT ?? 'demo-rules-matrix';
const NS = `${PROJECT}-default-rtdb`;
const NOW = Date.now();
const STAMP = { '.sv': 'timestamp' };

const b64 = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');
/** An unsigned ID token, which the database emulator accepts as a signed-in caller. */
function token(uid: string) {
  const at = Math.floor(Date.now() / 1000);
  const claims = {
    iss: `https://securetoken.google.com/${PROJECT}`,
    aud: PROJECT,
    sub: uid,
    user_id: uid,
    iat: at,
    exp: at + 3600,
    auth_time: at,
    firebase: { sign_in_provider: 'google.com' },
  };
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.`;
}

async function call(
  method: string,
  path: string,
  body: unknown,
  as: string | 'admin',
) {
  const url = `http://${HOST}/${path}.json?ns=${NS}${as === 'admin' ? '' : `&auth=${token(as)}`}`;
  const response = await fetch(url, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: as === 'admin' ? { Authorization: 'Bearer owner' } : {},
  });
  if (response.status === 200) return (await response.json()) as unknown;
  if (response.status === 401 || response.status === 403) return 'denied';
  throw new Error(`${method} ${path}: ${response.status}`);
}
const send = (as: string, writes: Record<string, unknown>) =>
  call('PATCH', 'waybi', writes, as);
const read = (path: string) => call('GET', path, undefined, 'admin');

let passed = 0;
async function check(title: string, run: () => Promise<void>) {
  try {
    await run();
  } catch (error) {
    console.error(`FAILED: ${title}`);
    throw error;
  }
  passed += 1;
}

const me = `places-me-${NOW}`;
const mom = `places-mom-${NOW}`;
const [c1, c2, c3] = ['one', 'two', 'three'].map(
  (name) => `places-circle-${name}-${NOW}`,
);
const pid = `places-gym-${NOW}`;
const gym: PlaceFields = {
  name: 'Gym',
  kind: 'gym',
  lat: 40.7,
  lng: -74,
  radiusM: 150,
  address: '5 Elm St, Springfield',
};
const member = { joinedAt: NOW, level: 'live' };
for (const cid of [c1, c2, c3]) {
  await call(
    'PUT',
    `waybi/circles/${cid}`,
    {
      meta: { name: cid, createdBy: mom, createdAt: NOW },
      members: { [me]: member, [mom]: member },
    },
    'admin',
  );
  for (const uid of [me, mom])
    await call('PUT', `waybi/userCircles/${uid}/${cid}`, true, 'admin');
}
const myCircles = async () =>
  Object.keys(((await read(`waybi/userCircles/${me}`)) ?? {}) as object);
const myPlaces = async () =>
  readOwnPlaces(await read(`waybi/userPlaces/${me}`));
const save = async (over: Partial<Parameters<typeof savePlaceWrites>[0]>) => {
  const own = (await myPlaces()).find((place) => place.pid === pid);
  return send(
    me,
    savePlaceWrites({
      uid: me,
      pid,
      fields: gym,
      circlesBefore: own?.circleIds ?? [],
      circlesAfter: [],
      myCircleIds: await myCircles(),
      circlesWithCopy: [],
      addedByName: 'Nova',
      isNew: !own,
      stamp: STAMP,
      ...over,
    }),
  );
};
const allowed = (result: unknown) => assert.notEqual(result, 'denied');

await check('a new place in one circle', async () => {
  allowed(await save({ circlesAfter: [c1] }));
  assert.equal(
    ((await read(`waybi/circlePlaces/${c1}/${pid}`)) as { createdBy: string })
      .createdBy,
    me,
  );
});

await check('renamed, resized and added to a second circle', async () => {
  allowed(
    await save({
      fields: { ...gym, name: 'Big gym', radiusM: 300 },
      circlesAfter: [c1, c2],
    }),
  );
  assert.equal(
    ((await read(`waybi/circlePlaces/${c2}/${pid}`)) as { name: string }).name,
    'Big gym',
  );
});

await check('taken out of the second circle', async () => {
  allowed(await save({ circlesAfter: [c1] }));
  assert.equal(await read(`waybi/circlePlaces/${c2}/${pid}`), null);
});

await check(
  'saved again after a circle let the person go some other way',
  async () => {
    allowed(await save({ circlesAfter: [c1, c3] }));
    await call(
      'DELETE',
      `waybi/circles/${c3}/members/${me}`,
      undefined,
      'admin',
    );
    await call('DELETE', `waybi/userCircles/${me}/${c3}`, undefined, 'admin');
    allowed(
      await save({
        fields: { ...gym, name: 'Gym again' },
        circlesAfter: [c1, c3],
      }),
    );
    assert.deepEqual((await myPlaces())[0].circleIds, [c1]);
  },
);

await check('leaving a circle and taking the place', async () => {
  allowed(await send(me, { [`placeQuiet/${me}/${c1}/${pid}`]: true }));
  allowed(
    await send(me, {
      [`circles/${c1}/members/${me}`]: null,
      [`userCircles/${me}/${c1}`]: null,
      ...leavePlacesWrites(me, c1, await myPlaces(), 'take'),
    }),
  );
  assert.equal(await read(`waybi/circlePlaces/${c1}/${pid}`), null);
  assert.equal(await read(`waybi/placeQuiet/${me}/${c1}`), null);
});

await check(
  'leaving a circle and leaving the place with it, which someone there then changes',
  async () => {
    allowed(await save({ circlesAfter: [c2] }));
    allowed(
      await send(me, {
        [`circles/${c2}/members/${me}`]: null,
        [`userCircles/${me}/${c2}`]: null,
        ...leavePlacesWrites(me, c2, await myPlaces(), 'leave'),
      }),
    );
    allowed(
      await send(
        mom,
        editLeftPlaceWrites(mom, c2, pid, { ...gym, radiusM: 500 }, STAMP),
      ),
    );
    assert.equal(
      ((await read(`waybi/circlePlaces/${c2}/${pid}`)) as { radiusM: number })
        .radiusM,
      500,
    );
  },
);

await check(
  'coming back to that circle and adding the place to it again',
  async () => {
    await call('PUT', `waybi/circles/${c2}/members/${me}`, member, 'admin');
    await call('PUT', `waybi/userCircles/${me}/${c2}`, true, 'admin');
    allowed(
      await save({
        fields: { ...gym, name: 'Gym, back' },
        circlesAfter: [c2],
        circlesWithCopy: [c2],
      }),
    );
    const copy = (await read(`waybi/circlePlaces/${c2}/${pid}`)) as {
      name: string;
      addedByName: string;
    };
    assert.deepEqual([copy.name, copy.addedByName], ['Gym, back', 'Nova']);
  },
);

await check(
  "a copy made in a circle without the person's own copy listing it is refused",
  async () => {
    const stray = savePlaceWrites({
      uid: me,
      pid: `${pid}x`,
      fields: gym,
      circlesBefore: [],
      circlesAfter: [c2],
      myCircleIds: [c2],
      circlesWithCopy: [],
      addedByName: 'Nova',
      isNew: true,
      stamp: STAMP,
    });
    assert.equal(
      await send(me, {
        [`circlePlaces/${c2}/${pid}x`]: stray[`circlePlaces/${c2}/${pid}x`],
      }),
      'denied',
    );
  },
);

await check('removed from everywhere', async () => {
  const own = (await myPlaces()).find((place) => place.pid === pid);
  allowed(
    await send(
      me,
      removePlaceWrites(me, pid, own?.circleIds ?? [], await myCircles()),
    ),
  );
  assert.equal(await read(`waybi/userPlaces/${me}/${pid}`), null);
  assert.equal(await read(`waybi/circlePlaces/${c2}/${pid}`), null);
});

console.log(`waybi places against the rules: ${passed} checks passed`);
