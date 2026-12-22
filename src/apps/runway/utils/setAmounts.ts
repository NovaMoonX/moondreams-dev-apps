import type { Cents } from '@apps/runway/types';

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
