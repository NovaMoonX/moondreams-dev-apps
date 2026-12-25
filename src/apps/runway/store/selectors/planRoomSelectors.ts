import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import {
  PLAN_ROOM_REASONS as REASONS,
  ROOM_CHANGE_PREFIX,
  ROOM_UNDO_PREFIX,
} from '@apps/runway/constants';
import { fundingAtLevel } from '@apps/runway/engine/parts';
import { pick } from '@apps/runway/engine/stance';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectHorizonMonthCents } from '@apps/runway/store/selectors/overviewSelectors';
import {
  getGoalsMonthly,
  getPlanTotals,
  type PlanMonthInput,
} from '@apps/runway/store/selectors/planMonthSelectors';
import {
  selectAllHorizonItems,
  selectRefillWaitingIds,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  selectNotBegunIds,
  selectUsualMonthPlan,
  toPayLines,
} from '@apps/runway/store/selectors/usualMonthSelectors';
import { monthlyTotal } from '@apps/runway/engine/groups';
import { getPlanPauses, type PlanPause } from '@apps/runway/utils/roomWrites';
import type { OpenVersion, Priority } from '@apps/runway/types';

export interface PlanRoomInput extends PlanMonthInput {
  today: number;
  versions: readonly OpenVersion[];
  horizonMonthCents: number;
  /** Goals that save for a Horizon event, which pausing would leave unpaid. */
  eventGoalIds: ReadonlySet<string>;
}

export type RoomStep = 'want' | 'should';

export interface RoomOption {
  id: string;
  kind: 'bill' | 'envelope' | 'goal';
  step: RoomStep;
  name: string;
  freesCents: number;
}

export interface RoomLine {
  id: string;
  name: string;
  detail: string;
}

export interface RoomMust {
  id: string;
  kind: RoomOption['kind'];
  name: string;
  monthCents: number;
}

/** A gap under a dollar is rounding between weekly and monthly beats, not a plan that asks too much. */
export const MIN_ROOM_GAP_CENTS = 100;

export const isRoomFound = (leftCents: number) =>
  leftCents < MIN_ROOM_GAP_CENTS;

const without = <T extends { item: { id: string } }>(
  list: readonly T[],
  ids: ReadonlySet<string>,
) => list.filter(({ item }) => !ids.has(item.id));

/** What the plan asks in a usual month with `pausedIds` asking nothing, as the Plan lanes total it. */
export function getRoomAskCents(
  input: PlanRoomInput,
  pausedIds: ReadonlySet<string>,
) {
  const usual = {
    ...input.usual,
    bills: without(input.usual.bills, pausedIds),
    envelopes: without(input.usual.envelopes, pausedIds),
    goals: without(input.usual.goals, pausedIds),
  };
  const month = { ...input, usual };
  const totals = getPlanTotals(month, 'want');
  return (
    totals.plannedBills.total.highCents +
    totals.envelopes.total.highCents +
    getGoalsMonthly(month, 'want').highCents +
    input.horizonMonthCents
  );
}

/** The pay that repeats in a usual month, at the figure the plan's stance uses; null when there is none or some of it has no monthly figure. */
function getRoomPayCents(input: PlanRoomInput) {
  const { income } = getPlanTotals(input, 'want');
  const cents = pick(input.stance, income.total, 'income');
  return income.uncounted > 0 || cents <= 0 ? null : cents;
}

const hasPartAt = (
  payload: Parameters<typeof fundingAtLevel>[0],
  level: Priority,
) => fundingAtLevel(payload, level) !== null;

export function getPlanRoom(input: PlanRoomInput) {
  const askCents = getRoomAskCents(input, new Set());
  const payCents = getRoomPayCents(input);
  // A pay-first pairing pays an item whatever its own rule says, so pausing the rule would free nothing real.
  const paidFirstIds = new Set(
    input.usual.plan.flatMap(({ version, payLines }) =>
      [version, ...payLines.map((line) => line.version)].flatMap(
        ({ payload }) => payload.pairings.map((pair) => pair.targetItemId),
      ),
    ),
  );
  const items = [
    ...input.usual.bills.map((entry) => ({ kind: 'bill' as const, ...entry })),
    ...input.usual.envelopes.map((entry) => ({
      kind: 'envelope' as const,
      ...entry,
    })),
    ...input.usual.goals.map((entry) => ({ kind: 'goal' as const, ...entry })),
  ].map((entry) => {
    const { id } = entry.item;
    const { name, priority } = entry.version.payload;
    const monthCents = askCents - getRoomAskCents(input, new Set([id]));
    const getSkip = () => {
      if (input.notBegun.has(id)) return REASONS.later;
      if (
        entry.kind === 'bill' &&
        entry.version.payload.timing.schedule.kind === 'once'
      )
        return REASONS.once;
      if (monthCents <= 0) return REASONS.noAmount;
      return null;
    };
    const getStep = (): RoomStep | string => {
      if (priority === 'must') return REASONS.must;
      if (paidFirstIds.has(id)) return REASONS.paidFirst;
      if (entry.kind === 'goal' && input.eventGoalIds.has(id))
        return REASONS.event;
      const parts = entry.kind === 'bill' ? null : entry.version.payload;
      if (parts !== null && hasPartAt(parts, 'must')) return REASONS.mustPart;
      if (priority === 'want') {
        return parts !== null && hasPartAt(parts, 'should')
          ? REASONS.shouldPart
          : 'want';
      }
      return entry.kind === 'goal' ? 'should' : REASONS.shouldOther;
    };
    const skip = getSkip();
    const step = skip === null ? getStep() : skip;
    return { id, kind: entry.kind, name, priority, monthCents, skip, step };
  });
  const counted = items.filter((item) => item.skip === null);
  const options: RoomOption[] = counted.flatMap((item) =>
    item.step === 'want' || item.step === 'should'
      ? [
          {
            id: item.id,
            kind: item.kind,
            step: item.step,
            name: item.name,
            freesCents: item.monthCents,
          },
        ]
      : [],
  );
  const musts: RoomMust[] = counted
    .filter((item) => item.priority === 'must')
    .map(({ id, kind, name, monthCents }) => ({
      id,
      kind,
      name,
      monthCents,
    }))
    .sort((a, b) => b.monthCents - a.monthCents);
  const paySources = input.usual.plan.map((source) => ({
    id: source.item.id,
    name: source.version.payload.name,
    monthCents: pick(
      input.stance,
      monthlyTotal(toPayLines([source]), input.usual.month).total,
      'income',
    ),
  }));
  const gapCents = payCents === null ? 0 : Math.max(0, askCents - payCents);
  const isOver = !isRoomFound(gapCents);
  return {
    payCents,
    askCents,
    gapCents: isOver ? gapCents : 0,
    isOver,
    options: options.sort((a, b) => b.freesCents - a.freesCents),
    musts,
    paySources,
    counted,
    leftOut: items.flatMap((item): RoomLine[] => {
      if (item.skip !== null) {
        return [{ id: item.id, name: item.name, detail: item.skip }];
      }
      return item.step === 'want' || item.step === 'should'
        ? []
        : [{ id: item.id, name: item.name, detail: `Counted. ${item.step}` }];
    }),
  };
}

