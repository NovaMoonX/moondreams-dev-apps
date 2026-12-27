import {
  getVersionStretches,
  planStretches,
} from '@apps/runway/engine/resolve';
import type {
  Cents,
  EnvelopeSealed,
  GoalSealed,
  OpenVersion,
  Priority,
} from '@apps/runway/types';

export interface AmountPlace {
  id: string;
  hasCents: Cents;
  floor: Cents;
  suggestedCents: Cents;
}

export type Amounts = Readonly<Record<string, Cents>>;

export interface Take {
  id: string;
  cents: Cents;
}

export const getRoom = ({
  hasCents,
  floor,
}: Pick<AmountPlace, 'hasCents' | 'floor'>): Cents =>
  Math.max(0, hasCents - floor);

export const getTotal = (
  places: readonly AmountPlace[],
  amounts: Amounts,
): Cents => places.reduce((sum, { id }) => sum + (amounts[id] ?? 0), 0);

/** What can be found: the need, or all the places hold when that is less. */
export const getTarget = (places: readonly AmountPlace[], need: Cents): Cents =>
  Math.min(
    Math.max(0, need),
    places.reduce((sum, place) => sum + getRoom(place), 0),
  );

/** The most one place can take now: what it has to give, never past what the others leave unfound. */
export function getLimit(
  places: readonly AmountPlace[],
  amounts: Amounts,
  id: string,
  need: Cents,
): Cents {
  const place = places.find((entry) => entry.id === id);
  if (place === undefined) return 0;
  const others = getTotal(places, amounts) - (amounts[id] ?? 0);
  return Math.min(getRoom(place), Math.max(0, need - others));
}

export const setAmount = (
  places: readonly AmountPlace[],
  amounts: Amounts,
  id: string,
  cents: Cents,
  need: Cents,
): Record<string, Cents> => ({
  ...amounts,
  [id]: Math.min(
    getLimit(places, amounts, id, need),
    Math.max(0, Math.round(cents)),
  ),
});

/** A drag moves in whole dollars; the end of the track keeps its cents. */
export const slideTo = (raw: Cents, cap: Cents): Cents =>
  raw >= cap ? cap : Math.min(cap, Math.max(0, Math.round(raw / 100) * 100));

/** Each place in turn gives all it can until the need is met. */
export function takeInOrder(
  places: readonly AmountPlace[],
  need: Cents,
): Record<string, Cents> {
  return places.reduce<{ amounts: Record<string, Cents>; left: Cents }>(
    (acc, place) => {
      const take = Math.min(getRoom(place), acc.left);
      return {
        amounts: { ...acc.amounts, [place.id]: take },
        left: acc.left - take,
      };
    },
    { amounts: {}, left: Math.max(0, need) },
  ).amounts;
}

/** The places share the need evenly; one that holds less gives all it has and the rest share what is left. */
export function takeShared(
  places: readonly AmountPlace[],
  need: Cents,
): Record<string, Cents> {
  const smallestFirst = places
    .map((place, index) => ({ place, index }))
    .sort((a, b) => getRoom(a.place) - getRoom(b.place) || b.index - a.index);
  return smallestFirst.reduce<{
    amounts: Record<string, Cents>;
    left: Cents;
  }>(
    (acc, { place }, position) => {
      const take = Math.min(
        getRoom(place),
        Math.ceil(acc.left / (smallestFirst.length - position)),
      );
      return {
        amounts: { ...acc.amounts, [place.id]: take },
        left: acc.left - take,
      };
    },
    { amounts: {}, left: Math.max(0, need) },
  ).amounts;
}

/** The suggested split, held to what each place has and never past the need. */
export const getSuggested = (
  places: readonly AmountPlace[],
  need: Cents,
): Record<string, Cents> =>
  takeInOrder(
    places.map((place) => ({
      ...place,
      floor: 0,
      hasCents: Math.min(getRoom(place), Math.max(0, place.suggestedCents)),
    })),
    need,
  );

