import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { selectLedgerOnlyBalances as selectBalances } from '@apps/runway/store/selectors/balanceSelectors';
import {
  selectNotBegunIds,
  selectUsualMonthPlan,
} from '@apps/runway/store/selectors/usualMonthSelectors';
import {
  getEventGoalCover,
  selectAllHorizonItems,
  selectBillPayments,
  selectDayPairings,
  selectBills,
  selectComingDays,
  selectCostPaid,
  selectHorizonItems,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  getCostPriority,
  sumCountedShortCents,
  getHorizonPaceCents,
  getLiveCosts,
} from '@apps/runway/engine/horizon';
import { getGoalCostId, type GoalCover } from '@apps/runway/engine/horizonGoal';
import { isSavingFor } from '@apps/runway/engine/pace';
import { getBillsDueBeforePay } from '@apps/runway/engine/figures';
import { isCountedAt } from '@apps/runway/hooks/usePriorityDial';
import type { Priority } from '@apps/runway/types';
import { getHorizonStatus } from '@apps/runway/utils/horizonText';

const selectOn = (_state: RootState, on: number) => on;
const selectDial = (_state: RootState, _on: number, dial: Priority) => dial;

/** What the goal each open event draws from holds now and puts in on the coming income days, by event id; an event with no live goal has none. */
export const selectGoalCovers = createSelector(
  [
    selectAllHorizonItems,
    selectBalances,
    selectComingDays,
    selectStance,
    selectDayPairings,
    (state: RootState) => state.runway.items,
    (state: RootState) => state.runway.versions,
    selectOn,
  ],
  (
    events,
    balances,
    comingDays,
    stance,
    dayPairings,
    items,
    versions,
    today,
  ): Record<string, GoalCover> =>
    Object.fromEntries(
      events.flatMap(({ item, version }) => {
        const cover = getEventGoalCover(
          version.payload,
          items,
          versions,
          today,
          comingDays,
          balances.assignedByItem,
          stance,
          dayPairings,
        );
        return cover === null ? [] : [[item.id, cover]];
      }),
    ),
);

/** The dated goals counted at `dial` whose pace already covers their event's goal cost, so the month total leaves that cost out (a goal not begun counts no pace, so its cost stays in); a goal funded by whatever is left, or with no date, has no such pace. */
const selectPacedGoalIds = createSelector(
  [
    (state: RootState, on: number) => selectUsualMonthPlan(state, on).goals,
    selectDial,
    (state: RootState, on: number) => selectNotBegunIds(state, on),
  ],
  (goals, dial, notBegun) =>
    new Set(
      goals
        .filter(
          ({ item, version: { payload } }) =>
            !notBegun.has(item.id) &&
            isSavingFor(payload) &&
            payload.targetDate !== null &&
            payload.funding.amount.kind !== 'rest' &&
            isCountedAt(payload.priority, dial),
        )
        .map(({ item }) => item.id),
    ),
);

/** The steady amount a month the costs of open Horizon items counted at `dial` need, each cost at its own priority, to meet every payment on its due date from what is not yet held; the usual-month basis the dated goals use. */
export const selectHorizonMonthCents = createSelector(
  [
    selectHorizonItems,
    selectBalances,
    selectCostPaid,
    selectStance,
    selectOn,
    selectDial,
    selectGoalCovers,
    selectPacedGoalIds,
  ],
  (
    items,
    balances,
    costPaid,
    stance,
    today,
    dial,
    covers,
    pacedGoalIds,
  ): number =>
    items.reduce(
      (sum, { item, version }) =>
        sum +
        getHorizonPaceCents(
          getHorizonStatus(
            version.payload,
            balances.assignedByItem[item.id] ?? 0,
            today,
            stance,
            costPaid[item.id],
            balances.costPaidByItem[item.id] ?? 0,
            balances.costFromFreeByItem[item.id] ?? 0,
            covers[item.id] ?? null,
          ).plan.covers,
          new Set(
            getLiveCosts(version.payload)
              .filter(
                (cost) =>
                  // A one-time cost is no monthly amount, as a one-time bill is none.
                  cost.schedule.kind !== 'once' &&
                  isCountedAt(
                    getCostPriority(cost, version.payload.priority),
                    dial,
                  ) &&
                  !(
                    version.payload.goalId !== null &&
                    cost.id === getGoalCostId(version.payload.goalId) &&
                    pacedGoalIds.has(version.payload.goalId)
                  ),
              )
              .map(({ id }) => id),
          ),
          today,
        ),
      0,
    ),
);

/** What the bills still unpaid at or above `dial` ask before the next pay arrives, a bill due on the pay day itself left to that pay; null when no pay is coming; `payOn` is that pay's day. */
export const selectBillsDueBeforePay = createSelector(
  [selectBillPayments, selectComingDays, selectBills, selectDial],
  getBillsDueBeforePay,
);

/** What the Horizon costs at or above `dial`, each at its own priority, together fall short of what they ask, each as its row and sheet work it out. */
export const selectHorizonShortCents = createSelector(
  [
    selectHorizonItems,
    selectBalances,
    selectCostPaid,
    selectStance,
    selectOn,
    selectDial,
    selectGoalCovers,
  ],
  (items, balances, costPaid, stance, today, dial, covers): number =>
    items.reduce(
      (sum, { item, version }) =>
        sum +
        sumCountedShortCents(
          getHorizonStatus(
            version.payload,
            balances.assignedByItem[item.id] ?? 0,
            today,
            stance,
            costPaid[item.id],
            balances.costPaidByItem[item.id] ?? 0,
            balances.costFromFreeByItem[item.id] ?? 0,
            covers[item.id] ?? null,
          ).plan,
          new Set(
            getLiveCosts(version.payload)
              .filter((cost) =>
                isCountedAt(
                  getCostPriority(cost, version.payload.priority),
                  dial,
                ),
              )
              .map(({ id }) => id),
          ),
        ),
      0,
    ),
);
