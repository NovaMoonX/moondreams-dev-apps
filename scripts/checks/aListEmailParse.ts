import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { withoutStyleRules as appWithoutStyleRules } from '../../src/utils/emailUtils.ts';
import {
  excerptOf,
  htmlToText,
  snippetOf,
  withoutStyleRules as serverWithoutStyleRules,
  withoutEmailAddresses,
  withoutImageMarks,
} from '../../functions/src/email/emailUtils.ts';
import {
  isForwardingConfirmation,
  readConfirmation,
} from '../../functions/src/email/forwardingConfirmation.ts';
import {
  buildTicket,
  findAttachTarget,
  findCancelTarget,
  weighCancelCandidates,
  findUsualTaxRate,
  refundKey,
  ticketsLeftAfterRefund,
  localShowtimeToEpoch,
  normalizeTheatreName,
  reconcileAmounts,
} from '../../functions/src/apps/a-list/email/emailMatching.ts';
import { prepareAiPrompt } from '../../functions/src/apps/a-list/email/readAmcEmailWithAi.ts';
import {
  isFromAmc,
  looksLikeAmcOrder,
  parseAmcEmail,
  withoutMemberDetails,
  withoutPaymentLines,
  type AmcCancellation,
} from '../../functions/src/apps/a-list/email/parseAmcEmail.ts';

const readFixture = (name: string) => {
  const raw = readFileSync(
    new URL(`../a-list/emailFixtures/${name}.txt`, import.meta.url),
    'utf8',
  );
  const [head, ...rest] = raw.split(/\n\n/);
  const header = (key: string) =>
    new RegExp(`^${key}: (.*)$`, 'm').exec(head)?.[1] ?? '';
  return {
    from: header('From'),
    subject: header('Subject'),
    text: rest.join('\n\n'),
  };
};

const local = (
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
) => ({ year, month, day, hour, minute });

const reservations = [
  {
    name: 'reservation',
    confirmation: '0195443676',
    title: 'Focker In-Law',
    contentRating: 'PG-13',
    showtimeLocal: local(2026, 11, 25, 16, 15),
    theatreName: 'AMC Park Place 16',
    auditorium: '9',
    seats: 'F7',
    ticketCount: 1,
    ticketKind: 'ADULT',
    ticketPriceCents: 1449,
    feeWaivedCents: 269,
    format: null,
  },
  {
    name: 'reservation-two-tickets',
    confirmation: '0188120457',
    title: 'Wicked: For Good',
    contentRating: 'PG',
    showtimeLocal: local(2026, 12, 6, 11, 5),
    theatreName: 'AMC Southlake 24',
    auditorium: '14',
    seats: 'C5, C6',
    ticketCount: 2,
    ticketKind: 'ADULT',
    ticketPriceCents: 1449,
    feeWaivedCents: 269,
    format: null,
  },
  {
    name: 'reservation-dolby-24h',
    confirmation: '0191009922',
    title: 'Project Hail Mary',
    contentRating: 'PG-13',
    showtimeLocal: local(2026, 11, 27, 19, 40),
    theatreName: 'AMC Dine-In Rosedale 18',
    auditorium: '3',
    seats: 'H10',
    ticketCount: 1,
    ticketKind: 'ADULT',
    ticketPriceCents: 2049,
    feeWaivedCents: 269,
    format: 'DOLBY_CINEMA',
  },
  {
    name: 'reservation-forwarded',
    confirmation: '0177700123',
    title: 'Mercy Rule',
    contentRating: 'R',
    showtimeLocal: local(2026, 11, 29, 19, 30),
    theatreName: 'AMC Classic Bellevue 12',
    auditorium: '5',
    seats: 'D4',
    ticketCount: 1,
    ticketKind: 'ADULT',
    ticketPriceCents: 1199,
    feeWaivedCents: 269,
    format: null,
  },
  {
    name: 'reservation-entourage-raw',
    confirmation: '0172635494',
    title: 'Avengers: Doomsday',
    contentRating: null,
    showtimeLocal: local(2026, 12, 20, 12, 45),
    theatreName: 'AMC Southpoint 17',
    auditorium: '7',
    seats: 'F5',
    ticketCount: 1,
    ticketKind: 'ADULT',
    ticketPriceCents: 1309,
    feeWaivedCents: 269,
    format: null,
  },
  {
    name: 'reservation-paid-raw',
    confirmation: '0503528152',
    title: 'OVERLORD: The Sacred Kingdom',
    contentRating: null,
    showtimeLocal: local(2024, 11, 15, 22, 10),
    theatreName: 'AMC Indianapolis 17',
    auditorium: '8',
    seats: 'D3',
    ticketCount: 1,
    ticketKind: 'ADULT',
    ticketPriceCents: 1399,
    feeWaivedCents: 0,
    format: null,
  },
];

