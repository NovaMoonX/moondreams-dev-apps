import assert from 'node:assert/strict';

import {
  canAddNoticeAsBill,
  findBillNotices,
  findNoticeMarks,
  findNoticeWarnings,
  findSubscriptionTasks,
  matchNotice,
  type NoticeBill,
  type NoticeEvent,
  type NoticePayment,
} from '../../src/apps/runway/engine/bankNotices.ts';
import { DAY_MS } from '../../src/apps/runway/engine/dates.ts';
import type { BankNotice } from '../../src/apps/runway/types.ts';

const today = Date.UTC(2026, 11, 3);
const at = (offset: number) => today + offset * DAY_MS;
const now = today + 12 * 60 * 60 * 1000;

const payment = (
  dueOn: number,
  cents: number,
  extra: Partial<NoticePayment> = {},
): NoticePayment => ({
  dueOn,
  lowCents: cents,
  highCents: cents,
  isPaid: false,
  markedAt: null,
  isAppMark: false,
  ...extra,
});
const bill = (
  id: string,
  name: string,
  payments: NoticePayment[],
  extra: Partial<NoticeBill> = {},
): NoticeBill => ({
  id,
  name,
  since: at(-60),
  matchFrom: at(-60),
  merchantKeys: [],
  isOpenEnded: true,
  undoneDueOn: [],
  payments,
  ...extra,
});
const notice = (
  kind: BankNotice['kind'],
  extra: Partial<BankNotice> = {},
): BankNotice => ({
  kind,
  payee: 'Comcast',
  amountCents: 8412,
  date: at(-1),
  lastFour: null,
  isCardPayment: false,
  ...extra,
});
const event = (
  id: string,
  value: BankNotice,
  extra: Partial<NoticeEvent> = {},
): NoticeEvent => ({
  id,
  receivedAt: now,
  expiresAt: now + 30 * DAY_MS,
  answer: null,
  notice: value,
  ...extra,
});
const marksFor = (events: NoticeEvent[], bills: NoticeBill[]) =>
  findNoticeMarks({ events, bills, today, now });

const comcast = bill('b1', 'Comcast internet', [payment(at(0), 8412)]);
const rent = bill('b2', 'Rent', [payment(at(-2), 150000)]);
const sent = event('e1', notice('paymentSent'));

assert.equal(matchNotice(sent, [comcast, rent])?.billId, 'b1');
assert.equal(matchNotice(sent, [comcast, rent])?.dueOn, at(0));
assert.equal(
  matchNotice(event('e', notice('paymentSent', { payee: 'Verizon' })), [
    comcast,
  ]),
  null,
);
assert.equal(
  matchNotice(event('e', notice('paymentSent', { payee: 'Co' })), [comcast]),
  null,
  'two letters match nothing',
);
assert.equal(
  matchNotice(event('e', notice('paymentSent', { payee: null })), [comcast]),
  null,
);
assert.equal(
  matchNotice(event('e', notice('paymentSent', { date: at(20) })), [comcast]),
  null,
  'a day too far',
);
assert.equal(
  matchNotice(event('e', notice('paymentSent', { date: null })), [comcast])
    ?.billId,
  'b1',
  'the day it arrived stands in',
);
assert.equal(
  matchNotice(event('e', notice('paymentSent', { isCardPayment: true })), [
    comcast,
  ]),
  null,
);
assert.equal(matchNotice(event('e', notice('deposit')), [comcast]), null);
const learned = bill('b3', 'Internet', [payment(at(0), 8412)], {
  merchantKeys: ['comcast'],
});
assert.equal(matchNotice(sent, [learned])?.billId, 'b3', 'a learned name');

const twoPayments = bill('b4', 'Comcast', [
  payment(at(-3), 5000),
  payment(at(2), 8412),
]);
assert.equal(matchNotice(sent, [twoPayments])?.dueOn, at(2));
assert.equal(
  matchNotice(event('e', notice('paymentSent', { amountCents: null })), [
    twoPayments,
  ]),
  null,
);
assert.equal(
  matchNotice(sent, [
    comcast,
    bill('b5', 'Comcast business', [payment(at(1), 8412)]),
  ]),
  null,
  'two bills, same amount',
);
assert.equal(
  matchNotice(event('e', notice('paymentScheduled', { amountCents: 9900 })), [
    comcast,
  ])?.billId,
  'b1',
  'a differing amount still matches the only candidate',
);

