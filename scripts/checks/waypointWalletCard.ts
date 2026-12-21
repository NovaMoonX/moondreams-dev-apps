import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Firestore } from 'firebase-admin/firestore';
import type ForgeModule from 'node-forge';

import {
  buildApplePass,
  buildPassFiles,
  buildPassJson,
  readApplePassSigning,
} from '../../functions/src/wallet/applePass.ts';
import {
  claimPassDownload,
  DOWNLOAD_LINK_MS,
  hashDownloadToken,
} from '../../functions/src/wallet/passDownload.ts';
import {
  getDownloadUrl,
  getFunctionUrl,
} from '../../functions/src/wallet/functionUrl.ts';
import {
  isPassAuthValid,
  passAuthToken,
  readPassAuth,
} from '../../functions/src/wallet/passAuth.ts';
import {
  createPassPusher,
  isInvalidPushToken,
} from '../../functions/src/wallet/apns.ts';
import {
  patchUnlessEdited,
  refreshCard,
  settleGooglePatch,
  SETTLE_MS,
  type RefreshDeps,
} from '../../functions/src/apps/waypoint/wallet/refreshWaypointWalletCards.ts';
import {
  createGoogleWalletClient,
  buildSaveJwtClaims,
  GoogleWalletError,
  toGenericClass,
  toGenericObject,
} from '../../functions/src/wallet/googleWallet.ts';
import type { GenericObject } from '../../functions/src/wallet/googleWallet.ts';
import { readGoogleWalletConfig } from '../../functions/src/wallet/googleWalletConfig.ts';
import {
  addedCardState,
  hashCard,
  readStoredCard,
  type CardForRecord,
  type StoredCard,
} from '../../functions/src/apps/waypoint/wallet/walletCardRecord.ts';
import {
  buildTripCard,
  buildVoidedCard,
  decideCardMessage,
  describeCardChange,
  type BuiltTripCard,
  type TripCardInput,
  type WatchedEvent,
} from '../../functions/src/apps/waypoint/wallet/buildTripCard.ts';
import {
  readCardEvent,
  readCardRental,
  readCardStay,
  readCardTravel,
  readFirstName,
} from '../../functions/src/apps/waypoint/wallet/readTripCardInput.ts';
import { zonedDateTimeToEpoch } from '../../functions/src/notifications/zonedTime.ts';

const forge = createRequire(import.meta.url)(
  '../../functions/node_modules/node-forge',
) as typeof ForgeModule;

const ZONE = 'America/Phoenix';
const DAY = 86_400_000;
const START = Date.UTC(2027, 2, 11);
const at = (day: number, time: string) =>
  zonedDateTimeToEpoch(
    new Date(START + day * DAY).toISOString().slice(0, 10),
    time,
    ZONE,
  );

// What the Waypoint seed holds that must never reach a card: its confirmation codes, emails and invite codes, read from the seed's own text.
const seedText = readFileSync(
  new URL('../seeds/waypoint.ts', import.meta.url),
  'utf8',
);
const seedCodes = [
  ...seedText.matchAll(/confirmationCode: '([^']+)'/g),
  ...seedText.matchAll(/const \w*INVITE_CODE = '([^']+)'/g),
  ...seedText.matchAll(/email: '([^']+)'/g),
].map((match) => match[1]);
assert.ok(seedCodes.length >= 6, 'the scan list is read from the seed');

const SECRETS = {
  stayCode: 'H-7731942',
  rentalCode: 'ENT-20458',
  flightCode: 'XK7P2Q',
  doorCode: 'Lockbox 4471',
  email: 'jordan.private@example.com',
  joinCode: 'PHX2027',
  amount: '1560',
};
const secretValues = [...Object.values(SECRETS), ...seedCodes];

// Jordan's Phoenix Weekend, shaped like the stored documents and holding every kind of thing a card must leave out.
const members = ['sam', 'jordan', 'priya', 'theo', 'alex'];
const firstNames = Object.fromEntries(
  members.map((uid) => [
    uid,
    readFirstName(`${uid.charAt(0).toUpperCase()}${uid.slice(1)} Rivera`),
  ]),
);
const everyone = {
  attendeeTargetType: 'EVERYONE_INCLUDING_FUTURE',
  assignedMemberIds: [] as string[],
};
const only = (...uids: string[]) => ({
  attendeeTargetType: 'SPECIFIC_MEMBERS',
  assignedMemberIds: uids,
});
const rawEvent = (id: string, fields: Record<string, unknown>) =>
  readCardEvent(id, {
    title: id,
    eventType: 'ACTIVITY',
    isArchived: false,
    isPlaceholder: false,
    ...everyone,
    notes: `Door code ${SECRETS.doorCode}, confirmation ${SECRETS.flightCode}`,
    links: [{ url: `https://example.com/?email=${SECRETS.email}` }],
    eventDetails: { confirmationCode: SECRETS.flightCode },
    amount: SECRETS.amount,
    ...fields,
  });
const rawLeg = (
  from: [string, string | null],
  to: [string, string | null],
  depart: [number, string],
  arrive: [number, string],
  flight: string | null = null,
) => ({
  from: { label: from[0], code: from[1] },
  to: { label: to[0], code: to[1] },
  departDayIndex: depart[0],
  departTime: depart[1],
  departZone: null,
  arriveDayIndex: arrive[0],
  arriveTime: arrive[1],
  arriveZone: null,
  flight: flight
    ? {
        airlineIata: flight.split(' ')[0],
        flightNumber: flight.split(' ')[1],
        flightKey: 'k',
      }
    : null,
  operator: null,
  confirmationCode: SECRETS.flightCode,
});
const rawTravel = (id: string, fields: Record<string, unknown>) =>
  readCardTravel(id, {
    direction: 'THERE',
    way: 'FLYING',
    travellerIds: ['jordan'],
    createdAt: 1,
    ...fields,
  });

const baseInput = (): TripCardInput => ({
  tripId: 'phoenix',
  trip: {
    title: 'Phoenix Weekend',
    startDate: START,
    endDate: START + 3 * DAY,
    timezone: ZONE,
    memberUids: members,
    sharedAlbumUrl: 'https://photos.example.com/album/abc',
  },
  events: [
    rawEvent('Pizzeria Bianco', {
      dayIndex: 0,
      startTime: '19:30',
      locationName: 'Pizzeria Bianco',
    }),
    rawEvent('Camelback hike', {
      dayIndex: 1,
      startTime: '06:30',
      endTime: '09:00',
      locationName: 'Camelback Mountain',
    }),
    rawEvent('Tacos Chiwas', {
      dayIndex: 1,
      startTime: '12:00',
      endTime: '13:00',
      locationName: 'Tacos Chiwas',
      travelFromPrevious: {
        mode: 'DRIVE',
        fromEventId: 'Camelback hike',
        typedMinutes: null,
        travelInfoId: 'between',
      },
    }),
    rawEvent('Segway tour', {
      dayIndex: 1,
      startTime: '14:00',
      endTime: '15:00',
      locationName: 'Scottsdale',
      ...only('priya'),
    }),
    rawEvent('Dinner', {
      dayIndex: 1,
      startTime: null,
      partOfDay: 'EVENING',
      isPlaceholder: true,
    }),
    rawEvent('ATV tour', {
      dayIndex: 2,
      startTime: '09:00',
      endTime: '11:30',
      locationName: 'Desert ATV Park',
      ...only('jordan', 'theo'),
    }),
    rawEvent('Cubs spring training', {
      dayIndex: 2,
      startTime: '13:05',
      endTime: '16:00',
      locationName: 'Sloan Park',
      ...only('theo', 'jordan'),
      travelFromPrevious: {
        mode: 'DRIVE',
        fromEventId: 'ATV tour',
        typedMinutes: 55,
        travelInfoId: null,
      },
    }),
    rawEvent('Spa afternoon', {
      dayIndex: 2,
      startTime: '14:00',
      endTime: '15:00',
      locationName: 'The Spa',
      ...only('priya'),
    }),
    rawEvent("Brunch at Matt's Big Breakfast", {
      dayIndex: 3,
      startTime: '09:00',
      endTime: '10:30',
      locationName: "Matt's Big Breakfast",
    }),
  ],
  stays: [
    readCardStay('arcadia', {
      name: 'Arcadia house',
      stayType: 'RENTAL',
      address: '4521 E Arcadia Ln, Phoenix, AZ',
      checkInDayIndex: 0,
      checkInTime: '16:00',
      checkOutDayIndex: 3,
      checkOutTime: '11:00',
      confirmationCode: SECRETS.stayCode,
      notes: `Door code ${SECRETS.doorCode}`,
      linkUrl: `https://example.com/${SECRETS.joinCode}`,
    }),
  ],
  rentals: [
    readCardRental('car', {
      name: 'Enterprise',
      vehicle: 'Toyota Sienna',
      pickupAddress: 'PHX Sky Harbor Rental Car Center',
      pickupDayIndex: 0,
      pickupTime: '16:15',
      returnDayIndex: 3,
      returnTime: '12:30',
      confirmationCode: SECRETS.rentalCode,
      notes: SECRETS.doorCode,
    }) as NonNullable<ReturnType<typeof readCardRental>>,
  ],
  travelInfos: [
    rawTravel('there', {
      legs: [
        rawLeg(
          ['Denver', 'DEN'],
          ['Phoenix', 'PHX'],
          [0, '15:05'],
          [0, '17:05'],
          'WN 1477',
        ),
      ],
    }),
    rawTravel('home', {
      direction: 'HOME',
      legs: [
        rawLeg(
          ['Phoenix', 'PHX'],
          ['Denver', 'DEN'],
          [3, '14:15'],
          [3, '17:25'],
          'WN 1203',
        ),
      ],
    }),
    rawTravel('priyaThere', {
      way: 'DRIVING',
      travellerIds: ['priya'],
      legs: [
        rawLeg(['Tucson', null], ['Phoenix', null], [0, '14:00'], [0, '18:00']),
      ],
    }),
    rawTravel('between', {
      direction: 'BETWEEN',
      travellerIds: ['jordan'],
      legs: [
        rawLeg(
          ['Camelback', null],
          ['Tacos', null],
          [1, '10:00'],
          [1, '11:10'],
          'XX 9999',
        ),
      ],
    }),
  ],
  firstNames,
});

