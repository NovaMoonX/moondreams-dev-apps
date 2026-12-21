// Generated from src/apps/runway/engine/convertItem.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type {
  BillSealed,
  Cents,
  DateOnly,
  EnvelopeSealed,
  FundingRule,
  GoalSealed,
  HorizonSealed,
  MoneyRange,
  OpenChange,
  OpenMove,
  OpenPurchase,
  OpenVersion,
  Schedule,
} from '../runwayTypes.js';

import { toMonthlyRange } from './groups.js';

/** What a goal that is paused starts as once it is an envelope, which has no pause: nothing goes in for now. */
const IDLE_FUNDING: FundingRule = {
  amount: { kind: 'exact', cents: 0 },
  cadence: { kind: 'none' },
};

/** The goal an envelope becomes: its name, look, priority, place, group, funding and extras carry over, its limit, overflow and starting amount do not (the money arrives by a move). */
export function toGoalPayload(
  envelope: EnvelopeSealed,
  ask: { targetCents: Cents; targetDate: DateOnly | null },
): GoalSealed {
  return {
    name: envelope.name,
    emoji: envelope.emoji,
    priority: envelope.priority,
    orderIndex: envelope.orderIndex,
    targetCents: ask.targetCents,
    targetDate: ask.targetDate,
    funding: envelope.funding,
    startingCents: null,
    state: 'active',
    extras: envelope.extras ?? null,
    groupId: envelope.groupId,
  };
}

/** The envelope a goal becomes: everything but its target and date carries over, and `maxCents` is the stop limit the person chose (the target, or none). A paused goal becomes one nothing goes in for, with its extras off, since an extra rides on the days its amount does. */
export function toEnvelopePayload(
  goal: GoalSealed,
  ask: { maxCents: Cents | null } = { maxCents: null },
): EnvelopeSealed {
  const isPaused = goal.state === 'paused';
  return {
    name: goal.name,
    emoji: goal.emoji,
    priority: goal.priority,
    orderIndex: goal.orderIndex,
    funding: isPaused ? IDLE_FUNDING : goal.funding,
    maxCents: ask.maxCents,
    refillBelow: null,
    groupId: goal.groupId,
    spillTo: [],
    startingCents: null,
    extras: isPaused ? null : (goal.extras ?? null),
  };
}

export type ConvertKind = 'envelope' | 'goal' | 'bill' | 'horizon';

export type BillFrequency = 'monthly' | 'yearly' | 'once';

/** The schedule a converted bill starts with: its first due day and how often it comes back; a monthly one lands on that day of each month. */
export const toBillSchedule = (
  frequency: BillFrequency,
  dueOn: DateOnly,
): Schedule =>
  frequency === 'yearly'
    ? { kind: 'everyMonths', anchor: dueOn, monthDays: [], intervalMonths: 12 }
    : {
        kind: frequency,
        anchor: dueOn,
        monthDays:
          frequency === 'monthly' ? [new Date(dueOn).getUTCDate()] : [],
      };

/** The bill an envelope becomes: its name, look, priority, place and group carry over; what it costs and when it is due are asked, and how it is funded, paid and matched start fresh. */
export function toBillPayload(
  envelope: EnvelopeSealed,
  ask: { amount: MoneyRange; schedule: Schedule },
): BillSealed {
  return {
    name: envelope.name,
    emoji: envelope.emoji,
    priority: envelope.priority,
    orderIndex: envelope.orderIndex,
    amount: ask.amount,
    timing: { kind: 'date', schedule: ask.schedule },
    ending: { onDate: null, afterCount: null },
    fundedBy: { kind: 'suggested' },
    stanceOverride: null,
    groupId: envelope.groupId,
    paidByCardId: null,
    accountId: null,
    paysItself: null,
    startingCents: null,
    payOnDay: null,
    cardFeeOf: null,
  };
}

/** What an envelope's bill usually costs: its exact monthly funding, else its limit, else nothing to suggest. */
export function getEnvelopeBillCents(envelope: EnvelopeSealed): Cents | null {
  const { amount, cadence } = envelope.funding;
  if (
    amount.kind === 'exact' &&
    amount.cents > 0 &&
    cadence.kind === 'calendar' &&
    cadence.period === 'monthly'
  ) {
    return amount.cents;
  }
  return envelope.maxCents !== null && envelope.maxCents > 0
    ? envelope.maxCents
    : null;
}

/** What a bill comes to in a usual month at its high amount; null for a bill paid once or with no fixed beat. */
export const getBillMonthlyCents = (bill: BillSealed): Cents | null =>
  toMonthlyRange(bill.amount, bill.timing.schedule)?.highCents ?? null;

/** The envelope a bill becomes: name, look, priority, place and group carry over, and a fixed amount goes in each month; its due dates, matching and card do not. */
export function toEnvelopePayloadFromBill(
  bill: BillSealed,
  ask: { monthlyCents: Cents },
): EnvelopeSealed {
  return {
    name: bill.name,
    emoji: bill.emoji,
    priority: bill.priority,
    orderIndex: bill.orderIndex,
    funding: {
      amount: { kind: 'exact', cents: ask.monthlyCents },
      cadence: { kind: 'calendar', period: 'monthly', startsOn: null },
    },
    maxCents: null,
    refillBelow: null,
    groupId: bill.groupId,
    spillTo: [],
    startingCents: null,
    extras: null,
  };
}

