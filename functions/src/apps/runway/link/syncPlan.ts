import { createHmac, hkdfSync } from 'node:crypto';

import type { NormalizedTransaction } from './provider.js';

const DEDUPE_INFO = 'runway-dedupe';
const DAY_MS = 86_400_000;
const CLOSING_SETTLE_DAYS = 15;

/** Derived from the plan's data key, so rotating a master key never changes a purchase's dedupe key. */
export const dedupeSubkey = (planKey: Buffer) =>
  Buffer.from(hkdfSync('sha256', planKey, Buffer.alloc(0), DEDUPE_INFO, 32));

export const makeDedupeKey = (
  subkey: Buffer,
  linkId: string,
  providerTransactionId: string,
) =>
  createHmac('sha256', subkey)
    .update(`${linkId}:${providerTransactionId}`)
    .digest('hex');

/** The same key always names the same document, so a replayed sync can never make a second one. */
export const purchaseIdFor = (dedupeKey: string) => dedupeKey.slice(0, 32);

export interface Target {
  accountId: string | null;
  cardId: string | null;
}

interface MappedAccount {
  providerAccountId: string;
  accountId: string | null;
  cardId: string | null;
  isSkipped: boolean;
}

/** The accounts and cards a link brings purchases into; a skipped or not yet matched bank account is left out. */
export const targetsByProviderAccount = (
  providerAccounts: readonly MappedAccount[],
): Map<string, Target> =>
  new Map(
    providerAccounts.flatMap((entry): [string, Target][] =>
      !entry.isSkipped && (entry.accountId !== null || entry.cardId !== null)
        ? [
            [
              entry.providerAccountId,
              { accountId: entry.accountId, cardId: entry.cardId },
            ],
          ]
        : [],
    ),
  );

export interface PurchaseLine {
  envelopeId: string | null;
  cents: number;
  via: string;
}

export interface PurchasePayload {
  amountCents: number;
  merchant: string | null;
  merchantLogo?: string | null;
  merchantDomain?: string | null;
  bankName?: string | null;
  lines: PurchaseLine[];
  paidByCardId: string | null;
  [key: string]: unknown;
}

/** A purchase as the sync sees it: the readable fields and the opened sealed payload. */
export interface PurchaseState {
  docId: string;
  dedupeKey: string;
  date: number;
  status: 'pending' | 'posted';
  /** Whether the bank ever showed it as pending; kept after it posts, since a posted charge replaces its pending one. Null on a purchase stored before it was kept. */
  wasPending: boolean | null;
  needsHome: boolean;
  accountId: string | null;
  expenseId: string | null;
  payload: PurchasePayload;
  isNew: boolean;
  isChanged: boolean;
}

/** Money out waits against Free to Spend until it has a home; money in counts for nothing until it is matched. */
export const waitingLines = (amountCents: number): PurchaseLine[] =>
  amountCents > 0
    ? [{ envelopeId: null, cents: amountCents, via: 'free' }]
    : [];

/** A changed amount (a tip added when it posts) goes to the last line, so the lines still add up to the amount. */
export function repriceLines(
  lines: readonly PurchaseLine[],
  before: number,
  after: number,
): PurchaseLine[] {
  if (lines.length === 0 || before === after) return [...lines];
  return lines.map((line, index) =>
    index === lines.length - 1
      ? { ...line, cents: line.cents + (after - before) }
      : line,
  );
}

/** The document ids a batch of changes may touch, so they can be read once before it is applied. */
export function neededDocIds(
  keyOf: (providerTransactionId: string) => string,
  changed: readonly NormalizedTransaction[],
  removed: readonly string[],
): string[] {
  const ids = [
    ...changed.flatMap((tx) => [
      purchaseIdFor(keyOf(tx.providerTransactionId)),
      ...(tx.pendingTransactionId
        ? [purchaseIdFor(keyOf(tx.pendingTransactionId))]
        : []),
    ]),
    ...removed.map((id) => purchaseIdFor(keyOf(id))),
  ];
  return [...new Set(ids)];
}

