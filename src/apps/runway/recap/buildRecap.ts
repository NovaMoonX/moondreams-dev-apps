import { formatDateOrdinalUTC, formatList } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { NEEDS_LOOK_WORDS, RECAP_WORDS } from '@apps/runway/constants';
import { DAY_MS, dayInZone } from '@apps/runway/engine/dates';
import { isTrackingLevel } from '@apps/runway/engine/level';

import type {
  Recap,
  RecapCard,
  RecapFigures,
  RecapHiddenReason,
  RecapInput,
  RecapNumber,
  RecapSnapshot,
} from './types';

const MAX_NEEDS = 4;
const MAX_CHANGES = 4;
// With the list of things to act on full, one phone screen holds two changes.
const CHANGES_BESIDE_FULL = 2;
const SNAPSHOT_DAYS = 8;
const OLDEST_DAYS = 7;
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

/** The list to store once `next` is taken: one per day, the last eight days. */
export const keepSnapshots = (
  snapshots: readonly RecapSnapshot[],
  next: RecapSnapshot,
) =>
  [...snapshots.filter((entry) => entry.on !== next.on), next]
    .filter((entry) => entry.on > next.on - SNAPSHOT_DAYS * DAY_MS)
    .sort((a, b) => a.on - b.on);

const pickSnapshot = (snapshots: readonly RecapSnapshot[], today: number) =>
  snapshots
    .filter(
      (entry) => entry.on < today && entry.on >= today - OLDEST_DAYS * DAY_MS,
    )
    .sort((a, b) => b.on - a.on)[0] ?? null;

