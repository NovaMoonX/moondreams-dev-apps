import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import InlineNotice from '@/components/InlineNotice';
import {
  NOTICE_ACTION_CLASSES,
  NOTICE_QUIET_CLASSES,
} from '@/components/noticeActionClasses';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { NOTICE_WORDS } from '@apps/runway/components/emailWords';
import { MaskedText } from '@apps/runway/components/MaskedText';
import type { BillPayment } from '@apps/runway/engine/demands';
import {
  useBillNotices,
  useNoticeWarnings,
} from '@apps/runway/hooks/useBankNotices';
import { useEmailActions } from '@apps/runway/hooks/useEmailPurchases';
import { useBillPaid } from '@apps/runway/hooks/useBillPaid';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { selectBillPayments } from '@apps/runway/store/selectors/runwaySelectors';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';

interface BillNoticeCardProps {
  billId: string;
  billName: string;
  payment: BillPayment | null;
}

/** What the bank's emails say about this bill's next payment: a payment marked paid that the bank says failed (with the two ways to answer), a failed one that is still unpaid, or the amount and day the bank scheduled. */
function BillNoticeCard({ billId, billName, payment }: BillNoticeCardProps) {
  const notices = useBillNotices(billId);
  const warning = useNoticeWarnings().find(
    (entry) => entry.kind === 'matched' && entry.billId === billId,
  );
  const today = todayAsUtcDate(useNow(60_000));
  const failedDueOn = warning?.kind === 'matched' ? warning.dueOn : null;
  const failedPayment = useAppSelector((state) =>
    failedDueOn === null
      ? null
      : (selectBillPayments(state, today)[billId]?.find(
          (entry) => entry.dueOn === failedDueOn,
        ) ?? null),
  );
  const failedPaid = useBillPaid({
    billId,
    billName,
    payment: failedPayment,
  });
  const actions = useEmailActions();
  const { addToast } = useToast();
  const [isAnswering, setIsAnswering] = useState(false);
  const next = notices.filter((entry) => entry.dueOn === payment?.dueOn);
  const problem = next.find(
    (entry) =>
      entry.noticeKind === 'paymentFailed' ||
      entry.noticeKind === 'paymentCancelled',
  );
  const scheduled = next.find(
    (entry) =>
      entry.noticeKind === 'paymentScheduled' ||
      entry.noticeKind === 'paymentDue',
  );

  const answer = (eventId: string) => {
    if (isAnswering) return;
    setIsAnswering(true);
    actions
      .answerNotice(eventId)
      .catch((error: unknown) => {
        console.error('A bank notice was not answered', error);
        addToast({ title: NOTICE_WORDS.gotItFailed, type: 'error' });
      })
      .finally(() => setIsAnswering(false));
  };

  if (warning?.kind === 'matched') {
    return (
      <InlineNotice
        tone='warning'
        title={
          warning.noticeKind === 'paymentFailed'
            ? NOTICE_WORDS.billFailedTitle(formatDateOrdinalUTC(warning.dueOn))
            : NOTICE_WORDS.billCancelledTitle(
                formatDateOrdinalUTC(warning.dueOn),
              )
        }
      >
        <div className='mt-2 flex flex-wrap items-center gap-x-4 gap-y-2'>
          <Button
            type='button'
            variant='primary'
            size='sm'
            className={NOTICE_ACTION_CLASSES.warning}
            disabled={failedPaid.isBusy}
            onClick={() => void failedPaid.undo()}
          >
            {NOTICE_WORDS.markNotPaid}
          </Button>
          <Button
            type='button'
            variant='tertiary'
            size='sm'
            className={NOTICE_QUIET_CLASSES.warning}
            disabled={isAnswering}
            onClick={() => answer(warning.eventId)}
          >
            {NOTICE_WORDS.wentThrough}
          </Button>
        </div>
      </InlineNotice>
    );
  }
  if (problem && !problem.isPaid) {
    const dueOn = formatDateOrdinalUTC(problem.dueOn);
    return (
      <p className='text-muted-foreground text-sm'>
        {problem.noticeKind === 'paymentFailed'
          ? NOTICE_WORDS.billFailedTitle(dueOn)
          : NOTICE_WORDS.billCancelledTitle(dueOn)}
      </p>
    );
  }
  if (scheduled && !scheduled.isPaid) {
    return (
      <p className='text-muted-foreground text-sm'>
        <MaskedText>
          {NOTICE_WORDS.bankLine(
            scheduled.noticeKind,
            scheduled.amountCents === null
              ? null
              : formatCents(scheduled.amountCents),
            scheduled.date === null
              ? null
              : formatDateOrdinalUTC(scheduled.date),
          )}
        </MaskedText>
      </p>
    );
  }
  return null;
}

export default BillNoticeCard;