/** A placed pending charge the bank dropped: what it counted against, so the person can be told where the money went back. */
export interface ReleasedCharge {
  docId: string;
  date: number;
  title: string | null;
  amountCents: number;
  lines: PurchaseLine[];
}

export interface SyncOutcome {
  /** Every document the batch leaves changed (a state) or deleted (null). */
  writes: Map<string, PurchaseState | null>;
  released: ReleasedCharge[];
  /** A placed pending charge whose posted charge came under a new id: `to` took its place and `from` is deleted. */
  takeovers: { from: string; to: string }[];
  /** The document each arriving or removed transaction touched, which is its pending twin's when it took that over in place. A posted id that took over in place and is later removed can't be traced (the stored purchase keeps only the pending id), so it is absent. */
  docIds: Map<string, string>;
  created: number;
  updated: number;
  removed: number;
  dropped: number;
  /** Days a purchase was written on, before and after, for the closings. */
  touchedDates: number[];
}

function upsert(
  tx: NormalizedTransaction,
  key: string,
  pendingKey: string | null,
  target: Target,
  states: Map<string, PurchaseState>,
): { state: PurchaseState; before: PurchaseState | null } {
  const ownId = purchaseIdFor(key);
  const pendingId = pendingKey === null ? null : purchaseIdFor(pendingKey);
  const current =
    states.get(ownId) ??
    (pendingId === null ? undefined : states.get(pendingId));
  if (!current) {
    const state: PurchaseState = {
      docId: ownId,
      dedupeKey: key,
      date: tx.date,
      status: tx.isPending ? 'pending' : 'posted',
      wasPending: tx.isPending || tx.pendingTransactionId !== null,
      needsHome: true,
      accountId: target.accountId,
      expenseId: null,
      payload: {
        amountCents: tx.amountCents,
        merchant: tx.merchant,
        merchantLogo: tx.merchantLogo,
        merchantDomain: tx.merchantDomain,
        bankName: tx.bankName,
        category: tx.category,
        ruleId: null,
        label: null,
        note: null,
        lines: waitingLines(tx.amountCents),
        refundOfId: null,
        paidByCardId: target.cardId,
        link: null,
        receiptText: null,
        costRef: null,
      },
      isNew: true,
      isChanged: true,
    };
    return { state, before: null };
  }
  const next: PurchaseState = {
    ...current,
    date: tx.date,
    status: tx.isPending ? 'pending' : 'posted',
    wasPending:
      current.wasPending === true ||
      current.status === 'pending' ||
      tx.isPending ||
      tx.pendingTransactionId !== null
        ? true
        : current.wasPending,
    payload: {
      ...current.payload,
      amountCents: tx.amountCents,
      merchant: current.needsHome ? tx.merchant : current.payload.merchant,
      merchantLogo: tx.merchantLogo ?? current.payload.merchantLogo ?? null,
      merchantDomain:
        tx.merchantDomain ?? current.payload.merchantDomain ?? null,
      bankName: tx.bankName ?? current.payload.bankName ?? null,
      category: tx.category ?? current.payload.category ?? null,
      lines: current.needsHome
        ? waitingLines(tx.amountCents)
        : repriceLines(
            current.payload.lines,
            current.payload.amountCents,
            tx.amountCents,
          ),
    },
  };
  const isChanged =
    next.date !== current.date ||
    next.status !== current.status ||
    next.wasPending !== current.wasPending ||
    next.payload.amountCents !== current.payload.amountCents ||
    next.payload.merchant !== current.payload.merchant ||
    (next.payload.merchantLogo ?? null) !==
      (current.payload.merchantLogo ?? null) ||
    (next.payload.merchantDomain ?? null) !==
      (current.payload.merchantDomain ?? null) ||
    (next.payload.bankName ?? null) !== (current.payload.bankName ?? null) ||
    next.payload.category !== current.payload.category ||
    JSON.stringify(next.payload.lines) !==
      JSON.stringify(current.payload.lines);
  return {
    state: { ...next, isChanged: current.isChanged || isChanged },
    before: current,
  };
}

