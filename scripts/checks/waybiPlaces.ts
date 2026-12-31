import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

import {
  DRAW_RANK,
  drawOrder,
  labelBelow,
} from '../../native/waybi/src/map/drawOrder';
import {
  addressOf,
  canChangePlace,
  circlesWithOwnCopy,
  clampRadius,
  cleanAddress,
  PLACE_SIZE_STOPS,
  distanceM,
  kindForCategory,
  addedPlaceKeyOf,
  mapPlacesFor,
  placeHolding,
  kindForName,
  kindWhileNaming,
  KIND_NAMES,
  leavePlacesWrites,
  MIN_PLACE_RADIUS_M,
  OLDEST_MIN_PLACE_RADIUS_M,
  listNames,
  mergePlaces,
  ownPlacesIn,
  pinAddress,
  spotLine,
  placesAt,
  readCirclePlaces,
  readOwnPlaces,
  removePlaceWrites,
  savePlaceWrites,
  settleRadius,
  type OwnPlace,
} from '../../native/waybi/src/places/placeModel.ts';
import { formatDistance } from '../../native/waybi/src/lib/units.ts';

// Waybi's places: sizes, "already a place here", each place shown once, and the writes saving, removing and leaving
// send. `npm run check:rtdb-rules` proves the rules take the same shapes.

let passed = 0;
function check(title: string, run: () => void) {
  try {
    run();
  } catch (error) {
    console.error(`FAILED: ${title}`);
    throw error;
  }
  passed += 1;
}

const STAMP = { '.sv': 'timestamp' };
const school = {
  name: 'School',
  kind: 'school' as const,
  lat: 40.7,
  lng: -74.0,
  radiusM: 150,
  address: '12 Oak St, Springfield',
};

check('a size stays in range and lands on a nearby stop', () => {
  assert.equal(settleRadius(40, 'metric'), 150);
  assert.equal(settleRadius(9000, 'metric'), 500);
  assert.equal(settleRadius(158, 'metric'), 150);
  assert.equal(settleRadius(220.4, 'metric'), 220);
  assert.equal(settleRadius(291, 'metric'), 300);
  // In miles the stops are 500 ft, 0.2 mi and 0.3 mi; 500 ft is the smallest (owner, Dec 29).
  assert.equal(settleRadius(158, 'imperial'), 152);
  assert.equal(settleRadius(313, 'imperial'), 322);
  assert.equal(settleRadius(40, 'imperial'), 152);
  // Saving keeps a size as it is, only in range, so a mile stop isn't moved onto a meter one.
  assert.equal(clampRadius(152), 152);
  assert.equal(clampRadius(640.2), 500);
});

check('distances along the ground are right to a meter or two', () => {
  const metersPerDegreeLat = distanceM({ lat: 0, lng: 0 }, { lat: 1, lng: 0 });
  assert.ok(Math.abs(metersPerDegreeLat - 111_195) < 5);
});

check(
  'a spot inside two places offers the nearer centre first, and one outside offers none',
  () => {
    const near = { ...school, name: 'Gym', lat: 40.7005 };
    const found = placesAt({ lat: 40.7004, lng: -74.0 }, [school, near]);
    assert.deepEqual(
      found.map((place) => place.name),
      ['Gym', 'School'],
    );
    assert.deepEqual(placesAt({ lat: 40.71, lng: -74.0 }, [school]), []);
  },
);

check('rows the database would refuse are left out when read', () => {
  const own = readOwnPlaces({
    a: { ...school, createdAt: 2, circles: { c1: true } },
    b: { name: 'x' },
    c: 5,
  });
  assert.deepEqual(
    own.map((place) => [place.pid, place.circleIds]),
    [['a', ['c1']]],
  );
  const shared = readCirclePlaces('c1', {
    a: { ...school, createdBy: 'mom', addedByName: 'Mom' },
    b: school,
  });
  assert.deepEqual(
    shared.map((place) => place.pid),
    ['a'],
  );
});