const build = (
  day: number,
  time: string,
  uid = 'jordan',
  change: (input: TripCardInput) => void = () => {},
): BuiltTripCard => {
  const input = baseInput();
  change(input);
  return buildTripCard(input, uid, at(day, time));
};
const front = (built: BuiltTripCard) => ({
  subtitle: built.card.header.subtitle,
  main: built.card.main.value,
  line2: built.card.lines[0]?.value ?? null,
  line3: built.card.lines[1]?.value ?? null,
});

// Product's table, one column at a time.
const before = build(-3, '12:00');
assert.equal(before.phase, 'BEFORE');
assert.deepEqual(front(before), {
  subtitle: 'Mar 11 to 14',
  main: 'In 3 days',
  line2: 'You land Thu 5:05 PM · WN 1477',
  line3: 'Arcadia house · check-in Thu 4:00 PM',
});
assert.equal(before.card.header.title, 'Phoenix Weekend');
assert.equal(build(-1, '09:00').card.main.value, 'Tomorrow');
assert.equal(
  build(
    -3,
    '12:00',
    'jordan',
    (input) =>
      (input.travelInfos[0] = rawTravel('there', {
        way: 'LIVES_THERE',
        legs: [],
      })),
  ).card.lines[0]?.value,
  'Day 1 · Thu, Mar 11',
  'lives there',
);
assert.equal(
  build(-3, '12:00', 'sam').card.lines[0]?.value,
  'Not added yet',
  'someone with no travel entered',
);
assert.equal(
  build(-3, '12:00', 'priya').card.lines[0]?.value,
  'You arrive Thu around 6 PM',
  'driving, before',
);

const travelDay = build(0, '10:00');
assert.equal(travelDay.phase, 'TRAVEL');
assert.deepEqual(front(travelDay), {
  subtitle: 'Mar 11 to 14',
  main: 'WN 1477 · lands 5:05 PM',
  line2: 'DEN 3:05 PM → PHX',
  line3: 'Arcadia house · check-in Thu 4:00 PM',
});
assert.equal(
  travelDay.card.nextChangeAt,
  at(0, '17:05'),
  'the card moves on at landing',
);
assert.equal(
  build(0, '10:00', 'priya').card.main.value,
  'Driving · arrive around 6 PM',
);
assert.equal(build(0, '17:30').phase, 'DURING', 'once landed the trip is on');

const hikeNext = build(1, '06:00');
assert.deepEqual(front(hikeNext), {
  subtitle: 'Day 2 of 4',
  main: '6:30 AM · Camelback hike',
  line2: 'Camelback Mountain',
  line3: 'Arcadia house',
});
assert.equal(hikeNext.card.nextChangeAt, at(1, '06:30'));
assert.equal(hikeNext.nextItemAt, at(1, '06:30'));
const hikeNow = build(1, '07:00');
assert.equal(hikeNow.card.main.value, 'Now · Camelback hike');
assert.equal(hikeNow.card.nextChangeAt, at(1, '09:00'));
assert.equal(hikeNow.nextItemAt, null);

assert.equal(build(1, '10:30').card.main.value, '12:00 PM · Tacos Chiwas');
assert.equal(
  build(1, '10:30').card.lines[0]?.value,
  'Tacos Chiwas · about 1 h 10 min from Camelback hike',
  'a booked leg gives the minutes',
);

const cubs = build(2, '12:00');
assert.equal(cubs.card.main.value, '1:05 PM · Cubs spring training');
assert.equal(
  cubs.card.lines[0]?.value,
  'Sloan Park · about 55 min from ATV tour',
  'typed minutes',
);
assert.equal(build(2, '13:30').card.main.value, 'Now · Cubs spring training');
assert.equal(build(2, '13:30').card.nextChangeAt, at(2, '16:00'));
assert.equal(
  build(
    2,
    '12:00',
    'jordan',
    (input) =>
      (input.events.find(
        (event) => event.id === 'Cubs spring training',
      )!.travelFromPrevious = null),
  ).card.lines[0]?.value,
  'Sloan Park',
  'neither stored: the place alone',
);
assert.equal(
  build(
    2,
    '12:00',
    'jordan',
    (input) =>
      (input.events.find(
        (event) => event.id === 'Cubs spring training',
      )!.travelFromPrevious!.fromEventId = 'Segway tour'),
  ).card.lines[0]?.value,
  'Sloan Park',
  'a stored leg from a stop that is no longer the one before shows the place alone',
);

const pencil = build(1, '13:30');
assert.equal(
  pencil.card.main.value,
  'Dinner · this evening · place not decided yet',
  'the pencilled-in spot',
);
assert.equal(pencil.card.lines[0], null, 'a pencilled-in spot has no place');
assert.equal(
  build(
    1,
    '13:30',
    'jordan',
    (input) =>
      (input.events.find((event) => event.id === 'Dinner')!.startTime =
        '19:00'),
  ).card.main.value,
  'Dinner around 7 PM · place not decided yet',
  'a pencilled-in spot with a time',
);

const nothing = build(2, '17:00');
assert.equal(nothing.phase, 'NOTHING_LEFT');
assert.deepEqual(front(nothing), {
  subtitle: 'Day 3 of 4',
  main: 'Nothing else today',
  line2: "Tomorrow 9:00 AM · Brunch at Matt's Big Breakfast",
  line3: 'Arcadia house',
});
assert.equal(nothing.card.nextChangeAt, at(3, '00:00'), 'the day ending');

const lastDay = build(3, '13:00');
assert.equal(lastDay.card.header.subtitle, 'Day 4 of 4');
assert.equal(lastDay.card.main.value, '2:15 PM · Flight home WN 1203');
assert.equal(
  lastDay.card.lines[1]?.value,
  'WN 1203 · leaves 2:15 PM',
  'the last day shows the way home',
);

const after = build(6, '10:00');
assert.equal(after.phase, 'AFTER');
assert.deepEqual(front(after), {
  subtitle: null,
  main: 'Thanks for coming',
  line2: 'Add your photos',
  line3: null,
});
assert.equal(
  after.card.nextChangeAt,
  after.card.expiresAt > at(6, '10:00') ? after.card.expiresAt : null,
);
assert.equal(
  after.card.expiresAt,
  at(4, '00:00') + 7 * DAY,
  'a week after the last day',
);
assert.equal(after.card.startsAt, at(0, '00:00'));
assert.equal(
  build(30, '10:00').card.nextChangeAt,
  null,
  'past its end nothing is left to change',
);

// Details, in product's order.
const labels = (built: BuiltTripCard) =>
  built.card.details.map((detail) => detail.label);
const order = labels(build(1, '06:00'));
assert.deepEqual(order, [
  'Rest of today',
  'Rest of today',
  'Rest of today',
  "Tomorrow's first",
  'Your way there',
  'Your way home',
  'Where you sleep',
  'Address',
  'The rental',
  'Pick up at',
  'Photo album',
  'Open in Waypoint',
  'Updated',
]);
assert.equal(
  build(1, '06:00').card.details.find(
    (entry) => entry.label === 'Open in Waypoint',
  )?.url,
  'https://apps.moondreams.dev/waypoint?trip=phoenix',
);
assert.equal(
  build(1, '06:00').card.link,
  'https://apps.moondreams.dev/waypoint?trip=phoenix',
);
const detail = (built: BuiltTripCard, label: string) =>
  built.card.details.find((entry) => entry.label === label);
