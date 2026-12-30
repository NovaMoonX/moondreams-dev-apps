// Generated from src/apps/runway/engine/autoPay.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { toComparable } from '../../../vendor/optionMatchUtils.js';
import { AUTO_PAY_DAYS } from './engineConstants.js';
import type {
  Cents,
  DateOnly,
  Level,
  OpenAccount,
  OpenMove,
  OpenPurchase,
  BillSealed,
} from '../runwayTypes.js';

import { resolvePayFromAccountId } from './accounts.js';
import { isOwnMoveKind } from './matching.js';
import { DAY_MS, addUtcDays, startOfUtcDay, toDayStamp } from './dates.js';
import type { planAllBillPayments, ResolvedBill } from './figures.js';
import { isTrackingLevel } from './level.js';
import type { PaidPayment } from './progress.js';

export interface AutoPayment {
  dueOn: DateOnly;
  /** The day it is paid, on or before `dueOn`; missing reads as `dueOn`. */
  payOn?: DateOnly;
  lowCents: Cents;
  highCents: Cents;
  paid: PaidPayment | null;
}

export interface AutoBill {
  id: string;
  name: string;
  /** The first due day the app handles: never before tracking began or the day the setting was turned on. */
  since: DateOnly;
  /** The first due day a charge can settle: `since`, or earlier for a bill already paid before it was added (one made from an older charge). */
  matchFrom: DateOnly;
  /** Whether the app pays it; the rest are matched to a charge only once the person has picked one. */
  paysItself: boolean;
  /** Null when the bill is pulled from the bank. */
  cardId: string | null;
  accountId: string | null;
  merchantKeys: readonly string[];
  /** The cards and accounts a charge picked for this bill was on (`getChargeSourceKey`). */
  sourceKeys: readonly string[];
  payments: readonly AutoPayment[];
  undoneDueOn: readonly DateOnly[];
}

/** Whether a bill's setting means the app pays it for the person: only from Track up. */
export const isAutoBill = (
  payload: Pick<BillSealed, 'paysItself'>,
  level: Level,
): boolean => payload.paysItself === true && isTrackingLevel(level);

/** What decides whether the app pays one of a bill's payments. */
export interface SelfPayingFacts {
  paysItself?: boolean | null;
  undoneDueOn?: readonly DateOnly[];
  paysItselfFrom?: DateOnly | null;
  isAtLink?: boolean;
}

/** Whether the payment due on `dueOn` is left to the app; at Link one unmarked past the asking window goes back to the person. */
export const isSelfPaying = (
  bill: SelfPayingFacts,
  dueOn: DateOnly,
  today?: DateOnly,
): boolean =>
  bill.paysItself === true &&
  !(bill.undoneDueOn ?? []).includes(dueOn) &&
  dueOn >= (bill.paysItselfFrom ?? 0) &&
  !(
    bill.isAtLink === true &&
    today !== undefined &&
    today - dueOn > AUTO_PAY_DAYS.askDays * DAY_MS
  );

/** The day the setting took effect: the later of the day the newest unbroken run with it on was saved (one change's versions share a `createdAt`) and its earliest `effectiveFrom`; null when the newest has it off. */
export function getPaysItselfFrom(
  versions: readonly {
    createdAt: number;
    effectiveFrom?: DateOnly | null;
    payload: { paysItself?: boolean | null };
  }[],
): DateOnly | null {
  const stamps = [
    ...new Set(versions.map((version) => version.createdAt)),
  ].sort((a, b) => b - a);
  const run = stamps.reduce<{ from: number | null; isBroken: boolean }>(
    (acc, createdAt) => {
      if (acc.isBroken) return acc;
      const isOn = versions
        .filter((version) => version.createdAt === createdAt)
        .every((version) => version.payload.paysItself === true);
      return isOn
        ? { from: createdAt, isBroken: false }
        : { ...acc, isBroken: true };
    },
    { from: null, isBroken: false },
  );
  if (run.from === null) return null;
  const firstEffective = versions
    .filter((version) => version.createdAt === run.from)
    .map((version) => version.effectiveFrom ?? 0);
  return Math.max(startOfUtcDay(run.from), ...firstEffective);
}

/** What names one payment, with no name in it: the bill's id and the due day. */
export const getPaymentKey = (billId: string, dueOn: DateOnly) =>
  `${billId}:${toDayStamp(dueOn)}`;