reservations.forEach(({ name, ...expected }) => {
  const mail = readFixture(name);
  assert.ok(isFromAmc(mail.from, mail.text), `${name}: from AMC`);
  assert.deepEqual(
    parseAmcEmail(mail.text),
    { kind: 'reservation', ...expected },
    name,
  );
});

// AMC's own text puts a tracking link before the number; a hand-forward from Gmail writes one after it and a picture mark beside the title.
const paidOrder = readFixture('reservation-paid-raw');
const paidByGmail = paidOrder.text
  .replace(/^https?:\/\/\S+\s*$/gm, '')
  .replace(
    '0503528152',
    '0503528152 <https://click.email.amctheatres.com/?qs=x>',
  )
  .replace(
    'OVERLORD: The Sacred Kingdom',
    'OVERLORD: The Sacred Kingdom [image: Rating]',
  );
assert.deepEqual(
  parseAmcEmail(withoutImageMarks(paidByGmail)),
  parseAmcEmail(paidOrder.text),
  'a hand-forwarded order reads as the original',
);

// Only a line that is just the language goes; a title that holds such a word stays, and a language line under the showtime is never the theater.
const shaped = (lines: string[]) =>
  parseAmcEmail(
    ['Ticket Confirmation#: 0172635494', ...lines, 'Auditorium: 7'].join('\n'),
  );
assert.equal(
  shaped(['The Dubbed Project', '12:45 PM 12/20/2026', 'AMC Southpoint 17'])
    ?.title,
  'The Dubbed Project',
);
assert.equal(
  shaped([
    'Spirited Away',
    '12:45 PM 12/20/2026',
    'Japanese Spoken with English Subtitles',
    'AMC Southpoint 17',
  ])?.theatreName,
  'AMC Southpoint 17',
);

const cancellation = readFixture('cancellation');
assert.ok(isFromAmc(cancellation.from, cancellation.text));
assert.deepEqual(parseAmcEmail(cancellation.text), {
  kind: 'cancellation',
  confirmation: '0134540696',
  orderNumber: '1275187838',
  refundDate: '11/13/2026',
  title: 'How to Rob a Bank',
  showtimeLocal: local(2026, 11, 13, 18, 50),
  theatreName: 'AMC Chattanooga 18',
  refundedCount: 1,
});

// AMC's A-List cancellation: a paragraph above the order, a rating on its own line and a 24-hour time.
const refundDetails = readFixture('cancellation-refund-details');
assert.ok(isFromAmc(refundDetails.from, refundDetails.text));
assert.deepEqual(parseAmcEmail(refundDetails.text), {
  kind: 'cancellation',
  confirmation: '0172635494',
  orderNumber: '1277311477',
  refundDate: '12/14/2026',
  title: 'Avengers: Doomsday',
  showtimeLocal: local(2026, 12, 20, 12, 45),
  theatreName: 'AMC Southpoint 17',
  refundedCount: 1,
});

