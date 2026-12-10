import { useEffect, useRef, useState } from 'react';

import { useNow } from '@/hooks/useNow';
import { store, useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { AUTO_PAY_WORDS, DONE_FOR_YOU_WORDS } from '@apps/runway/constants';
import { getHeldFor, getMarkCardId } from '@apps/runway/engine/autoPayWrite';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import type { BillNotice, NoticeMark } from '@apps/runway/engine/bankNotices';
import { countMarks } from '@apps/runway/engine/progress';
import { inTurn } from '@apps/runway/hooks/paidQueue';
import { recordDone } from '@apps/runway/hooks/useDoneForYou';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { markBillPaid } from '@apps/runway/store/actions/moveActions';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectBillNotices,
  selectNoticeMarks,
  selectNoticeMatches,
  selectNoticeWarnings,
  selectSubscriptionTasks,
} from '@apps/runway/store/selectors/noticeSelectors';
import {
  selectBillPayments,
  selectItemLooks,
} from '@apps/runway/store/selectors/runwaySelectors';
import { toSubject } from '@apps/runway/utils/doneForYouSubject';

async function writeNoticeMark(uid: string, mark: NoticeMark) {
  const encryption = await getRunwayEncryption(uid);
  const state = store.getState();
  const payment = selectBillPayments(state, todayAsUtcDate())[
    mark.billId
  ]?.find((entry) => entry.dueOn === mark.dueOn);
  return inTurn(() =>
    markBillPaid(uid, encryption, {
      billId: mark.billId,
      billName: mark.billName,
      dueOn: mark.dueOn,
      amountCents: mark.amountCents,
      fundedCents: payment ? getHeldFor(payment, mark.amountCents) : 0,
      paidOn: mark.paidOn,
      cardId: getMarkCardId(
        selectLevel(state),
        state.runway.versions,
        mark.billId,
        mark.dueOn,
      ),
      marks: countMarks(state.runway.moves, mark.billId, mark.dueOn),
      auto: { isEstimate: false, purchaseId: null },
      summary: AUTO_PAY_WORDS.emailSummary(
        mark.billName,
        formatDateOrdinalUTC(mark.dueOn),
        formatCents(mark.amountCents),
      ),
    }),
  );
}

/** At Track, marks the payments a bank email says it sent, each recorded in Done for you with an Undo. A failed mark is not retried this session. */
export function useNoticePaid(uid: string | null) {
  const today = todayAsUtcDate(useNow(60_000));
  const marks = useAppSelector((state) => selectNoticeMarks(state, today));
  const tried = useRef(new Set<string>());
  const isRunning = useRef(false);
  const [runs, setRuns] = useState(0);

  useEffect(() => {
    if (uid === null || isRunning.current) return;
    const fresh = marks.filter(
      (mark) => !tried.current.has(`${mark.billId}:${mark.dueOn}`),
    );
    if (fresh.length === 0) return;
    fresh.forEach((mark) => tried.current.add(`${mark.billId}:${mark.dueOn}`));
    isRunning.current = true;
    const run = async () => {
      try {
        const written = await fresh.reduce(
          async (previous, mark) => {
            const list = await previous;
            try {
              const result = await writeNoticeMark(uid, mark);
              return result === null ? list : [...list, mark];
            } catch (error) {
              console.error('A payment the bank sent was not marked', error);
              return list;
            }
          },
          Promise.resolve([] as NoticeMark[]),
        );
        const looks = selectItemLooks(store.getState());
        recordDone(
          uid,
          written.map((mark) => ({
            kind: 'emailPaid' as const,
            title: DONE_FOR_YOU_WORDS.emailPaid(mark.billName),
            detail: null,
            why: DONE_FOR_YOU_WORDS.emailPaidWhy,
            undo: {
              kind: 'emailPaid' as const,
              billId: mark.billId,
              dueOn: mark.dueOn,
              emailEventId: mark.eventId,
            },
            subject: toSubject({
              billId: mark.billId,
              toName: mark.billName,
              toEmoji: looks.get(mark.billId)?.emoji ?? null,
            }),
          })),
        );
      } finally {
        isRunning.current = false;
        setRuns((count) => count + 1);
      }
    };
    void run();
  }, [uid, marks, runs]);
}

/** Failed or cancelled payments the bank emailed about, for Things to fix. */
export function useNoticeWarnings() {
  const today = todayAsUtcDate(useNow(60_000));
  return useAppSelector((state) => selectNoticeWarnings(state, today));
}

const NO_NOTICES: BillNotice[] = [];

/** What the bank's emails say about one bill's payments, newest first. */
export function useBillNotices(billId: string) {
  const today = todayAsUtcDate(useNow(60_000));
  return useAppSelector(
    (state) => selectBillNotices(state, today)[billId] ?? NO_NOTICES,
  );
}

/** Cancelled subscriptions whose bill can be ended. */
export function useSubscriptionTasks() {
  const today = todayAsUtcDate(useNow(60_000));
  return useAppSelector((state) => selectSubscriptionTasks(state, today));
}

/** The bill an email is about, when it names one. */
export function useNoticeMatch(eventId: string) {
  const today = todayAsUtcDate(useNow(60_000));
  return useAppSelector(
    (state) => selectNoticeMatches(state, today)[eventId] ?? null,
  );
}
