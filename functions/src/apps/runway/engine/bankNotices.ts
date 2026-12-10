// Generated from src/apps/runway/engine/bankNotices.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { toComparable } from '../../../vendor/optionMatchUtils.js';
import type {
  BankNotice,
  BankNoticeKind,
  Cents,
  DateOnly,
  OpenMove,
} from '../runwayTypes.js';

import { isBillNamedLike } from './autoPay.js';
import { DAY_MS, startOfUtcDay } from './dates.js';
import type { BillPayment } from './demands.js';
import type { ResolvedBill } from './figures.js';

/** How far from the notice's day a payment's due day may be for the two to be one payment. */
const NOTICE_DAYS = 7;

export interface NoticePayment {
  dueOn: DateOnly;
  lowCents: Cents;
  highCents: Cents;
  isPaid: boolean;
  /** When the mark that paid it was written; null while unpaid. */
  markedAt: number | null;
  /** The app wrote the mark on its own (autopay, an email), not from a charge or the person. */
  isAppMark: boolean;
}

export interface NoticeBill {
  id: string;
  name: string;
  /** The first due day the app may act on: never before tracking began. */
  since: DateOnly;
  merchantKeys: readonly string[];
  /** Repeats and has no last day: the kind of bill a cancelled subscription can end. */
  isOpenEnded: boolean;
  undoneDueOn: readonly DateOnly[];
  payments: readonly NoticePayment[];
}

export interface NoticeEvent {
  id: string;
  receivedAt: number;
  expiresAt: number;
  answer: 'dismissed' | null;
  notice: BankNotice;
}

export interface NoticeMatch {
  eventId: string;
  billId: string;
  billName: string;
  /** Null for a notice that is about the whole bill (a cancelled subscription). */
  dueOn: DateOnly | null;
}

const PAYMENT_KINDS: readonly BankNoticeKind[] = [
  'paymentScheduled',
  'paymentSent',
  'paymentFailed',
  'paymentCancelled',
  'paymentDue',
];

export const isPaymentNotice = (kind: BankNoticeKind) =>
  PAYMENT_KINDS.includes(kind);

const isLive = (event: NoticeEvent, now: number) =>
  event.answer === null && event.expiresAt > now;

const getPayeeKeys = (notice: BankNotice) => {
  const key = notice.payee ? toComparable(notice.payee) : '';
  return key === '' ? [] : [key];
};

/**
 * The one bill payment a notice is about. A name the bill answers to and a due day within a week of the notice's day (else of the day it arrived) leave the candidates; when several remain the amount narrows them, and only exactly one is a match. A card payment is never a bill's.
 */
export function matchNotice(
  event: NoticeEvent,
  bills: readonly NoticeBill[],
): NoticeMatch | null {
  const { notice } = event;
  if (notice.isCardPayment || !isPaymentNotice(notice.kind)) return null;
  const keys = getPayeeKeys(notice);
  if (keys.length === 0) return null;
  const around = notice.date ?? startOfUtcDay(event.receivedAt);
  const candidates = bills
    .filter((bill) => isBillNamedLike(bill, keys))
    .flatMap((bill) =>
      bill.payments
        .filter(
          (payment) => Math.abs(payment.dueOn - around) <= NOTICE_DAYS * DAY_MS,
        )
        .map((payment) => ({ bill, payment })),
    );
  const narrowed =
    candidates.length > 1 && notice.amountCents !== null
      ? candidates.filter(
          ({ payment }) =>
            notice.amountCents! >= payment.lowCents &&
            notice.amountCents! <= payment.highCents,
        )
      : candidates;
  if (narrowed.length !== 1) return null;
  const [{ bill, payment }] = narrowed;
  return {
    eventId: event.id,
    billId: bill.id,
    billName: bill.name,
    dueOn: payment.dueOn,
  };
}

/** The one live bill a cancelled subscription is named like; no day or amount is read, since it is about the whole bill. */
export function matchSubscription(
  event: NoticeEvent,
  bills: readonly NoticeBill[],
): NoticeMatch | null {
  const keys = getPayeeKeys(event.notice);
  if (event.notice.kind !== 'subscriptionCancelled' || keys.length === 0)
    return null;
  const named = bills.filter((bill) => isBillNamedLike(bill, keys));
  return named.length === 1
    ? {
        eventId: event.id,
        billId: named[0].id,
        billName: named[0].name,
        dueOn: null,
      }
    : null;
}

const findPayment = (bills: readonly NoticeBill[], match: NoticeMatch) => {
  const bill = bills.find((entry) => entry.id === match.billId);
  const payment = bill?.payments.find((entry) => entry.dueOn === match.dueOn);
  return bill && payment ? { bill, payment } : null;
};

export interface NoticeMark {
  eventId: string;
  billId: string;
  billName: string;
  dueOn: DateOnly;
  paidOn: DateOnly;
  amountCents: Cents;
}

