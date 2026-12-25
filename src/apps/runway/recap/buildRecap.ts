import {
  formatDateOrdinalUTC,
  formatList,
  formatRelativeDayUTC,
} from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { NEEDS_LOOK_WORDS, RECAP_WORDS } from '@apps/runway/constants';
import { DAY_MS, dayInZone } from '@apps/runway/engine/dates';
import { isTrackingLevel } from '@apps/runway/engine/level';

import type {
  Recap,
  RecapCard,
  RecapChange,
  RecapDoor,
  RecapFigures,
  RecapHiddenReason,
  RecapInput,
  RecapNumber,
  RecapSnapshot,
} from './types';
import type { HomeCard } from '@apps/runway/utils/homeCards';

const MAX_CHANGES = 4;
// With the list of things to act on full, one phone screen holds two changes.
const CHANGES_BESIDE_FULL = 2;
const SNAPSHOT_DAYS = 8;
const HOUR_MS = 3_600_000;
// Opened in the small hours, it is still the night before.
const MORNING_HOUR = 4;
const MASK = '••••';
const QUIET = 'A quiet morning. Nothing needs you today.';

const money = (cents: number) =>
  cents < 0 ? `−${formatCents(-cents)}` : formatCents(cents);

const hourIn = (now: number, timeZone: string | null) =>
  Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone ?? undefined,
      hour: 'numeric',
      hourCycle: 'h23',
    }).format(now),
  );

export const toRecapDay = (now: number, timeZone: string | null) =>
  dayInZone(now - MORNING_HOUR * HOUR_MS, timeZone);

export const buildSnapshot = (
  figures: RecapFigures,
  now: number,
  timeZone: string | null,
): RecapSnapshot => ({
  on: dayInZone(now, timeZone),
  takenAt: now,
  freeCents: figures.freeCents,
  allCents: figures.allCents,
  balances: Object.fromEntries(
    figures.holders.flatMap(({ id, cents }) =>
      cents === null ? [] : [[id, cents]],
    ),
  ),
  overIds: figures.envelopes
    .filter((envelope) => envelope.cents < 0)
    .map((envelope) => envelope.id),
  paidKeys: figures.paidBills.map((bill) => bill.key),
});

/** The list to store once `next` is taken: one per day, the last eight days, and always the newest before it. */
export const keepSnapshots = (
  snapshots: readonly RecapSnapshot[],
  next: RecapSnapshot,
) => {
  const others = snapshots.filter((entry) => entry.on !== next.on);
  const before = pickSnapshot(others, next.on);
  return [...others, next]
    .filter(
      (entry) =>
        entry === before || entry.on > next.on - SNAPSHOT_DAYS * DAY_MS,
    )
    .sort((a, b) => a.on - b.on);
};

export const pickSnapshot = (
  snapshots: readonly RecapSnapshot[],
  today: number,
) =>
  snapshots
    .filter((entry) => entry.on < today)
    .sort((a, b) => b.on - a.on)[0] ?? null;

/** Home's cards as the recap lists them: none reads as a backlog count, and pays that never came are one row. */
export const toRecapCards = (homeCards: readonly HomeCard[]): RecapCard[] => {
  const cards: RecapCard[] = homeCards.map((card) => {
    const { id, kind, need, rank } = card;
    const { title, line, action } = card.brief ?? card;
    return { id, kind, need, rank, title, line, action, door: null };
  });
  const getPayDay = ({ action }: RecapCard) =>
    action?.door === 'latePay' ? action.on : 0;
  const late = cards
    .filter((card) => card.kind === 'payLate')
    .sort((a, b) => getPayDay(a) - getPayDay(b));
  if (late.length < 2) return cards;
  const [first, ...rest] = late;
  const together: RecapCard = {
    ...first,
    title: RECAP_WORDS.latePays(late.length),
    line: formatList(late.map((card) => formatDateOrdinalUTC(getPayDay(card)))),
    next: rest.flatMap(({ action }) => (action ? [action] : [])),
  };
  return [...cards.filter((card) => card.kind !== 'payLate'), together];
};