// Gmail writes each picture as "[image: …]" when it forwards; the intake drops those marks before reading.
const gmailForwarded = readFixture('cancellation-gmail-forwarded');
assert.ok(isFromAmc(gmailForwarded.from, gmailForwarded.text));
assert.deepEqual(parseAmcEmail(withoutImageMarks(gmailForwarded.text)), {
  kind: 'cancellation',
  confirmation: '0195443676',
  orderNumber: '1281639600',
  refundDate: '11/25/2026',
  title: 'Focker In-Law',
  showtimeLocal: local(2026, 11, 25, 16, 15),
  theatreName: 'AMC Park Place 16',
  refundedCount: 1,
});

const partial = readFixture('cancellation-partial');
assert.deepEqual(parseAmcEmail(partial.text), {
  kind: 'cancellation',
  confirmation: '0188120457',
  orderNumber: '1275187999',
  refundDate: '11/23/2026',
  title: 'Wicked: For Good',
  showtimeLocal: local(2026, 12, 6, 11, 5),
  theatreName: 'AMC Southlake 24',
  refundedCount: 1,
});
assert.equal(ticketsLeftAfterRefund(2, 1), 1, 'one of two refunded');
assert.equal(ticketsLeftAfterRefund(2, 2), null, 'both refunded');
assert.equal(
  ticketsLeftAfterRefund(1, 1),
  null,
  'the last ticket is a full refund',
);
assert.equal(ticketsLeftAfterRefund(2, null), null, 'no count given');
assert.equal(
  ticketsLeftAfterRefund(null, 1),
  null,
  'no count held: the whole reservation',
);

const partialRead = parseAmcEmail(partial.text) as AmcCancellation;
const duplicate = readFixture('cancellation-partial-duplicate');
const duplicateRead = parseAmcEmail(duplicate.text) as AmcCancellation;
assert.equal(refundKey(partialRead), '1275187999', 'the order number');
assert.equal(
  refundKey(duplicateRead),
  refundKey(partialRead),
  'a second copy of the same refund email counts under the same key',
);
assert.equal(
  refundKey({ ...partialRead, orderNumber: null }),
  '0188120457-1-11/23/2026',
  'no order number: confirmation, count and refund date',
);
assert.equal(
  refundKey({ ...partialRead, orderNumber: null, refundDate: null }),
  '0188120457-1',
  'no refund date: confirmation and count, so a re-sent copy matches',
);
assert.equal(
  ticketsLeftAfterRefund(2, 0),
  null,
  'nothing refunded is not a partial refund',
);
// A viewing holding 2 tickets keeps 1 after the first copy; the copy finds its key already counted.
const afterFirst = {
  amcTicketCount: ticketsLeftAfterRefund(2, partialRead.refundedCount),
  amcRefundedOrders: [refundKey(partialRead)],
};
assert.equal(afterFirst.amcTicketCount, 1, 'a partial refund keeps one');
assert.ok(
  afterFirst.amcRefundedOrders.includes(refundKey(duplicateRead)),
  'a duplicate partial refund is already handled',
);
assert.equal(
  ticketsLeftAfterRefund(afterFirst.amcTicketCount, partialRead.refundedCount),
  null,
  'a different refund of the last ticket removes the showing',
);

const marketing = readFixture('marketing');
assert.ok(isFromAmc(marketing.from, marketing.text));
assert.equal(parseAmcEmail(marketing.text), null, 'marketing: no reading');
assert.equal(
  looksLikeAmcOrder(marketing.text),
  false,
  'marketing: not an order',
);

const unrelated = readFixture('unrelated');
assert.equal(isFromAmc(unrelated.from, unrelated.text), false);
assert.equal(looksLikeAmcOrder(unrelated.text), false);

const lookalike = readFixture('lookalike');
assert.equal(
  isFromAmc(lookalike.from, lookalike.text),
  false,
  'lookalike: not AMC',
);

const forwarded = readFixture('reservation-forwarded');
assert.equal(
  isFromAmc(forwarded.from, ''),
  false,
  'a member sender alone is not AMC',
);

