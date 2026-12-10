import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import type { BillNotice } from '@apps/runway/engine/bankNotices';
import {
  selectBillNotices,
  selectNoticeMatches,
  selectNoticeWarnings,
  selectSubscriptionTasks,
} from '@apps/runway/store/selectors/noticeSelectors';

/** Failed or cancelled payments the bank emailed about, for Things to fix. */
export function useNoticeWarnings() {
  const now = useNow(60_000);
  return useAppSelector((state) => selectNoticeWarnings(state, now));
}

const NO_NOTICES: BillNotice[] = [];

/** What the bank's emails say about one bill's payments, newest first. */
export function useBillNotices(billId: string) {
  const now = useNow(60_000);
  return useAppSelector(
    (state) => selectBillNotices(state, now)[billId] ?? NO_NOTICES,
  );
}

/** Cancelled subscriptions whose bill can be ended. */
export function useSubscriptionTasks() {
  const now = useNow(60_000);
  return useAppSelector((state) => selectSubscriptionTasks(state, now));
}

/** The bill an email is about, when it names one. */
export function useNoticeMatch(eventId: string) {
  const now = useNow(60_000);
  return useAppSelector(
    (state) => selectNoticeMatches(state, now)[eventId] ?? null,
  );
}