interface Change {
  effectCents: number;
  change: RecapChange;
}

interface Cause {
  text: string;
  cents: number;
  action: RecapDoor;
}

const describePurchases = (purchases: RecapInput['purchases']) => {
  const [largest] = [...purchases].sort((a, b) => b.cents - a.cents);
  const total = purchases.reduce((sum, entry) => sum + entry.cents, 0);
  if (!largest) return null;
  return {
    total,
    text:
      purchases.length === 1
        ? `1 purchase of ${money(total)} at ${largest.name}`
        : `${purchases.length} purchases totalling ${money(total)}, the largest at ${largest.name}`,
  };
};

const toPurchaseDoor = (entries: RecapInput['purchases']): RecapDoor | null => {
  const [first, ...others] = entries;
  if (!first) return null;
  return others.length === 0
    ? { door: 'purchase', purchaseId: first.id }
    : { door: 'spend' };
};

const toBillDoor = (paid: RecapFigures['paidBills']): RecapDoor | null => {
  const [first, ...others] = paid;
  if (!first) return null;
  return others.length === 0
    ? { door: 'bill', itemId: first.key.split(':')[0] }
    : { door: 'history' };
};

// Past these, a reason would be a count or a guess.
const MAX_CAUSES = 3;
const MAX_CAUSE_GAP_DAYS = 3;

const describePlanChange = (
  change: RecapInput['planChanges'][number],
  tileCents: readonly number[],
) => {
  const { effect, name, cents } = change;
  const size = Math.abs(cents);
  const amount = size === 0 || tileCents.includes(size) ? null : money(size);
  return RECAP_WORDS.planChange[effect](name, amount, cents > 0);
};

/** Why Free to Spend moved in one direction, one cause per record; only a plan change says an amount, and never a tile's figure. */
const listCauses = (
  input: RecapInput,
  since: number,
  isUp: boolean,
  tileCents: readonly number[],
  moved: {
    spent: RecapInput['purchases'];
    incoming: RecapInput['purchases'];
    paid: RecapFigures['paidBills'];
  },
): Cause[] => {
  const changes = input.planChanges
    .filter((change) => change.createdAt > since && change.isUp === isUp)
    .map((change): Cause => ({
      text: describePlanChange(change, tileCents),
      cents: Math.abs(change.cents),
      action: { door: 'history' },
    }));
  const toPurchaseCause = (
    entry: RecapInput['purchases'][number],
    text: string,
  ): Cause => ({
    text,
    cents: Math.abs(entry.cents),
    action: { door: 'purchase', purchaseId: entry.id },
  });
  if (isUp) {
    const pays = input.pays.filter((pay) => pay.confirmedAt > since);
    return [
      ...pays.map((pay): Cause => ({
        text: RECAP_WORDS.payCame(formatDateOrdinalUTC(pay.on)),
        cents: Number.MAX_SAFE_INTEGER,
        action: { door: 'day', dayKey: pay.dayKey },
      })),
      ...moved.incoming
        .filter((entry) => !entry.isPay || pays.length === 0)
        .map((entry) => toPurchaseCause(entry, RECAP_WORDS.moneyCame)),
      ...changes,
    ];
  }
  const overIds = input.figures.envelopes
    .filter((envelope) => envelope.cents < 0)
    .map((envelope) => envelope.id);
  // What an envelope held for it leaves Free to Spend where it was.
  const drawn = moved.spent.filter(
    (entry) =>
      entry.envelopeIds.length === 0 ||
      entry.envelopeIds.some((id) => overIds.includes(id)),
  );
  return [
    ...drawn.map((entry) =>
      toPurchaseCause(entry, RECAP_WORDS.charged(entry.name)),
    ),
    ...moved.paid.map((bill): Cause => ({
      text: RECAP_WORDS.billsPaid(bill.name, 1),
      cents: bill.cents,
      action: { door: 'bill', itemId: bill.key.split(':')[0] },
    })),
    ...changes,
  ];
};

