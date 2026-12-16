import { useState } from 'react';
import type { ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight, Landmark } from 'lucide-react';

import { useAuth } from '@/hooks/useAuth';
import { useLocalStoragePreference } from '@/hooks/useLocalStoragePreference';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import MainAccountSheet from '@apps/runway/components/MainAccountSheet';
import { MAIN_NUDGE_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  selectAccounts,
  selectMainAccountId,
  selectResolvedPlan,
} from '@apps/runway/store/selectors/runwaySelectors';

const DISMISSED_KEY_PREFIX = 'runway.mainAccountNudgeDismissed.';

interface MainAccountNudgeProps {
  /** True while something more pressing asks on the same screen: then neither it nor what stands in for it draws. */
  isHeldBack: boolean;
  /** Drawn in its place when it doesn't apply, so a screen asks one thing at a time. */
  otherwise: ReactNode;
}

/** Asks which account the pay comes in to while two or more are open and Runway can't tell; gone once one is chosen, or hidden on this device. */
function MainAccountNudge({ isHeldBack, otherwise }: MainAccountNudgeProps) {
  const { user } = useAuth();
  return user ? (
    <MainAccountNudgeRow
      key={user.uid}
      uid={user.uid}
      isHeldBack={isHeldBack}
      otherwise={otherwise}
    />
  ) : (
    otherwise
  );
}

function MainAccountNudgeRow({
  uid,
  isHeldBack,
  otherwise,
}: MainAccountNudgeProps & { uid: string }) {
  const today = todayAsUtcDate(useNow(60_000));
  const [isDismissed, setIsDismissed] = useLocalStoragePreference(
    `${DISMISSED_KEY_PREFIX}${uid}`,
    false,
  );
  const [isChoosing, setIsChoosing] = useState(false);
  const openCount = useAppSelector((state) => selectAccounts(state).length);
  const hasMain = useAppSelector(
    (state) => selectMainAccountId(state) !== null,
  );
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

  if (isHeldBack) return null;
  if (isDismissed || hasMain || openCount < 2) return otherwise;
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
            onClick={() => setIsDismissed(true)}
          >
            {MAIN_NUDGE_WORDS.dismiss}
          </Button>
        </div>
      </section>
      {isChoosing && (
        <MainAccountSheet
          firstId={likelyId}
          isAskedFromNudge
          onClose={() => setIsChoosing(false)}
        />
      )}
    </>
  );
}

export default MainAccountNudge;