/** The due days of each bill's payments whose newest mark the person took back; a correction or a match writes a later mark and is not that, and neither is the app reversing its own match. */
export function getUndoneDueDays(
  moves: readonly OpenMove[],
): Record<string, DateOnly[]> {
  const reversed = new Set(
    moves.flatMap((move) => (move.reversesMoveId ? [move.reversesMoveId] : [])),
  );
  const newest = moves.reduce<Map<string, OpenMove>>((acc, move) => {
    if (move.kind !== 'billPaid' || move.reversesMoveId || move.refId === null)
      return acc;
    const key = getPaymentKey(move.refId, move.date);
    const seen = acc.get(key);
    const isNewer =
      !seen ||
      move.createdAt > seen.createdAt ||
      (move.createdAt === seen.createdAt && move.id > seen.id);
    return isNewer ? acc.set(key, move) : acc;
  }, new Map());
  return [...newest.values()].reduce<Record<string, DateOnly[]>>(
    (acc, move) =>
      move.refId === null ||
      !reversed.has(move.id) ||
      (move.kind === 'billPaid' && move.payload.auto?.purchaseId != null)
        ? acc
        : { ...acc, [move.refId]: [...(acc[move.refId] ?? []), move.date] },
    {},
  );
}

/** The payments that already have a charge matched to them. */
export const getMatchedKeys = (
  purchases: readonly Pick<OpenPurchase, 'billRef'>[],
): Set<string> =>
  new Set(
    purchases.flatMap((purchase) =>
      purchase.billRef
        ? [getPaymentKey(purchase.billRef.billId, purchase.billRef.dueOn)]
        : [],
    ),
  );

const isLinkAt = (level: Level) => level === 'link';

/** A payment with no settled amount behind it: unmarked, or marked by the app and not yet tied to a charge; on a bill the app doesn't pay, a mark the person made by hand is waiting for its charge too. */
const isOpenPayment = (
  bill: AutoBill,
  payment: AutoPayment,
  matched: ReadonlySet<string>,
) =>
  payment.dueOn >= bill.matchFrom &&
  !bill.undoneDueOn.includes(payment.dueOn) &&
  !matched.has(getPaymentKey(bill.id, payment.dueOn)) &&
  (payment.paid === null ||
    (payment.paid.auto != null && payment.paid.auto.purchaseId === null) ||
    (!bill.paysItself && payment.paid.auto == null));

export interface AutoMark {
  billId: string;
  billName: string;
  dueOn: DateOnly;
  /** The day the app records it paid: the bill's pay day. */
  paidOn: DateOnly;
  /** The planned amount, or the top of a range. */
  amountCents: Cents;
  /** A ranged bill's top of range: the real amount is still to come. */
  isEstimate: boolean;
  cardId: string | null;
}

/** The payments to mark paid now: unpaid, due today or before, on or after `since`, never taken back. A bank-paid bill at Link waits for its charge instead, since Free to Spend there comes from the bank's balance. */
export function findAutoMarks(input: {
  level: Level;
  today: DateOnly;
  bills: readonly AutoBill[];
  /** Payments whose charge waits in Needs a home (`findHeldPaymentKeys`), left unmarked for up to the asking window so a drop from Link never counts the payment twice. */
  held?: ReadonlySet<string>;
}): AutoMark[] {
  if (!isTrackingLevel(input.level) || isLinkAt(input.level)) return [];
  const result = input.bills
    .filter((bill) => bill.paysItself)
    .flatMap((bill) =>
      bill.payments
        .filter(
          (payment) =>
            payment.paid === null &&
            (payment.payOn ?? payment.dueOn) <= input.today &&
            payment.dueOn >= bill.since &&
            !bill.undoneDueOn.includes(payment.dueOn) &&
            !(
              input.held?.has(getPaymentKey(bill.id, payment.dueOn)) &&
              input.today - payment.dueOn <= AUTO_PAY_DAYS.askDays * DAY_MS
            ),
        )
        .map((payment): AutoMark => ({
          billId: bill.id,
          billName: bill.name,
          dueOn: payment.dueOn,
          paidOn: Math.max(payment.payOn ?? payment.dueOn, bill.since),
          amountCents: payment.highCents,
          isEstimate: payment.lowCents !== payment.highCents,
          cardId: bill.cardId,
        })),
    )
    .sort((a, b) => a.dueOn - b.dueOn || a.billName.localeCompare(b.billName));
  return result;
}