const asHtml = readFixture('reservation')
  .text.split('\n')
  .map((line) => `<tr><td>${line.replace(/: /, ':</td><td>')}</td></tr>`)
  .join('');
assert.equal(
  (
    parseAmcEmail(htmlToText(`<table>${asHtml}</table>`)) as {
      confirmation?: string;
    }
  )?.confirmation,
  '0195443676',
  'html table layout',
);

[readFixture('reservation'), cancellation].forEach(({ text }) => {
  const kept = withoutMemberDetails(text);
  ['Stephon', 'Ricks', '1101000550808436'].forEach((secret) =>
    assert.ok(!kept.includes(secret), `private detail kept: ${secret}`),
  );
});
assert.ok(
  withoutMemberDetails(readFixture('reservation').text).includes(
    'Focker In-Law',
  ),
);
const bodyTitle = withoutMemberDetails(
  'Hi Alex,\nThe Wild Robot\nAlexander Hamilton\nSam Doe\n',
  'Your tickets for The Wild Robot',
);
assert.ok(
  bodyTitle.includes('The Wild Robot\n'),
  'a title the subject holds stays',
);
['Alexander', 'Hamilton', 'Doe'].forEach((secret) =>
  assert.ok(
    !bodyTitle.includes(secret),
    `a nickname greeting still strips: ${secret}`,
  ),
);
const nameSubject = 'Alexander Hamilton, your AMC tickets';
const nameBody =
  'Hi Alex,\nAlexander Hamilton\nALEXANDER J. HAMILTON\nThe Wild Robot\n';
const keptSubjectLine = withoutMemberDetails(
  nameSubject,
  nameSubject,
  nameBody,
);
const keptBody = withoutMemberDetails(nameBody, nameSubject);
['Alexander', 'Hamilton', 'Alex,'].forEach((secret) =>
  assert.ok(
    !keptSubjectLine.includes(secret) && !keptBody.includes(secret),
    `a name in the subject is removed from both: ${secret}`,
  ),
);
assert.ok(
  keptSubjectLine.includes('your AMC tickets'),
  'the rest of the subject stays',
);
assert.ok(
  !withoutMemberDetails('Hi Sam,\nALEXANDER J. HAMILTON\n').includes(
    'HAMILTON',
  ),
  'an all-caps name with an initial goes',
);
const fwdSubject = 'Fwd: Alexander Hamilton, your AMC tickets';
assert.ok(
  !withoutMemberDetails(fwdSubject, fwdSubject, 'Body only').includes(
    'Hamilton',
  ),
  'a forwarded subject still gives the name',
);
assert.equal(
  withoutPaymentLines(
    'Total $16.76\nVisa ending in 4242\nBilling ZIP 10023\nSeat F7',
  ).replace(/\s+/g, ' '),
  'Total $16.76 Seat F7',
  'how the order was paid is not kept',
);
assert.ok(
  withoutMemberDetails('Hello, your tickets for Hello Dolly', '').includes(
    'Hello Dolly',
  ),
  'a greeting word is never taken for a name',
);
assert.ok(
  withoutMemberDetails(
    'Seats\nAMC Lincoln Square 13\n',
    'Your tickets',
  ).includes('AMC Lincoln Square'),
  'a theater line stays',
);
assert.ok(
  withoutMemberDetails('Hello AMC,\nYour AMC order').includes('Your AMC order'),
  'a greeting to AMC never strips AMC',
);

[readFixture('reservation'), cancellation].forEach(({ subject, text }) => {
  const prompt = prepareAiPrompt(`${subject} Stephon <s@example.com>`, text);
  ['Stephon', 'Ricks', '1101000550808436', 's@example.com'].forEach((secret) =>
    assert.ok(!prompt.includes(secret), `private detail sent to AI: ${secret}`),
  );
});