const marks = marksFor([sent], [comcast]);
assert.equal(marks.length, 1);
assert.equal(marks[0].amountCents, 8412);
assert.equal(marks[0].paidOn, at(-1));
assert.equal(
  marksFor(
    [sent],
    [
      bill('b1', 'Comcast', [
        payment(at(0), 8412, { isPaid: true, markedAt: now }),
      ]),
    ],
  ).length,
  0,
  'already paid',
);
assert.equal(
  marksFor(
    [sent],
    [bill('b1', 'Comcast', [payment(at(0), 8412)], { undoneDueOn: [at(0)] })],
  ).length,
  0,
  'taken back by the person',
);
assert.equal(
  marksFor(
    [sent],
    [
      bill('b1', 'Comcast', [payment(at(0), 8412)], {
        since: at(1),
        matchFrom: at(1),
      }),
    ],
  ).length,
  0,
  'before tracking began',
);
assert.equal(
  marksFor([event('e', notice('paymentScheduled'))], [comcast]).length,
  0,
  'scheduled is not sent',
);
assert.equal(marksFor([{ ...sent, answer: 'dismissed' }], [comcast]).length, 0);
assert.equal(marksFor([{ ...sent, expiresAt: now - 1 }], [comcast]).length, 0);
const ranged = bill('b6', 'Comcast', [
  { ...payment(at(0), 6000), highCents: 12000 },
]);
assert.equal(
  marksFor([sent], [ranged])[0].amountCents,
  8412,
  'a ranged bill takes the email amount',
);
assert.equal(
  marksFor([event('e', notice('paymentSent', { amountCents: null }))], [ranged])
    .length,
  0,
  'a ranged bill with no amount in the email is left for the person',
);
assert.equal(
  marksFor(
    [sent, event('e2', notice('paymentFailed'), { receivedAt: now + 1 })],
    [comcast],
  ).length,
  0,
  'a later failed email stops the mark',
);
assert.equal(
  marksFor(
    [sent, event('e2', notice('paymentFailed'), { receivedAt: now - 1 })],
    [comcast],
  ).length,
  1,
  'an earlier failed email does not',
);
assert.equal(
  marksFor(
    [event('e', notice('paymentSent', { amountCents: 9900 }))],
    [comcast],
  )[0].amountCents,
  8412,
  'a fixed bill keeps the plan amount',
);
assert.equal(
  marksFor([event('e', notice('paymentSent', { date: at(3) }))], [comcast])[0]
    .paidOn,
  today,
  'never paid in the future',
);
assert.equal(
  marksFor([sent, event('e2', notice('paymentSent'))], [comcast]).length,
  1,
  'two emails, one payment',
);

const paidEarlier = bill('b1', 'Comcast', [
  payment(at(0), 8412, { isPaid: true, markedAt: now - 1000 }),
]);
const failed = event('e1', notice('paymentFailed'));
const warnings = findNoticeWarnings({
  events: [failed],
  bills: [paidEarlier],
  now,
});
assert.equal(warnings.length, 1);
assert.equal(warnings[0].kind, 'matched');
assert.equal(
  findNoticeWarnings({
    events: [failed],
    bills: [
      bill('b1', 'Comcast', [
        payment(at(0), 8412, { isPaid: true, markedAt: now + 1000 }),
      ]),
    ],
    now,
  }).length,
  0,
  'marked after the email',
);
const autoMarkedAfter = bill('b1', 'Comcast', [
  payment(at(0), 8412, { isPaid: true, markedAt: now + 1000, isAppMark: true }),
]);
assert.equal(
  findNoticeWarnings({ events: [failed], bills: [autoMarkedAfter], now })
    .length,
  1,
  'an app mark after a failed email still asks',
);
assert.equal(
  findNoticeWarnings({
    events: [
      failed,
      {
        ...event('e3', notice('paymentSent')),
        receivedAt: failed.receivedAt + 500,
      },
    ],
    bills: [autoMarkedAfter],
    now,
  }).length,
  0,
  'a later sent email settles an app mark',
);
assert.equal(
  findNoticeWarnings({ events: [failed], bills: [comcast], now }).length,
  0,
  'unpaid is already on the list',
);
const unmatched = findNoticeWarnings({
  events: [event('e2', notice('paymentCancelled', { payee: 'Verizon' }))],
  bills: [comcast],
  now,
});
assert.equal(unmatched[0].kind, 'unmatched');
assert.equal(unmatched[0].noticeKind, 'paymentCancelled');
assert.equal(
  findNoticeWarnings({
    events: [{ ...failed, answer: 'dismissed' }],
    bills: [paidEarlier],
    now,
  }).length,
  0,
  'answered',
);
assert.equal(
  findNoticeWarnings({
    events: [{ ...failed, expiresAt: now }],
    bills: [paidEarlier],
    now,
  }).length,
  0,
  'expired',
);
assert.equal(
  findNoticeWarnings({
    events: [event('e3', notice('declined'))],
    bills: [],
    now,
  }).length,
  0,
);

const notes = findBillNotices({
  events: [
    event('e1', notice('paymentScheduled', { date: at(2) })),
    event('e2', notice('paymentFailed'), { receivedAt: now + 1 }),
  ],
  bills: [comcast],
  now,
});
assert.deepEqual(
  notes.b1.map((entry) => entry.noticeKind),
  ['paymentFailed', 'paymentScheduled'],
);
assert.equal(notes.b1[1].date, at(2));

const cancelled = event(
  'e1',
  notice('subscriptionCancelled', { payee: 'Netflix', date: null }),
);
const netflix = bill('b7', 'Netflix', [payment(at(10), 1599)]);
const tasks = (events: NoticeEvent[], bills: NoticeBill[]) =>
  findSubscriptionTasks({ events, bills, now });
assert.equal(tasks([cancelled], [netflix])[0].billId, 'b7');
assert.equal(
  tasks([cancelled], [{ ...netflix, isOpenEnded: false }]).length,
  0,
  'already ends',
);
assert.equal(tasks([cancelled], [comcast]).length, 0, 'no such bill');
assert.equal(
  tasks(
    [cancelled],
    [netflix, bill('b8', 'Netflix DVD', [payment(at(10), 799)])],
  ).length,
  0,
  'two bills',
);
assert.equal(
  tasks([{ ...cancelled, answer: 'dismissed' }], [netflix]).length,
  0,
  'kept',
);

assert.equal(canAddNoticeAsBill(notice('paymentScheduled')), true);
assert.equal(
  canAddNoticeAsBill(notice('paymentDue', { isCardPayment: true })),
  false,
);
assert.equal(canAddNoticeAsBill(notice('paymentSent')), false);
assert.equal(canAddNoticeAsBill(notice('paymentFailed')), true);
assert.equal(canAddNoticeAsBill(notice('paymentDue', { payee: null })), false);

console.log('runwayBankNotices: ok');
