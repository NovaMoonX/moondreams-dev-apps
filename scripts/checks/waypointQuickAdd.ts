import assert from 'node:assert/strict';

import {
  type IdeaDraft,
  type QuickAddContext,
  type QuickAddLine,
  readIdeaDrop,
  readQuickAdd,
} from '../../src/apps/waypoint/utils/quickAddReader.ts';

// Fri Mar 5 2027 is day 0: Fri, Sat, Sun, Mon.
const trip: QuickAddContext = {
  startDate: Date.UTC(2027, 2, 5),
  dayCount: 4,
  todayIndex: null,
  defaultDayIndex: 0,
};
const longTrip: QuickAddContext = { ...trip, dayCount: 10 };
const live: QuickAddContext = { ...trip, todayIndex: 1 };

interface Case {
  text: string;
  context?: QuickAddContext;
  expect: Partial<QuickAddLine>[];
}

const cases: Case[] = [
  {
    text: 'dinner Fri 7 Pizzeria Bianco',
    expect: [
      {
        eventType: 'DINING',
        mealType: 'DINNER',
        dayIndex: 0,
        isDaySaid: true,
        startTime: '19:00',
        endTime: null,
        placeQuery: 'Pizzeria Bianco',
        title: 'Pizzeria Bianco',
        people: 'EVERYONE',
      },
    ],
  },
  {
    text: 'lunch sat',
    expect: [
      {
        eventType: 'DINING',
        mealType: 'LUNCH',
        dayIndex: 1,
        startTime: null,
        partOfDay: null,
        title: 'Lunch',
        placeQuery: null,
      },
    ],
  },
  {
    text: 'drinks fri night',
    expect: [
      {
        eventType: 'DINING',
        mealType: null,
        dayIndex: 0,
        partOfDay: 'EVENING',
        startTime: null,
      },
    ],
  },
  {
    text: 'hike sat morning',
    expect: [
      {
        eventType: 'ACTIVITY',
        dayIndex: 1,
        partOfDay: 'MORNING',
        startTime: null,
      },
    ],
  },
  {
    text: 'ATV tour Sat 8 to 12:30 Sonoran Trail Rides',
    expect: [
      {
        eventType: 'ACTIVITY',
        dayIndex: 1,
        startTime: '08:00',
        endTime: '12:30',
        placeQuery: 'ATV tour Sonoran Trail Rides',
      },
    ],
  },
  {
    text: 'exploring downtown Sat 1 to 5',
    expect: [
      {
        dayIndex: 1,
        startTime: '13:00',
        endTime: '17:00',
        title: 'Exploring downtown',
        placeQuery: null,
        isOuting: true,
      },
    ],
  },
  {
    text: 'wander Roosevelt Row sat 2 to 4',
    expect: [
      {
        isOuting: true,
        placeQuery: null,
        startTime: '14:00',
        endTime: '16:00',
      },
    ],
  },
  {
    text: 'exploring downtown sat afternoon',
    expect: [{ isOuting: false, partOfDay: 'AFTERNOON', startTime: null }],
  },
  {
    text: 'exploring downtown somewhere sat 1 to 5',
    expect: [{ isOuting: false, isPlaceholder: true }],
  },
  {
    text: 'ATV tour Sat 8 to 12:30 Sonoran Trail Rides',
    expect: [{ isOuting: false }],
  },
  { text: 'Exploratorium Sat 2 to 5', expect: [{ isOuting: false }] },
  { text: 'Explorer’s Café Sat 12 to 1', expect: [{ isOuting: false }] },
  { text: 'Strolling Bones concert Sat 7 to 9', expect: [{ isOuting: false }] },
  { text: 'Sightseeing tour Sat 10 to 2', expect: [{ isOuting: false }] },
  { text: 'exploring downtown Sat 1 to 5', expect: [{ isOuting: true }] },
  { text: 'wander the old town Sat 2 to 6', expect: [{ isOuting: true }] },
  {
    text: 'dinner Fri 6 to 8 Canlis',
    expect: [{ isOuting: false, placeQuery: 'Canlis' }],
  },
  {
    text: 'groceries thu',
    expect: [
      {
        eventType: 'ERRAND',
        people: 'JUST_ME',
        isDaySaid: false,
        dayIndex: 0,
        title: 'Groceries',
        placeQuery: null,
      },
    ],
  },
  {
    text: 'groceries sun with everyone',
    expect: [
      { eventType: 'ERRAND', people: 'EVERYONE', dayIndex: 2, isDaySaid: true },
    ],
  },
  {
    text: 'pool time sun afternoon just me',
    expect: [
      {
        eventType: 'FREE_TIME',
        people: 'JUST_ME',
        partOfDay: 'AFTERNOON',
        dayIndex: 2,
        startTime: null,
      },
    ],
  },
  {
    text: 'dinner fri 7; drinks after then lunch sun',
    expect: [
      { dayIndex: 0, startTime: '19:00', mealType: 'DINNER' },
      { dayIndex: 0, isDaySaid: false, title: 'Drinks', placeQuery: null },
      { dayIndex: 2, isDaySaid: true, mealType: 'LUNCH' },
    ],
  },
  {
    text: 'coffee 7:30am day 2',
    expect: [{ dayIndex: 1, startTime: '07:30', title: 'Coffee' }],
  },
  {
    text: 'brunch next fri',
    expect: [{ dayIndex: 0, isDaySaid: false, mealType: 'BREAKFAST' }],
  },
  {
    text: 'brunch next fri',
    context: longTrip,
    expect: [{ dayIndex: 7, isDaySaid: true }],
  },
  {
    text: 'dinner around 7ish fri',
    expect: [{ dayIndex: 0, startTime: '19:00', placeQuery: null }],
  },
  { text: 'dinner ~7 sat', expect: [{ dayIndex: 1, startTime: '19:00' }] },
  {
    text: 'tonight dinner',
    context: live,
    expect: [
      {
        dayIndex: 1,
        isDaySaid: true,
        partOfDay: 'EVENING',
        startTime: null,
        mealType: 'DINNER',
      },
    ],
  },
  {
    text: 'tonight dinner',
    expect: [{ dayIndex: 0, isDaySaid: false, partOfDay: 'EVENING' }],
  },
  {
    text: 'lunch tomorrow',
    context: live,
    expect: [{ dayIndex: 2, isDaySaid: true }],
  },
  {
    text: 'lunch today',
    context: live,
    expect: [{ dayIndex: 1, isDaySaid: true }],
  },
  {
    text: 'lunch today',
    expect: [{ dayIndex: 0, isDaySaid: false, title: 'Lunch' }],
  },
  {
    text: 'flight home mon',
    expect: [
      { isFlight: true, dayIndex: 3, placeQuery: null, title: 'Flight home' },
    ],
  },
  {
    text: 'dinner fri https://maps.app.goo.gl/abc123',
    expect: [
      {
        dayIndex: 0,
        linkUrl: 'https://maps.app.goo.gl/abc123',
        title: 'Dinner',
        placeQuery: null,
        startTime: null,
      },
    ],
  },
  {
    text: 'snack mar 6',
    expect: [
      { mealType: 'SNACK', dayIndex: 1, isDaySaid: true, startTime: null },
    ],
  },
  { text: 'lunch 3/7 noon', expect: [{ dayIndex: 2, startTime: '12:00' }] },
  { text: 'brunch day 9', expect: [{ dayIndex: 0, isDaySaid: false }] },
  {
    text: 'show 9pm sat',
    expect: [{ eventType: 'ACTIVITY', startTime: '21:00', dayIndex: 1 }],
  },
  {
    text: 'nap 12 sun',
    expect: [{ eventType: 'FREE_TIME', startTime: '12:00', dayIndex: 2 }],
  },
  {
    text: 'class sat 10 to 2pm',
    expect: [{ startTime: '10:00', endTime: '14:00' }],
  },
  {
    text: 'dinner sat 7-9',
    expect: [{ startTime: '19:00', endTime: '21:00' }],
  },
  {
    text: 'breakfast fri 8:30am',
    expect: [{ mealType: 'BREAKFAST', startTime: '08:30', dayIndex: 0 }],
  },
  {
    text: 'dinner at Barrio Café on Sat at 8pm',
    expect: [
      {
        dayIndex: 1,
        startTime: '20:00',
        placeQuery: 'Barrio Café',
        title: 'Barrio Café',
      },
    ],
  },
  {
    text: 'Pizza Hut sat 6',
    expect: [
      { placeQuery: 'Pizza Hut', title: 'Pizza Hut', startTime: '18:00' },
    ],
  },
  {
    text: 'something tbd fri ?',
    expect: [{ dayIndex: 0, isDaySaid: true, startTime: null }],
  },
  { text: 'dinner\nlunch sun', expect: [{ dayIndex: 0 }, { dayIndex: 2 }] },
  { text: '  ; then ;', expect: [] },
  { text: '', expect: [] },
  {
    text: 'dinner fri 8',
    expect: [{ mealType: 'DINNER', startTime: '20:00' }],
  },
  { text: 'drinks sat 9', expect: [{ startTime: '21:00' }] },
  {
    text: 'show at 8 sat night',
    expect: [{ dayIndex: 1, startTime: '20:00', partOfDay: null }],
  },
  {
    text: 'dinner 8-10 sun',
    expect: [{ startTime: '20:00', endTime: '22:00' }],
  },
  { text: 'ATV tour sat 8', expect: [{ startTime: '08:00' }] },
  {
    text: 'lunch sat noonish',
    expect: [{ startTime: '12:00', title: 'Lunch', placeQuery: null }],
  },
  {
    text: 'dinner at 6 on the 7th',
    expect: [
      { dayIndex: 2, isDaySaid: true, startTime: '18:00', title: 'Dinner' },
    ],
  },
  {
    text: 'sun https://www.google.com/maps/place/Pizzeria+Bianco/@33.4,-112.0,17z',
    expect: [
      {
        dayIndex: 2,
        title: 'Pizzeria Bianco',
        placeQuery: 'Pizzeria Bianco',
        eventType: 'ACTIVITY',
      },
    ],
  },
  {
    text: 'https://maps.app.goo.gl/abc123',
    expect: [{ title: 'Place from Google Maps', placeQuery: null }],
  },
  {
    text: 'coffee with the group sat 9am',
    expect: [{ title: 'Coffee with the group', startTime: '09:00' }],
  },
  {
    text: 'dinner at Canlis fri 7',
    expect: [{ title: 'Canlis', startTime: '19:00' }],
  },
  {
    text: 'sat https://example.com/tour',
    expect: [{ title: 'Link', placeQuery: null }],
  },
  {
    text: 'dinner fri',
    expect: [
      {
        title: 'Dinner',
        isPlaceholder: true,
        placeholderArea: null,
        placeQuery: null,
      },
    ],
  },
  {
    text: 'hike sat morning',
    expect: [{ title: 'Hike', isPlaceholder: true, partOfDay: 'MORNING' }],
  },
  {
    text: 'something fun sat afternoon',
    expect: [
      {
        title: 'Something fun',
        isPlaceholder: true,
        partOfDay: 'AFTERNOON',
        dayIndex: 1,
      },
    ],
  },
  {
    text: 'dinner somewhere downtown fri 7',
    expect: [
      {
        title: 'Dinner',
        isPlaceholder: true,
        placeholderArea: 'downtown',
        placeQuery: null,
        startTime: '19:00',
        mealType: 'DINNER',
      },
    ],
  },
  {
    text: 'drinks near the stay fri night',
    expect: [
      {
        title: 'Drinks',
        isPlaceholder: true,
        placeholderArea: 'the stay',
        partOfDay: 'EVENING',
      },
    ],
  },
  {
    text: 'dinner tbd fri 7',
    expect: [{ title: 'Dinner', isPlaceholder: true, startTime: '19:00' }],
  },
  {
    text: '? sat evening',
    expect: [
      {
        title: 'Something to do',
        isPlaceholder: true,
        partOfDay: 'EVENING',
        dayIndex: 1,
      },
    ],
  },
  {
    text: 'dinner at Canlis fri 7',
    expect: [{ title: 'Canlis', isPlaceholder: false, placeQuery: 'Canlis' }],
  },
  {
    text: 'pool time sat',
    expect: [{ isPlaceholder: false }],
  },
  {
    text: 'pack up sun morning',
    expect: [{ title: 'Pack up', isPlaceholder: false }],
  },
  {
    text: 'coffee with the group sat 9am',
    expect: [{ title: 'Coffee with the group', isPlaceholder: false }],
  },
];