assert.deepEqual(
  build(1, '06:00').card.details.at(-1),
  { label: 'Updated', value: 'Fri, Mar 12, 6:00 AM', url: null },
  'the last detail says when the card was built, in the trip zone',
);
assert.equal(
  detail(
    build(1, '06:00', 'jordan', (input) => {
      input.stays[0].checkInTimezone = 'Pacific/Auckland';
      input.stays[0].checkInTime = '00:30';
    }),
    'Where you sleep',
  )?.value.startsWith('Arcadia house · check-in Thu 12:30 AM'),
  true,
  "a stay's day name is read in the zone of its clock time",
);
assert.equal(
  detail(build(1, '06:00'), 'Your way there')?.value,
  'WN 1477 · DEN 3:05 PM → PHX 5:05 PM, Thu Mar 11',
);
assert.equal(
  detail(build(1, '06:00'), 'Your way home')?.value,
  'WN 1203 · PHX 2:15 PM → DEN 5:25 PM, Sun Mar 14',
);
assert.equal(
  detail(build(1, '06:00', 'priya'), 'Your way there')?.value,
  'Driving · arrive around 6 PM',
);
assert.equal(
  detail(build(1, '06:00', 'priya'), 'Your way home')?.value,
  'Not added yet',
);
assert.equal(
  detail(build(1, '06:00'), 'Where you sleep')?.value,
  'Arcadia house · check-in Thu 4:00 PM · check-out Sun 11:00 AM',
);
assert.match(
  detail(build(1, '06:00'), 'Address')?.url ?? '',
  /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=4521/,
);
assert.equal(
  detail(build(1, '06:00'), 'The rental')?.value,
  'Enterprise · pick-up Thu 4:15 PM · return Sun 12:30 PM · Toyota Sienna',
);
assert.match(
  detail(build(1, '06:00'), 'Pick up at')?.url ?? '',
  /^https:\/\/www\.google\.com\/maps\//,
);
assert.equal(
  detail(build(1, '06:00'), 'Photo album')?.url,
  'https://photos.example.com/album/abc',
);
assert.ok(
  build(2, '12:00').card.details.some(
    (entry) => entry.value === '1:05 PM Cubs spring training · Theo, Jordan',
  ),
  'first names only where it is not everyone',
);
assert.equal(
  detail(build(2, '12:00'), "Tomorrow's first")?.value,
  "9:00 AM Brunch at Matt's Big Breakfast",
);
assert.equal(
  build(
    -3,
    '12:00',
    'jordan',
    (input) => (input.trip.sharedAlbumUrl = null),
  ).card.details.some((entry) => entry.label === 'Photo album'),
  false,
);
assert.deepEqual(
  labels(after),
  ['Photo album', 'Open in Waypoint', 'Updated'],
  'after the trip: the album and the link back',
);

// Things the person isn't in, and a between-stops leg, never show.
const everyMoment = [-3, 0, 1, 2, 3, 6].flatMap((day) =>
  [
    '00:30',
    '06:00',
    '08:00',
    '10:30',
    '12:00',
    '13:30',
    '14:30',
    '17:00',
    '20:00',
  ].map((time) => build(day, time)),
);
const everything = (built: BuiltTripCard) => JSON.stringify(built.card);
assert.ok(
  everyMoment.every(
    (built) =>
      !everything(built).includes('Segway') &&
      !everything(built).includes('Spa afternoon'),
  ),
  'Jordan is not in the Segway tour or the spa',
);
assert.ok(
  JSON.stringify(build(1, '14:00', 'priya').card).includes('Segway'),
  "Priya's own card has it",
);
assert.ok(
  everyMoment.every((built) => !everything(built).includes('XX 9999')),
  'a booked leg between stops is not the way there or home',
);
assert.notEqual(
  build(2, '12:00', 'sam').card.main.value,
  '1:05 PM · Cubs spring training',
  "Sam isn't in the Cubs game",
);

// A name that is an email is treated as unnamed.
assert.equal(readFirstName('alex@example.com'), null);
assert.equal(readFirstName('  '), null);
assert.equal(readFirstName('Alex Rivera'), 'Alex');
const unnamed = build(
  2,
  '12:00',
  'jordan',
  (input) => (input.firstNames.theo = readFirstName('theo@example.com')),
);
assert.ok(
  unnamed.card.details.some(
    (entry) => entry.value === '1:05 PM Cubs spring training · Jordan',
  ),
);

// Nothing secret, anywhere, at any hour: the seed's codes, emails and invite codes, the fixture's door and join codes, amounts and any address.
const scanned = [
  ...everyMoment,
  ...['sam', 'priya', 'theo', 'alex'].flatMap((uid) =>
    [-3, 0, 1, 2, 3, 6].map((day) => build(day, '12:00', uid)),
  ),
].map(everything);
scanned.forEach((text) => {
  secretValues.forEach((secret) =>
    assert.ok(!text.includes(secret), `a card holds "${secret}"`),
  );
  assert.ok(!/@/.test(text), 'an email-shaped value');
  assert.ok(!/[$€£]\s?\d/.test(text), 'an amount');
  assert.ok(
    !/\b(confirmation|lockbox|door code|invite|join code)\b/i.test(text),
    'a code word',
  );
});
assert.ok(
  !text(
    readCardStay('s', { name: 'x', confirmationCode: 'ZZZ', notes: 'n' }),
  ).includes('ZZZ'),
  'the stay reader drops codes',
);
function text(value: unknown) {
  return JSON.stringify(value);
}