const isFree = (purchase: OpenPurchase) =>
  purchase.amountCents > 0 &&
  purchase.pairedWithId === null &&
  purchase.incomeDayId === null &&
  (purchase.billRef ?? null) === null &&
  (purchase.costRef ?? null) === null;

/** A bank charge a bill's payment could be: not already somewhere else. */
const isCharge = (purchase: OpenPurchase) =>
  purchase.source === 'link' && isFree(purchase);

/** The card or account a charge was on, as a bill remembers it: `card:<id>`, else `account:<id>`; null when it names neither. */
export const getChargeSourceKey = (
  purchase: Pick<OpenPurchase, 'paidByCardId' | 'accountId'>,
): string | null =>
  purchase.paidByCardId
    ? `card:${purchase.paidByCardId}`
    : purchase.accountId
      ? `account:${purchase.accountId}`
      : null;

/** A bill not on autopay never reads the plan's pull account as its own on the automatic pass, and offers every card and account to a hand pick. */
const isOnBill = (
  bill: AutoBill,
  purchase: OpenPurchase,
  pullAccountId: string | null,
  isPick = false,
) => {
  const source = getChargeSourceKey(purchase);
  if (source !== null && bill.sourceKeys.includes(source)) return true;
  if (!bill.paysItself && isPick) return true;
  if (bill.cardId !== null) return purchase.paidByCardId === bill.cardId;
  const accountId = bill.accountId ?? (bill.paysItself ? pullAccountId : null);
  return (
    accountId !== null &&
    purchase.accountId === accountId &&
    (purchase.paidByCardId ?? null) === null
  );
};

const getPurchaseKeys = (purchase: OpenPurchase) =>
  [purchase.merchant, purchase.bankName].flatMap((name) => {
    const key = name ? toComparable(name) : '';
    return key === '' ? [] : [key];
  });

/** The comparable names a charge carries, which a bill learns when the charge is matched to it. */
export const getMerchantKeys = (purchase: OpenPurchase): string[] => [
  ...new Set(getPurchaseKeys(purchase)),
];

const MIN_NAME_LENGTH = 3;

/** Whether any of the comparable names given reads as the bill: a name it learned, else one that contains or is contained in the bill's name. */
export const isBillNamedLike = (
  bill: Pick<AutoBill, 'name' | 'merchantKeys'>,
  keys: readonly string[],
) => {
  if (bill.merchantKeys.length > 0) {
    return keys.some((key) => bill.merchantKeys.includes(key));
  }
  const name = toComparable(bill.name);
  return (
    name.length >= MIN_NAME_LENGTH &&
    keys.some(
      (key) =>
        key.length >= MIN_NAME_LENGTH &&
        (key.includes(name) || name.includes(key)),
    )
  );
};

const isNamedLike = (bill: AutoBill, purchase: OpenPurchase) =>
  isBillNamedLike(bill, getPurchaseKeys(purchase));

const isNearDue = (purchase: OpenPurchase, dueOn: DateOnly, days: number) =>
  purchase.date >= addUtcDays(dueOn, -days) &&
  purchase.date <= addUtcDays(dueOn, days);

export interface ChargeMatch {
  billId: string;
  billName: string;
  payment: AutoPayment;
  purchase: OpenPurchase;
}

interface ChargeInput {
  level: Level;
  today: DateOnly;
  bills: readonly AutoBill[];
  /** What the bank brought in that still waits for a home, history left out. */
  waiting: readonly OpenPurchase[];
  /** The plan's one pull account, which a bank-paid bill with no account of its own reads as. */
  pullAccountId: string | null;
  matched: ReadonlySet<string>;
}

const getChargeOptions = (input: ChargeInput, isPendingKept: boolean) => {
  if (!isLinkAt(input.level)) return [];
  const charges = input.waiting.filter(
    (purchase) =>
      isCharge(purchase) &&
      purchase.needsHome &&
      (isPendingKept || purchase.status !== 'pending'),
  );
  return input.bills
    .filter((bill) => bill.paysItself || bill.merchantKeys.length > 0)
    .flatMap((bill) =>
      bill.payments
        .filter(
          (payment) =>
            payment.dueOn <= input.today &&
            isOpenPayment(bill, payment, input.matched),
        )
        .map((payment) => ({
          bill,
          payment,
          candidates: charges.filter(
            (purchase) =>
              isOnBill(bill, purchase, input.pullAccountId) &&
              isNearDue(purchase, payment.dueOn, AUTO_PAY_DAYS.matchDays) &&
              purchase.amountCents >= payment.lowCents &&
              purchase.amountCents <= payment.highCents &&
              isNamedLike(bill, purchase),
          ),
        })),
    );
};