check(
  "a place in two circles shows once, with both; the person's own place shows as theirs",
  () => {
    const own: OwnPlace[] = [
      {
        ...school,
        name: 'Gym',
        pid: 'mine',
        createdAt: 1,
        updatedAt: 1,
        circleIds: ['c1'],
      },
    ];
    const c1 = readCirclePlaces('c1', {
      mine: { ...school, name: 'Gym', createdBy: 'me', addedByName: 'Nova' },
      p1: { ...school, createdBy: 'mom', addedByName: 'Mom' },
    });
    const c2 = readCirclePlaces('c2', {
      p1: { ...school, createdBy: 'mom', addedByName: 'Mom' },
    });
    const merged = mergePlaces('me', own, [c1, c2], () => ['me', 'mom']);
    assert.deepEqual(
      merged.map((place) => [place.pid, place.isMine, place.circleIds]),
      [
        ['mine', true, ['c1']],
        ['p1', false, ['c1', 'c2']],
      ],
    );
    assert.equal(merged[1].addedByName, 'Mom');
  },
);

check(
  'a copy someone else wrote under the same id stays a place of its own',
  () => {
    const c1 = readCirclePlaces('c1', {
      p1: { ...school, createdBy: 'mom', addedByName: 'Mom' },
    });
    const c2 = readCirclePlaces('c2', {
      p1: { ...school, lat: 41, createdBy: 'ash', addedByName: 'Mom' },
    });
    const merged = mergePlaces('me', [], [c1, c2], () => ['me', 'mom', 'ash']);
    assert.deepEqual(
      merged.map((place) => [place.createdBy, place.circleIds]),
      [
        ['mom', ['c1']],
        ['ash', ['c2']],
      ],
    );
  },
);

check(
  "a place the person left with a circle earlier shows as that circle's",
  () => {
    const own: OwnPlace[] = [
      { ...school, pid: 'p1', createdAt: 1, updatedAt: 1, circleIds: [] },
    ];
    const c1 = readCirclePlaces('c1', {
      p1: { ...school, createdBy: 'me', addedByName: 'Nova' },
    });
    const merged = mergePlaces('me', own, [c1]);
    assert.deepEqual(
      merged.map((place) => [place.isMine, place.circleIds]),
      [
        [true, []],
        [false, ['c1']],
      ],
    );
    assert.equal(new Set(merged.map((place) => place.key)).size, 2);
  },
);

const save = (over: Partial<Parameters<typeof savePlaceWrites>[0]>) =>
  savePlaceWrites({
    uid: 'me',
    pid: 'p1',
    fields: school,
    circlesBefore: [],
    circlesAfter: [],
    myCircleIds: ['c1', 'c2', 'c3'],
    circlesWithCopy: [],
    addedByName: 'Nova',
    isNew: false,
    stamp: STAMP,
    ...over,
  });

check('a new place only the person sees writes their copy alone', () => {
  const writes = save({ isNew: true });
  assert.deepEqual(Object.keys(writes), ['userPlaces/me/p1']);
  assert.equal('circles' in (writes['userPlaces/me/p1'] as object), false);
});

check(
  'adding a place to a circle writes both copies, and editing keeps who added it and when',
  () => {
    const added = save({ isNew: true, circlesAfter: ['c1'] });
    assert.equal(
      (added['circlePlaces/c1/p1'] as { createdBy: string }).createdBy,
      'me',
    );
    const edited = save({
      fields: { ...school, name: 'Big school', radiusM: 302 },
      circlesBefore: ['c1', 'c2'],
      circlesAfter: ['c1', 'c3'],
    });
    assert.equal(edited['circlePlaces/c1/p1/name'], 'Big school');
    assert.equal(edited['circlePlaces/c1/p1/radiusM'], 302);
    assert.equal('circlePlaces/c1/p1/createdAt' in edited, false);
    assert.equal('circlePlaces/c1/p1/addedByName' in edited, false);
    assert.equal(
      (edited['circlePlaces/c3/p1'] as { addedByName: string }).addedByName,
      'Nova',
    );
    assert.equal(edited['circlePlaces/c2/p1'], null);
    assert.equal(edited['userPlaces/me/p1/circles/c2'], null);
    assert.equal(edited['userPlaces/me/p1/circles/c3'], true);
  },
);

