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
import { getDownloadUrl } from '../../functions/src/apps/waypoint/wallet/getWaypointWalletCard.ts';
import {
  buildTripCard,
  type BuiltTripCard,
  type TripCardInput,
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
  'As of',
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
  { label: 'As of', value: 'Fri, Mar 12, 6:00 AM', url: null },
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
  ['Photo album', 'Open in Waypoint', 'As of'],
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
const pass = buildPassJson(
  nowCard.card,
  rawSigning,
  'serial-1',
  nowCard.nextItemAt,
);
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

const files = buildPassFiles(nowCard.card, signing!, 'serial-1', null);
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
const zipped = await buildApplePass(nowCard.card, signing!, 'serial-1', null);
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

console.log('Waypoint wallet card checks passed.');