// The builder reaches no service: no Routes call, no network, no secret.
const builderSource = readFileSync(
  new URL(
    '../../functions/src/apps/waypoint/wallet/buildTripCard.ts',
    import.meta.url,
  ),
  'utf8',
);
assert.ok(
  !/googleMaps|getWaypointRoute|fetch\(|firebase-admin|readSecret/.test(
    builderSource,
  ),
  'the builder is pure',
);

// Apple's pass.
const key = forge.pki.rsa.generateKeyPair({ bits: 1024 });
const makeCert = (
  name: string,
  signer?: {
    key: ForgeModule.pki.rsa.PrivateKey;
    subject: ForgeModule.pki.CertificateField[];
  },
) => {
  const cert = forge.pki.createCertificate();
  cert.publicKey = key.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date(Date.now() - DAY);
  cert.validity.notAfter = new Date(Date.now() + 30 * DAY);
  const subject = [{ name: 'commonName', value: name }];
  cert.setSubject(subject);
  cert.setIssuer(signer?.subject ?? subject);
  cert.sign(signer?.key ?? key.privateKey, forge.md.sha256.create());
  return forge.pki.certificateToPem(cert);
};
const rawSigning = {
  passTypeIdentifier: 'pass.dev.moondreams.waypoint',
  teamIdentifier: 'ABCDE12345',
  certificatePem: makeCert('Pass Type ID'),
  privateKeyPem: forge.pki.privateKeyToPem(key.privateKey),
  wwdrPem: makeCert('Apple WWDR'),
};
const signing = readApplePassSigning(JSON.stringify(rawSigning));
assert.ok(signing, 'a complete signing secret is read');
assert.equal(readApplePassSigning(null), null);
assert.equal(readApplePassSigning('not json'), null, 'malformed is not set up');
assert.equal(
  readApplePassSigning(JSON.stringify({ ...rawSigning, wwdrPem: 'nope' })),
  null,
);
assert.equal(
  readApplePassSigning(JSON.stringify({ ...rawSigning, privateKeyPem: '' })),
  null,
);
assert.equal(
  readApplePassSigning(JSON.stringify({ ...rawSigning, certificatePem: 'x' })),
  null,
);

const nowCard = build(2, '12:00');
const pass = buildPassJson(nowCard.card, rawSigning, 'serial-1', {
  relevantAt: nowCard.nextItemAt,
});
assert.equal(pass.formatVersion, 1);
assert.equal(pass.passTypeIdentifier, rawSigning.passTypeIdentifier);
assert.equal(pass.serialNumber, 'serial-1');
assert.equal(pass.logoText, 'Phoenix Weekend');
assert.equal(pass.backgroundColor, 'rgb(46, 50, 54)');
assert.equal(pass.foregroundColor, 'rgb(255, 255, 255)');
assert.equal(pass.labelColor, 'rgb(242, 169, 0)');
assert.equal(pass.sharingProhibited, true);
assert.equal(
  pass.expirationDate,
  new Date(nowCard.card.expiresAt).toISOString(),
);
assert.equal(pass.relevantDate, new Date(at(2, '13:05')).toISOString());
assert.equal(pass.generic.headerFields.length, 1);
assert.equal(pass.generic.headerFields[0].value, 'Day 3 of 4');
assert.equal(pass.generic.primaryFields.length, 1);
assert.equal(
  pass.generic.primaryFields[0].value,
  '1:05 PM · Cubs spring training',
);
assert.equal(pass.generic.secondaryFields.length, 1);
assert.equal(pass.generic.auxiliaryFields.length, 1);
assert.equal(pass.generic.backFields.length, nowCard.card.details.length);
assert.ok(!('barcode' in pass) && !('barcodes' in pass), 'no barcode');
assert.ok(!JSON.stringify(pass).includes('thumbnail'), 'no thumbnail');
const stayField = pass.generic.backFields.find(
  (field: { label: string }) => field.label === 'Address',
);
assert.match(
  stayField?.attributedValue ?? '',
  /^<a href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=/,
  'an address is a Maps link',
);
assert.deepEqual(pass.generic.backFields[0].dataDetectorTypes, [
  'PKDataDetectorTypeLink',
  'PKDataDetectorTypeAddress',
]);
assert.equal(
  buildPassJson(after.card, rawSigning, 's').generic.headerFields.length,
  0,
  'no dates line after the trip',
);
assert.equal(
  'relevantDate' in buildPassJson(after.card, rawSigning, 's'),
  false,
);
assert.equal(
  buildPassJson(nothing.card, rawSigning, 's').generic.primaryFields.length,
  1,
);

const files = buildPassFiles(nowCard.card, signing!, 'serial-1');
assert.deepEqual(Object.keys(files).sort(), [
  'icon.png',
  'icon@2x.png',
  'icon@3x.png',
  'logo.png',
  'logo@2x.png',
  'logo@3x.png',
  'manifest.json',
  'pass.json',
  'signature',
]);
const manifest = JSON.parse(files['manifest.json'].toString()) as Record<
  string,
  string
>;
Object.entries(manifest).forEach(([name, sha]) =>
  assert.equal(
    sha,
    createHash('sha1').update(files[name]).digest('hex'),
    `${name} hash`,
  ),
);
assert.deepEqual(
  Object.keys(manifest).sort(),
  Object.keys(files)
    .filter((name) => name !== 'manifest.json' && name !== 'signature')
    .sort(),
);
const signature = forge.pkcs7.messageFromAsn1(
  forge.asn1.fromDer(files.signature.toString('binary')),
) as unknown as { certificates: unknown[] };
assert.equal(
  signature.certificates.length,
  2,
  'the pass certificate and Apple’s intermediate travel in the signature',
);
assert.equal(files['icon.png'].subarray(1, 4).toString(), 'PNG');
const zipped = await buildApplePass(nowCard.card, signing!, 'serial-1');
assert.equal(zipped.subarray(0, 2).toString(), 'PK');
['pass.json', 'manifest.json', 'signature', 'icon.png', 'logo@2x.png'].forEach(
  (name) =>
    assert.ok(zipped.includes(Buffer.from(name)), `${name} is in the pass`),
);

// The download: one use, five minutes.
interface FakeDoc {
  data: { download: { tokenHash: string; expiresAt: number } | null } & Record<
    string,
    unknown
  >;
}
const stored = new Map<string, FakeDoc>();
const fakeDb = {
  collection: () => ({
    where: (field: string, _op: string, value: string) => ({
      limit: () => ({ field, value }),
    }),
  }),
  runTransaction: async (run: (transaction: unknown) => Promise<unknown>) =>
    run({
      get: async (query: { field: string; value: string }) => ({
        docs: [...stored.entries()]
          .filter(([, doc]) => doc.data.download?.tokenHash === query.value)
          .map(([id, doc]) => ({ id, ref: { id }, data: () => doc.data })),
      }),
      update: (ref: { id: string }, patch: Record<string, unknown>) =>
        Object.assign(stored.get(ref.id)!.data, patch),
    }),
} as unknown as Firestore;
const NOW = 1_800_000_000_000;
const addCard = (
  id: string,
  token: string,
  expiresAt: number,
  extra: Record<string, unknown> = {},
) =>
  stored.set(id, {
    data: {
      tripId: 'phoenix',
      uid: 'jordan',
      apple: { serial: 'serial-1' },
      voidedAt: null,
      download: { tokenHash: hashDownloadToken(token), expiresAt },
      ...extra,
    },
  });
addCard('phoenix_jordan', 'tokenone', NOW + DOWNLOAD_LINK_MS);
assert.equal(DOWNLOAD_LINK_MS, 300_000);
assert.deepEqual(
  await claimPassDownload(fakeDb, 'tokenone', NOW + 1000),
  {
    cardId: 'phoenix_jordan',
    tripId: 'phoenix',
    uid: 'jordan',
    serial: 'serial-1',
  },
  'the first use works',
);
assert.equal(
  stored.get('phoenix_jordan')!.data.download,
  null,
  'a used link is cleared',
);
assert.equal(
  await claimPassDownload(fakeDb, 'tokenone', NOW + 2000),
  null,
  'a second use is refused',
);
addCard('phoenix_sam', 'tokentwo', NOW + DOWNLOAD_LINK_MS, { uid: 'sam' });
assert.equal(
  await claimPassDownload(fakeDb, 'tokentwo', NOW + DOWNLOAD_LINK_MS + 1),
  null,
  'an expired link is refused',
);
assert.equal(
  await claimPassDownload(fakeDb, 'tokentwo', NOW + DOWNLOAD_LINK_MS),
  null,
  'a link is dead at its expiry',
);
assert.ok(
  stored.get('phoenix_sam')!.data.download,
  'a refused link is left alone',
);
assert.equal(
  await claimPassDownload(fakeDb, 'wrongtoken', NOW),
  null,
  'an unknown token',
);
addCard('phoenix_priya', 'tokenthree', NOW + DOWNLOAD_LINK_MS, {
  uid: 'priya',
  voidedAt: NOW - 1,
});
assert.equal(
  await claimPassDownload(fakeDb, 'tokenthree', NOW),
  null,
  'a voided card',
);
assert.equal(
  stored.get('phoenix_jordan')!.data.download === null &&
    JSON.stringify([...stored.values()]).includes(
      hashDownloadToken('tokenone'),
    ),
  false,
  'a used token leaves no trace on the card',
);
assert.match(
  getDownloadUrl('abc', null),
  /^https:\/\/us-central1-[\w-]+\.cloudfunctions\.net\/passDownload\?token=abc$/,
);

// What the card watches, and the one sentence a change of time or place makes.
const watchedNow = build(1, '10:00').watched;
assert.deepEqual(
  watchedNow.map((event) => event.eventId).sort(),
  [
    'ATV tour',
    'Camelback hike',
    'Cubs spring training',
    'Dinner',
    'Tacos Chiwas',
  ],
  'the events today and tomorrow that Jordan is in',
);
assert.equal(
  watchedNow.find((event) => event.eventId === 'Tacos Chiwas')?.when,
  '12:00 PM',
);
assert.equal(
  watchedNow.find((event) => event.eventId === 'Dinner')?.when,
  'the evening',
);
const watch = (
  eventId: string,
  when: string,
  place: string | null,
  title = eventId,
): WatchedEvent => ({
  eventId,
  title,
  when,
  dayIndex: 1,
  dayWord: 'today',
  place,
});
const dinner = watch('d', '6:00 PM', 'Pike Place', 'Dinner');
assert.equal(
  describeCardChange([dinner], [{ ...dinner, when: '7:30 PM' }]),
  'Dinner moved to 7:30 PM',
);
assert.equal(
  describeCardChange(
    [dinner],
    [{ ...dinner, dayIndex: 2, dayWord: 'tomorrow' }],
  ),
  'Dinner moved to tomorrow at 6:00 PM',
  'a move to another day at the same time is a change',
);
assert.equal(
  describeCardChange([dinner], [{ ...dinner, place: 'Pike Place Market' }]),
  'Dinner moved to Pike Place Market',
);
assert.equal(
  describeCardChange(
    [dinner],
    [{ ...dinner, when: '7:30 PM', place: 'Pike Place Market' }],
  ),
  'Dinner moved to 7:30 PM at Pike Place Market',
);
const hike = watch('h', '6:30 AM', 'Camelback', 'Hike');
assert.equal(
  describeCardChange(
    [hike, dinner],
    [
      { ...hike, when: '7:00 AM' },
      { ...dinner, when: '7:30 PM' },
    ],
  ),
  'Hike moved to 7:00 AM and 1 more change',
);
assert.equal(
  describeCardChange(
    [hike, dinner, watch('x', '1:00 PM', null, 'Lunch')],
    [
      { ...hike, when: '7:00 AM' },
      { ...dinner, when: '7:30 PM' },
      watch('x', '2:00 PM', null, 'Lunch'),
    ],
  ),
  'Hike moved to 7:00 AM and 2 more changes',
);
assert.equal(
  describeCardChange([dinner], [{ ...dinner, title: 'Team dinner' }]),
  null,
  'a new title is silent',
);
assert.equal(describeCardChange([], [dinner]), null, 'an added event');
assert.equal(describeCardChange([dinner], []), null, 'a removed event');
assert.equal(describeCardChange([dinner], [dinner]), null, 'no change');

// The day's message budget, in trip time, on the card's own count.
const decide = (
  day: number,
  time: string,
  messageDay: string | null,
  messagesSent: number,
) =>
  decideCardMessage({
    candidate: 'Dinner moved to 7:30 PM',
    now: at(day, time),
    timezone: ZONE,
    messageDay,
    messagesSent,
  });
const dayKey = (day: number) =>
  new Date(START + day * DAY).toISOString().slice(0, 10);
assert.deepEqual(decide(1, '15:00', null, 0), {
  message: 'Dinner moved to 7:30 PM',
  messageDay: dayKey(1),
  messagesSent: 1,
});
assert.equal(
  decide(1, '15:00', dayKey(1), 2).messagesSent,
  3,
  'the third goes',
);
assert.deepEqual(decide(1, '15:00', dayKey(1), 3), {
  message: null,
  messageDay: dayKey(1),
  messagesSent: 3,
});
assert.equal(decide(1, '23:00', dayKey(1), 0).message, null, '11 PM is quiet');
assert.equal(decide(1, '23:00', dayKey(1), 0).messagesSent, 0);
assert.equal(
  decide(1, '07:59', dayKey(1), 0).message,
  null,
  '7:59 AM is quiet',
);
assert.notEqual(decide(1, '08:00', dayKey(1), 0).message, null, '8 AM sends');
assert.notEqual(
  decide(1, '21:59', dayKey(1), 0).message,
  null,
  '9:59 PM sends',
);
assert.equal(decide(1, '22:00', dayKey(1), 0).message, null, '10 PM is quiet');
assert.deepEqual(
  decide(2, '09:00', dayKey(1), 3),
  {
    message: 'Dinner moved to 7:30 PM',
    messageDay: dayKey(2),
    messagesSent: 1,
  },
  'a new trip day starts the count again',
);
assert.equal(
  decideCardMessage({
    candidate: null,
    now: at(1, '15:00'),
    timezone: ZONE,
    messageDay: null,
    messagesSent: 0,
  }).messagesSent,
  0,
  'nothing to say spends nothing',
);
['buildTripCard', 'refreshWaypointWalletCards', 'markWalletCardsDirty'].forEach(
  (name) =>
    assert.doesNotMatch(
      readFileSync(
        new URL(
          `../../functions/src/apps/waypoint/wallet/${name}.ts`,
          import.meta.url,
        ),
        'utf8',
      ),
      /pushBudget|sendBudgetedPush/,
      `${name} never touches the app's push budget`,
    ),
);

// The token a pass carries is derived, so a rebuilt pass keeps it.
assert.equal(
  passAuthToken(rawSigning, 'serial-1'),
  passAuthToken(rawSigning, 'serial-1'),
);
assert.match(passAuthToken(rawSigning, 'serial-1'), /^[0-9a-f]{40}$/);
assert.notEqual(
  passAuthToken(rawSigning, 'serial-1'),
  passAuthToken(rawSigning, 'serial-2'),
);
const goodHeader = `ApplePass ${passAuthToken(rawSigning, 'serial-1')}`;
assert.equal(isPassAuthValid(goodHeader, rawSigning, 'serial-1'), true);
assert.equal(
  isPassAuthValid(goodHeader, rawSigning, 'serial-2'),
  false,
  'another pass',
);
assert.equal(isPassAuthValid('ApplePass nope', rawSigning, 'serial-1'), false);
assert.equal(
  isPassAuthValid(`ApplePass ${'0'.repeat(40)}`, rawSigning, 'serial-1'),
  false,
);
assert.equal(isPassAuthValid(undefined, rawSigning, 'serial-1'), false);
assert.equal(isPassAuthValid('', rawSigning, 'serial-1'), false);
assert.equal(
  isPassAuthValid(
    passAuthToken(rawSigning, 'serial-1'),
    rawSigning,
    'serial-1',
  ),
  false,
  'the scheme is required',
);
assert.equal(readPassAuth('ApplePass abc123'), 'abc123');
assert.equal(readPassAuth('Bearer abc123'), null);

// An updatable pass: both keys, one field that can notify.
const updatable = buildPassJson(nowCard.card, rawSigning, 'serial-1', {
  webServiceURL: 'https://example.com/applePassService',
  authenticationToken: passAuthToken(rawSigning, 'serial-1'),
  lastMessage: 'Dinner moved to 7:30 PM',
});
assert.equal(updatable.webServiceURL, 'https://example.com/applePassService');
assert.equal(
  updatable.authenticationToken,
  passAuthToken(rawSigning, 'serial-1'),
);
assert.deepEqual(
  updatable.generic.backFields
    .filter((field) => 'changeMessage' in field)
    .map((field) => field.key),
  ['change'],
  'only the change field can notify',
);
assert.equal(updatable.generic.backFields[0].value, 'Dinner moved to 7:30 PM');
assert.equal(updatable.generic.backFields[0].changeMessage, '%@');
const plain = buildPassJson(nowCard.card, rawSigning, 'serial-1');
assert.equal('webServiceURL' in plain, false);
assert.equal('authenticationToken' in plain, false);
assert.equal('voided' in plain, false);
assert.equal(
  plain.generic.backFields.some((field) => field.key === 'change'),
  false,
);
assert.equal(
  buildPassJson(nowCard.card, rawSigning, 'serial-1', { voided: true }).voided,
  true,
);
assert.match(
  getFunctionUrl('applePassService', null),
  /^https:\/\/us-central1-[\w-]+\.cloudfunctions\.net\/applePassService$/,
);

// The refresher, driven with a fake clock and fake I/O.
const T0 = at(1, '10:00');
const world = { input: baseInput(), isVoided: false, now: T0 };
const buildWorld = async (): Promise<CardForRecord> => {
  if (world.isVoided) {
    return {
      card: buildVoidedCard(
        'Phoenix Weekend',
        T0 + 7 * DAY,
        'https://example.com',
      ),
      watched: [],
      nextItemAt: null,
      timezone: 'UTC',
      isVoided: true,
    };
  }
  const built = buildTripCard(world.input, 'jordan', world.now);
  return {
    card: built.card,
    watched: built.watched,
    nextItemAt: built.nextItemAt,
    timezone: ZONE,
    isVoided: false,
  };
};
const makeRecord = async (): Promise<StoredCard> => {
  const built = await buildWorld();
  return {
    cardId: 'phoenix_jordan',
    tripId: 'phoenix',
    uid: 'jordan',
    serial: 'serial-1',
    updatedAt: world.now,
    lastMessage: null,
    google: null,
    cardHash: hashCard({
      card: built.card,
      watched: built.watched,
      isVoided: false,
      lastMessage: null,
    }),
    nextChangeAt: built.card.nextChangeAt,
    expiresAt: built.card.expiresAt,
    dirtySince: null,
    lastEditAt: null,
    messageDay: null,
    messagesSent: 0,
    voidedAt: null,
    watched: built.watched,
  };
};
const keyOf: Record<string, keyof StoredCard> = {
  'apple.updatedAt': 'updatedAt',
};
const applyPatch = (record: StoredCard, patch: Record<string, unknown>) =>
  Object.entries(patch).forEach(([key, value]) => {
    if (key.startsWith('google.') && record.google !== null) {
      Object.assign(record.google, { [key.slice('google.'.length)]: value });
      return;
    }
    Object.assign(record, { [keyOf[key] ?? key]: value });
  });
interface GoogleCalls {
  patched: GenericObject[];
  settled: string[];
  messages: { objectId: string; text: string; id: string }[];
  failWith: number | null;
}
const googleCalls: GoogleCalls = {
  patched: [],
  settled: [],
  messages: [],
  failWith: null,
};
const fakeGoogle: NonNullable<RefreshDeps['google']> = {
  classId: '123.waypoint_trip',
  sync: async (object) => {
    if (googleCalls.failWith !== null) {
      throw new GoogleWalletError(googleCalls.failWith, 'fake');
    }
    googleCalls.patched.push(object);
  },
  addMessage: async (objectId, text, id) => {
    googleCalls.messages.push({ objectId, text, id });
  },
};
const run = async (
  record: StoredCard,
  now: number,
  responses: Record<
    string,
    { ok: boolean; status: number; reason: string | null }
  > = {},
) => {
  world.now = now;
  const pushes: string[] = [];
  const removed: string[] = [];
  const isSavedElsewhere = responses.savedElsewhere !== undefined;
  const deps: RefreshDeps = {
    now,
    build: buildWorld,
    save: async (stored, patch) => {
      applyPatch(stored, patch);
      return !isSavedElsewhere;
    },
    devices: async () => [
      { id: 'phone', deviceLibraryIdentifier: 'phone', pushToken: 'aabb' },
    ],
    push: async (token) => {
      pushes.push(token);
      return responses[token] ?? { ok: true, status: 200, reason: null };
    },
    removeDevice: async (_stored, deviceId) => {
      removed.push(deviceId);
    },
    isAppleSetUp: true,
    google: record.google === null ? null : fakeGoogle,
    settleGoogle: async (card, pendingSince, outcome) => {
      googleCalls.settled.push(outcome);
      const patch = settleGooglePatch(
        {
          pendingSince: card.google?.pendingSince ?? null,
          dirtySince: card.dirtySince,
        },
        pendingSince,
        outcome,
        now,
      );
      if (patch !== null) applyPatch(card, patch);
    },
  };
  const result = await refreshCard(record, deps);
  return { result, pushes, removed };
};

// Five edits a minute apart become one update and one message.
const burst = await makeRecord();
const tacos = world.input.events.find((event) => event.id === 'Tacos Chiwas')!;
['12:05', '12:15', '12:20', '12:30', '12:45'].forEach((time, index) => {
  tacos.startTime = time;
  burst.dirtySince ??= T0 + index * 10_000;
});
const burstRun = await run(burst, T0 + 3 * 60_000);
assert.equal(burstRun.result, 'updated');
assert.deepEqual(burstRun.pushes, ['aabb'], 'one push for five edits');
assert.equal(burst.lastMessage, 'Tacos Chiwas moved to 12:45 PM');
assert.equal(burst.messagesSent, 1);
assert.equal(burst.dirtySince, null);
assert.equal(burst.updatedAt, T0 + 3 * 60_000);
const again = await run(burst, T0 + 8 * 60_000);
assert.equal(again.result, 'unchanged', 'a second run has nothing to send');
assert.deepEqual(again.pushes, []);
assert.equal(burst.lastMessage, 'Tacos Chiwas moved to 12:45 PM');

// An edit that lands while a card is rebuilt keeps it marked for the next run.
const editedCard = { ...burst, dirtySince: T0, lastEditAt: T0 };
assert.deepEqual(
  patchUnlessEdited(editedCard, T0, { dirtySince: null, updatedAt: T0 + 1 }),
  { dirtySince: null, updatedAt: T0 + 1 },
  'no newer edit clears the mark',
);
assert.deepEqual(
  patchUnlessEdited(editedCard, T0 + 30_000, {
    dirtySince: null,
    updatedAt: T0 + 1,
  }),
  { dirtySince: T0 + 30_000, updatedAt: T0 + 1 },
  'a newer edit keeps the card marked from that edit',
);

// A run that finds the card already saved by another sends nothing.
const overlap = await makeRecord();
overlap.dirtySince = T0;
tacos.startTime = '13:30';
const overlapRun = await run(overlap, T0 + 3 * 60_000, {
  savedElsewhere: { ok: true, status: 200, reason: null },
});
assert.equal(overlapRun.result, 'unchanged');
assert.deepEqual(overlapRun.pushes, [], 'no push when another run saved it');

// Moving on by the clock updates the card and says nothing.
Object.assign(world, {
  input: baseInput(),
  isVoided: false,
  now: at(1, '12:30'),
});
const rolling = await makeRecord();
const lunchEnds = rolling.nextChangeAt!;
assert.ok(
  lunchEnds > at(1, '12:30'),
  'the record knows when the main line moves on',
);
const rolled = await run(rolling, lunchEnds + 60_000);
assert.equal(rolled.result, 'updated');
assert.equal(rolled.pushes.length, 1);
assert.equal(rolling.lastMessage, null, 'moving on is silent');
assert.equal(rolling.messagesSent, 0);
assert.ok(
  rolling.nextChangeAt === null || rolling.nextChangeAt > lunchEnds + 60_000,
  'the next moment is later',
);

// Voiding sends one push, then nothing is left to do.
Object.assign(world, { input: baseInput(), isVoided: false, now: T0 });
const leaving = await makeRecord();
world.isVoided = true;
const voidRun = await run(leaving, T0 + 60_000);
assert.equal(voidRun.pushes.length, 1);
assert.equal(leaving.nextChangeAt, null);
assert.equal(leaving.voidedAt, T0 + 60_000);
assert.equal((await run(leaving, T0 + 600_000)).pushes.length, 0);

// A token Apple calls invalid forgets the device; a busy answer keeps it.
Object.assign(world, { input: baseInput(), isVoided: false, now: T0 });
const stale = await makeRecord();
world.input.trip.title = 'Phoenix Weekend 2';
const gone = await run(stale, T0 + 60_000, {
  aabb: { ok: false, status: 410, reason: 'Unregistered' },
});
assert.deepEqual(gone.removed, ['phone']);
assert.equal(
  isInvalidPushToken({ ok: false, status: 400, reason: 'BadDeviceToken' }),
  true,
);
assert.equal(
  isInvalidPushToken({ ok: false, status: 400, reason: 'BadTopic' }),
  false,
);
assert.equal(
  isInvalidPushToken({ ok: false, status: 429, reason: 'TooManyRequests' }),
  false,
);
world.input.trip.title = 'Phoenix Weekend 3';
const busy = await run(stale, T0 + 120_000, {
  aabb: { ok: false, status: 503, reason: 'ServiceUnavailable' },
});
assert.deepEqual(busy.removed, []);

// Emulators never reach Apple.
const emulatorEnv = {
  FUNCTIONS_EMULATOR: process.env.FUNCTIONS_EMULATOR,
  FIREBASE_EMULATOR_HUB: process.env.FIREBASE_EMULATOR_HUB,
};
process.env.FUNCTIONS_EMULATOR = 'true';
process.env.FIREBASE_EMULATOR_HUB = '127.0.0.1:4400';
const pusher = createPassPusher(signing!);
assert.equal((await pusher.push('aabb')).ok, true);
pusher.close();
Object.entries(emulatorEnv).forEach(([name, value]) => {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
});

// Google Wallet: the generic object, class and save link.
const googleCards = [
  ...everyMoment.map((built) => built.card),
  build(1, '14:00', 'priya').card,
];
const objectOptions = {
  objectId: '123.object-1',
  classId: '123.waypoint_trip',
  isVoided: false,
};
const withAddress = googleCards.find((entry) =>
  entry.details.some((detail) => detail.label === 'Address'),
)!;
assert.ok(withAddress, 'a card with an address');
googleCards.forEach((entry) => {
  const object = toGenericObject(entry, objectOptions);
  const ids = object.textModulesData.map((module) => module.id);
  assert.ok(object.textModulesData.length <= 10, 'at most 10 text modules');
  assert.equal(new Set(ids).size, ids.length, 'text module ids are unique');
  entry.lines.forEach((line, index) =>
    assert.equal(
      ids.includes(`line${index + 2}`),
      line !== null,
      `line${index + 2} is there only when the card has it`,
    ),
  );
  const { uris } = object.linksModuleData;
  assert.equal(uris.at(-1)?.description, 'Open in Waypoint');
  assert.equal(uris.at(-1)?.uri, entry.link);
  assert.equal(
    uris.filter((uri) => uri.uri === entry.link).length,
    1,
    'the trip link is listed once',
  );
  assert.ok(uris.length <= 10);
  assert.equal(new Set(uris.map((uri) => uri.id)).size, uris.length);
  assert.equal(object.state, 'ACTIVE');
  assert.equal(
    object.validTimeInterval.end.date,
    new Date(entry.expiresAt).toISOString(),
  );
  assert.equal(
    object.validTimeInterval.start.date,
    new Date(entry.startsAt).toISOString(),
  );
  assert.equal(object.header.defaultValue.value, entry.main.value);
  assert.equal(object.subheader.defaultValue.value, entry.main.label);
  assert.equal(object.hexBackgroundColor, '#2E3236');
  assert.ok(!('barcode' in object) && !('heroImage' in object));
  const dump = JSON.stringify(object);
  secretValues.forEach((secret) =>
    assert.ok(!dump.includes(secret), `a Google object holds "${secret}"`),
  );
  assert.ok(!/@/.test(dump), 'an email-shaped value');
});
const addressObject = toGenericObject(withAddress, objectOptions);
const address = withAddress.details.find(
  (detail) => detail.label === 'Address',
)!;
assert.ok(
  addressObject.linksModuleData.uris.some(
    (uri) =>
      uri.description === 'Address' &&
      uri.uri ===
        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.value)}`,
  ),
  'an address is a Maps link',
);
const noUrl = toGenericObject(
  {
    ...withAddress,
    details: withAddress.details.map((detail) => ({ ...detail, url: null })),
  },
  objectOptions,
);
assert.ok(
  noUrl.linksModuleData.uris.some((uri) =>
    uri.uri.includes(encodeURIComponent(address.value)),
  ),
  'an address with no link still gets a Maps link',
);
assert.equal(
  toGenericObject(withAddress, { ...objectOptions, isVoided: true }).state,
  'INACTIVE',
);
const crowded = toGenericObject(
  {
    ...withAddress,
    details: Array.from({ length: 14 }, (_, index) => ({
      label: `Row ${index}`,
      value: `Value ${index}`,
      url: `https://example.com/${index}`,
    })),
  },
  objectOptions,
);
assert.equal(crowded.textModulesData.length, 10);
assert.equal(crowded.linksModuleData.uris.length, 10);
assert.equal(
  crowded.linksModuleData.uris.at(-1)?.description,
  'Open in Waypoint',
);