check(
  'a circle the person is no longer in only loses its line on their copy',
  () => {
    const writes = save({
      circlesBefore: ['c1', 'gone'],
      circlesAfter: ['c1', 'gone'],
    });
    assert.equal(writes['userPlaces/me/p1/circles/gone'], null);
    assert.equal(
      Object.keys(writes).some((path) => path.startsWith('circlePlaces/gone')),
      false,
    );
  },
);

check(
  'coming back to a circle that kept the place changes its copy instead of making a new one',
  () => {
    const writes = save({ circlesAfter: ['c1'], circlesWithCopy: ['c1'] });
    assert.equal('circlePlaces/c1/p1' in writes, false);
    assert.equal(writes['circlePlaces/c1/p1/name'], 'School');
    assert.equal(writes['userPlaces/me/p1/circles/c1'], true);
  },
);

check(
  'removing a place takes it out of every circle the person is still in',
  () => {
    assert.deepEqual(
      removePlaceWrites('me', 'p1', ['c1', 'c2', 'gone'], ['c1', 'c2']),
      {
        'userPlaces/me/p1': null,
        'circlePlaces/c1/p1': null,
        'circlePlaces/c2/p1': null,
      },
    );
  },
);

check(
  "leaving keeps or takes the person's places, and clears their switches either way",
  () => {
    const own: OwnPlace[] = [
      {
        ...school,
        pid: 'a',
        createdAt: 1,
        updatedAt: 1,
        circleIds: ['c1', 'c2'],
      },
      { ...school, pid: 'b', createdAt: 1, updatedAt: 1, circleIds: ['c2'] },
    ];
    assert.deepEqual(leavePlacesWrites('me', 'c1', own, 'leave'), {
      'userPlaces/me/a/circles/c1': null,
      'placeQuiet/me/c1': null,
    });
    assert.deepEqual(leavePlacesWrites('me', 'c1', own, 'take'), {
      'userPlaces/me/a/circles/c1': null,
      'circlePlaces/c1/a': null,
      'placeQuiet/me/c1': null,
    });
  },
);

check(
  'a member changes a place only once its maker has left it with the circle',
  () => {
    const place = {
      ...school,
      key: 'mom/p',
      pid: 'p',
      createdBy: 'mom',
      addedByName: 'Mom',
      isMine: false,
      isLeft: false,
      circleIds: ['c1'],
      createdAt: 0,
    };
    assert.equal(canChangePlace('me', place, ['me', 'mom']), false);
    assert.equal(canChangePlace('me', place, ['me']), true);
    assert.equal(canChangePlace('mom', place, ['me', 'mom']), true);
  },
);

check(
  'a place its maker left with one circle stands apart from the same place in a circle they are still in',
  () => {
    const c1 = readCirclePlaces('c1', {
      p1: { ...school, radiusM: 300, createdBy: 'mom', addedByName: 'Mom' },
    });
    const c2 = readCirclePlaces('c2', {
      p1: { ...school, createdBy: 'mom', addedByName: 'Mom' },
    });
    const merged = mergePlaces('me', [], [c1, c2], (cid) =>
      cid === 'c1' ? ['me'] : ['me', 'mom'],
    );
    assert.deepEqual(
      merged.map((place) => [place.isLeft, place.circleIds, place.radiusM]),
      [
        [true, ['c1'], 300],
        [false, ['c2'], 150],
      ],
    );
  },
);

