import { useState } from 'react';
import type { ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight, Landmark } from 'lucide-react';

import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import MainAccountSheet from '@apps/runway/components/MainAccountSheet';
import { MAIN_NUDGE_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  selectAccounts,
  selectResolvedPlan,
} from '@apps/runway/store/selectors/runwaySelectors';

interface MainAccountNudgeProps {
  /** From `useMainAccountAsk` (`hooks/useMainAccountAsk`). */
  isAsked: boolean;
  onDismiss: () => void;
  /** True while something more pressing asks on the same screen: then neither it nor what stands in for it draws. */
  isHeldBack: boolean;
  /** Drawn in its place when it doesn't apply, so a screen asks one thing at a time. */
  otherwise: ReactNode;
}

/** Asks which account the pay comes in to while two or more are open and Runway can't tell; gone once one is chosen, or hidden on this device. */
function MainAccountNudge({
  isAsked,
  onDismiss,
  isHeldBack,
  otherwise,
}: MainAccountNudgeProps) {
  const today = todayAsUtcDate(useNow(60_000));
  const [isChoosing, setIsChoosing] = useState(false);
  const namedIds = useAppSelector((state) => {
    const open = new Set(selectAccounts(state).map((account) => account.id));
    return selectResolvedPlan(state, today)
      .flatMap((source) =>
        source.payLines.map((line) => line.version.payload.accountId ?? null),
      )
      .filter((id): id is string => id !== null && open.has(id))
      .join(',');
  });
  const named = namedIds === '' ? [] : namedIds.split(',');
  const likelyId =
    Array.from(new Set(named)).sort(
      (a, b) =>
        named.filter((id) => id === b).length -
        named.filter((id) => id === a).length,
    )[0] ?? null;

  const sheet = isChoosing && (
    <MainAccountSheet
      firstId={likelyId}
      isAskedFromNudge
      onClose={() => setIsChoosing(false)}
    />
  );
  if (isHeldBack || !isAsked)
    return (
      <>
        {!isHeldBack && otherwise}
        {sheet}
      </>
    );
  return (
    <>
      <section
        aria-label={MAIN_NUDGE_WORDS.title}
        className='bg-card border-border flex flex-col rounded-2xl border'
      >
        <Button
          type='button'
          variant='tertiary'
          className='hover:bg-muted/60 h-auto min-h-0 min-w-0 flex-1 justify-start gap-3 rounded-2xl px-4! pt-3.5! pb-1! text-left max-[359px]:px-3!'
          onClick={() => setIsChoosing(true)}
        >
          <Landmark
            className='text-muted-foreground h-5 w-5 shrink-0'
            aria-hidden='true'
          />
          <span className='min-w-0 flex-1'>
            <span className='text-foreground block text-sm leading-5 font-medium'>
              {MAIN_NUDGE_WORDS.title}
            </span>
            <span className='text-muted-foreground mt-0.5 block text-xs leading-4'>
              {named.length === 0
                ? MAIN_NUDGE_WORDS.whyNone
                : MAIN_NUDGE_WORDS.whySplit}
            </span>
          </span>
          <ChevronRight
            className='text-muted-foreground h-5 w-5 shrink-0'
            aria-hidden='true'
          />
        </Button>
        <div className='flex justify-end px-2 pb-1.5'>
          <Button
            type='button'
            variant='tertiary'
            size='sm'
            className='text-muted-foreground! relative text-xs after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[""]'
            onClick={onDismiss}
          >
            {MAIN_NUDGE_WORDS.dismiss}
          </Button>
        </div>
      </section>
      {sheet}
    </>
  );
}

export default MainAccountNudge;