const TAKEOVER_DAYS = 10;
const TIED_FIELDS = [
  'costRef',
  'billRef',
  'pairedWithId',
  'cardPaymentMoveId',
  'incomeDayId',
  'refundOfId',
] as const;

/** A purchase another record leans on (a cost marked paid, a bill, a pair, a pay day) is left for the person: removing it here would leave that record pointing at nothing. */
const isTied = (state: PurchaseState) =>
  TIED_FIELDS.some((field) => {
    const value = state.payload[field];
    return value !== null && value !== undefined;
  });
const TAKEOVER_SHARE = 0.25;
const TAKEOVER_MIN_CENTS = 500;

const sameName = (a: string | null, b: string | null) =>
  a !== null &&
  b !== null &&
  a.trim().toLowerCase() !== '' &&
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** A posted charge that arrived with no pending id is the dropped one's only when it is the same account, merchant, a few days later and close in amount (a tip). */
const isLikelyPosted = (dropped: PurchaseState, posted: PurchaseState) =>
  posted.accountId === dropped.accountId &&
  posted.payload.paidByCardId === dropped.payload.paidByCardId &&
  sameName(posted.payload.merchant, dropped.payload.merchant) &&
  posted.date >= dropped.date &&
  posted.date <= dropped.date + TAKEOVER_DAYS * DAY_MS &&
  posted.payload.amountCents > 0 &&
  Math.abs(posted.payload.amountCents - dropped.payload.amountCents) <=
    Math.max(
      TAKEOVER_MIN_CENTS,
      Math.round(dropped.payload.amountCents * TAKEOVER_SHARE),
    );

/** The posted charge takes the dropped one's place: what the person decided stays, and a changed amount goes to the last line. */
const takeOver = (
  dropped: PurchaseState,
  posted: PurchaseState,
): PurchaseState => ({
  ...dropped,
  docId: posted.docId,
  dedupeKey: posted.dedupeKey,
  date: posted.date,
  status: 'posted',
  wasPending: true,
  accountId: posted.accountId,
  payload: {
    ...dropped.payload,
    amountCents: posted.payload.amountCents,
    merchantLogo:
      posted.payload.merchantLogo ?? dropped.payload.merchantLogo ?? null,
    merchantDomain:
      posted.payload.merchantDomain ?? dropped.payload.merchantDomain ?? null,
    bankName: posted.payload.bankName ?? dropped.payload.bankName ?? null,
    category: posted.payload.category ?? dropped.payload.category ?? null,
    lines: repriceLines(
      dropped.payload.lines,
      dropped.payload.amountCents,
      posted.payload.amountCents,
    ),
  },
  isNew: true,
  isChanged: true,
});

/**
 * Applies one batch of the provider's changes to the purchases already stored (`existing`, keyed by document id).
 * A posted charge whose pending twin is stored updates that document, keeping what the person decided about it.
 * A pending charge the bank drops stops counting: a waiting one is deleted, a placed one is deleted and reported, or
 * taken over by the one posted charge in this batch that clearly replaces it.
 */
