import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight } from 'lucide-react';

import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useAuth } from '@/hooks/useAuth';
import { useAppSelector } from '@/store';
import { EMAIL_TICKETS_GATE_ID } from '@apps/a-list/constants';
import { useAListOverlay } from '@apps/a-list/hooks/useAListOverlay';
import {
  selectEmailEvents,
  selectEmailIntake,
  selectEmailProgress,
  selectIsEmailLoaded,
  selectViewingItems,
} from '@apps/a-list/store/selectors';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import {
  getUnseenChanges,
  getUnseenProblems,
} from '@apps/a-list/utils/emailEvents';

/** A small card on the calendar when AMC emails changed showings, or couldn't be acted on, since the member last looked; nothing while the switch is closed or there is no address yet. */
function EmailChangesNotice() {
  const { user } = useAuth();
  const isOpen = useIsGateOpen('a-list', EMAIL_TICKETS_GATE_ID);
  const { openOverlay } = useAListOverlay();
  const events = useAppSelector(selectEmailEvents);
  const viewings = useAppSelector(selectViewingItems);
  const intake = useAppSelector(selectEmailIntake);
  const progress = useAppSelector(selectEmailProgress);
  const isLoaded = useAppSelector(selectIsEmailLoaded);

  if (!isOpen || !isLoaded || !user || intake === null) return null;
  const seenThrough = progress?.noticeSeenThrough ?? null;
  const unseen = getUnseenChanges(events, seenThrough);
  const problems = getUnseenProblems(events, viewings, seenThrough);
  if (unseen.length === 0 && problems.length === 0) return null;
  const isProblem = problems.length > 0;
  const changedLine =
    unseen.length === 1
      ? '1 showing changed'
      : `${unseen.length} showings changed`;

  return (
    <div
      className={join(
        'rounded-2xl',
        isProblem
          ? 'border-warning/50 bg-warning/15 border'
          : 'bg-secondary/60',
      )}
    >
      <Button
        type='button'
        variant='base'
        className='flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left'
        onClick={() => openOverlay({ kind: 'emailTickets' })}
      >
        <span
          aria-hidden='true'
          className='bg-background grid size-10 shrink-0 place-items-center rounded-full text-xl leading-none shadow-sm'
        >
          {isProblem ? '🔍' : '📬'}
        </span>
        <span className='min-w-0 flex-1'>
          <span className='block text-sm font-medium'>
            {isProblem
              ? `${problems.length === 1 ? '1 AMC email needs' : `${problems.length} AMC emails need`} a look`
              : changedLine}
          </span>
          <span className='text-muted-foreground block text-xs'>
            {isProblem ? 'Your calendar may be off' : 'From your AMC emails'}
          </span>
        </span>
        <ChevronRight
          className='text-muted-foreground size-4 shrink-0'
          aria-hidden='true'
        />
      </Button>
    </div>
  );
}

export default EmailChangesNotice;