/** True when a failed or cancelled email about the same payment came after the one that says it was sent. */
function isUndoneByLater(
  sent: NoticeEvent,
  events: readonly NoticeEvent[],
  bills: readonly NoticeBill[],
  now: number,
): boolean {
  const sentMatch = matchNotice(sent, bills);
  return events.some((event) => {
    if (
      event.receivedAt <= sent.receivedAt ||
      (event.notice.kind !== 'paymentFailed' &&
        event.notice.kind !== 'paymentCancelled') ||
      !isLive(event, now)
    )
      return false;
    const match = matchNotice(event, bills);
    return (
      match !== null &&
      sentMatch !== null &&
      match.billId === sentMatch.billId &&
      match.dueOn === sentMatch.dueOn
    );
  });
}

/** The payments a "payment sent" email settles on its own, at Track: unpaid, due on or after the bill's `since`, never one the person took back. A bill that varies takes the email's amount, any other the plan's. */
export function findNoticeMarks(input: {
  events: readonly NoticeEvent[];
  bills: readonly NoticeBill[];
  today: DateOnly;
  now: number;
}): NoticeMark[] {
  const seen = new Set<string>();
  return input.events
    .filter(
      (event) =>
        event.notice.kind === 'paymentSent' && isLive(event, input.now),
    )
    .flatMap((event): NoticeMark[] => {
      const match = matchNotice(event, input.bills);
      const found = match ? findPayment(input.bills, match) : null;
      if (!match || !found || match.dueOn === null) return [];
      const { bill, payment } = found;
      const key = `${bill.id}:${payment.dueOn}`;
      if (
        payment.isPaid ||
        isUndoneByLater(event, input.events, input.bills, input.now) ||
        payment.dueOn < bill.since ||
        bill.undoneDueOn.includes(payment.dueOn) ||
        seen.has(key)
      )
        return [];
      seen.add(key);
      const isRanged = payment.lowCents !== payment.highCents;
      // A varying bill's real amount is the person's to say when the email gives none.
      if (isRanged && event.notice.amountCents === null) return [];
      return [
        {
          eventId: event.id,
          billId: bill.id,
          billName: bill.name,
          dueOn: payment.dueOn,
          paidOn: Math.min(
            Math.max(
              event.notice.date ?? startOfUtcDay(event.receivedAt),
              bill.since,
            ),
            input.today,
          ),
          amountCents:
            isRanged && event.notice.amountCents !== null
              ? event.notice.amountCents
              : payment.highCents,
        },
      ];
    })
    .sort((a, b) => a.dueOn - b.dueOn);
}

export type NoticeProblemKind = 'paymentFailed' | 'paymentCancelled';

export type NoticeWarning =
  | {
      /** A payment marked paid before the email that says it didn't happen. */
      kind: 'matched';
      eventId: string;
      noticeKind: NoticeProblemKind;
      billId: string;
      billName: string;
      dueOn: DateOnly;
      amountCents: Cents | null;
      receivedAt: number;
    }
  | {
      kind: 'unmatched';
      eventId: string;
      noticeKind: NoticeProblemKind;
      payee: string | null;
      amountCents: Cents | null;
      receivedAt: number;
    };

const isProblem = (kind: BankNoticeKind): kind is NoticeProblemKind =>
  kind === 'paymentFailed' || kind === 'paymentCancelled';

/** The failed or cancelled payments to flag: a matched one only while it is marked paid, with that mark made before the email arrived, or written by the app on its own unless a later email says it went through; one that matches nothing, named by its payee. An unpaid matched payment is already on the to-pay list. */
export function findNoticeWarnings(input: {
  events: readonly NoticeEvent[];
  bills: readonly NoticeBill[];
  now: number;
}): NoticeWarning[] {
  return input.events
    .filter((event) => isProblem(event.notice.kind) && isLive(event, input.now))
    .flatMap((event): NoticeWarning[] => {
      const noticeKind = event.notice.kind as NoticeProblemKind;
      const base = {
        eventId: event.id,
        noticeKind,
        amountCents: event.notice.amountCents,
        receivedAt: event.receivedAt,
      };
      const match = matchNotice(event, input.bills);
      if (match === null) {
        return [{ ...base, kind: 'unmatched', payee: event.notice.payee }];
      }
      const found = findPayment(input.bills, match);
      const wentThroughLater = input.events.some((other) => {
        if (
          other.notice.kind !== 'paymentSent' ||
          other.receivedAt <= event.receivedAt
        )
          return false;
        const sent = matchNotice(other, input.bills);
        return sent?.billId === match.billId && sent.dueOn === match.dueOn;
      });
      const isMarkedAfter =
        found?.payment.markedAt != null &&
        found.payment.markedAt > event.receivedAt &&
        (!found.payment.isAppMark || wentThroughLater);
      if (
        !found ||
        match.dueOn === null ||
        !found.payment.isPaid ||
        found.payment.markedAt === null ||
        isMarkedAfter
      )
        return [];
      return [
        {
          ...base,
          kind: 'matched',
          billId: match.billId,
          billName: match.billName,
          dueOn: match.dueOn,
        },
      ];
    })
    .sort((a, b) => b.receivedAt - a.receivedAt);
}