export function applyTransactions(
  keyOf: (providerTransactionId: string) => string,
  targets: ReadonlyMap<string, Target>,
  added: readonly NormalizedTransaction[],
  modified: readonly NormalizedTransaction[],
  removed: readonly string[],
  existing: ReadonlyMap<string, PurchaseState>,
): SyncOutcome {
  const states = new Map(existing);
  const writes = new Map<string, PurchaseState | null>();
  const counts = { removed: 0, dropped: 0 };
  const touchedDates: number[] = [];
  const arrivals = new Set<string>();
  const docIds = new Map<string, string>();

  [...added, ...modified].forEach((tx) => {
    const target = targets.get(tx.providerAccountId);
    if (!target) {
      counts.dropped += 1;
      return;
    }
    const pendingKey = tx.pendingTransactionId
      ? keyOf(tx.pendingTransactionId)
      : null;
    const { state, before } = upsert(
      tx,
      keyOf(tx.providerTransactionId),
      pendingKey,
      target,
      states,
    );
    if (state.isNew || state.isChanged) {
      touchedDates.push(
        state.date,
        ...(before && before.date !== state.date ? [before.date] : []),
      );
    }
    if (state.isNew && pendingKey === null && !tx.isPending) {
      arrivals.add(state.docId);
    }
    states.set(state.docId, state);
    writes.set(state.docId, state);
    docIds.set(tx.providerTransactionId, state.docId);
  });

  const gone = removed.flatMap((providerTransactionId) => {
    const docId = purchaseIdFor(keyOf(providerTransactionId));
    const state = states.get(docId);
    if (state) docIds.set(providerTransactionId, docId);
    if (!state || state.status !== 'pending') return [];
    if (!state.needsHome && isTied(state)) return [];
    counts.removed += 1;
    touchedDates.push(state.date);
    states.delete(docId);
    if (state.isNew) writes.delete(docId);
    else writes.set(docId, null);
    return state.needsHome || state.isNew ? [] : [state];
  });

  const candidatesOf = (dropped: PurchaseState) =>
    [...arrivals].flatMap((docId) => {
      const posted = states.get(docId);
      return posted && posted.needsHome && isLikelyPosted(dropped, posted)
        ? [posted]
        : [];
    });
  const claims = gone.reduce((tally, dropped) => {
    const found = candidatesOf(dropped);
    return found.length === 1
      ? tally.set(found[0].docId, (tally.get(found[0].docId) ?? 0) + 1)
      : tally;
  }, new Map<string, number>());

  const takeovers: SyncOutcome['takeovers'] = [];
  const released: ReleasedCharge[] = [];
  gone.forEach((dropped) => {
    const found = candidatesOf(dropped);
    const posted = found.length === 1 ? found[0] : null;
    if (posted && claims.get(posted.docId) === 1) {
      const state = takeOver(dropped, posted);
      states.set(state.docId, state);
      writes.set(state.docId, state);
      takeovers.push({ from: dropped.docId, to: state.docId });
      return;
    }
    const title = dropped.payload.label ?? dropped.payload.merchant;
    released.push({
      docId: dropped.docId,
      date: dropped.date,
      title: typeof title === 'string' && title.trim() !== '' ? title : null,
      amountCents: dropped.payload.amountCents,
      lines: dropped.payload.lines,
    });
  });

  const kept = new Map(
    [...writes].filter(
      ([, state]) => state === null || state.isNew || state.isChanged,
    ),
  );
  const present = [...kept.values()].flatMap((state) => (state ? [state] : []));
  const result: SyncOutcome = {
    writes: kept,
    released,
    takeovers,
    docIds,
    touchedDates,
    created: present.filter((state) => state.isNew).length,
    updated: present.filter((state) => !state.isNew).length,
    ...counts,
  };
  return result;
}

const toMonthKey = (date: number) => {
  const value = new Date(date);
  return `${String(value.getUTCFullYear()).padStart(4, '0')}-${String(value.getUTCMonth() + 1).padStart(2, '0')}`;
};

const previousMonth = (month: string) => {
  const [year, number] = month.split('-').map(Number);
  return toMonthKey(Date.UTC(year, number - 2, 1));
};

/** The earliest month a closing may already hold that these days touch, merged with `current`; null when none is touched. Mirrors the app's own mark so a write into a closed month reopens it. */
export function getDirtyFrom(
  current: string | null,
  dates: readonly number[],
  today: number,
): string | null {
  const lastClosable = previousMonth(
    toMonthKey(today + 2 * DAY_MS - CLOSING_SETTLE_DAYS * DAY_MS),
  );
  const closed = dates.map(toMonthKey).filter((month) => month <= lastClosable);
  if (closed.length === 0) return null;
  return [...(current === null ? [] : [current]), ...closed].sort()[0];
}