const googleClass = toGenericClass('123.waypoint_trip');
assert.equal(googleClass.id, '123.waypoint_trip');
const rows =
  googleClass.classTemplateInfo.cardTemplateOverride.cardRowTemplateInfos;
assert.equal(rows.length, 2);
assert.deepEqual(
  rows.map((row) => row.oneItem.item.firstValue.fields[0].fieldPath),
  ["object.textModulesData['line2']", "object.textModulesData['line3']"],
);
const detailPaths =
  googleClass.classTemplateInfo.detailsTemplateOverride.detailsItemInfos.map(
    (entry) => entry.item.firstValue.fields[0].fieldPath,
  );
assert.ok(
  !detailPaths.some((path) => /line[23]/.test(path)),
  'the rows are not shown twice',
);
assert.equal(detailPaths.at(-1), "object.linksModuleData.uris['open']");

const claims = buildSaveJwtClaims({
  serviceAccountEmail: 'sa@example.iam.gserviceaccount.com',
  objectId: '123.object-1',
  classId: '123.waypoint_trip',
  now: 1_800_000_999,
});
assert.deepEqual(claims, {
  iss: 'sa@example.iam.gserviceaccount.com',
  aud: 'google',
  typ: 'savetowallet',
  iat: 1_800_000,
  origins: [],
  payload: {
    genericObjects: [{ id: '123.object-1', classId: '123.waypoint_trip' }],
  },
});