interface Change {
  text: string;
  effectCents: number;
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

const listChanges = (input: RecapInput, before: RecapSnapshot): string[] => {
  const { figures, level, areAmountsHidden: isHidden } = input;
  const isTracking = isTrackingLevel(level);
  const fresh = isTracking
    ? input.purchases.filter((entry) => entry.createdAt > before.takenAt)
    : [];
  const spent = fresh.filter((entry) => entry.cents > 0);
  const incoming = fresh.filter((entry) => entry.cents < 0);
  const paid = figures.paidBills.filter(
    (bill) => !before.paidKeys.includes(bill.key),
  );
  const paidNames = formatList(paid.map((bill) => bill.name));
  const paidLine = `${paidNames} ${paid.length === 1 ? 'was' : 'were'} paid`;

  // Amounts, and every line that compares two of them, are left out while they are hidden.
  if (isHidden) {
    return [
      spent.length === 0
        ? null
        : `${spent.length} new ${spent.length === 1 ? 'purchase' : 'purchases'}.`,
      incoming.length === 0 ? null : 'Money came in.',
      paid.length === 0 ? null : `${paidLine}.`,
    ].filter((line) => line !== null);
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
  // The causes that moved Free to Spend the same way are said on its line, never on their own.
  const fellFrom = freeDelta < 0 ? purchases : null;
  const roseFrom = freeDelta > 0 && inCents > 0;
  const causes = [
    fellFrom?.text ?? null,
    roseFrom ? `${money(inCents)} came in` : null,
  ].filter((cause) => cause !== null);
  const tail = [
    causes.length === 0 ? null : `after ${formatList(causes)}`,
    fellFrom && over.length > 0 ? `and ${formatList(over)}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  const explained = new Set(
    [...fresh, ...paid].flatMap((entry) =>
      entry.holderId === null ? [] : [entry.holderId],
    ),
  );
  const changes: (Change | null)[] = [
    freeDelta === 0 || figures.freeCents === null || before.freeCents === null
      ? null
      : {
          effectCents: Math.abs(freeDelta),
          text: `Free to Spend went from ${money(before.freeCents)} to ${money(figures.freeCents)}${tail === '' ? '' : ` ${tail}`}.`,
        },
    purchases && !fellFrom
      ? {
          effectCents: purchases.total,
          text: `${purchases.text}${over.length > 0 ? `, and ${formatList(over)}` : ''}.`,
        }
      : null,
    inCents > 0 && !roseFrom
      ? { effectCents: inCents, text: `${money(inCents)} came in.` }
      : null,
    ...paid.map((bill) => ({
      effectCents: bill.cents,
      text: `${bill.name} was paid (${money(bill.cents)}).`,
    })),
    ...(purchases
      ? []
      : newlyOver.map((envelope, index) => ({
          effectCents: -envelope.cents,
          text: `${over[index]}.`,
        }))),
    ...figures.holders.map((holder) => {
      const held = before.balances[holder.id];
      if (held === undefined || holder.cents === null) return null;
      if (holder.cents === held || explained.has(holder.id)) return null;
      return {
        effectCents: Math.abs(holder.cents - held),
        text: `${holder.name} went from ${money(held)} to ${money(holder.cents)}.`,
      };
    }),
  ];
  return changes
    .filter((change) => change !== null)
    .sort((a, b) => b.effectCents - a.effectCents)
    .slice(0, MAX_CHANGES)
    .map((change) => change.text);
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
    return `${isHidden ? MASK : amount} on ${formatDateOrdinalUTC(pay.on)}`;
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
): RecapHiddenReason | null => {
  if (!input.isOn) return 'turnedOff';
  if (!input.isLoaded) return 'loading';
  if (input.startDate === null) return 'noStartingDay';
  if (input.seenOn !== null && input.seenOn >= today) return 'alreadySeen';
  if (input.openedOn !== null && input.openedOn >= today) return 'notFirstOpen';
  if (hourIn(input.now, input.timeZone) >= 12) return 'afterNoon';
  return null;
};

const toNeeds = (input: RecapInput): RecapCard[] => {
  const acting = input.cards
    .filter((card) => card.need === 'act')
    .sort((a, b) => a.rank - b.rank);
  if (!input.areAmountsHidden || acting.length === 0) return acting;
  // A card's own words may name an amount or an item, so while hidden they are one neutral line.
  return [
    {
      id: 'needsLook',
      kind: 'needsLook',
      need: 'act',
      rank: 0,
      title: NEEDS_LOOK_WORDS.title,
      line: NEEDS_LOOK_WORDS.door,
      door: { label: 'Open Home', target: { tab: 'home' } },
    },
  ];
};

export function buildRecap(input: RecapInput): Recap {
  const today = dayInZone(input.now, input.timeZone);
  const hiddenReason = getHiddenReason(input, today);
  const before = pickSnapshot(input.snapshots, today);
  const needs = toNeeds(input);
  const shown = needs.slice(0, MAX_NEEDS);
  const rest = needs.length - shown.length;
  const changed = (before ? listChanges(input, before) : []).slice(
    0,
    shown.length === MAX_NEEDS ? CHANGES_BESIDE_FULL : MAX_CHANGES,
  );
  const getBehindLine = () => {
    if (input.behind === null) return null;
    if (input.areAmountsHidden) return `${NEEDS_LOOK_WORDS.title}.`;
    return input.behind === 'late'
      ? 'A bill is still late.'
      : 'Something is still short.';
  };
  const getQuiet = () => {
    if (needs.length > 0) return null;
    return getBehindLine() ?? (changed.length === 0 ? QUIET : null);
  };
  const since =
    before !== null && before.on < today - DAY_MS && changed.length > 0
      ? `Since ${formatDateOrdinalUTC(before.on)}`
      : null;
  const getHeadline = () => {
    if (needs.length === 0) return getBehindLine() ?? 'Nothing needs you today';
    if (input.areAmountsHidden) return RECAP_WORDS.needsYou;
    return `${needs.length} ${needs.length === 1 ? 'thing needs' : 'things need'} you`;
  };
  const result: Recap = {
    isShown: hiddenReason === null,
    hiddenReason,
    headline: getHeadline(),
    needsYou: shown,
    more:
      rest === 0
        ? null
        : {
            count: rest,
            label: `and ${rest} more`,
            door: { label: 'Open Home', target: { tab: 'home' } },
          },
    numbers: listNumbers(input, before),
    changed,
    since,
    quiet: getQuiet(),
    why: [
      hiddenReason === null ? 'Shown' : `Not shown: ${hiddenReason}`,
      `Today is ${formatDateOrdinalUTC(today)}, hour ${hourIn(input.now, input.timeZone)}`,
      before === null
        ? 'No snapshot from the last 7 days to compare with'
        : `Compared with ${formatDateOrdinalUTC(before.on)}`,
      `${input.cards.length} cards, ${needs.length} need you`,
    ],
  };
  return result;
}