/** The waiting charges a bill's open payment could take, so a rule leaves them for the bill matcher. */
export const findBillCandidateIds = (input: ChargeInput): Set<string> =>
  new Set(
    getChargeOptions(input, true).flatMap(({ candidates }) =>
      candidates.map((purchase) => purchase.id),
    ),
  );

/** The payments, at any level, that a waiting charge could settle: left to the charge matcher rather than marked. */
export const findHeldPaymentKeys = (
  input: Omit<ChargeInput, 'level'>,
): Set<string> =>
  new Set(
    getChargeOptions(
      {
        ...input,
        level: 'link',
        bills: input.bills.filter((bill) => bill.paysItself),
      },
      true,
    ).flatMap(({ bill, payment, candidates }) =>
      candidates.some((purchase) => purchase.assignedBy !== 'person')
        ? [getPaymentKey(bill.id, payment.dueOn)]
        : [],
    ),
  );

/** The charges that are clearly a bill's payment, at Link: the only candidate for that payment, and claimed by no other payment. The person's send-backs are left alone. */
export function findChargeMatches(input: ChargeInput): ChargeMatch[] {
  const options = getChargeOptions(input, false).map((option) => ({
    ...option,
    candidates: option.candidates.filter(
      (purchase) => purchase.assignedBy !== 'person',
    ),
  }));
  const claims = options.reduce<Map<string, number>>((acc, option) => {
    option.candidates.forEach((purchase) =>
      acc.set(purchase.id, (acc.get(purchase.id) ?? 0) + 1),
    );
    return acc;
  }, new Map());
  const result = options.flatMap(({ bill, payment, candidates }) =>
    candidates.length === 1 && claims.get(candidates[0].id) === 1
      ? [
          {
            billId: bill.id,
            billName: bill.name,
            payment,
            purchase: candidates[0],
          },
        ]
      : [],
  );
  return result;
}

const getAmountDistance = (payment: AutoPayment, amountCents: Cents) =>
  Math.max(0, payment.lowCents - amountCents, amountCents - payment.highCents);