// The Google settings: missing or malformed is not set up.
assert.deepEqual(
  readGoogleWalletConfig(
    '{"issuerId":"3388000000022","serviceAccountEmail":"sa@example.com"}',
  ),
  { issuerId: '3388000000022', serviceAccountEmail: 'sa@example.com' },
);
[
  null,
  '',
  'not json',
  '{"issuerId":"abc","serviceAccountEmail":"sa@example.com"}',
  '{"issuerId":"123"}',
  '{"issuerId":"123","serviceAccountEmail":"nope"}',
].forEach((raw) =>
  assert.equal(readGoogleWalletConfig(raw), null, String(raw)),
);

// The client: a 404 class is made once, an existing object is patched, a failure carries its status.
const googleConfig = { issuerId: '123', serviceAccountEmail: 'sa@example.com' };
const seen: { method: string; url: string; body: unknown }[] = [];
const replies: Record<string, number> = {};
const clientFetch = (async (url: string, init: RequestInit) => {
  const method = init.method ?? 'GET';
  seen.push({
    method,
    url,
    body: init.body ? JSON.parse(String(init.body)) : null,
  });
  const status = replies[`${method} ${new URL(url).pathname}`] ?? 200;
  return new Response(JSON.stringify({ signedJwt: 'signed.jwt.value' }), {
    status,
  });
}) as typeof fetch;
const client = createGoogleWalletClient(googleConfig, {
  fetch: clientFetch,
  getAccessToken: async () => 'token',
});
replies['PATCH /walletobjects/v1/genericClass/123.waypoint_trip'] = 404;
await client.ensureClass('123.waypoint_trip');
await client.ensureClass('123.waypoint_trip');
assert.deepEqual(
  seen.map((call) => call.method),
  ['PATCH', 'POST'],
  'a missing class is made once, an existing one is kept current',
);
assert.deepEqual(seen[0].body, toGenericClass('123.waypoint_trip'));
seen.length = 0;
delete replies['PATCH /walletobjects/v1/genericClass/123.waypoint_trip'];
await createGoogleWalletClient(googleConfig, {
  fetch: clientFetch,
  getAccessToken: async () => 'token',
}).ensureClass('123.waypoint_trip');
assert.deepEqual(
  seen.map((call) => call.method),
  ['PATCH'],
  'an existing class is patched, never read first',
);
seen.length = 0;
replies['POST /walletobjects/v1/genericObject'] = 409;
await client.upsertObject(addressObject);
assert.deepEqual(
  seen.map((call) => call.method),
  ['POST', 'PATCH'],
  'an existing object is patched',
);
seen.length = 0;
delete replies['POST /walletobjects/v1/genericObject'];
replies['PATCH /walletobjects/v1/genericObject/123.object-1'] = 404;
const syncClient = createGoogleWalletClient(googleConfig, {
  fetch: clientFetch,
  getAccessToken: async () => 'token',
});
await syncClient.syncObject({ ...addressObject, id: '123.object-1' });
assert.deepEqual(
  seen.map((call) => `${call.method} ${new URL(call.url).pathname}`),
  [
    'PATCH /walletobjects/v1/genericObject/123.object-1',
    'PATCH /walletobjects/v1/genericClass/123.waypoint_trip',
    'POST /walletobjects/v1/genericObject',
  ],
  'a missing object makes sure of its class, then is created',
);
delete replies['PATCH /walletobjects/v1/genericObject/123.object-1'];
seen.length = 0;
replies['POST /walletobjects/v1/genericObject/123.object-1/addMessage'] = 409;
await client.addMessage('123.object-1', 'Moved to 1 PM', 'm1');
assert.equal(seen.length, 1, 'a repeated message id is not an error');
delete replies['POST /walletobjects/v1/genericObject/123.object-1/addMessage'];
seen.length = 0;
await client.addMessage('123.object-1', 'Moved to 1 PM', 'm1');
assert.equal(
  seen[0].url.endsWith('/genericObject/123.object-1/addMessage'),
  true,
);
assert.deepEqual(seen[0].body, {
  message: {
    id: 'm1',
    header: 'Trip update',
    body: 'Moved to 1 PM',
    messageType: 'TEXT_AND_NOTIFY',
  },
});
assert.equal(await client.signSaveJwt(claims), 'signed.jwt.value');
assert.ok(
  seen.at(-1)!.url.includes('/serviceAccounts/sa%40example.com:signJwt'),
);
assert.deepEqual(seen.at(-1)!.body, { payload: JSON.stringify(claims) });
replies['PATCH /walletobjects/v1/genericObject/123.object-1'] = 403;
await assert.rejects(
  client.syncObject({ ...addressObject, id: '123.object-1' }),
  (error) => error instanceof GoogleWalletError && error.status === 403,
);
await assert.rejects(
  createGoogleWalletClient(googleConfig, {
    fetch: clientFetch,
    getAccessToken: () => new Promise<string>(() => {}),
    timeoutMs: 20,
  }).ensureClass('123.other_class'),
  (error) => error instanceof GoogleWalletError && error.status === 0,
  'a token that never arrives is a failed call',
);