check(
  'leaving asks only about the places in that circle, named in one line',
  () => {
    const own: OwnPlace[] = [
      { ...school, pid: 'a', createdAt: 1, updatedAt: 1, circleIds: ['c1'] },
      { ...school, pid: 'b', createdAt: 1, updatedAt: 1, circleIds: ['c2'] },
    ];
    assert.deepEqual(
      ownPlacesIn(own, 'c1').map((place) => place.pid),
      ['a'],
    );
    assert.deepEqual(ownPlacesIn(own, 'c3'), []);
    assert.equal(listNames(['Home']), 'Home');
    assert.equal(listNames(['Home', 'Work']), 'Home and Work');
    assert.equal(listNames(['Home', 'Work', 'Gym']), 'Home, Work and Gym');
    assert.equal(
      listNames(['Home', 'Work', 'Gym', 'School', 'Park']),
      'Home, Work and 3 more',
    );
  },
);

check(
  'Undo after taking a place out of a circle writes the circle a whole copy again',
  () => {
    // The last read still holds c1's copy, which the take-out just removed.
    const byCircle = {
      c1: [{ pid: 'p1', createdBy: 'me' }],
      c2: [{ pid: 'p1', createdBy: 'me' }],
    } as unknown as Parameters<typeof circlesWithOwnCopy>[0];
    const withCopy = circlesWithOwnCopy(
      byCircle,
      ['c1', 'c2'],
      'p1',
      'me',
      'c1',
    );
    assert.deepEqual(withCopy, ['c2']);
    const undo = save({
      circlesBefore: ['c2'],
      circlesAfter: ['c1', 'c2'],
      myCircleIds: ['c1', 'c2'],
      circlesWithCopy: withCopy,
    });
    const copy = undo['circlePlaces/c1/p1'] as Record<string, unknown>;
    assert.equal(copy.createdBy, 'me');
    assert.equal(copy.addedByName, 'Nova');
    assert.equal(copy.createdAt, STAMP);
    assert.equal(undo['userPlaces/me/p1/circles/c1'], true);
    // Without goneFrom the stale read would only patch fields the rules refuse on a missing copy.
    assert.deepEqual(circlesWithOwnCopy(byCircle, ['c1', 'c2'], 'p1', 'me'), [
      'c1',
      'c2',
    ]);
  },
);

check(
  'the address goes with the place to every copy, and a place without one keeps none',
  () => {
    const added = save({ isNew: true, circlesAfter: ['c1'] });
    assert.equal(
      (added['userPlaces/me/p1'] as { address: string }).address,
      '12 Oak St, Springfield',
    );
    assert.equal(
      (added['circlePlaces/c1/p1'] as { address: string }).address,
      '12 Oak St, Springfield',
    );
    const pinned = save({
      isNew: true,
      fields: { ...school, address: '  ' },
      circlesAfter: ['c1'],
    });
    assert.equal('address' in (pinned['circlePlaces/c1/p1'] as object), false);
    const cleared = save({
      fields: { ...school, address: '' },
      circlesBefore: ['c1'],
      circlesAfter: ['c1'],
    });
    assert.equal(cleared['circlePlaces/c1/p1/address'], null);
    assert.equal(cleared['userPlaces/me/p1/address'], null);
    assert.equal(cleanAddress('x'.repeat(250))?.length, 200);
    assert.equal(addressOf({ name: '12 Oak St', detail: '' }), '12 Oak St');
  },
);

check(
  'a dropped pin reads as the street it is near, or the next largest thing with a name, out to the town',
  () => {
    assert.equal(
      pinAddress({ street: 'Maple Avenue', town: 'Round Rock' }),
      'Near Maple Avenue, Round Rock',
    );
    // A rural spot with no street: the neighborhood, else the county.
    assert.equal(
      pinAddress({ neighborhood: 'Pleasant Valley', town: 'Hutto' }),
      'Near Pleasant Valley, Hutto',
    );
    assert.equal(
      pinAddress({ area: 'Williamson County' }),
      'Near Williamson County',
    );
    // A lake or a trail: its own name.
    assert.equal(
      pinAddress({ area: 'Lady Bird Lake', town: 'Austin' }),
      'Near Lady Bird Lake, Austin',
    );
    assert.equal(pinAddress({ town: 'Austin' }), 'Near Austin');
    assert.equal(
      pinAddress({ street: 'Austin', town: 'Austin' }),
      'Near Austin',
    );
    assert.equal(pinAddress({ street: '  ' }), '');
    assert.equal(pinAddress(undefined), '');
  },
);