/** One cause is named and opens its record; a few are led by the biggest; more are not said at all. */
const sayCauses = (causes: readonly Cause[]) => {
  const [biggest, ...others] = [...causes].sort((a, b) => b.cents - a.cents);
  if (!biggest || causes.length > MAX_CAUSES) return null;
  if (others.length === 0) {
    return { detail: biggest.text, action: biggest.action };
  }
  const isAllPurchases = causes.every(
    ({ action }) => action.door === 'purchase',
  );
  const action: RecapDoor = isAllPurchases
    ? { door: 'spend' }
    : { door: 'history' };
  return {
    detail: RECAP_WORDS.andOthers(biggest.text, others.length),
    action,
  };
};

const listChanges = (
  input: RecapInput,
  before: RecapSnapshot,
): RecapChange[] => {
  const { figures, level, areAmountsHidden: isHidden } = input;
  const isTracking = isTrackingLevel(level);
  const isAllRead = input.loadedFrom === null || before.on >= input.loadedFrom;
  const fresh =
    isTracking && isAllRead
      ? input.purchases.filter(
          (entry) =>
            entry.createdAt > before.takenAt && entry.on >= before.on - DAY_MS,
        )
      : [];
  const spent = fresh.filter((entry) => entry.cents > 0);
  const incoming = fresh.filter((entry) => entry.cents < 0);
  const paid = isAllRead
    ? figures.paidBills.filter((bill) => !before.paidKeys.includes(bill.key))
    : [];
  const line = (title: string, action: RecapDoor | null): RecapChange => ({
    title,
    detail: null,
    action,
  });

  // Amounts, and every line that compares two of them, are left out while they are hidden.
  if (isHidden) {
    const count = `${spent.length} new ${spent.length === 1 ? 'purchase' : 'purchases'}.`;
    const paidNames = formatList(paid.map((bill) => bill.name));
    return [
      spent.length === 0 ? null : line(count, toPurchaseDoor(spent)),
      incoming.length === 0
        ? null
        : line(`${RECAP_WORDS.moneyCame}.`, toPurchaseDoor(incoming)),
      paid.length === 0
        ? null
        : line(
            `${RECAP_WORDS.billsPaid(paidNames, paid.length)}.`,
            toBillDoor(paid),
          ),
    ].filter((change) => change !== null);
  }

  const purchases = describePurchases(spent);
  const inCents = -incoming.reduce((sum, entry) => sum + entry.cents, 0);
  const newlyOver = isTracking
    ? figures.envelopes.filter(
        (envelope) =>
          envelope.cents < 0 && !before.overIds.includes(envelope.id),
      )
    : [];
  const over = newlyOver.map(
    (envelope) => `${envelope.name} went ${money(-envelope.cents)} over`,
  );
  const freeDelta =
    figures.freeCents === null || before.freeCents === null
      ? 0
      : figures.freeCents - before.freeCents;
  const allDelta =
    figures.allCents === null || before.allCents === null
      ? 0
      : figures.allCents - before.allCents;
  const isLongGap =
    dayInZone(input.now, input.timeZone) - before.on >
    MAX_CAUSE_GAP_DAYS * DAY_MS;
  const said =
    freeDelta === 0 || isLongGap
      ? null
      : sayCauses(
          listCauses(
            input,
            before.takenAt,
            freeDelta > 0,
            [Math.abs(freeDelta), Math.abs(allDelta)],
            { spent, incoming, paid },
          ),
        );
  // With no reason to give, the line would only repeat the tile.
  const why: RecapChange | null = said
    ? { title: RECAP_WORDS.freeWent(freeDelta > 0), ...said }
    : null;
  // What the Free to Spend line already gives as its cause is not said again.
  const isSaid = why !== null;
  const isUp = freeDelta > 0;
  const explained = new Set(
    [...fresh, ...paid].flatMap((entry) =>
      entry.holderId === null ? [] : [entry.holderId],
    ),
  );
  const isTileFigure = (cents: number) =>
    cents === figures.freeCents || cents === figures.allCents;
  const changes: (Change | null)[] = [
    purchases && !(isSaid && !isUp)
      ? {
          effectCents: purchases.total,
          change: line(
            `${purchases.text}${over.length > 0 ? `, and ${formatList(over)}` : ''}.`,
            toPurchaseDoor(spent),
          ),
        }
      : null,
    inCents > 0 && !(isSaid && isUp)
      ? {
          effectCents: inCents,
          change: line(
            inCents === Math.abs(allDelta)
              ? `${RECAP_WORDS.moneyCame}.`
              : `${money(inCents)} came in.`,
            toPurchaseDoor(incoming),
          ),
        }
      : null,
    ...(isSaid && !isUp ? [] : paid).map((bill) => ({
      effectCents: bill.cents,
      change: line(
        `${bill.name} was paid (${money(bill.cents)}).`,
        toBillDoor([bill]),
      ),
    })),
    ...(purchases && !(isSaid && !isUp)
      ? []
      : newlyOver.map((envelope, index) => ({
          effectCents: -envelope.cents,
          change: line(`${over[index]}.`, null),
        }))),
    ...figures.holders.map((holder) => {
      const held = before.balances[holder.id];
      if (held === undefined || holder.cents === null) return null;
      if (holder.cents === held || explained.has(holder.id)) return null;
      if (isTileFigure(holder.cents)) return null;
      return {
        effectCents: Math.abs(holder.cents - held),
        change: line(
          `${holder.name} went from ${money(held)} to ${money(holder.cents)}.`,
          null,
        ),
      };
    }),
  ];
  const rest = changes
    .filter((change) => change !== null)
    .sort((a, b) => b.effectCents - a.effectCents)
    .map(({ change }) => change);
  return [...(why ? [why] : []), ...rest].slice(0, MAX_CHANGES);
};