const unknown = readFixture('unknown-layout');
assert.equal(
  parseAmcEmail(unknown.text),
  null,
  'an unknown layout is not read by pattern',
);
const unknownPrompt = prepareAiPrompt(unknown.subject, unknown.text);
['Stephon', 'Ricks', '1101 0005 5080 8436', '1101000550808436'].forEach(
  (secret) =>
    assert.ok(
      !unknownPrompt.includes(secret),
      `unknown layout: private detail sent to AI: ${secret}`,
    ),
);
assert.ok(
  unknownPrompt.includes('Focker In-Law'),
  'unknown layout: the title stays',
);
assert.ok(
  unknownPrompt.includes('0195443676'),
  'unknown layout: the confirmation stays',
);
const subjectTitle = prepareAiPrompt(
  'Wicked Wonders',
  'Wicked Wonders\nPat Jones\nAMC Park Place 16',
);
assert.ok(
  subjectTitle.includes('Wicked Wonders\n') &&
    !subjectTitle.includes('Pat Jones'),
  'a title line the subject holds is kept, a name line is not',
);

const chicago = 'America/Chicago';
assert.equal(
  localShowtimeToEpoch(local(2026, 11, 25, 16, 15), chicago),
  Date.UTC(2026, 10, 25, 22, 15),
  'CST showtime',
);
assert.equal(
  localShowtimeToEpoch(local(2026, 7, 4, 19, 0), chicago),
  Date.UTC(2026, 6, 5, 0, 0),
  'CDT showtime',
);
assert.equal(
  normalizeTheatreName('AMC Park Place 16'),
  normalizeTheatreName('Park Place 16'),
);

assert.deepEqual(
  reconcileAmounts({
    emailPriceCents: 1449,
    amc: { priceCents: 1449, taxCents: 112 },
    usualTaxRate: 0.0875,
  }),
  { priceCents: 1449, taxCents: 112 },
  'email price is AMC price',
);
assert.deepEqual(
  reconcileAmounts({
    emailPriceCents: 1561,
    amc: { priceCents: 1449, taxCents: 112 },
    usualTaxRate: 0.0875,
  }),
  { priceCents: 1449, taxCents: 112 },
  'email price includes AMC tax',
);
assert.deepEqual(
  reconcileAmounts({
    emailPriceCents: 1450,
    amc: { priceCents: 1449, taxCents: null },
    usualTaxRate: 0.1,
  }),
  { priceCents: 1449, taxCents: 145 },
  'within a cent, no AMC tax: usual rate',
);
assert.deepEqual(
  reconcileAmounts({
    emailPriceCents: 1200,
    amc: { priceCents: 1449, taxCents: 112 },
    usualTaxRate: 0.0875,
  }),
  { priceCents: 1200, taxCents: 105 },
  'neither matches: the email price and the usual rate',
);
assert.deepEqual(
  reconcileAmounts({ emailPriceCents: 1449, amc: null, usualTaxRate: null }),
  { priceCents: 1449, taxCents: 0 },
  'nothing else known',
);
assert.deepEqual(
  reconcileAmounts({
    emailPriceCents: null,
    amc: { priceCents: 1449, taxCents: 112 },
    usualTaxRate: null,
  }),
  { priceCents: 1449, taxCents: 112 },
  'no email price: AMC lists it',
);
assert.equal(
  reconcileAmounts({ emailPriceCents: null, amc: null, usualTaxRate: 0.1 }),
  null,
  'no price anywhere',
);

const ticket = buildTicket({
  amounts: { priceCents: 1449, taxCents: 112 },
  format: 'STANDARD',
  standardPriceCents: 1449,
  feeAvoidedCents: 269,
});
assert.deepEqual(ticket, {
  entryMode: 'ITEMIZED',
  format: 'STANDARD',
  priceCents: 1449,
  standardPriceCents: null,
  feeAvoidedCents: 269,
  taxRate: 0.0773,
  taxCents: 112,
  taxChoice: null,
  totalCents: 1830,
});
assert.equal(
  buildTicket({
    amounts: null,
    format: 'IMAX',
    standardPriceCents: null,
    feeAvoidedCents: 0,
  }),
  null,
);