/** The charges a person can pick as a payment's, closest first: on the bill's card or account (any one, for a bill not on autopay), five days before the due day to ten after, not matched, paired or a link's history. */
export function rankChargeCandidates(input: {
  bill: AutoBill;
  payment: AutoPayment;
  purchases: readonly OpenPurchase[];
  pullAccountId: string | null;
  isLinkHistory: (purchase: OpenPurchase) => boolean;
}): OpenPurchase[] {
  const { bill, payment } = input;
  const from = addUtcDays(payment.dueOn, -AUTO_PAY_DAYS.pickDaysBefore);
  const to = addUtcDays(payment.dueOn, AUTO_PAY_DAYS.pickDaysAfter);
  const result = [
    ...new Map(
      input.purchases.map((purchase) => [purchase.id, purchase]),
    ).values(),
  ]
    .filter(
      (purchase) =>
        isCharge(purchase) &&
        purchase.status !== 'pending' &&
        purchase.date >= from &&
        purchase.date <= to &&
        isOnBill(bill, purchase, input.pullAccountId, true) &&
        !input.isLinkHistory(purchase),
    )
    .sort(
      (a, b) =>
        getAmountDistance(payment, a.amountCents) -
          getAmountDistance(payment, b.amountCents) ||
        Math.abs(a.date - payment.dueOn) - Math.abs(b.date - payment.dueOn) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  return result;
}

/** The charges a person can pick as a cost payment's, closest first: a bank charge or one read from a bank's alert email (never the bank charge such an email stands for, `heldIds`), any account, two months before the due day (or today, if that is earlier) to ten days after it (or today, if that is later), no card payment or move between the person's own accounts (by the bank's kind or a same-amount deposit into another of their accounts), nothing a bill, a cost, a pair or a link's history already holds. The nearest amount comes first, then the nearest day. */
export function rankCostChargeCandidates(input: {
  payment: { dueOn: DateOnly; totalCents: Cents };
  today: DateOnly;
  purchases: readonly OpenPurchase[];
  isLinkHistory: (purchase: OpenPurchase) => boolean;
  /** Charges offered as one side of a move between the person's own accounts. */
  moveIds?: ReadonlySet<string>;
  /** Bank charges a waiting emailed purchase is or may be; the email is offered in their place. */
  heldIds?: ReadonlySet<string>;
}): OpenPurchase[] {
  const { payment } = input;
  const from = addUtcDays(
    Math.min(payment.dueOn, input.today),
    -AUTO_PAY_DAYS.costPickDaysBefore,
  );
  const to = Math.max(
    addUtcDays(payment.dueOn, AUTO_PAY_DAYS.pickDaysAfter),
    input.today,
  );
  const result = [
    ...new Map(
      input.purchases.map((purchase) => [purchase.id, purchase]),
    ).values(),
  ]
    .filter(
      (purchase) =>
        (purchase.source === 'link' || purchase.source === 'email') &&
        isFree(purchase) &&
        purchase.status !== 'pending' &&
        purchase.date >= from &&
        purchase.date <= to &&
        !isOwnMoveKind(purchase) &&
        !(input.moveIds?.has(purchase.id) ?? false) &&
        !(input.heldIds?.has(purchase.id) ?? false) &&
        !input.isLinkHistory(purchase),
    )
    .sort(
      (a, b) =>
        Math.abs(a.amountCents - payment.totalCents) -
          Math.abs(b.amountCents - payment.totalCents) ||
        Math.abs(a.date - payment.dueOn) - Math.abs(b.date - payment.dueOn) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  return result;
}

/** The payment of each bill a charge could be, closest first: due from `pickDaysAfter` days before the charge to `pickDaysBefore` after it, on or after the bill's `matchFrom`, not matched, and unpaid or paid with no charge tied; one per bill, its nearest amount then nearest day. */
export function rankBillPayments(input: {
  charge: Pick<OpenPurchase, 'amountCents' | 'date'>;
  bills: readonly AutoBill[];
  matched: ReadonlySet<string>;
}): { billId: string; billName: string; payment: AutoPayment }[] {
  const { charge } = input;
  const from = addUtcDays(charge.date, -AUTO_PAY_DAYS.pickDaysAfter);
  const to = addUtcDays(charge.date, AUTO_PAY_DAYS.pickDaysBefore);
  const compare = (a: AutoPayment, b: AutoPayment) =>
    getAmountDistance(a, charge.amountCents) -
      getAmountDistance(b, charge.amountCents) ||
    Math.abs(charge.date - a.dueOn) - Math.abs(charge.date - b.dueOn);
  const result = input.bills
    .flatMap((bill) => {
      const best = bill.payments
        .filter(
          (payment) =>
            payment.dueOn >= from &&
            payment.dueOn <= to &&
            payment.dueOn >= bill.matchFrom &&
            !input.matched.has(getPaymentKey(bill.id, payment.dueOn)) &&
            (payment.paid?.auto?.purchaseId ?? null) === null,
        )
        .sort((a, b) => compare(a, b) || a.dueOn - b.dueOn)[0];
      return best
        ? [{ billId: bill.id, billName: bill.name, payment: best }]
        : [];
    })
    .sort(
      (a, b) =>
        compare(a.payment, b.payment) ||
        a.billName.localeCompare(b.billName) ||
        a.payment.dueOn - b.payment.dueOn,
    );
  return result;
}

/** A charge's likeliest cost payments first: the nearest amount, then the nearest due day. */
export function rankCostPayments<
  T extends { dueOn: DateOnly; totalCents: Cents },
>(
  charge: Pick<OpenPurchase, 'amountCents' | 'date'>,
  payments: readonly T[],
): T[] {
  const result = [...payments].sort(
    (a, b) =>
      Math.abs(a.totalCents - charge.amountCents) -
        Math.abs(b.totalCents - charge.amountCents) ||
      Math.abs(a.dueOn - charge.date) - Math.abs(b.dueOn - charge.date) ||
      a.dueOn - b.dueOn,
  );
  return result;
}

/** A question a bill that pays itself leaves for the person. */
export type AutoCheck =
  | {
      /** Track: a ranged bill was marked at the top of its range. */
      kind: 'amount';
      billId: string;
      billName: string;
      dueOn: DateOnly;
      moveId: string;
    }
  | {
      /** Link: no charge was matched to the payment. */
      kind: 'charge';
      billId: string;
      billName: string;
      dueOn: DateOnly;
    };

/** What the app could not settle by itself: at Track a ranged bill's mark still at the top of its range, at Link a payment three or more days past due with no charge (until `snoozed`, as payment keys). */
export function findAutoChecks(input: {
  level: Level;
  today: DateOnly;
  bills: readonly AutoBill[];
  matched: ReadonlySet<string>;
  snoozed: ReadonlySet<string>;
}): AutoCheck[] {
  const result = input.bills
    .filter((bill) => bill.paysItself)
    .flatMap((bill): AutoCheck[] =>
      bill.payments.flatMap((payment): AutoCheck[] => {
        if (
          !isTrackingLevel(input.level) ||
          payment.dueOn < bill.since ||
          bill.undoneDueOn.includes(payment.dueOn)
        )
          return [];
        const base = {
          billId: bill.id,
          billName: bill.name,
          dueOn: payment.dueOn,
        };
        if (!isLinkAt(input.level)) {
          const auto = payment.paid?.auto ?? null;
          return payment.paid !== null &&
            auto !== null &&
            auto.isEstimate &&
            auto.purchaseId === null
            ? [{ kind: 'amount', ...base, moveId: payment.paid.moveId }]
            : [];
        }
        const age = input.today - payment.dueOn;
        return isOpenPayment(bill, payment, input.matched) &&
          age >= AUTO_PAY_DAYS.matchDays * DAY_MS &&
          age <= AUTO_PAY_DAYS.askDays * DAY_MS &&
          !input.snoozed.has(getPaymentKey(bill.id, payment.dueOn))
          ? [{ kind: 'charge', ...base }]
          : [];
      }),
    )
    .sort((a, b) => a.dueOn - b.dueOn || a.billName.localeCompare(b.billName));
  return result;
}

/** Every bill as the matcher reads it, from Track up: those that pay themselves and the rest, which a charge reaches only once the bill remembers one. */
export const toMatchBills = (
  bills: readonly ResolvedBill[],
  payments: ReturnType<typeof planAllBillPayments>,
  level: Level,
  moves: readonly OpenMove[],
  accounts: readonly OpenAccount[],
  matchKeys: Readonly<Record<string, string[]>>,
  startDate: DateOnly | null,
  recentFrom: DateOnly | null,
  paysItselfFrom: Readonly<Record<string, number | null>>,
  matchSources: Readonly<Record<string, string[]>> = {},
): AutoBill[] => {
  if (!isTrackingLevel(level)) return [];
  const undone = getUndoneDueDays(moves);
  return bills.map(({ item, version }) => {
    const paysItself = isAutoBill(version.payload, level);
    const addedOn = startOfUtcDay(item.createdAt);
    const planFrom = Math.max(startDate ?? 0, recentFrom ?? 0);
    const since = Math.max(
      addedOn,
      planFrom,
      paysItself ? (paysItselfFrom[item.id] ?? 0) : 0,
    );
    // Read from the schedule as well as the first paid mark, since taking that mark back must leave its charge pickable.
    const beganOn = Math.min(
      version.payload.timing.schedule.anchor ?? addedOn,
      (payments[item.id] ?? []).find(({ paid }) => paid !== null)?.dueOn ??
        addedOn,
    );
    return {
      id: item.id,
      name: version.payload.name,
      paysItself,
      since,
      matchFrom: beganOn < addedOn ? Math.max(beganOn, planFrom) : since,
      cardId: version.payload.paidByCardId ?? null,
      accountId: resolvePayFromAccountId(version.payload.accountId, accounts),
      merchantKeys: matchKeys[item.id] ?? [],
      sourceKeys: matchSources[item.id] ?? [],
      payments: (payments[item.id] ?? []).map((payment) => ({
        dueOn: payment.dueOn,
        payOn: payment.payOn,
        lowCents: payment.ranged
          ? payment.ranged.range.lowCents
          : payment.totalCents,
        highCents: payment.ranged
          ? payment.ranged.range.highCents
          : payment.totalCents,
        paid: payment.paid,
      })),
      undoneDueOn: undone[item.id] ?? [],
    };
  });
};

/** The bills that pay themselves as the engine reads them, from the plan's bills and what the ledger holds. */
export const toAutoBills = (
  ...args: Parameters<typeof toMatchBills>
): AutoBill[] => toMatchBills(...args).filter((bill) => bill.paysItself);
