// Generated from src/apps/runway/engine/storeOrders.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { DAY_MS } from './dates.js';
import {
  formatSentenceMoney,
  toPurchaseSubject,
} from './doneText.js';
import { findEmailTwins } from './emailTwins.js';
import { STORE_ORDER_ENGINE_WORDS as WORDS } from './engineConstants.js';
import { isRefundCandidate } from './matching.js';
import { allocate } from './money.js';
import {
  getRefundableCents,
  getRefundLines,
} from './purchases.js';
import { isSameStore } from './storeNames.js';
import type {
  Cents,
  DateOnly,
  DoneForYouSealed,
  OpenPurchase,
  PurchaseLine,
  StoreEmail,
} from '../runwayTypes.js';

/** How far back a refund with no order number looks for its purchase. */
export const STORE_REFUND_LOOKBACK_DAYS = 60;

/** What a refund or cancellation from a store's email asks of an order. */
export interface StoreAction {
  id: string;
  storeEmail: StoreEmail;
  merchant: string | null;
  date: DateOnly;
  /** Negative, the money it returns; null for a whole-order cancellation that gave no amount. */
  amountCents: Cents | null;
}

/** An order number compared without case, spaces or punctuation; null when too short to tell orders apart. */
export const toOrderKey = (orderNumber: string | null | undefined) => {
  const key = (orderNumber ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return key.length >= 4 && /[0-9]/.test(key) ? key : null;
};

const nameOf = (purchase: Pick<OpenPurchase, 'merchant' | 'label'>) =>
  purchase.merchant?.trim() || purchase.label?.trim() || null;

/** A refund or cancellation read from a store's email that the app has not tied to its order yet, and that nobody has answered. */
export const isOpenStoreAction = (purchase: OpenPurchase) =>
  (purchase.storeEmail?.kind === 'refund' ||
    purchase.storeEmail?.kind === 'cancel') &&
  purchase.amountCents < 0 &&
  purchase.refundOfId === null &&
  purchase.assignedBy === null &&
  purchase.ruleId === null &&
  purchase.needsHome;

/** The one same-store purchase with the order's number, or without one, the one within the lookback with room left; null otherwise. */
export function findStoreOrder(
  action: StoreAction,
  purchases: readonly OpenPurchase[],
): OpenPurchase | null {
  const key = toOrderKey(action.storeEmail.orderNumber);
  const others = purchases.filter(
    (purchase) => purchase.id !== action.id && purchase.amountCents > 0,
  );
  if (action.merchant === null) return null;
  const fits = key
    ? others.filter(
        (purchase) =>
          toOrderKey(purchase.storeEmail?.orderNumber) === key &&
          isSameStore(nameOf(purchase), action.merchant),
      )
    : others.filter(
        (purchase) =>
          (isRefundCandidate(purchase) || purchase.source === 'email') &&
          purchase.pairedWithId === null &&
          purchase.date <= action.date &&
          purchase.date >= action.date - STORE_REFUND_LOOKBACK_DAYS * DAY_MS &&
          isSameStore(nameOf(purchase), action.merchant) &&
          (action.amountCents === null ||
            getRefundableCents(purchase, purchases) >= -action.amountCents),
      );
  return fits.length === 1 ? fits[0] : null;
}

/** An order the bank has not charged: still its email's own record, with no bank charge that may be it. */
export const isUnchargedOrder = (
  order: OpenPurchase,
  purchases: readonly OpenPurchase[],
) =>
  order.source === 'email' &&
  (findEmailTwins(purchases).candidates.get(order.id) ?? []).length === 0;

/** An emailed order still waiting for its bank, which may yet replace it, so nothing is tied to it. */
const isAwaitingBank = (order: OpenPurchase) =>
  order.source === 'email' && order.emailWaiting === true;

/** Takes `cents` off an order's lines in proportion, so they still add up; a line on an envelope that is gone takes none. */
export function takeOffLines(
  lines: readonly PurchaseLine[],
  cents: Cents,
  isLive: (envelopeId: string) => boolean = () => true,
): PurchaseLine[] | null {
  const weights = lines.map((line) =>
    line.envelopeId === null || isLive(line.envelopeId)
      ? Math.max(0, line.cents)
      : 0,
  );
  if (weights.reduce((sum, weight) => sum + weight, 0) < cents) return null;
  const shares = allocate(
    cents,
    weights,
    lines.map((_, index) => String(index).padStart(3, '0')),
  );
  return lines.map((line, index) => ({
    ...line,
    cents: line.cents - shares[index],
  }));
}

/** An order's lines shared among the charges it posted as, in proportion, so each charge's lines add up to its own amount and together they are the order's lines exactly. A line that gives a charge nothing is left out of it. Null when the charges are more than the lines can cover. */
export function splitOrderLines(
  lines: readonly PurchaseLine[],
  chargeCents: readonly Cents[],
): PurchaseLine[][] | null {
  const shared = chargeCents.slice(0, -1).reduce<{
    left: PurchaseLine[] | null;
    taken: PurchaseLine[][];
  }>(
    (state, cents) => {
      const after = state.left && takeOffLines(state.left, cents);
      return after === null || state.left === null
        ? { left: null, taken: state.taken }
        : {
            left: after,
            taken: [
              ...state.taken,
              state.left.map((line, index) => ({
                ...line,
                cents: line.cents - after[index].cents,
              })),
            ],
          };
    },
    { left: [...lines], taken: [] },
  );
  if (shared.left === null) return null;
  return [...shared.taken, shared.left].map((share) =>
    share.filter((line) => line.cents !== 0),
  );
}

export type StorePlan =
  /** Comes off the uncharged order itself. */
  | { kind: 'takeOff'; cents: Cents; amountCents: Cents; lines: PurchaseLine[] }
  /** Comes back as a refund of the order, to where the order counted; at Link it is the bank's own refund (`bankId`) that is placed. */
  | { kind: 'refund'; lines: PurchaseLine[]; bankId: string | null }
  /** Tied to the order, but where it goes is the person's pick (an envelope the order took from is gone). */
  | { kind: 'tie'; bankId: string | null };

/** The bank's own refund an emailed one is: the one open money in from the same store for the same amount, from three days before to ten after. */
export function findBankRefund(
  action: StoreAction,
  purchases: readonly OpenPurchase[],
): OpenPurchase | null {
  const fits = purchases.filter(
    (purchase) =>
      purchase.source === 'link' &&
      purchase.amountCents === action.amountCents &&
      purchase.refundOfId === null &&
      purchase.assignedBy === null &&
      purchase.pairedWithId === null &&
      purchase.incomeDayId === null &&
      purchase.date >= action.date - 3 * DAY_MS &&
      purchase.date <= action.date + 10 * DAY_MS &&
      isSameStore(nameOf(purchase), action.merchant),
  );
  return fits.length === 1 ? fits[0] : null;
}

/** Null when nothing is left to return, the bank may yet replace the order, or the same cancellation was already taken off. */
export function planStoreAction(
  action: StoreAction,
  order: OpenPurchase,
  purchases: readonly OpenPurchase[],
  isLive: (envelopeId: string) => boolean,
): StorePlan | null {
  const others = purchases.filter((purchase) => purchase.id !== action.id);
  const left = getRefundableCents(order, others);
  const asked = action.amountCents === null ? left : -action.amountCents;
  const cents = Math.min(asked, left);
  if (cents <= 0) return null;
  if (action.storeEmail.kind === 'cancel' && order.source === 'email') {
    if (!isUnchargedOrder(order, purchases)) return null;
    const isRepeat = (order.orderLog ?? []).some(
      (entry) =>
        entry.undoneAt === null &&
        entry.cents === cents &&
        Math.abs(entry.on - action.date) <= 2 * DAY_MS,
    );
    const lines = takeOffLines(order.lines, cents, isLive);
    if (isRepeat || lines === null) return null;
    return {
      kind: 'takeOff',
      cents,
      amountCents: order.amountCents - cents,
      lines,
    };
  }
  if (isAwaitingBank(order)) return null;
  const bankId =
    order.source === 'link'
      ? (findBankRefund(action, purchases)?.id ?? null)
      : null;
  if (order.source === 'link' && bankId === null) return null;
  if (action.amountCents === null || cents !== -action.amountCents) {
    return null;
  }
  const back = getRefundLines(cents, order, isLive, others);
  return back.kind === 'lines'
    ? { kind: 'refund', lines: back.lines, bankId }
    : { kind: 'tie', bankId };
}

/** The email events `findStoreWork` reads. */
export interface StoreWorkEvent {
  id: string;
  outcome: string;
  purchaseId: string | null;
  storeEmail?: StoreEmail | null;
}

export interface StoreWork {
  key: string;
  action: StoreAction;
  /** The refund's or cancellation's own purchase; null for a cancellation the email gave no amount for. */
  purchase: OpenPurchase | null;
}

/** Refunds and cancellations still to tie: open purchases, and whole-order cancellations with no amount that no order has logged. */
export function findStoreWork(
  all: readonly OpenPurchase[],
  events: readonly StoreWorkEvent[],
  today: DateOnly,
): StoreWork[] {
  const logged = new Set(
    all.flatMap((purchase) =>
      (purchase.orderLog ?? []).flatMap((entry) =>
        entry.emailEventId === null ? [] : [entry.emailEventId],
      ),
    ),
  );
  const fromPurchases = all
    .filter(isOpenStoreAction)
    .map((purchase): StoreWork => ({
      key: `${purchase.id}:${purchase.updatedAt}`,
      purchase,
      action: {
        id: purchase.id,
        storeEmail: purchase.storeEmail as StoreAction['storeEmail'],
        merchant: purchase.merchant ?? purchase.label,
        date: purchase.date,
        amountCents: purchase.amountCents,
      },
    }));
  const fromEvents = events
    .filter(
      (event) =>
        event.outcome === 'cancel' &&
        event.purchaseId === null &&
        event.storeEmail?.isWholeOrder === true &&
        toOrderKey(event.storeEmail.orderNumber) !== null &&
        !logged.has(event.id),
    )
    .map((event): StoreWork => ({
      key: `event:${event.id}`,
      purchase: null,
      action: {
        id: event.id,
        storeEmail: event.storeEmail as StoreAction['storeEmail'],
        merchant: event.storeEmail?.merchant ?? null,
        date: today,
        amountCents: null,
      },
    }));
  return [...fromPurchases, ...fromEvents];
}

/** Where a refund's lines put the money, in words. */
export const describeStorePlace = (
  lines: readonly PurchaseLine[],
  nameOf: (id: string) => string,
) => {
  const ids = [
    ...new Set(
      lines.flatMap((line) =>
        line.envelopeId === null ? [] : [line.envelopeId],
      ),
    ),
  ];
  if (ids.length === 0) return WORDS.freeToSpend;
  if (ids.length === 1) return nameOf(ids[0]);
  return WORDS.severalEnvelopes;
};

/** The store as the entry names it. */
export const getStoreName = (order: OpenPurchase, action: StoreAction) =>
  order.merchant ?? action.merchant ?? WORDS.store;

/** The change-log sentence of a cancellation taken off an order. */
export const describeStoreCancel = (store: string) =>
  WORDS.cancelSummary(store);

/** The change-log sentence of a refund tied to its order. */
export const describeStoreRefund = (store: string, place: string | null) =>
  WORDS.refundSummary(store, place ?? WORDS.freeToSpend);

/** What a cancellation taken off an uncharged order records in Done for you. */
export function toStoreCancelSealed(
  store: string,
  plan: Extract<StorePlan, { kind: 'takeOff' }>,
  before: OpenPurchase,
  written: OpenPurchase,
  cancel: OpenPurchase | null,
  isBank: boolean,
): DoneForYouSealed {
  const amount = formatSentenceMoney(plan.cents);
  const wholeTitle = isBank
    ? WORDS.bankReversedWhole(store)
    : WORDS.cancelWhole(store);
  const partTitle = isBank
    ? WORDS.bankReversedPart(store, amount)
    : WORDS.cancelTakenOff(store, amount);
  return {
    title: plan.amountCents === 0 ? wholeTitle : partTitle,
    detail: null,
    why: isBank ? WORDS.bankCancelWhy : WORDS.cancelWhy,
    undo: {
      kind: 'storeCancel',
      written,
      before,
      cancel,
      emailEventId: written.orderLog?.at(-1)?.emailEventId ?? null,
    },
    subject: toPurchaseSubject(written),
  };
}

const getRefundTitle = (
  store: string,
  amount: string,
  place: string | null,
  isCancel: boolean,
  isBank: boolean,
) => {
  if (place === null) {
    return isBank
      ? WORDS.bankTied(store, amount)
      : WORDS.refundTied(store, amount);
  }
  if (isBank) {
    return isCancel
      ? WORDS.bankReversedBack(store, amount, place)
      : WORDS.bankRefundApplied(store, amount, place);
  }
  return isCancel
    ? WORDS.cancelAfterCharge(store, amount, place)
    : WORDS.refundApplied(store, amount, place);
};

const getRefundWhy = (store: string, action: StoreAction, isBank: boolean) => {
  if (isBank) return WORDS.bankWhy(store);
  return action.storeEmail.orderNumber !== null
    ? WORDS.refundWhyNumber(action.storeEmail.orderNumber)
    : WORDS.refundWhyStore(store);
};

/** What a refund tied to its order records in Done for you; `place` is null when the person picks where the money goes. */
export function toStoreRefundSealed(
  store: string,
  action: StoreAction,
  applied: OpenPurchase,
  place: string | null,
): DoneForYouSealed {
  const amount = formatSentenceMoney(applied.amountCents);
  const isCancel = action.storeEmail.kind === 'cancel';
  const isBank = action.storeEmail.fromBank === true;
  return {
    title: getRefundTitle(store, amount, place, isCancel, isBank),
    detail: place === null ? WORDS.refundTiedWhy : null,
    why: getRefundWhy(store, action, isBank),
    undo: { kind: 'storeRefund', applied },
    subject: toPurchaseSubject(applied),
  };
}