const listNumbers = (
  input: RecapInput,
  before: RecapSnapshot | null,
): RecapNumber[] => {
  const { figures, areAmountsHidden: isHidden } = input;
  const figure = (
    id: RecapNumber['id'],
    label: string,
    cents: number | null,
    held: number | null | undefined,
  ): RecapNumber | null => {
    if (cents === null) return null;
    if (isHidden) return { id, label, value: MASK, change: null };
    const delta = held === null || held === undefined ? 0 : cents - held;
    return {
      id,
      label,
      value: money(cents),
      change:
        delta === 0
          ? null
          : `${delta > 0 ? 'Up' : 'Down'} ${money(Math.abs(delta))}`,
    };
  };
  const pay = figures.nextPay;
  const getPayValue = () => {
    if (pay === null) return '';
    const amount =
      pay.lowCents === pay.highCents
        ? money(pay.highCents)
        : `${money(pay.lowCents)} to ${money(pay.highCents)}`;
    const day = formatRelativeDayUTC(
      pay.on,
      dayInZone(input.now, input.timeZone),
      (on) => `on\u00a0${formatDateOrdinalUTC(on)}`,
    );
    return `${isHidden ? MASK : amount} ${day}`;
  };
  return [
    figure('free', 'Free to Spend', figures.freeCents, before?.freeCents),
    isTrackingLevel(input.level)
      ? figure('all', 'All your money', figures.allCents, before?.allCents)
      : null,
    pay === null
      ? null
      : {
          id: 'nextPay' as const,
          label: 'Next pay',
          value: getPayValue(),
          change: null,
        },
  ].filter((entry) => entry !== null);
};

const getHiddenReason = (
  input: RecapInput,
  today: number,
  isEmpty: boolean,
): RecapHiddenReason | null => {
  const hour = hourIn(input.now, input.timeZone);
  if (!input.isOn) return 'turnedOff';
  if (!input.isLoaded) return 'loading';
  if (input.startDate === null) return 'noStartingDay';
  if (input.seenOn !== null && input.seenOn >= today) return 'alreadySeen';
  const recapDay = toRecapDay(input.now, input.timeZone);
  if (input.openedOn !== null && input.openedOn >= recapDay)
    return 'notFirstOpen';
  if (hour < MORNING_HOUR) return 'beforeMorning';
  if (hour >= 12) return 'afterNoon';
  if (input.startDate >= today) return 'firstDay';
  if (isEmpty) return 'nothingYet';
  return null;
};

