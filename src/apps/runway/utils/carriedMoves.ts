import type {
  CarriedPart,
  MoveCardCents,
  RoutedCardPart,
  TickedCardPart,
  WaitingMoveInput,
} from '@apps/runway/engine/accountShares';
import { DAY_MS } from '@apps/runway/engine/dates';
import { getMoveWindow } from '@apps/runway/engine/moves';
import type { BillPayment } from '@apps/runway/engine/demands';
import {
  FREE_TO_SPEND_PART_NAME,
  readTickRef,
} from '@apps/runway/engine/payTransfers';
import { findCodesIn } from '@apps/runway/engine/transferCodes';
import type {
  Cents,
  DateOnly,
  MoveNote,
  OpenAccount,
  OpenDay,
} from '@apps/runway/types';
import { getAccountMoveName } from '@apps/runway/utils/accountText';
import type { NamedOwnAccountMove } from '@apps/runway/engine/ownAccountMoves';

type NotedDay = Pick<
  OpenDay,
  'id' | 'status' | 'expectedOn' | 'arrivedOn' | 'doneLineIds' | 'moveNotes'
>;

/** A move a payday's list still shows as ticked, with the note of what it was for. */
export interface TickedNote {
  dayKey: string;
  lineId: string;
  start: DateOnly;
  /** The next income day, which the window stops before. */
  end: DateOnly;
  note: MoveNote;
}

/** Every ticked move with a note, from the paydays given; `incomeOns` are the plan's income days, which end each payday's window. */
export const getTickedNotes = (
  days: readonly NotedDay[],
  incomeOns: readonly DateOnly[],
): TickedNote[] =>
  days
    .filter((day) => day.status === 'confirmed')
    .flatMap((day) => {
      const later = incomeOns.filter((on) => on > day.expectedOn);
      const window = getMoveWindow(
        day.arrivedOn ?? day.expectedOn,
        later.length === 0 ? null : Math.min(...later),
      );
      return Object.entries(day.moveNotes)
        .filter(([lineId]) => day.doneLineIds.includes(lineId))
        .map(([lineId, note]) => ({ dayKey: day.id, lineId, ...window, note }));
    });

/** The ticked move each bank transfer is, by the transfer's money-out purchase: the tick its pairing made, else the code in its text, else the one move on its route for exactly its amount inside the payday's window. A move answers for one transfer. */
export const linkNotes = (
  notes: readonly TickedNote[],
  moves: readonly NamedOwnAccountMove[],
  tickRefById: Readonly<Record<string, string | null>>,
): Map<string, TickedNote> => {
  const isSameRoute = (entry: TickedNote, move: NamedOwnAccountMove) =>
    entry.note.toAccountId === move.toAccountId &&
    (entry.note.fromAccountId ?? move.fromAccountId) === move.fromAccountId;
  const only = (list: readonly TickedNote[]) =>
    list.length === 1 ? list[0] : undefined;
  const readers: ((
    move: NamedOwnAccountMove,
    open: readonly TickedNote[],
  ) => TickedNote | undefined)[] = [
    (move, open) => {
      const ref = move.purchaseIds
        .map((id) => tickRefById[id] ?? null)
        .find((entry) => entry !== null);
      const tick = ref == null ? null : readTickRef(ref, move.toAccountId);
      return open.find(
        (entry) =>
          entry.dayKey === tick?.dayKey &&
          entry.lineId === tick.lineId &&
          isSameRoute(entry, move),
      );
    },
    (move, open) => {
      const codes = findCodesIn(move.text);
      return open.find(
        (entry) => entry.note.code !== null && codes.includes(entry.note.code),
      );
    },
    (move, open) =>
      findCodesIn(move.text).length > 0
        ? undefined
        : only(
            open.filter(
              (entry) =>
                isSameRoute(entry, move) &&
                entry.note.cents === move.cents &&
                move.on >= entry.start &&
                move.on < entry.end,
            ),
          ),
  ];
  return readers.reduce(
    (found, read) =>
      moves.reduce((linked, move) => {
        const taken = new Set(linked.values());
        const entry = linked.has(move.id)
          ? undefined
          : read(
              move,
              notes.filter((note) => !taken.has(note)),
            );
        return entry === undefined ? linked : linked.set(move.id, entry);
      }, found),
    new Map<string, TickedNote>(),
  );
};