const park = {
  theatreId: '2087',
  name: 'AMC Park Place 16',
  city: null,
  state: null,
  timeZone: null,
};
const at = Date.UTC(2026, 10, 25, 22, 15);
const base = {
  id: 'v1',
  movieKey: 'tmdb-1',
  movie: { title: 'Focker In-Law' },
  showtimeAt: at,
  status: 'PLANNED' as const,
  ticket: null,
  theatre: park,
  amcConfirmation: null,
};
const reservation = {
  movieKey: 'tmdb-1',
  title: 'Focker In-Law',
  theatre: park,
  showtimeAt: at,
};
assert.equal(findAttachTarget([base], reservation)?.id, 'v1', 'exact');
assert.equal(
  findAttachTarget([{ ...base, showtimeAt: at + 44 * 60_000 }], reservation)
    ?.id,
  'v1',
  'within 45 minutes',
);
assert.equal(
  findAttachTarget([{ ...base, showtimeAt: at + 46 * 60_000 }], reservation),
  null,
  'past 45 minutes',
);
assert.equal(
  findAttachTarget(
    [{ ...base, movieKey: 'manual-x', movie: { title: 'Focker In-Law 2' } }],
    reservation,
  ),
  null,
  'a sequel is another movie',
);
assert.equal(
  findAttachTarget(
    [{ ...base, movieKey: 'manual-x', movie: { title: 'focker in-law' } }],
    reservation,
  )?.id,
  'v1',
  'same title, another key',
);
assert.equal(
  findAttachTarget([{ ...base, ticket: {} as never }], reservation),
  null,
  'already has a ticket',
);
assert.equal(
  findAttachTarget(
    [
      {
        ...base,
        theatre: { ...park, theatreId: '9', name: 'AMC Elsewhere 8' },
      },
    ],
    reservation,
  ),
  null,
  'another theater',
);
assert.equal(
  findAttachTarget(
    [{ ...base, theatre: { ...park, theatreId: 'manual-1' } }],
    reservation,
  )?.id,
  'v1',
  'typed theater with the same name',
);
assert.equal(
  findAttachTarget(
    [
      { ...base, id: 'far', showtimeAt: at + 40 * 60_000 },
      { ...base, id: 'near', showtimeAt: at + 10 * 60_000 },
    ],
    reservation,
  )?.id,
  'near',
  'nearest wins',
);
assert.equal(
  findAttachTarget([{ ...base, status: 'SEEN' }], reservation),
  null,
  'seen showings are left alone',
);

const cancel = {
  confirmation: '0195443676',
  title: 'Focker In-Law',
  theatre: { theatreId: '2087', name: 'Park Place 16' },
  showtimeAt: at,
};
const paid = { ...base, ticket: {} as never };
assert.equal(
  findCancelTarget(
    [
      {
        ...paid,
        id: 'a',
        amcConfirmation: '0195443676',
        showtimeAt: at + 9 * 3_600_000,
      },
    ],
    cancel,
  )?.id,
  'a',
  'by confirmation, whatever the time',
);
assert.equal(
  findCancelTarget([paid], cancel)?.id,
  'v1',
  'by title, theater and time',
);
assert.equal(
  findCancelTarget([{ ...paid, showtimeAt: at + 6 * 60_000 }], cancel),
  null,
  'past five minutes',
);
assert.equal(
  findCancelTarget([base], cancel)?.id,
  'v1',
  'a showing planned in the app with no ticket yet is still the one canceled',
);
assert.equal(
  findCancelTarget([{ ...paid, amcConfirmation: '0999999999' }], cancel),
  null,
  'a showing that holds another confirmation is not canceled by a guess',
);
assert.equal(
  findCancelTarget(
    [{ ...paid, status: 'SEEN', amcConfirmation: '0195443676' }],
    cancel,
  ),
  null,
  'a seen showing is left alone',
);