/** The event a goal becomes: name, look, priority and place carry over, and its one cost is the goal's name, paid once on the day. The rest comes from the pays, as the event saves toward the cost on its own. */
export function toHorizonPayload(
  goal: GoalSealed,
  ask: { happensOn: DateOnly; cents: Cents; costId: string },
): HorizonSealed {
  return {
    name: goal.name,
    emoji: goal.emoji,
    happensOn: ask.happensOn,
    happensUntil: null,
    priority: goal.priority,
    orderIndex: goal.orderIndex,
    rest: { kind: 'pays' },
    note: null,
    costs: [
      {
        id: ask.costId,
        name: goal.name,
        amount: { lowCents: ask.cents, highCents: ask.cents },
        schedule: { kind: 'once', anchor: ask.happensOn, monthDays: [] },
        ending: { onDate: null, afterCount: null },
        isOutside: false,
        pricedOn: null,
        endsAfter: null,
        becameBillId: null,
        becameBillOn: null,
        priority: null,
        note: null,
        hasNoDate: false,
      },
    ],
    state: 'open',
    stateOn: null,
    stateMoney: null,
    links: [],
    goalId: null,
  };
}

/** The goal an event becomes: name, look, priority and place carry over; the target and date are asked, and nothing goes in until the person starts saving. */
export function toGoalPayloadFromHorizon(
  event: HorizonSealed,
  ask: { targetCents: Cents; targetDate: DateOnly | null },
): GoalSealed {
  return {
    name: event.name,
    emoji: event.emoji,
    priority: event.priority,
    orderIndex: event.orderIndex,
    targetCents: ask.targetCents,
    targetDate: ask.targetDate,
    funding: IDLE_FUNDING,
    startingCents: null,
    state: 'active',
    extras: null,
    groupId: null,
  };
}

export type EventConvertBlock = 'notOpen' | 'paid' | 'bill' | 'links' | 'goal';

/** Why an event cannot become a goal, or null when it can: it must still be open with nothing paid toward it, no cost made a bill, no planned change linked and no goal drawn from. */
export function getEventConvertBlock(
  event: Pick<HorizonSealed, 'state' | 'costs' | 'links' | 'goalId'>,
  paid: { entryCount: number; costPaidCents: Cents },
): EventConvertBlock | null {
  if (event.state !== 'open') return 'notOpen';
  if (paid.entryCount > 0 || paid.costPaidCents > 0) return 'paid';
  if (event.costs.some((cost) => cost.becameBillId !== null)) return 'bill';
  if (event.links.length > 0) return 'links';
  if (event.goalId !== null) return 'goal';
  return null;
}

/** The name of an open event one of whose costs became this bill, so the bill stays with it; null for any other bill. */
export const findBillEvent = (
  billId: string,
  events: readonly {
    name: string;
    state: HorizonSealed['state'];
    costs: HorizonSealed['costs'];
  }[],
): string | null =>
  events.find(
    (event) =>
      event.state === 'open' &&
      event.costs.some((cost) => cost.becameBillId === billId),
  )?.name ?? null;

/** An envelope that takes nothing in: it holds its stop limit or more, or it is waiting to fall below its start-again level (`isWaiting`). */
export const isEnvelopeFull = (
  maxCents: Cents | null,
  heldCents: Cents,
  isWaiting = false,
): boolean =>
  isWaiting || (maxCents !== null && maxCents > 0 && heldCents >= maxCents);

/** A target the goal already holds: it is reached at once, as a goal that holds all of it reads "Completed". */
export const isReachedAtOnce = (targetCents: Cents, heldCents: Cents) =>
  targetCents > 0 && heldCents >= targetCents;

export interface ConvertedHistoryInput {
  newItemId: string;
  /** The conversion's own move and change entry, which are not later history. */
  ownMoveId: string;
  ownChangeId: string;
  versions: readonly Pick<OpenVersion, 'itemId'>[];
  moves: readonly OpenMove[];
  purchases: readonly Pick<OpenPurchase, 'lines'>[];
  changes: readonly Pick<OpenChange, 'id' | 'itemIds'>[];
}

/** Whether the item a conversion made has history of its own since: another version, a move, a purchase or a change entry. A conversion is taken back only while it has none. */
export function hasLaterHistory(input: ConvertedHistoryInput): boolean {
  const { newItemId } = input;
  return (
    input.versions.filter((version) => version.itemId === newItemId).length >
      1 ||
    input.moves.some(
      (move) =>
        move.id !== input.ownMoveId &&
        (move.refId === newItemId ||
          (move.kind === 'transfer' &&
            (move.payload.fromId === newItemId ||
              move.payload.toId === newItemId))),
    ) ||
    input.purchases.some((purchase) =>
      purchase.lines.some((line) => line.envelopeId === newItemId),
    ) ||
    input.changes.some(
      (change) =>
        change.id !== input.ownChangeId && change.itemIds.includes(newItemId),
    )
  );
}