export type PlanRoom = ReturnType<typeof getPlanRoom>;

/** What is still to find once `pickedIds` ask nothing. */
export function getRoomLeftCents(
  input: PlanRoomInput,
  payCents: number,
  pickedIds: ReadonlySet<string>,
) {
  return Math.max(0, getRoomAskCents(input, pickedIds) - payCents);
}

/** How many months Free to Spend holds enough for the last of the gap; null unless that bit is small and lasts a while. */
export function getRoomFreeMonths(
  freeCents: number | null,
  leftCents: number,
  payCents: number,
) {
  if (freeCents === null || isRoomFound(leftCents) || leftCents * 10 > payCents)
    return null;
  const months = Math.floor(freeCents / leftCents);
  return months >= 3 ? months : null;
}

export const selectPlanRoomInput = createSelector(
  [
    (state: RootState, today: number) => selectUsualMonthPlan(state, today),
    selectStance,
    (state: RootState, today: number) => selectNotBegunIds(state, today),
    (state: RootState) => selectBalances(state).assignedByItem,
    selectRefillWaitingIds,
    (state: RootState) => state.runway.versions,
    (state: RootState, today: number) =>
      selectHorizonMonthCents(state, today, 'want'),
    (state: RootState, today: number) => selectAllHorizonItems(state, today),
    (_state: RootState, today: number) => today,
  ],
  (
    usual,
    stance,
    notBegun,
    assignedByItem,
    waitingIds,
    versions,
    horizonMonthCents,
    events,
    today,
  ): PlanRoomInput => ({
    usual,
    stance,
    notBegun,
    assignedByItem,
    waitingIds,
    versions,
    horizonMonthCents,
    eventGoalIds: new Set(
      events.flatMap(({ version }) => version.payload.goalId ?? []),
    ),
    today,
  }),
);

export const selectPlanRoom = createSelector(
  [selectPlanRoomInput],
  getPlanRoom,
);

export const selectPlanPauses = createSelector(
  [
    (state: RootState) => state.runway.items,
    (state: RootState) => state.runway.versions,
    (_state: RootState, today: number) => today,
  ],
  getPlanPauses,
);

export const selectIsPaused = (
  state: RootState,
  itemId: string,
  today: number,
) => selectPlanPauses(state, today).some((pause) => pause.itemId === itemId);

export function getPauseAdds(
  input: PlanRoomInput,
  items: RootState['runway']['items'],
  pauses: readonly PlanPause[],
) {
  const askCents = getRoomAskCents(input, new Set());
  return pauses.map((pause) => {
    const restored = pause.stretches.map((stretch) => ({
      id: `${pause.itemId}:${stretch.effectiveFrom}`,
      itemId: pause.itemId,
      kind: pause.kind,
      createdAt: Number.MAX_SAFE_INTEGER,
      changeId: '',
      ...stretch,
    })) as OpenVersion[];
    const usual = selectUsualMonthPlan.resultFunc(
      items,
      [...input.versions, ...restored],
      input.today,
    );
    const addsCents =
      getRoomAskCents({ ...input, usual }, new Set()) - askCents;
    return { ...pause, addsCents };
  });
}

export const selectPauseAdds = createSelector(
  [
    (state: RootState, today: number) => selectPlanRoomInput(state, today),
    (state: RootState) => state.runway.items,
    (state: RootState, today: number) => selectPlanPauses(state, today),
  ],
  getPauseAdds,
);

/** When the latest room-making save that was not undone happened; null without one. */
export const selectRoomSavedAt = createSelector(
  [(state: RootState) => state.runway.versions],
  (versions): number | null => {
    const latest = versions
      .filter(
        ({ changeId }) =>
          changeId.startsWith(ROOM_CHANGE_PREFIX) ||
          changeId.startsWith(ROOM_UNDO_PREFIX),
      )
      .reduce<OpenVersion | null>(
        (found, version) =>
          found === null || version.createdAt > found.createdAt
            ? version
            : found,
        null,
      );
    return latest?.changeId.startsWith(ROOM_CHANGE_PREFIX)
      ? latest.createdAt
      : null;
  },
);