assert.equal(
  findCancelTarget([{ ...paid, movie: { title: 'Focker In-Law' } }], {
    ...cancel,
    title: 'Focker In-Law Fan Event',
  })?.id,
  'v1',
  "the one showing at that theater and time, its title inside the email's",
);
assert.equal(
  findCancelTarget(
    [paid, { ...paid, id: 'v2', movie: { title: 'Focker In-Law Fan' } }],
    {
      ...cancel,
      title: 'Focker In-Law Fan Event',
    },
  ),
  null,
  'two loose fits: neither is taken',
);
assert.equal(
  findCancelTarget([{ ...paid, movie: { title: 'Focker In-Law' } }], {
    ...cancel,
    title: 'Focker In-Law 2',
  }),
  null,
  'a sequel is never a loose fit',
);
assert.equal(
  findCancelTarget([{ ...paid, movie: { title: 'Avengers' } }], {
    ...cancel,
    title: 'Avengers Doomsday',
  }),
  null,
  'nor is a subtitle',
);
{
  const saved = Object.fromEntries(
    Object.entries(paid).filter(([key]) => key !== 'amcConfirmation'),
  ) as typeof paid;
  assert.equal(
    findCancelTarget([saved], cancel)?.id,
    'v1',
    'a showing saved before confirmation numbers were kept lacks the key, and still matches',
  );
  const withoutTheatre = Object.fromEntries(
    Object.entries(paid).filter(([key]) => key !== 'theatre'),
  ) as typeof paid;
  assert.equal(
    weighCancelCandidates([withoutTheatre], cancel).candidates[0]?.verdict,
    'No theater set',
    'a showing saved before theaters existed is weighed, not a crash',
  );
}
assert.equal(
  findCancelTarget([{ ...paid, movie: { title: 'Wicked' } }], cancel),
  null,
  'another movie at the same time is left alone',
);
{
  const weighed = weighCancelCandidates(
    [
      paid,
      { ...paid, id: 'v2', amcConfirmation: '0999999999' },
      { ...paid, id: 'v3', theatre: null },
      { ...paid, id: 'v4', showtimeAt: at + 3 * 3_600_000 },
    ],
    cancel,
  );
  assert.equal(weighed.target?.id, 'v1');
  assert.deepEqual(
    weighed.candidates.map(({ viewingId, verdict, isChosen }) => [
      viewingId,
      verdict,
      isChosen,
    ]),
    [
      ['v1', 'Same movie, theater and time', true],
      ['v2', 'Holds another confirmation (#0999999999)', false],
      ['v3', 'No theater set', false],
      ['v4', 'Starts 180 min apart', false],
    ],
    'every showing weighed says why',
  );
}
const laserCancel = parseAmcEmail(
  cancellation.text.replace(
    'How to Rob a Bank R',
    'How to Rob a Bank R\nLaser at AMC',
  ),
) as AmcCancellation;
assert.equal(
  laserCancel.title,
  'How to Rob a Bank',
  'Laser at AMC is not part of the title',
);
assert.equal(
  (
    parseAmcEmail(
      cancellation.text.replace(
        'How to Rob a Bank R',
        'How to Rob a Bank R\nIMAX with Laser at AMC',
      ),
    ) as AmcCancellation
  ).title,
  'How to Rob a Bank',
  "a premium format is not part of a cancellation's title",
);

