import { ChevronRight, TriangleAlert } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { NOTICE_WORDS } from '@apps/runway/components/emailWords';
import type { NoticeWarning } from '@apps/runway/engine/bankNotices';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

interface NoticeWarningRowProps {
  warning: NoticeWarning;
  /** "Your bank says Rent's Dec 1st payment didn't go through". */
  sentence: string;
  /** Opens the email's own sheet, for a payment no bill matched. */
  onOpenEmail: (eventId: string) => void;
}

/** A payment the bank says failed or was cancelled, as a row of "Things to fix": a matched one opens its bill, any other opens the email. */
function NoticeWarningRow({
  warning,
  sentence,
  onOpenEmail,
}: NoticeWarningRowProps) {
  const { showOnPlan } = useRunwayUrlState();
  const sub =
    warning.kind === 'matched'
      ? NOTICE_WORDS.warningSubMatched
      : NOTICE_WORDS.warningSubUnmatched;
  const open = () => {
    if (warning.kind === 'unmatched') {
      onOpenEmail(warning.eventId);
      return;
    }
    const { billId } = warning;
    afterBackLayersClose(() => void showOnPlan('bills', { itemId: billId }));
  };
  return (
    <Button
      type='button'
      variant='tertiary'
      className='text-foreground! h-auto min-h-14 w-full items-start justify-start gap-3 rounded-none p-3! text-left font-normal whitespace-normal'
      aria-label={`${sentence}. ${sub}`}
      onClick={open}
    >
      <span
        className='grid size-9 shrink-0 place-items-center rounded-full bg-(--runway-warning-soft) text-(--runway-warning-ink) shadow-[inset_0_0_0_1px_var(--runway-warning-edge)]'
        aria-hidden='true'
      >
        <TriangleAlert className='h-4 w-4' />
      </span>
      <span className='min-w-0 flex-1'>
        <span className='block font-medium break-words'>{sentence}</span>
        <span className='text-muted-foreground block text-sm'>{sub}</span>
      </span>
      <ChevronRight
        className='text-muted-foreground mt-2.5 h-4 w-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

export default NoticeWarningRow;