check(
  'a place with no address shows its map numbers, short enough to paste into a map app',
  () => {
    assert.equal(spotLine({ lat: 36.5, lng: -40.25 }), '36.5000, -40.2500');
    assert.equal(
      spotLine({ lat: 30.26721, lng: -97.74306 }),
      '30.2672, -97.7431',
    );
    assert.equal(
      spotLine({ lat: -33.86882, lng: 151.20929 }),
      '-33.8688, 151.2093',
    );
    // Never saved: a pin where nothing has a name keeps no address, so a later lookup can still name it.
    assert.equal(pinAddress({}), '');
    assert.equal(cleanAddress(''), null);
  },
);

check(
  'a place saved smaller by an older version reads as 500 ft, and the rules still take it',
  () => {
    assert.equal(MIN_PLACE_RADIUS_M, 150);
    const [own] = readOwnPlaces({
      a: { ...school, radiusM: 60, createdAt: 1 },
    });
    assert.equal(own.radiusM, MIN_PLACE_RADIUS_M);
    const [shared] = readCirclePlaces('c1', {
      a: { ...school, radiusM: 61, createdBy: 'mom', addedByName: 'Mom' },
    });
    assert.equal(shared.radiusM, MIN_PLACE_RADIUS_M);
    // Older phones can still save down to 60 m until they are blocked, so the database rule stays there for now.
    const rules = readFileSync('database.rules.json', 'utf8');
    assert.equal(OLDEST_MIN_PLACE_RADIUS_M, 60);
    assert.ok(
      rules.includes(
        `newData.val() >= ${OLDEST_MIN_PLACE_RADIUS_M} && newData.val() <= 500`,
      ),
    );
  },
);

check('the size stops read as round numbers in miles', () => {
  const stops = PLACE_SIZE_STOPS.imperial.map((stop) =>
    formatDistance(stop.meters, 'imperial'),
  );
  assert.deepEqual(stops, ['500 ft', '0.2 mi', '0.3 mi']);
  assert.deepEqual(
    PLACE_SIZE_STOPS.metric.map((stop) => stop.meters),
    [150, 300, 500],
  );
});

check(
  'a found place gets its picture from its kind, and a quick name wins',
  () => {
    assert.equal(kindForCategory('commercial.supermarket'), 'store');
    assert.equal(kindForCategory('catering.cafe.coffee_shop'), 'cafe');
    assert.equal(kindForCategory('catering.restaurant.pizza'), 'food');
    assert.equal(kindForCategory('leisure.park.garden'), 'park');
    assert.equal(kindForCategory('sport.fitness.fitness_centre'), 'gym');
    assert.equal(kindForCategory('healthcare.dentist'), 'health');
    assert.equal(kindForCategory('religion.place_of_worship'), 'worship');
    // A start that only shares letters isn't a match, and an unknown or missing kind is no picture.
    assert.equal(kindForCategory('commercialx.shop'), null);
    assert.equal(kindForCategory('building.commercial'), null);
    assert.equal(kindForCategory(undefined), null);
    assert.equal(kindForName('Target', 'commercial.department_store'), 'store');
    assert.equal(kindForName('Gym', 'commercial.supermarket'), 'gym');
    assert.equal(kindForName('Grandma', undefined), 'pin');
    // With no kind from the search, a word in the name decides; a library keeps the pin.
    assert.equal(kindForName('Lincoln Elementary'), 'school');
    assert.equal(kindForName("Joe's Pizza"), 'food');
    assert.equal(kindForName('Home Depot'), 'store');
    assert.equal(kindForName('High Street Market'), 'store');
    assert.equal(kindForName('Public Library', 'education.library'), 'library');
    assert.equal(kindForName('Marriott', 'accommodation.hotel'), 'hotel');
    assert.equal(kindForName('Shell', 'service.vehicle.fuel'), 'fuel');
    assert.equal(kindForName('Gate A', 'airport.airfield'), 'airport');
    assert.equal(kindForName('412 Oak Street', 'building.residential'), 'home');
    assert.equal(kindForName("Jordan's"), 'pin');
    assert.equal(kindForName('412 Oak Street'), 'pin');
  },
);