/** A note's parts as far as the transfer's own amount went, first part first. */
const getCarriedParts = (note: MoveNote, movedCents: Cents) =>
  note.parts.reduce<{ left: Cents; parts: MoveNote['parts'] }>(
    ({ left, parts }, part) => {
      const cents = Math.min(part.cents, left);
      return {
        left: left - cents,
        parts: cents > 0 ? [...parts, { ...part, cents }] : parts,
      };
    },
    { left: movedCents, parts: [] },
  ).parts;

export interface CarriedMovesInput {
  notes: readonly TickedNote[];
  moves: readonly NamedOwnAccountMove[];
  /** The tick a transfer's pairing made, by purchase id. */
  tickRefById: Readonly<Record<string, string | null>>;
  billPayments: Readonly<Record<string, readonly BillPayment[]>>;
  /** What Free to Spend covers of each bill. */
  coveredByBill: Readonly<Record<string, Cents>>;
  /** The items and cards the plan still has, by the name each goes by now. */
  live: readonly { id: string; name: string }[];
  cardIds: ReadonlySet<string>;
  accounts: readonly Pick<OpenAccount, 'id' | 'name' | 'lastFour' | 'holds'>[];
  today: DateOnly;
  /** The person's calendar day an instant falls on. */
  toDay: (at: number) => DateOnly;
  /** Whether an account's balance was read or typed after an instant, so it may already show a transfer ticked then. */
  isReadSince: (accountId: string, at: number) => boolean;
  /** Whether two accounts are at one bank, where a transfer shows at once. */
  isSameBank: (fromAccountId: string, toAccountId: string) => boolean;
  /** Whether either account shows money of exactly this amount moving since the day given. */
  isSeenMoving: (note: MoveNote, since: DateOnly) => boolean;
}

/** A note's parts less what a bank transfer already brought, its cards first, since a transfer no note answers for counts as card money. */
const getPartsLeft = (
  note: MoveNote,
  landedCents: Cents,
  isCard: (part: MoveNote['parts'][number]) => boolean,
) =>
  [
    ...note.parts.filter(isCard),
    ...note.parts.filter((part) => !isCard(part)),
  ].reduce<{ landed: Cents; parts: MoveNote['parts'] }>(
    ({ landed, parts }, part) => {
      const taken = Math.min(part.cents, landed);
      return {
        landed: landed - taken,
        parts:
          part.cents > taken
            ? [...parts, { ...part, cents: part.cents - taken }]
            : parts,
      };
    },
    { landed: landedCents, parts: [] },
  ).parts;

/** How long a transfer between two banks is taken to be on its way when neither side shows it. */
const TRANSIT_DAYS = 3;