const failures = cases.flatMap(({ text, context = trip, expect }) => {
  try {
    const lines = readQuickAdd(text, context);
    assert.equal(lines.length, expect.length, `line count for "${text}"`);
    lines.forEach((line, index) => {
      const wanted = expect[index];
      const actual = Object.fromEntries(
        Object.keys(wanted).map((key) => [
          key,
          line[key as keyof QuickAddLine],
        ]),
      );
      assert.deepEqual(actual, wanted, `"${text}" part ${index + 1}`);
      assert.ok(
        line.partOfDay === null || line.startTime === null,
        `"${text}": a part of day never becomes a clock time`,
      );
      assert.ok(
        line.dayIndex >= 0 && line.dayIndex < context.dayCount,
        `"${text}": day is a trip day`,
      );
      assert.ok(
        line.eventType !== 'OTHER' && line.eventType !== 'TRAVEL',
        `"${text}": kind`,
      );
    });
    return [];
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)];
  }
});

const drop = {
  ...trip,
  existingTitles: ['Ramen at Tsujita'],
  isSeparate: false,
};
const ideaCases: {
  text: string;
  isSeparate?: boolean;
  expect: Partial<IdeaDraft>[];
}[] = [
  {
    text: 'hole in the rock\ntacos at Taqueria el Sol sat evening',
    expect: [
      { title: 'Hole in the rock', ideaType: 'ACTIVITY', suggestedDays: [] },
      {
        title: 'Tacos at Taqueria el Sol',
        ideaType: 'RESTAURANT',
        suggestedDays: [1],
        suggestedTimeBlocks: ['EVENING'],
      },
    ],
  },
  {
    text: 'https://example.com/aquarium\nGreat on a rainy morning',
    expect: [
      {
        link: 'https://example.com/aquarium',
        notes: 'Great on a rainy morning',
        hasNote: true,
        needsTitle: true,
      },
    ],
  },
  {
    text: 'https://example.com/aquarium\nGreat on a rainy morning',
    isSeparate: true,
    expect: [
      { link: 'https://example.com/aquarium', notes: null },
      {
        title: 'Great on a rainy',
        link: null,
        suggestedTimeBlocks: ['MORNING'],
      },
    ],
  },
  {
    text: 'ramen at tsujita; museum of flight',
    expect: [{ isDuplicate: true }, { isDuplicate: false }],
  },
  {
    text: 'https://example.com/a;b=1; Bar Harbor whale watch',
    isSeparate: true,
    expect: [
      {
        link: 'https://example.com/a;b=1',
        key: 'link:https://example.com/a;b=1',
      },
      { title: 'Bar Harbor whale watch', ideaType: 'ACTIVITY' },
    ],
  },
  {
    text: 'museum\nmuseum',
    expect: [{ key: 'line:museum' }, { key: 'line:museum#1' }],
  },
  {
    text: Array.from({ length: 40 }, (_, index) => `Spot ${index}`).join('\n'),
    expect: Array.from({ length: 30 }, (_, index) => ({
      title: `Spot ${index}`,
    })),
  },
  {
    text: 'https://www.airbnb.com/rooms/12345',
    expect: [{ isStay: true }],
  },
  {
    text: 'https://www.google.com/maps/place/Frye+Art+Museum/@47.6,-122.3',
    expect: [{ title: 'Frye Art Museum', needsTitle: false }],
  },
];
const ideaFailures = ideaCases.flatMap(
  ({ text, isSeparate = false, expect }) => {
    try {
      const drafts = readIdeaDrop(text, { ...drop, isSeparate });
      assert.equal(drafts.length, expect.length, `"${text}": count`);
      expect.forEach((want, index) =>
        Object.entries(want).forEach(([key, value]) =>
          assert.deepEqual(
            drafts[index][key as keyof IdeaDraft],
            value,
            `"${text}" #${index} ${key}`,
          ),
        ),
      );
      return [];
    } catch (error) {
      return [error instanceof Error ? error.message : String(error)];
    }
  },
);

const allFailures = [...failures, ...ideaFailures];
const total = cases.length + ideaCases.length;
allFailures.forEach((message) => console.error(`FAIL ${message}\n`));
console.log(
  `${total - allFailures.length}/${total} quick add and idea drop cases passed`,
);
if (allFailures.length > 0) process.exit(1);