check(
  'a picked icon stays when the name changes, and an automatic one follows the name',
  () => {
    // A new place: the icon follows the name until the person picks one, then stays.
    assert.equal(
      kindWhileNaming({ picked: null, name: 'Corner Market' }),
      'store',
    );
    assert.equal(
      kindWhileNaming({ picked: 'cafe', name: 'Corner Market' }),
      'cafe',
    );
    assert.equal(kindWhileNaming({ picked: 'cafe', name: 'Grandma' }), 'cafe');
    // A saved place whose icon came from its name follows a new name.
    const auto = { savedKind: 'store' as const, savedName: 'Corner Market' };
    assert.equal(
      kindWhileNaming({ picked: null, ...auto, name: 'Corner Market' }),
      'store',
    );
    assert.equal(
      kindWhileNaming({ picked: null, ...auto, name: 'Lincoln Elementary' }),
      'school',
    );
    // A saved place whose icon was picked keeps it through a rename.
    const chosen = { savedKind: 'park' as const, savedName: 'Grandma' };
    assert.equal(
      kindWhileNaming({ picked: null, ...chosen, name: "Grandma's house" }),
      'park',
    );
    assert.equal(
      kindWhileNaming({ picked: null, ...chosen, name: 'Gym' }),
      'park',
    );
    // The search's kind counts as automatic too.
    assert.equal(
      kindWhileNaming({
        picked: null,
        savedKind: 'store',
        savedName: 'Target',
        name: 'Target South',
        category: 'commercial',
      }),
      'store',
    );
    // Every picture has a name for its row.
    assert.ok(
      Object.values(KIND_NAMES).every(
        (label) => label.length > 0 && label.length <= 8,
      ),
    );
  },
);

check('someone inside two places shows with the smaller one', () => {
  const big = {
    name: 'Park',
    kind: 'park' as const,
    lat: 40,
    lng: -74,
    radiusM: 400,
    address: '',
  };
  const small = {
    name: 'Cafe',
    kind: 'cafe' as const,
    lat: 40.0005,
    lng: -74,
    radiusM: 100,
    address: '',
  };
  assert.equal(
    placeHolding({ lat: 40.0005, lng: -74 }, [big, small])?.name,
    'Cafe',
  );
  assert.equal(
    placeHolding({ lat: 40.003, lng: -74 }, [big, small])?.name,
    'Park',
  );
  assert.equal(placeHolding({ lat: 40.02, lng: -74 }, [big, small]), null);
});

check(
  'the map draws what is tapped over people, people over places, places over their circles',
  () => {
    const items = [
      { id: 'kai', at: DRAW_RANK.person },
      { id: 'tap', at: DRAW_RANK.tapped },
      { id: 'gym', at: DRAW_RANK.emptyPlace },
      { id: 'ring', at: DRAW_RANK.placeCircle },
      { id: 'sam', at: DRAW_RANK.person },
    ];
    assert.deepEqual(
      drawOrder(items, (item) => item.at).map((item) => item.id),
      ['ring', 'gym', 'kai', 'sam', 'tap'],
    );
  },
);

check(
  "the tapped pin's label goes under it only when it would cover someone above",
  () => {
    const me = { lat: 40, lng: -74 };
    // At zoom 16 a point is about 0.9 m here: someone 50 m north sits under the label; 50 m south doesn't.
    assert.equal(labelBelow(me, [{ lat: 40.00045, lng: -74 }], 16), true);
    assert.equal(labelBelow(me, [{ lat: 39.99955, lng: -74 }], 16), false);
    assert.equal(
      labelBelow(
        me,
        [
          { lat: 40.00045, lng: -74 },
          { lat: 39.99955, lng: -74 },
        ],
        16,
      ),
      false,
    );
    assert.equal(labelBelow(me, [{ lat: 40.00045, lng: -73.996 }], 16), false);
  },
);