export interface PickPlace extends AmountPlace {
  /** A Want the suggestion may take from; nothing else is ever picked for the person. */
  isWant: boolean;
}

/** A line a light pay may take from on its own: a Want that isn't a bill, a goal or due before the next pay. */
export const isLightWant = (
  line: {
    lineId: string;
    itemId: string;
    tier: string;
    cents: Cents;
    repaysFree?: boolean;
  },
  held: {
    billLineIds: ReadonlySet<string>;
    goalIds: ReadonlySet<string>;
    protectedIds: ReadonlySet<string>;
  },
) =>
  line.cents > 0 &&
  !line.repaysFree &&
  line.tier === 'want' &&
  !held.billLineIds.has(line.lineId) &&
  !held.goalIds.has(line.itemId) &&
  !held.protectedIds.has(line.lineId);

export const takeFromWants = (
  places: readonly PickPlace[],
  need: Cents,
): Record<string, Cents> =>
  takeInOrder(
    places.filter((place) => place.isWant),
    need,
  );

/** Wants first, then the place that covers the rest; nothing else is picked for the person. */
export const takeWantsThen = (
  places: readonly PickPlace[],
  need: Cents,
  restId: string,
): Record<string, Cents> =>
  takeInOrder(
    [
      ...places.filter((place) => place.isWant),
      ...places.filter((place) => place.id === restId),
    ],
    need,
  );

/** When the Wants cover the need the picks share it; when they don't, each picked Want still gives what was suggested and the other picks share what is left. */
export function takeForPicks(
  places: readonly PickPlace[],
  need: Cents,
  picked: readonly string[],
): Record<string, Cents> {
  const suggested = takeFromWants(places, need);
  const chosen = places.filter((place) => picked.includes(place.id));
  if (getTotal(places, suggested) >= need) return takeShared(chosen, need);
  const kept = Object.fromEntries(
    chosen.flatMap(({ id }) =>
      (suggested[id] ?? 0) > 0 ? [[id, suggested[id]] as const] : [],
    ),
  );
  const rest = chosen.filter((place) => !Object.hasOwn(kept, place.id));
  return {
    ...takeShared(rest, need - getTotal(places, kept)),
    ...kept,
  };
}

export function getStatus(
  places: readonly AmountPlace[],
  amounts: Amounts,
  need: Cents,
) {
  const found = getTotal(places, amounts);
  const target = getTarget(places, need);
  return {
    found,
    target,
    toGo: Math.max(0, target - found),
    isShort: target < need,
    canUse: target > 0 && found === target,
  };
}

/** The moves that carry what each source gives into what needs it, targets filled in order. */
export function splitMoves(
  takes: readonly Take[],
  targets: readonly Take[],
): { fromId: string; toId: string; cents: Cents }[] {
  return takes.reduce<{
    moves: { fromId: string; toId: string; cents: Cents }[];
    open: Take[];
  }>(
    (acc, take) => {
      const filled = acc.open.reduce<{
        moves: { fromId: string; toId: string; cents: Cents }[];
        open: Take[];
        left: Cents;
      }>(
        (inner, target) => {
          const cents = Math.min(inner.left, target.cents);
          return {
            moves:
              cents > 0
                ? [...inner.moves, { fromId: take.id, toId: target.id, cents }]
                : inner.moves,
            open:
              target.cents > cents
                ? [
                    ...inner.open,
                    { id: target.id, cents: target.cents - cents },
                  ]
                : inner.open,
            left: inner.left - cents,
          };
        },
        { moves: [], open: [], left: take.cents },
      );
      return { moves: [...acc.moves, ...filled.moves], open: filled.open };
    },
    { moves: [], open: [...targets] },
  ).moves;
}

export interface PlannedPlace {
  id: string;
  name: string;
  plannedCents: Cents;
  givenCents: Cents;
}

// A take from a place this pay already shorts would save far less than planned minus the take.
export const splitShortPlaces = <T extends PlannedPlace>(
  places: readonly T[],
) => ({
  offered: places.filter((place) => place.givenCents >= place.plannedCents),
  leftOut: places
    .filter((place) => place.givenCents < place.plannedCents)
    .map((place) => place.name),
});