// Emulators make no Google call and sign nothing real.
process.env.FUNCTIONS_EMULATOR = 'true';
process.env.FIREBASE_EMULATOR_HUB = '127.0.0.1:4400';
const offline = createGoogleWalletClient(googleConfig, {
  fetch: (async () => {
    throw new Error('the emulator reached the network');
  }) as typeof fetch,
  getAccessToken: async () => {
    throw new Error('the emulator asked for a token');
  },
});
await offline.ensureClass('123.waypoint_trip');
await offline.upsertObject(addressObject);
await offline.syncObject(addressObject);
await offline.addMessage('123.object-1', 'x', 'm1');
const offlineJwt = await offline.signSaveJwt(claims);
const [offlineHeader, offlineClaims, offlineTail] = offlineJwt.split('.');
assert.deepEqual(
  JSON.parse(Buffer.from(offlineHeader, 'base64url').toString()),
  { alg: 'none' },
);
assert.deepEqual(
  JSON.parse(Buffer.from(offlineClaims, 'base64url').toString()),
  claims,
);
assert.equal(offlineTail, 'emulator');
Object.entries(emulatorEnv).forEach(([name, value]) => {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
});

// The stored record: top-level lastMessage first, Apple's as a fallback, Google-only and empty records.
const recordData = {
  tripId: 'phoenix',
  uid: 'jordan',
  apple: { serial: 's1', updatedAt: 5, lastMessage: 'old' },
};
assert.equal(readStoredCard('c', recordData)?.lastMessage, 'old');
assert.equal(
  readStoredCard('c', { ...recordData, lastMessage: 'new' })?.lastMessage,
  'new',
);
const googleOnly = readStoredCard('c', {
  tripId: 'phoenix',
  uid: 'jordan',
  apple: null,
  google: { objectId: '123.object-1' },
  lastMessage: 'hi',
})!;
assert.equal(googleOnly.serial, null);
assert.deepEqual(googleOnly.google, {
  objectId: '123.object-1',
  pendingSince: null,
  pendingMessage: null,
});
assert.deepEqual(
  readStoredCard('c', {
    tripId: 'phoenix',
    uid: 'jordan',
    google: {
      objectId: '123.object-1',
      pendingSince: 7,
      pendingMessage: { id: 'm1', text: 'Moved' },
    },
  })?.google,
  {
    objectId: '123.object-1',
    pendingSince: 7,
    pendingMessage: { id: 'm1', text: 'Moved' },
  },
);
assert.equal(
  readStoredCard('c', {
    tripId: 'phoenix',
    uid: 'jordan',
    google: { objectId: 'o', pendingMessage: { id: 'm1', text: '' } },
  })?.google?.pendingMessage,
  null,
  'a message needs both its id and its text',
);
assert.equal(googleOnly.lastMessage, 'hi');
assert.equal(
  readStoredCard('c', {
    tripId: 'phoenix',
    uid: 'jordan',
    apple: null,
    google: null,
  }),
  null,
);
assert.deepEqual(readStoredCard('c', recordData)?.google, null);