const toNeedsLook = (behind: RecapCard | undefined): RecapCard => ({
  id: 'needsLook',
  kind: 'needsLook',
  need: 'act',
  rank: 0,
  title: NEEDS_LOOK_WORDS.title,
  line: NEEDS_LOOK_WORDS.door,
  door: { label: 'Open Home', target: { tab: 'home' } },
  action: { ...(behind?.action ?? { door: 'fixes' }), reveals: true },
});

const toNeeds = (
  input: Pick<RecapInput, 'cards' | 'behind' | 'areAmountsHidden'>,
): RecapCard[] => {
  const cards = input.cards
    .filter((card) => card.need === 'act')
    .sort((a, b) => a.rank - b.rank);
  const acting = cards.length > 0 ? cards : [...input.behind];
  if (!input.areAmountsHidden) return acting;
  // Home's own cards are already safe to read while hidden; only a shortfall must not say what is short.
  const named = acting.filter((entry) => !entry.id.startsWith('short:'));
  if (named.length === acting.length) return acting;
  return [...named, toNeedsLook(undefined)];
};

// While records are read again the input is partial, so the last whole one is drawn; hiding still applies to it.
export function createRecapHold<C>() {
  type Live = Omit<RecapInput, 'openedOn'>;
  const kept: { last: { input: Live; cards: C } | null } = { last: null };
  return (input: Live, cards: C) => {
    if (input.isLoaded || kept.last === null) {
      if (input.isLoaded) kept.last = { input, cards };
      return { input, cards };
    }
    const { areAmountsHidden, maxNeeds } = input;
    const held = kept.last.input;
    // Rows built while amounts showed may name what is short or over, and can't be rebuilt mid-reload.
    const [top] =
      areAmountsHidden && !held.areAmountsHidden ? toNeeds(held) : [];
    return {
      input: {
        ...held,
        ...(top ? { cards: [toNeedsLook(top)], behind: [] } : {}),
        areAmountsHidden,
        maxNeeds,
      },
      cards: kept.last.cards,
    };
  };
}

export function buildRecap(input: RecapInput): Recap {
  const today = dayInZone(input.now, input.timeZone);
  const before = pickSnapshot(input.snapshots, today);
  const needs = toNeeds(input);
  const hiddenReason = getHiddenReason(
    input,
    today,
    before === null && needs.length === 0,
  );
  const shown = needs.slice(0, input.maxNeeds);
  const rest = needs.length - shown.length;
  const changed = (before ? listChanges(input, before) : []).slice(
    0,
    shown.length === input.maxNeeds ? CHANGES_BESIDE_FULL : MAX_CHANGES,
  );
  const since =
    changed.length > 0 && before !== null && before.on < today - DAY_MS
      ? `Since ${formatDateOrdinalUTC(before.on)}`
      : null;
  const result: Recap = {
    isShown: hiddenReason === null,
    hiddenReason,
    headline: needs.length === 0 ? '' : RECAP_WORDS.needsYou,
    needsYou: shown,
    more:
      rest === 0
        ? null
        : {
            count: rest,
            label: `${rest} more`,
            rows: needs.slice(input.maxNeeds),
          },
    numbers: listNumbers(input, before),
    changed,
    since,
    quiet: needs.length === 0 && changed.length === 0 ? QUIET : null,
    why: [
      hiddenReason === null ? 'Shown' : `Not shown: ${hiddenReason}`,
      `Today is ${formatDateOrdinalUTC(today)}, hour ${hourIn(input.now, input.timeZone)}`,
      before === null
        ? 'No earlier snapshot to compare with'
        : `Compared with ${formatDateOrdinalUTC(before.on)}`,
      `${input.cards.length} cards, ${needs.length} need you`,
    ],
  };
  return result;
}