/** What each place is suggested to give: Wants first, then Shoulds, the lowest ranked first; a Must is never picked. */
export const suggestByPriority = (
  places: readonly {
    id: string;
    hasCents: Cents;
    priority: Priority;
    orderIndex: number;
  }[],
  need: Cents,
): Amounts =>
  [...places]
    .filter(({ priority }) => priority !== 'must')
    .sort(
      (a, b) =>
        Number(a.priority !== 'want') - Number(b.priority !== 'want') ||
        b.orderIndex - a.orderIndex,
    )
    .reduce<{ amounts: Amounts; left: Cents }>(
      (acc, place) => {
        const take = Math.min(place.hasCents, acc.left);
        return {
          amounts: { ...acc.amounts, [place.id]: take },
          left: acc.left - take,
        };
      },
      { amounts: {}, left: Math.max(0, need) },
    ).amounts;

/** The least amount from every pay that finds each shortfall from the pays on or before its pay-on day; one with no pay left asks nothing. */
export const getPerPayTake = (
  shorts: readonly { cents: Cents; payOn: number }[],
  payOns: readonly number[],
): Cents =>
  [...shorts]
    .sort((a, b) => a.payOn - b.payOn)
    .reduce<{ take: Cents; total: Cents }>(
      (acc, { cents, payOn }) => {
        const count = payOns.filter((on) => on <= payOn).length;
        if (count === 0) return acc;
        const total = acc.total + cents;
        return { take: Math.max(acc.take, Math.ceil(total / count)), total };
      },
      { take: 0, total: 0 },
    ).take;

export const lowerByTake = (plannedCents: Cents, take: Cents): Cents =>
  Math.max(0, plannedCents - take);

type FundedPayload = EnvelopeSealed | GoalSealed;
type SideVersion = OpenVersion & { payload: FundedPayload };

/** A take and a pause laid on every stretch from the change on, each losing the take from its own per-pay amount. */
export const planSideStretches = (
  stored: readonly OpenVersion[],
  itemId: string,
  span: { effectiveFrom: number; effectiveUntil: number | null },
  { takeCents, isPaused }: { takeCents: Cents; isPaused: boolean },
) => {
  const versions = stored as readonly SideVersion[];
  const first = getVersionStretches<SideVersion, FundedPayload>(
    versions,
    itemId,
    span.effectiveFrom,
  )[0]?.payload;
  if (!first) return null;
  const before = planStretches<SideVersion, FundedPayload>(
    versions,
    itemId,
    span,
    first,
    first,
  ).written;
  const lower = (payload: FundedPayload): FundedPayload => {
    const { amount, cadence } = payload.funding;
    const taken =
      takeCents > 0 &&
      amount.kind === 'exact' &&
      cadence.kind === 'everyIncomeDay'
        ? {
            ...payload,
            funding: {
              ...payload.funding,
              amount: {
                kind: 'exact' as const,
                cents: lowerByTake(amount.cents, takeCents),
              },
            },
          }
        : payload;
    return isPaused ? { ...(taken as GoalSealed), state: 'paused' } : taken;
  };
  const written = before.map((stretch) => ({
    ...stretch,
    payload: lower(stretch.payload),
  }));
  return { before, written };
};

/** The takes a change still has room for on its dates, and the places whose take it no longer does. */
export const splitTakes = (
  takes: Amounts,
  need: Cents,
  places: readonly { id: string; hasCents: Cents }[],
) => {
  const asked = Object.entries(takes).filter(([, cents]) => cents > 0);
  const fits = ([id, cents]: [string, Cents]) =>
    need > 0 &&
    places.some((place) => place.id === id && cents <= place.hasCents);
  return {
    applying: Object.fromEntries(asked.filter(fits)),
    lapsedIds: asked.filter((entry) => !fits(entry)).map(([id]) => id),
  };
};
