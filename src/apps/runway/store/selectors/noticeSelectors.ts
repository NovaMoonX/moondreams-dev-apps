import { createSelector } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { getUndoneDueDays } from '@apps/runway/engine/autoPay';
import {
  findBillNotices,
  findNoticeMarks,
  findNoticeWarnings,
  findSubscriptionTasks,
  matchNotice,
  matchSubscription,
  toNoticeBills,
  type BillNotice,
  type NoticeEvent,
  type NoticeMark,
  type NoticeMatch,
  type NoticeWarning,
  type SubscriptionTask,
} from '@apps/runway/engine/bankNotices';
import { isTrackingLevel } from '@apps/runway/engine/level';
import { selectIsAutoPayReady } from '@apps/runway/store/selectors/autoPaySelectors';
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
export const selectNoticeEvents = createSelector(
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

/** The live bills as the notices read them. Takes today as its second argument. */
export const selectNoticeBills = createSelector(
  [
    selectBills,
    selectBillPayments,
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
const NO_MARKS: NoticeMark[] = [];
const NO_NOTICES: Record<string, BillNotice[]> = {};

/** Failed or cancelled payments to flag in Things to fix. Takes today as its second argument. */
export const selectNoticeWarnings = createSelector(
  [
    selectNoticeEvents,
    selectNoticeBills,
    (_state: RootState, today: number) => today,
  ],
  (events, bills, today) =>
    events.length === 0
      ? NO_WARNINGS
      : findNoticeWarnings({ events, bills, now: today }),
);

/** What the bank's emails say about each bill's payments. Takes today as its second argument. */
export const selectBillNotices = createSelector(
  [
    selectNoticeEvents,
    selectNoticeBills,
    (_state: RootState, today: number) => today,
  ],
  (events, bills, today) =>
    events.length === 0
      ? NO_NOTICES
      : findBillNotices({ events, bills, now: today }),
);

/** Cancelled subscriptions whose bill can be ended. Takes today as its second argument. */
export const selectSubscriptionTasks = createSelector(
  [
    selectNoticeEvents,
    selectNoticeBills,
    (_state: RootState, today: number) => today,
  ],
  (events, bills, today) =>
    events.length === 0
      ? NO_TASKS
      : findSubscriptionTasks({ events, bills, now: today }),
);

const NO_MATCHES: Record<string, NoticeMatch> = {};

/** The bill each payment or subscription email is about, by event id, for labelling an email. */
export const selectNoticeMatches = createSelector(
  [
    selectNoticeEvents,
    selectNoticeBills,
    (_state: RootState, today: number) => today,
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

/** Payments a "payment sent" email settles at Track, once everything it reads is loaded. Takes today as its second argument. */
export const selectNoticeMarks = createSelector(
  [
    selectNoticeEvents,
    selectNoticeBills,
    selectIsAutoPayReady,
    selectLevel,
    (_state: RootState, today: number) => today,
  ],
  (events, bills, isReady, level, today) =>
    isReady && level === 'track' && events.length > 0
      ? findNoticeMarks({ events, bills, today, now: today })
      : NO_MARKS,
);