export interface BillNotice {
  eventId: string;
  noticeKind: BankNoticeKind;
  billId: string;
  dueOn: DateOnly;
  amountCents: Cents | null;
  /** The day the bank gives for the payment. */
  date: DateOnly | null;
  receivedAt: number;
  isPaid: boolean;
}

/** What the bank's emails say about each of a bill's payments: scheduled, due, failed or cancelled, newest first, for the bill's sheet. Answered and expired ones are gone. */
export function findBillNotices(input: {
  events: readonly NoticeEvent[];
  bills: readonly NoticeBill[];
  now: number;
}): Record<string, BillNotice[]> {
  const shown: BankNoticeKind[] = [
    'paymentScheduled',
    'paymentDue',
    'paymentFailed',
    'paymentCancelled',
  ];
  return [...input.events]
    .sort((a, b) => b.receivedAt - a.receivedAt)
    .filter(
      (event) => shown.includes(event.notice.kind) && isLive(event, input.now),
    )
    .reduce<Record<string, BillNotice[]>>((acc, event) => {
      const match = matchNotice(event, input.bills);
      const found = match ? findPayment(input.bills, match) : null;
      if (!match || !found || match.dueOn === null) return acc;
      const entry: BillNotice = {
        eventId: event.id,
        noticeKind: event.notice.kind,
        billId: match.billId,
        dueOn: match.dueOn,
        amountCents: event.notice.amountCents,
        date: event.notice.date,
        receivedAt: event.receivedAt,
        isPaid: found.payment.isPaid,
      };
      return { ...acc, [match.billId]: [...(acc[match.billId] ?? []), entry] };
    }, {});
}

export interface SubscriptionTask {
  eventId: string;
  billId: string;
  billName: string;
  payee: string;
}

/** A cancelled subscription whose bill is still live, repeating and has no last day, to offer "End the bill". */
export function findSubscriptionTasks(input: {
  events: readonly NoticeEvent[];
  bills: readonly NoticeBill[];
  now: number;
}): SubscriptionTask[] {
  return input.events
    .filter(
      (event) =>
        event.notice.kind === 'subscriptionCancelled' &&
        isLive(event, input.now),
    )
    .flatMap((event): SubscriptionTask[] => {
      const match = matchSubscription(event, input.bills);
      const bill = input.bills.find((entry) => entry.id === match?.billId);
      return match && bill?.isOpenEnded
        ? [
            {
              eventId: event.id,
              billId: match.billId,
              billName: match.billName,
              payee: event.notice.payee ?? match.billName,
            },
          ]
        : [];
    });
}

/** Whether an email about a payment no bill matches can become one: a scheduled or due payment, to a named payee, that isn't toward a card. */
export const canAddNoticeAsBill = (notice: BankNotice) =>
  (notice.kind === 'paymentScheduled' ||
    notice.kind === 'paymentDue' ||
    notice.kind === 'paymentFailed' ||
    notice.kind === 'paymentCancelled') &&
  !notice.isCardPayment &&
  notice.payee !== null;

/** Each live bill's payments as the notices read them, from the plan's bills, their payments and the ledger. */
export function toNoticeBills(input: {
  bills: readonly ResolvedBill[];
  payments: Readonly<Record<string, readonly BillPayment[]>>;
  moves: readonly OpenMove[];
  matchKeys: Readonly<Record<string, string[]>>;
  undone: Readonly<Record<string, readonly DateOnly[]>>;
  startDate: DateOnly | null;
  recentFrom: DateOnly | null;
}): NoticeBill[] {
  const createdAt = new Map(
    input.moves.map((move) => [move.id, move.createdAt]),
  );
  return input.bills.map(({ item, version }) => ({
    id: item.id,
    name: version.payload.name,
    since: Math.max(
      startOfUtcDay(item.createdAt),
      input.startDate ?? 0,
      input.recentFrom ?? 0,
    ),
    merchantKeys: input.matchKeys[item.id] ?? [],
    isOpenEnded:
      version.payload.timing.schedule.kind !== 'once' &&
      version.payload.ending.onDate === null &&
      version.payload.ending.afterCount === null &&
      item.endedAt === null,
    undoneDueOn: input.undone[item.id] ?? [],
    payments: (input.payments[item.id] ?? []).map((payment) => ({
      dueOn: payment.dueOn,
      lowCents: payment.ranged
        ? payment.ranged.range.lowCents
        : payment.totalCents,
      highCents: payment.ranged
        ? payment.ranged.range.highCents
        : payment.totalCents,
      isPaid: payment.paid !== null,
      markedAt: payment.paid
        ? (createdAt.get(payment.paid.moveId) ?? null)
        : null,
      isAppMark:
        payment.paid?.auto != null && payment.paid.auto.purchaseId === null,
    })),
  }));
}
