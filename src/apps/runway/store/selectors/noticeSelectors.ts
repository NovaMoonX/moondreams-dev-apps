import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { getUndoneDueDays } from '@apps/runway/engine/autoPay';
import {
  findBillNotices,
  findNoticeWarnings,
  findSubscriptionTasks,
  matchNotice,
  matchSubscription,
  toNoticeBills,
  type BillNotice,
  type NoticeEvent,
  type NoticeMatch,
  type NoticeWarning,
  type SubscriptionTask,
} from '@apps/runway/engine/bankNotices';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { isTrackingLevel } from '@apps/runway/engine/level';
import { selectEmailEvents } from '@apps/runway/store/selectors/emailSelectors';
import { selectRecentFrom } from '@apps/runway/store/selectors/historySelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectBillPayments,
  selectBills,
} from '@apps/runway/store/selectors/runwaySelectors';

const selectMoves = (state: RootState) => state.runway.moves;
const selectMatchKeys = (state: RootState) => state.runway.matchKeys;
const selectStartDate = (state: RootState) =>
  state.runway.plan?.startDate ?? null;

/** Bank emails that say something about money, at Track and Link only: Plan never reads email. */
const selectNoticeEvents = createSelector(
  [selectEmailEvents, selectLevel],
  (events, level): NoticeEvent[] =>
    isTrackingLevel(level)
      ? events.flatMap((event) =>
          event.outcome === 'notice' && event.bankNotice
            ? [
                {
                  id: event.id,
                  receivedAt: event.receivedAt,
                  expiresAt: event.expiresAt,
                  answer: event.noticeAnswer,
                  notice: event.bankNotice,
                },
              ]
            : [],
        )
      : [],
);

// Read as of the day, not the instant: each new instant would work every bill's payments out again.
const selectTodaysBills = (state: RootState, now: number) =>
  selectBills(state, todayAsUtcDate(now));
const selectTodaysPayments = (state: RootState, now: number) =>
  selectBillPayments(state, todayAsUtcDate(now));

/** The live bills as the notices read them. Takes the current time as its second argument. */
const selectNoticeBills = createSelector(
  [
    selectTodaysBills,
    selectTodaysPayments,
    selectMoves,
    selectMatchKeys,
    selectStartDate,
    selectRecentFrom,
  ],
  (bills, payments, moves, matchKeys, startDate, recentFrom) =>
    toNoticeBills({
      bills,
      payments,
      moves,
      matchKeys,
      undone: getUndoneDueDays(moves),
      startDate,
      recentFrom,
    }),
);

const NO_WARNINGS: NoticeWarning[] = [];
const NO_TASKS: SubscriptionTask[] = [];
const NO_NOTICES: Record<string, BillNotice[]> = {};

/** Failed or cancelled payments to flag in Things to fix. Takes the current time as its second argument. */
export const selectNoticeWarnings = createSelector(
  [
    selectNoticeEvents,
    selectNoticeBills,
    (_state: RootState, now: number) => now,
  ],
  (events, bills, now) =>
    events.length === 0
      ? NO_WARNINGS
      : findNoticeWarnings({ events, bills, now }),
);

/** What the bank's emails say about each bill's payments. Takes the current time as its second argument. */
export const selectBillNotices = createSelector(
  [
    selectNoticeEvents,
    selectNoticeBills,
    (_state: RootState, now: number) => now,
  ],
  (events, bills, now) =>
    events.length === 0 ? NO_NOTICES : findBillNotices({ events, bills, now }),
);

/** Cancelled subscriptions whose bill can be ended. Takes the current time as its second argument. */
export const selectSubscriptionTasks = createSelector(
  [
    selectNoticeEvents,
    selectNoticeBills,
    (_state: RootState, now: number) => now,
  ],
  (events, bills, now) =>
    events.length === 0
      ? NO_TASKS
      : findSubscriptionTasks({ events, bills, now }),
);

const NO_MATCHES: Record<string, NoticeMatch> = {};

/** The bill each payment or subscription email is about, by event id, for labelling an email. */
export const selectNoticeMatches = createSelector(
  [
    selectNoticeEvents,
    selectNoticeBills,
    (_state: RootState, now: number) => now,
  ],
  (events, bills) =>
    events.length === 0
      ? NO_MATCHES
      : Object.fromEntries(
          events.flatMap((event) => {
            const match =
              event.notice.kind === 'subscriptionCancelled'
                ? matchSubscription(event, bills)
                : matchNotice(event, bills);
            return match ? [[event.id, match] as const] : [];
          }),
        ),
);