check(
  "the main map draws the picked circle's places, or with none, your own",
  () => {
    const base = {
      name: 'A',
      kind: 'pin' as const,
      lat: 40,
      lng: -74,
      radiusM: 100,
      address: '',
      pid: 'a',
      createdBy: 'me',
      addedByName: null,
      isLeft: false,
      createdAt: 0,
    };
    const mine = { ...base, key: 'mine', isMine: true, circleIds: [] };
    const fam = { ...base, key: 'fam', isMine: false, circleIds: ['fam'] };
    assert.deepEqual(
      mapPlacesFor([mine, fam], null).map((p) => p.key),
      ['mine'],
    );
    assert.deepEqual(
      mapPlacesFor([mine, fam], 'fam').map((p) => p.key),
      ['fam'],
    );
  },
);

check(
  "a pile at a place keeps the place's icon under it, as one pin does (pick D)",
  () => {
    // Two people at Home: the place's own icon hides while people are there, and the pile once drew none of its own,
    // so Home vanished under the pile (places-map.yaml, 03-pile-at-home). Android draws pins as pictures Maestro
    // can't read, so this reads the map screen itself.
    const map = readFileSync('native/waybi/src/app/(tabs)/map.tsx', 'utf8');
    const pile = map.slice(
      map.indexOf("testID='pin-pile'") - 400,
      map.indexOf("testID='pin-pile'"),
    );
    assert.ok(
      pile.includes('<PinWithPlace place={pilePlace}>'),
      'the pile pin is not wrapped in PinWithPlace',
    );
  },
);

check(
  "the map names a place only with its own circle on show, even for a viewer who is in both (Nova, Dec 29)",
  () => {
    const gym = {
      pid: 'gym',
      name: 'Gym',
      kind: 'gym' as const,
      lat: 40.7,
      lng: -74,
      radiusM: 150,
      address: '',
      createdAt: 1,
      updatedAt: 1,
      key: 'sam/gym',
      createdBy: 'sam',
      addedByName: 'Sam',
      circleIds: ['friends'],
      isMine: false,
      isLeft: false,
    };
    const here = { lat: 40.7, lng: -74 };
    assert.equal(placeHolding(here, mapPlacesFor([gym], 'family')), null);
    assert.equal(placeHolding(here, mapPlacesFor([gym], 'friends'))?.name, 'Gym');
    // The line under a name reads the places of the circle on show alone.
    const map = readFileSync('native/waybi/src/app/(tabs)/map.tsx', 'utf8');
    assert.ok(map.includes('const circlePlaces = useCirclePlaces(circle?.cid ?? null, inFront);'));
    assert.ok(map.includes('mapPlacesFor(places, circle?.cid ?? null)'));
  },
);

check("a tap on the notification opens that place's own page, and nothing else", () => {
  assert.equal(addedPlaceKeyOf('/places/added/sam/place-gym-1'), 'sam/place-gym-1');
  for (const path of ['/places/added/sam', '/places/added/../account', '/places/added/sam/place-gym-1/x', '/person/sam', undefined])
    assert.equal(addedPlaceKeyOf(path), null);
  const news = readFileSync('native/waybi/src/reports/useReportNews.ts', 'utf8');
  assert.ok(news.includes("router.push({ pathname: '/places/[key]', params: { key } })"));
  // Its page has their own switch, and marks the place as seen so the map's card doesn't tell them again.
  const page = readFileSync('native/waybi/src/app/places/[key].tsx', 'utf8');
  assert.ok(page.includes("testID='heard-here'") && page.includes('rememberNewPlaceShown(seenKey)'));
});

console.log(`waybi places: ${passed} checks passed`);