// The refresher with Google: a Google-only card patches once, messages only when one is new, and never pushes.
Object.assign(world, { input: baseInput(), isVoided: false, now: T0 });
const googleRecord = async (): Promise<StoredCard> => ({
  ...(await makeRecord()),
  serial: null,
  google: {
    objectId: '123.object-1',
    pendingSince: null,
    pendingMessage: null,
  },
});
const gCard = await googleRecord();
const gTacos = world.input.events.find((event) => event.id === 'Tacos Chiwas')!;
gTacos.startTime = '12:45';
gCard.dirtySince = T0;
const gRun = await run(gCard, T0 + 3 * 60_000);
assert.equal(gRun.result, 'updated');
assert.deepEqual(gRun.pushes, [], 'no Apple push for a Google-only card');
assert.equal(googleCalls.patched.length, 1);
assert.equal(googleCalls.patched[0].id, '123.object-1');
assert.equal(googleCalls.messages.length, 1);
assert.equal(googleCalls.messages[0].text, 'Tacos Chiwas moved to 12:45 PM');
assert.equal(gCard.lastMessage, 'Tacos Chiwas moved to 12:45 PM');
// A change with no message to send patches without one.
Object.assign(world, { input: baseInput(), isVoided: false });
const quiet = await googleRecord();
world.input.trip.title = 'Phoenix Weekend 4';
quiet.dirtySince = T0;
googleCalls.patched.length = 0;
googleCalls.messages.length = 0;
assert.equal((await run(quiet, T0 + 20 * 60_000)).result, 'updated');
assert.equal(googleCalls.patched.length, 1);
assert.equal(googleCalls.messages.length, 0, 'no message when none is new');
// Google refusing never fails the refresh.
const failing = await googleRecord();
world.input.trip.title = 'Phoenix Weekend 5';
googleCalls.failWith = 503;
failing.dirtySince = T0;
assert.equal((await run(failing, T0 + 40 * 60_000)).result, 'updated');
googleCalls.failWith = null;
// A card with both wallets does both.
const both = {
  ...(await makeRecord()),
  google: {
    objectId: '123.object-1',
    pendingSince: null,
    pendingMessage: null,
  },
};
world.input.trip.title = 'Phoenix Weekend 6';
both.dirtySince = T0;
googleCalls.patched.length = 0;
const bothRun = await run(both, T0 + 60 * 60_000);
assert.equal(bothRun.result, 'updated');
assert.deepEqual(bothRun.pushes, ['aabb']);
assert.equal(googleCalls.patched.length, 1);
assert.equal(
  both.updatedAt,
  T0 + 60 * 60_000,
  'the Apple stamp moves with a both-wallets card',
);

// A Google failure leaves the change pending; a later run with nothing new retries it with the same message id.
Object.assign(world, { input: baseInput(), isVoided: false, now: T0 });
const retrying = await googleRecord();
world.input.events.find((event) => event.id === 'Tacos Chiwas')!.startTime =
  '12:45';
retrying.dirtySince = T0;
googleCalls.patched.length = 0;
googleCalls.messages.length = 0;
googleCalls.settled.length = 0;
googleCalls.failWith = 503;
const failedRun = await run(retrying, T0 + 3 * 60_000);
assert.equal(failedRun.result, 'updated');
assert.deepEqual(googleCalls.settled, ['FAILED']);
assert.equal(retrying.google?.pendingSince, T0 + 3 * 60_000);
assert.equal(
  retrying.google?.pendingMessage?.text,
  'Tacos Chiwas moved to 12:45 PM',
);
assert.equal(
  retrying.dirtySince,
  T0 + 3 * 60_000,
  'a failure marks the card so the next run after the wait retries',
);
googleCalls.failWith = null;
const pendingId = retrying.google!.pendingMessage!.id;
const retried = await run(retrying, T0 + 9 * 60_000);
assert.equal(
  retried.result,
  'updated',
  'a pending change syncs on an unchanged card',
);
assert.deepEqual(retried.pushes, [], 'no Apple push for a retry');
assert.equal(googleCalls.patched.length, 1);
assert.deepEqual(googleCalls.messages, [
  {
    objectId: '123.object-1',
    text: 'Tacos Chiwas moved to 12:45 PM',
    id: pendingId,
  },
]);
assert.deepEqual(googleCalls.settled, ['FAILED', 'SYNCED']);
assert.equal(retrying.google?.pendingSince, null);
assert.equal(retrying.google?.pendingMessage, null);
assert.equal(
  (await run(retrying, T0 + 15 * 60_000)).result,
  'unchanged',
  'nothing pending, nothing to send',
);

// A newer message replaces a pending one.
Object.assign(world, { input: baseInput(), isVoided: false, now: T0 });
const replacing = await googleRecord();
replacing.google!.pendingSince = T0 - 60_000;
replacing.google!.pendingMessage = { id: 'mold', text: 'Old news' };
world.input.events.find((event) => event.id === 'Tacos Chiwas')!.startTime =
  '12:50';
replacing.dirtySince = T0;
googleCalls.messages.length = 0;
await run(replacing, T0 + 3 * 60_000);
assert.deepEqual(
  googleCalls.messages.map((message) => message.text),
  ['Tacos Chiwas moved to 12:50 PM'],
  'the newer message is the one sent',
);
assert.notEqual(googleCalls.messages[0].id, 'mold');

// Settling: only the attempt that started from the current mark may end it.
const mark = { pendingSince: 100, dirtySince: null };
assert.equal(settleGooglePatch(mark, 99, 'SYNCED', 200), null, 'a newer mark');
assert.deepEqual(settleGooglePatch(mark, 100, 'SYNCED', 200), {
  'google.pendingSince': null,
  'google.pendingMessage': null,
});
assert.deepEqual(settleGooglePatch(mark, 100, 'FAILED', 200), {
  dirtySince: 200,
});
assert.deepEqual(
  settleGooglePatch({ pendingSince: 100, dirtySince: 150 }, 100, 'FAILED', 200),
  { dirtySince: 150 },
  'an existing mark is kept',
);
assert.deepEqual(settleGooglePatch(mark, 100, 'FAILED', 100 + DAY + 1), {
  'google.pendingSince': null,
  'google.pendingMessage': null,
});

// An add for one wallet never overwrites what the other wallet has still to see.
const freshState = {
  cardHash: 'new',
  watched: [] as WatchedEvent[],
  lastMessage: 'fresh message',
  nextChangeAt: 500,
};
const previousState = {
  cardHash: 'old',
  watched: [{ eventId: 'e' }],
  lastMessage: 'old message',
  nextChangeAt: 400,
  dirtySince: null,
};
assert.deepEqual(
  addedCardState({
    previous: previousState,
    fresh: freshState,
    hasOtherWallet: false,
    now: 1_000_000,
  }),
  { ...freshState, dirtySince: null },
);
assert.deepEqual(
  addedCardState({
    previous: { ...previousState, cardHash: 'new' },
    fresh: freshState,
    hasOtherWallet: true,
    now: 1_000_000,
  }),
  {
    cardHash: 'new',
    watched: previousState.watched,
    lastMessage: 'old message',
    nextChangeAt: 400,
    dirtySince: null,
  },
  'the same hash changes nothing',
);
const keptOld = addedCardState({
  previous: previousState,
  fresh: freshState,
  hasOtherWallet: true,
  now: 1_000_000,
});
assert.equal(keptOld.cardHash, 'old');
assert.equal(keptOld.watched, previousState.watched);
assert.equal(keptOld.dirtySince, 1_000_000 - SETTLE_MS);
assert.equal(
  addedCardState({
    previous: { ...previousState, dirtySince: 42 },
    fresh: freshState,
    hasOtherWallet: true,
    now: 1_000_000,
  }).dirtySince,
  42,
  'an existing mark is kept',
);

console.log('Waypoint wallet card checks passed.');