const tax = (rate: number | null, showtimeAt: number, theatre = park) => ({
  showtimeAt,
  theatre,
  ticket: { taxRate: rate } as never,
});
assert.equal(
  findUsualTaxRate([tax(0.07, 1), tax(0.08, 3), tax(0.09, 2)], park),
  0.08,
  'the most recent ticket there',
);
assert.equal(findUsualTaxRate([tax(null, 5), tax(0.07, 1)], park), 0.07);
assert.equal(
  findUsualTaxRate(
    [tax(0.07, 1, { ...park, theatreId: '9', name: 'AMC Elsewhere 8' })],
    park,
  ),
  0.07,
  'another theater: the most recent rate anywhere',
);
assert.equal(
  findUsualTaxRate([tax(0.07, 1), tax(0.07, 2), tax(0.08, 9)], park),
  0.07,
  'the most-used rate beats the most recent',
);
assert.equal(
  findUsualTaxRate(
    [
      tax(0.07, 1, { ...park, theatreId: '9', name: 'AMC Elsewhere 8' }),
      tax(0.07, 2, { ...park, theatreId: '9', name: 'AMC Elsewhere 8' }),
      tax(0.09, 3, { ...park, theatreId: '8', name: 'AMC Other 4' }),
    ],
    park,
  ),
  0.07,
  'another theater: the most-used rate anywhere',
);
assert.equal(findUsualTaxRate([], park), null, 'no ticket at all');

const proton = {
  from: 'Proton Mail <no-reply@notify.proton.me>',
  subject: 'Forwarding request from someone@proton.me',
  text: 'Learn more https://proton.me/support/email-forwarding or accept: https://account.proton.me/u/0/mail/forwarding/accept?token=abc',
  isDkimPassed: true,
};
assert.equal(isForwardingConfirmation(proton), true, 'Proton invitation');
assert.equal(
  readConfirmation(proton).confirmUrl,
  'https://account.proton.me/u/0/mail/forwarding/accept?token=abc',
  'the accept link, not the support page',
);
assert.equal(
  isForwardingConfirmation({ ...proton, isDkimPassed: false }),
  false,
  'unsigned Proton mail',
);
assert.equal(
  isForwardingConfirmation({ ...proton, from: 'x@evil.example' }),
  false,
  'a look-alike sender',
);
assert.equal(
  isForwardingConfirmation({ ...proton, text: 'https://proton.me/blog/news' }),
  false,
  'no invitation link',
);
assert.equal(
  snippetOf(withoutEmailAddresses('To: <a.b@mail.com> Dear x; c@d.org ok'), 99),
  'To: Dear x; ok',
  'addresses are not kept',
);

{
  const styled =
    "AMC Theatres body, p{margin:0; padding:0;} img{height:auto;} @media only screen and (max-width:480px){ .wrap{width:100% !important;} }\nWe've canceled your reservation.\nConfirmation #: 0134540696";
  assert.equal(
    serverWithoutStyleRules(styled).replace(/\s+/g, ' ').trim(),
    "We've canceled your reservation. Confirmation #: 0134540696",
    'a style sheet in the text is not kept',
  );
  assert.equal(
    appWithoutStyleRules(styled),
    "We've canceled your reservation.\nConfirmation #: 0134540696",
    'the app cleans the same way',
  );
  assert.equal(
    appWithoutStyleRules(
      'AMC Theatres body, p{margin:0;} #backgroundTable {margin:0; width:100% !impor',
    ),
    '',
    'a rule cut off by the excerpt goes too',
  );
  assert.equal(
    serverWithoutStyleRules('Total {for you}: $4'),
    'Total {for you}: $4',
    'braces in ordinary text stay',
  );
  assert.equal(
    excerptOf('One  line\n\n\n\nTwo\t line', 99),
    'One line\n\nTwo line',
    'an excerpt keeps its lines',
  );
  assert.equal(excerptOf('word '.repeat(50), 20), 'word word word word…');
  for (const unclosed of ['@media x '.repeat(60000), 'a{'.repeat(250000)]) {
    const startedAt = Date.now();
    serverWithoutStyleRules(unclosed);
    assert.ok(
      Date.now() - startedAt < 3000,
      'half a megabyte of unclosed style text is cleaned in time',
    );
  }
}

console.log(
  `a-list email parse: ${reservations.length + 8} fixtures and the pricing and matching rules ok`,
);
