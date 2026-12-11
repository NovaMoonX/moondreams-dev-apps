import assert from 'node:assert/strict';

import type { TripIdea, TripSpace } from '../../src/apps/waypoint/types.ts';
import {
  getStayPicks,
  isStayIdeaPicked,
  toLiveStayNights,
} from '../../src/apps/waypoint/utils/stayPick.ts';

const DAY_MS = 86_400_000;
const trip = { startDate: 0, endDate: 5 * DAY_MS } as TripSpace;

const idea = (
  id: string,
  nights: [number | null, number | null],
  stayId: string | null = null,
): TripIdea =>
  ({
    id,
    ideaType: 'STAY',
    convertedToEntityId: stayId,
    stay: {
      firstNightIndex: nights[0],
      lastNightIndex: nights[1],
      candidate: { pickedAt: stayId === null ? null : 1 },
    },
  }) as TripIdea;

const picks = (
  ideas: TripIdea[],
  live: string[],
  days: Record<string, [number, number]> = {},
) => {
  const result = getStayPicks(
    trip,
    ideas,
    toLiveStayNights(
      live.map((id) => ({
        id,
        checkInDayIndex: days[id]?.[0] ?? null,
        checkOutDayIndex: days[id]?.[1] ?? null,
      })),
    ),
  );
  return {
    picked: [...result.pickedIds].sort(),
    notChosen: [...result.notChosenIds].sort(),
  };
};

assert.deepEqual(
  picks([idea('all', [null, null], 's1'), idea('other', [1, 2])], ['s1']),
  { picked: ['all'], notChosen: ['other'] },
  'a pick for all nights closes every other idea',
);
assert.deepEqual(
  picks(
    [
      idea('some', [0, 1], 's1'),
      idea('overlap', [1, 3]),
      idea('later', [2, 4]),
    ],
    ['s1'],
  ),
  { picked: ['some'], notChosen: ['overlap'] },
  'a shared night closes an idea and no overlap leaves it open',
);
assert.deepEqual(
  picks([idea('gone', [0, 4], 's1'), idea('other', [1, 2])], []),
  { picked: [], notChosen: [] },
  'a pick whose stay is gone reads unpicked',
);
assert.deepEqual(
  picks(
    [
      idea('a', [0, 1], 's1'),
      idea('b', [3, 4], 's2'),
      idea('c', [2, 2]),
      idea('d', [4, 4]),
    ],
    ['s1', 's2'],
  ),
  { picked: ['a', 'b'], notChosen: ['d'] },
  'two picks for different nights close only what overlaps one',
);
assert.deepEqual(
  picks(
    [idea('booked', [0, 1], 's1'), idea('mon', [2, 2]), idea('sun', [1, 1])],
    ['s1'],
    { s1: [0, 3] },
  ),
  { picked: ['booked'], notChosen: ['mon', 'sun'] },
  'a stay booked for more nights than its idea closes what its own days cover',
);
assert.deepEqual(
  picks(
    [idea('booked', [0, 2], 's1'), idea('later', [2, 2])],
    ['s1'],
    { s1: [0, 1] },
  ),
  { picked: ['booked'], notChosen: [] },
  'a stay shortened after booking reopens the nights it gave up',
);
assert.equal(isStayIdeaPicked(idea('x', [0, 1], 's1'), new Set(['s1'])), true);
assert.equal(isStayIdeaPicked(idea('x', [0, 1]), new Set(['s1'])), false);

console.log('waypointStayPick: all cases pass');