/** Where the money ticked payday moves carried sits now: each unpaid bill's part in the account its move ends in, how much of each bank transfer was for a card, the card money ticked before the bank shows it, and the ticked transfers no balance shows yet. */
export const getCarriedMoves = (
  input: CarriedMovesInput,
): {
  carried: CarriedPart[];
  cardCentsByMove: Record<string, MoveCardCents>;
  tickedCardParts: TickedCardPart[];
  sentMoves: WaitingMoveInput[];
} => {
  const linked = linkNotes(input.notes, input.moves, input.tickRefById);
  const centsById = new Map(input.moves.map((move) => [move.id, move.cents]));
  // A note saved before parts kept their id names an item only when nothing else goes by that name.
  const idOf = (part: MoveNote['parts'][number]) => {
    if (part.itemId !== null) return part.itemId;
    const named = input.live.filter((entry) => entry.name === part.name);
    return named.length === 1 ? named[0].id : null;
  };
  // A part no one name settles is only kept from a card when it can't be one.
  const mayBeCard = (part: MoveNote['parts'][number]) => {
    const named = input.live.filter((entry) => entry.name === part.name);
    return (
      idOf(part) === null &&
      part.name !== FREE_TO_SPEND_PART_NAME &&
      (named.length === 0 || named.some((entry) => input.cardIds.has(entry.id)))
    );
  };
  const movedFrom = new Map(
    input.moves.flatMap((move) => {
      const entry = linked.get(move.id);
      return entry === undefined ? [] : [[entry, move.fromAccountId] as const];
    }),
  );
  const fromOf = (entry: TickedNote) =>
    entry.note.fromAccountId ?? movedFrom.get(entry) ?? null;
  const hopsBeside = (entry: TickedNote) =>
    input.notes.filter(
      (other) => other !== entry && other.dayKey === entry.dayKey,
    );
  // An older note only names the last account, as it was then, so after a rename its part is followed along the day's hops, then to where its item is kept; null for a card with no next hop yet.
  const finalOf = (
    entry: TickedNote,
    part: MoveNote['parts'][number],
    seen: readonly TickedNote[] = [],
  ): string | null => {
    const kept = part.finalAccountId ?? null;
    if (input.accounts.some((account) => account.id === kept)) return kept;
    const onDay = [entry, ...hopsBeside(entry)].find(
      ({ note }) => note.toName === part.finalName,
    );
    if (onDay !== undefined) return onDay.note.toAccountId;
    const named = input.accounts.filter(
      (account) =>
        getAccountMoveName(account, input.accounts) === part.finalName,
    );
    if (named.length === 1) return named[0].id;
    const itemId = idOf(part);
    const next = hopsBeside(entry)
      .filter(
        (hop) => !seen.includes(hop) && fromOf(hop) === entry.note.toAccountId,
      )
      .flatMap((hop) =>
        hop.note.parts
          .filter((other) => itemId !== null && idOf(other) === itemId)
          .map((other) => ({ hop, other })),
      )[0];
    return next === undefined
      ? (input.accounts.find(
          (account) => itemId !== null && account.holds.includes(itemId),
        )?.id ?? null)
      : finalOf(next.hop, next.other, [...seen, entry]);
  };
  const openCentsOf = (billId: string, entry: TickedNote) => {
    const open = (input.billPayments[billId] ?? []).filter(
      (payment) =>
        payment.paid === null &&
        payment.payOn >= entry.start &&
        payment.payOn < entry.end,
    );
    return open.length === 0
      ? 0
      : Math.min(
          open.reduce((sum, payment) => sum + payment.totalCents, 0),
          open.reduce((sum, payment) => sum + payment.heldNowCents, 0) +
            (input.coveredByBill[billId] ?? 0),
        );
  };
  const movedCentsOf = new Map(
    [...linked].map(([moveId, entry]) => [entry, centsById.get(moveId) ?? 0]),
  );
  const carried = input.notes
    .flatMap((entry) =>
      getCarriedParts(
        entry.note,
        movedCentsOf.get(entry) ?? entry.note.cents,
      ).flatMap((part): CarriedPart[] => {
        const itemId = idOf(part);
        const accountId = finalOf(entry, part) ?? entry.note.toAccountId;
        const cents =
          itemId === null
            ? 0
            : Math.min(part.cents, openCentsOf(itemId, entry));
        return itemId === null || cents <= 0
          ? []
          : [{ dayKey: entry.dayKey, itemId, accountId, cents }];
      }),
    )
    // Two hops of one payday carry the same money on, so it counts once, at what both moved.
    .reduce<CarriedPart[]>((list, part) => {
      const same = list.find(
        (other) =>
          other.dayKey === part.dayKey &&
          other.itemId === part.itemId &&
          other.accountId === part.accountId,
      );
      return same === undefined
        ? [...list, part]
        : list.map((other) =>
            other === same
              ? { ...other, cents: Math.min(other.cents, part.cents) }
              : other,
          );
    }, []);
  const isCardPart = (part: MoveNote['parts'][number]) => {
    const id = idOf(part);
    return id !== null && input.cardIds.has(id);
  };
  const cardCentsFor = (
    entry: TickedNote,
    cardId: string,
    finalAccountId: string | null,
  ): Cents =>
    entry.note.parts
      .filter(
        (other) =>
          isCardPart(other) &&
          idOf(other) === cardId &&
          finalOf(entry, other) === finalAccountId,
      )
      .reduce((sum, other) => sum + other.cents, 0);
  /** How much of a card's money a transfer brought to an account on the way has been ticked on from there. */
  const wentOnOf = (
    entry: TickedNote,
    cardId: string,
    finalAccountId: string | null,
    cents: Cents,
  ): Cents =>
    finalAccountId === entry.note.toAccountId
      ? 0
      : Math.min(
          cents,
          hopsBeside(entry)
            .filter((hop) => fromOf(hop) === entry.note.toAccountId)
            .reduce(
              (sum, hop) => sum + cardCentsFor(hop, cardId, finalAccountId),
              0,
            ),
        );
  /** Where a card's money has reached, following it along each hop ticked on from there. */
  const reachOf = (
    entry: TickedNote,
    part: { cardId: string; finalAccountId: string | null; cents: Cents },
    seen: readonly TickedNote[] = [],
  ): { at: string; cents: Cents }[] => {
    const at = entry.note.toAccountId;
    if (at === part.finalAccountId) return [{ at, cents: part.cents }];
    const { left, found } = hopsBeside(entry)
      .filter((hop) => fromOf(hop) === at && !seen.includes(hop))
      .reduce<{ left: Cents; found: { at: string; cents: Cents }[] }>(
        (state, hop) => {
          const cents = Math.min(
            state.left,
            cardCentsFor(hop, part.cardId, part.finalAccountId),
          );
          return cents === 0
            ? state
            : {
                left: state.left - cents,
                found: [
                  ...state.found,
                  ...reachOf(hop, { ...part, cents }, [...seen, entry]),
                ],
              };
        },
        { left: part.cents, found: [] },
      );
    return left === 0 ? found : [...found, { at, cents: left }];
  };
  // Card money that came through this account on the same payday set out from where the first ticked hop left.
  const originsOf = (
    entry: TickedNote,
    part: { cardId: string; finalAccountId: string | null; cents: Cents },
    seen: readonly TickedNote[] = [],
  ): { fromAccountId: string; cents: Cents }[] => {
    const fromAccountId = fromOf(entry);
    if (fromAccountId === null) return [];
    const { left, found } = hopsBeside(entry)
      .filter(
        (hop) =>
          hop.note.toAccountId === fromAccountId &&
          fromOf(hop) !== null &&
          !seen.includes(hop),
      )
      .reduce<{
        left: Cents;
        found: { fromAccountId: string; cents: Cents }[];
      }>(
        (state, hop) => {
          const cents = Math.min(
            state.left,
            cardCentsFor(hop, part.cardId, part.finalAccountId),
          );
          return cents === 0
            ? state
            : {
                left: state.left - cents,
                found: [
                  ...state.found,
                  ...originsOf(hop, { ...part, cents }, [...seen, entry]),
                ],
              };
        },
        { left: part.cents, found: [] },
      );
    return left === 0 ? found : [...found, { fromAccountId, cents: left }];
  };
  // What a transfer did with each card's money: brought it to the account the card is paid from, or left it at one on the way.
  const cardStepsOf = (
    entry: TickedNote,
    parts: MoveNote['parts'],
  ): RoutedCardPart[] =>
    parts.filter(isCardPart).flatMap((part) => {
      const cardId = idOf(part) as string;
      const finalAccountId = finalOf(entry, part);
      const isStop = finalAccountId !== entry.note.toAccountId;
      const cents =
        part.cents - wentOnOf(entry, cardId, finalAccountId, part.cents);
      return cents <= 0
        ? []
        : originsOf(entry, { cardId, finalAccountId, cents }).map((origin) => ({
            ...origin,
            cardId,
            isStop,
          }));
    });
  const cardCentsByMove = Object.fromEntries(
    [...linked].map(([moveId, entry]) => {
      const movedCents = centsById.get(moveId) ?? 0;
      const parts = getCarriedParts(entry.note, movedCents);
      const steps = cardStepsOf(entry, parts);
      const isOwn = (step: RoutedCardPart) =>
        !step.isStop && step.fromAccountId === fromOf(entry);
      const byCard = steps.filter(isOwn).reduce<Record<string, Cents>>(
        (byId, step) => ({
          ...byId,
          [step.cardId]: (byId[step.cardId] ?? 0) + step.cents,
        }),
        {},
      );
      return [
        moveId,
        {
          byCard,
          otherCents: parts
            .filter(mayBeCard)
            .reduce(
              (sum, part) => sum + part.cents,
              Math.max(0, movedCents - entry.note.cents),
            ),
          routed: steps.filter((step) => !isOwn(step)),
        },
      ];
    }),
  );
  const reached = new Set(linked.values());
  // After the next payday a transfer the bank never showed is asked for again.
  const unreached = input.notes.filter(
    (entry) => !reached.has(entry) && input.today < entry.end,
  );
  // A transfer for another amount, or in two goes, that no note answers for still brought this much of one.
  const unlinked = input.moves.filter(
    (move) => !linked.has(move.id) && findCodesIn(move.text).length === 0,
  );
  const landedCentsOf = unreached.reduce<{
    left: Map<string, Cents>;
    landed: Map<TickedNote, Cents>;
  }>(
    ({ left, landed }, entry) => {
      const { note, start, end } = entry;
      const taken = unlinked
        .filter(
          (move) =>
            move.toAccountId === note.toAccountId &&
            move.fromAccountId === note.fromAccountId &&
            move.on < end &&
            move.on >=
              (move.cents === note.cents
                ? start - TRANSIT_DAYS * DAY_MS
                : start),
        )
        .reduce<{ left: Map<string, Cents>; cents: Cents }>(
          (state, move) => {
            const has = state.left.get(move.id) ?? move.cents;
            const cents = Math.min(has, note.cents - state.cents);
            return {
              left: new Map(state.left).set(move.id, has - cents),
              cents: state.cents + cents,
            };
          },
          { left, cents: 0 },
        );
      return {
        left: taken.left,
        landed: new Map(landed).set(entry, taken.cents),
      };
    },
    { left: new Map(), landed: new Map() },
  ).landed;
  const partsLeftOf = (entry: TickedNote) =>
    getPartsLeft(entry.note, landedCentsOf.get(entry) ?? 0, isCardPart);
  // An unlinked transfer counts card money itself only on a direct way into the account the card is paid from, so only that comes off.
  const stepsLeftOf = (entry: TickedNote) =>
    cardStepsOf(entry, entry.note.parts).reduce<{
      landed: Cents;
      steps: RoutedCardPart[];
    }>(
      ({ landed, steps }, step) => {
        const taken =
          !step.isStop && step.fromAccountId === fromOf(entry)
            ? Math.min(step.cents, landed)
            : 0;
        return {
          landed: landed - taken,
          steps:
            step.cents > taken
              ? [...steps, { ...step, cents: step.cents - taken }]
              : steps,
        };
      },
      { landed: landedCentsOf.get(entry) ?? 0, steps: [] },
    ).steps;
  const tickedCardParts = unreached.flatMap((entry): TickedCardPart[] =>
    stepsLeftOf(entry).map((step) => ({
      ...step,
      toAccountId: entry.note.toAccountId,
      on: input.toDay(entry.note.tickedAt),
    })),
  );
  // A balance read since the tick is trusted to show the transfer, though the bank may list it hours later; two banks take days.
  const isOnItsWay = ({ note, start }: TickedNote, fromAccountId: string) => {
    const tickedOn = input.toDay(note.tickedAt);
    const isUnread = ![fromAccountId, note.toAccountId].some((id) =>
      input.isReadSince(id, note.tickedAt),
    );
    return (
      !input.isSeenMoving(note, start) &&
      (isUnread ||
        (!input.isSameBank(fromAccountId, note.toAccountId) &&
          input.today < tickedOn + TRANSIT_DAYS * DAY_MS))
    );
  };
  const sentMoves = unreached.flatMap((entry): WaitingMoveInput[] => {
    const { note } = entry;
    const { fromAccountId, toAccountId } = note;
    return fromAccountId === null ||
      partsLeftOf(entry).length === 0 ||
      !isOnItsWay(entry, fromAccountId)
      ? []
      : [
          {
            door: { kind: 'payday', dayKey: entry.dayKey },
            fromAccountId,
            toAccountId,
            code: note.code,
            isSent: true,
            parts: partsLeftOf(entry).flatMap((part) => {
              const itemId = idOf(part);
              if (itemId === null) return [];
              const finalAccountId = finalOf(entry, part);
              if (!input.cardIds.has(itemId)) {
                return [
                  {
                    itemId,
                    name: part.name,
                    cents: part.cents,
                    finalAccountId: finalAccountId ?? toAccountId,
                  },
                ];
              }
              // Card money counts where it has reached, so a part ticked on from here is named apart from one still waiting here.
              return reachOf(entry, {
                cardId: itemId,
                finalAccountId,
                cents: part.cents,
              }).map(({ at, cents }) => ({
                itemId: `card:${itemId}`,
                name: part.name,
                cents,
                finalAccountId: at,
                cardId: itemId,
              }));
            }),
          },
        ];
  });
  return { carried, cardCentsByMove, tickedCardParts, sentMoves };
};
