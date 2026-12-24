import { readTickRef, type PayTransfer } from '../../engine/payTransfers.js';
import type {
  Cents,
  OpenPurchase,
  PurchasePairKind,
} from '../../runwayTypes.js';

export interface AccountPairEntry {
  out: OpenPurchase;
  into: OpenPurchase;
  kind: PurchasePairKind;
}

/** The pairs still whole, as the phone's pairs list reads them: both sides point at each other and cancel. */
export const getWholePairs = (
  purchases: readonly OpenPurchase[],
): AccountPairEntry[] => {
  const byId = new Map(purchases.map((purchase) => [purchase.id, purchase]));
  return [...byId.values()].flatMap((out) => {
    const into =
      out.pairedWithId === null ? undefined : byId.get(out.pairedWithId);
    return out.amountCents > 0 &&
      out.pairKind !== null &&
      into !== undefined &&
      into.pairedWithId === out.id &&
      into.amountCents === -out.amountCents
      ? [{ out, into, kind: out.pairKind }]
      : [];
  });
};

export interface MoveWindow {
  start: number;
  end: number;
}

export interface TickRef {
  dayKey: string;
  lineId: string;
}

type Hop = Pick<PayTransfer, 'fromAccountId' | 'toAccountId'>;

export const isTickRecorded = (into: OpenPurchase, tick: TickRef) => {
  if (!into.tickedDayKey) return false;
  const read = readTickRef(into.tickedDayKey, into.accountId);
  return read?.dayKey === tick.dayKey && read.lineId === tick.lineId;
};

const isOnRoute = (
  hop: Hop,
  fromAccountId: string | null,
  into: OpenPurchase,
) =>
  into.accountId === hop.toAccountId &&
  (hop.fromAccountId === null || fromAccountId === hop.fromAccountId);

const isInWindow = (into: OpenPurchase, window: MoveWindow | null) =>
  window !== null && into.date >= window.start && into.date < window.end;

/** The paired moves that count toward one payday transfer: on its route, inside its window or recorded as its tick. */
const getCounted = (
  pairs: readonly AccountPairEntry[],
  window: MoveWindow | null,
  hop: Hop,
  tick: TickRef,
) =>
  pairs.filter(
    ({ out, into, kind }) =>
      kind === 'transfer' &&
      isOnRoute(hop, out.accountId, into) &&
      (isInWindow(into, window) || isTickRecorded(into, tick)),
  );

export const getMovedCents = (
  pairs: readonly AccountPairEntry[],
  window: MoveWindow | null,
  hop: Hop,
  tick: TickRef,
  exceptId: string | null = null,
): Cents =>
  getCounted(pairs, window, hop, tick)
    .filter(({ into }) => into.id !== exceptId)
    .reduce((sum, { into }) => sum - into.amountCents, 0);

export interface TickExit {
  tick: TickRef;
  isShort: boolean;
  /** Pairs whose record goes with the untick. */
  clear: OpenPurchase[];
  /** The pair that takes over the record of a tick that still holds. */
  handTo: OpenPurchase | null;
}

/** What leaving a pair does to the ticks pairing made: `rest` is every pair still whole, `findHop` the transfer a tick names, null when the day no longer asks for it. */
export const planTickExits = (
  gone: { into: OpenPurchase; fromAccountId: string | null },
  rest: readonly AccountPairEntry[],
  findHop: (
    tick: TickRef,
  ) => { cents: Cents; window: MoveWindow | null; hop: Hop } | null,
): TickExit[] => {
  const refs = [gone.into, ...rest.map(({ into }) => into)].flatMap((into) => {
    if (!into.tickedDayKey || into.accountId !== gone.into.accountId) {
      return [];
    }
    const tick = readTickRef(into.tickedDayKey, into.accountId);
    return tick === null ? [] : [tick];
  });
  const unique = [
    ...new Map(
      refs.map((ref) => [`${ref.dayKey} ${ref.lineId}`, ref]),
    ).values(),
  ];
  return unique.flatMap((tick): TickExit[] => {
    const holders = rest
      .map(({ into }) => into)
      .filter((into) => isTickRecorded(into, tick));
    const isGoneHolder = isTickRecorded(gone.into, tick);
    const found = findHop(tick);
    const unheld = { tick, clear: holders, handTo: null };
    if (found === null) {
      return isGoneHolder && holders.length === 0
        ? [{ ...unheld, isShort: true }]
        : [];
    }
    const isCounted =
      isGoneHolder ||
      (isOnRoute(found.hop, gone.fromAccountId, gone.into) &&
        isInWindow(gone.into, found.window));
    if (!isCounted) return [];
    const counted = getCounted(rest, found.window, found.hop, tick);
    const moved = counted.reduce((sum, { into }) => sum - into.amountCents, 0);
    if (moved < found.cents) return [{ ...unheld, isShort: true }];
    if (holders.length > 0) return [];
    const next = counted.find(({ into }) => !into.tickedDayKey) ?? counted[0];
    return [{ tick, isShort: false, clear: [], handTo: next.into }];
  });
};
