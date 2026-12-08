import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  ChevronRight,
  CircleCheck,
  Lightbulb,
  PlaneLanding,
} from 'lucide-react';

import { useLocalStoragePreference } from '@/hooks/useLocalStoragePreference';
import { useUserInfo } from '@/hooks/useUserInfo';
import { getErrorMessage } from '@/utils/errorUtils';
import type {
  WelcomeStep,
  WelcomeStepKey,
} from '@apps/waypoint/hooks/useWelcome';
import { getMemberFirstName } from '@apps/waypoint/utils/memberNames';

const STEP_ICONS = { travel: PlaneLanding, idea: Lightbulb } as const;
const TITLE_WORDS = [
  '',
  'One thing only you can tell us',
  'Two things only you can tell us',
];

interface WelcomeBlockProps {
  tripId: string;
  currentUserId: string;
  steps: WelcomeStep[];
  doneCount: number;
  onClose: () => Promise<unknown>;
  onStart: (key: WelcomeStepKey) => void;
}

function WelcomeBlock({
  tripId,
  currentUserId,
  steps,
  doneCount,
  onClose,
  onStart,
}: WelcomeBlockProps) {
  const { addToast } = useToast();
  const [wasFolded, setWasFolded] = useLocalStoragePreference(
    `waypoint:welcomeFolded:${tripId}:${currentUserId}`,
    false,
  );
  const [isFolded, setIsFolded] = useState(false);
  const displayName = useUserInfo([currentUserId])?.map[currentUserId]
    ?.displayName;
  const firstName = getMemberFirstName(displayName, '');
  const firstOpenKey = steps.find((step) => !step.isDone)?.key ?? null;
  const progress = `${doneCount} of ${steps.length}`;
  const tint = join(
    'bg-secondary text-secondary-foreground w-full rounded-[20px]',
    'shadow-[0_8px_28px_-12px_rgb(15_23_42/0.25)] dark:border dark:shadow-none',
  );

  const handleNotNow = () => {
    if (!wasFolded) {
      setWasFolded(true);
      setIsFolded(true);
      return;
    }
    onClose().catch((error) => {
      console.error('Unable to put the welcome card away', error);
      addToast({
        title: 'Unable to put this away',
        description: getErrorMessage(error, 'Please try again.'),
        type: 'error',
      });
    });
  };

  if (isFolded) {
    return (
      <Button
        type='button'
        variant='tertiary'
        onClick={() => setIsFolded(false)}
        className={join(tint, 'h-14 justify-between px-5! text-left')}
      >
        <span className='text-sm font-semibold'>
          Finish setting up · {progress}
        </span>
        <ChevronRight className='h-4 w-4 shrink-0' aria-hidden='true' />
      </Button>
    );
  }

  return (
    <section className={join(tint, 'p-5')}>
      <div className='flex items-center justify-between gap-3'>
        <p className='text-sm font-semibold'>
          {firstName === '' ? 'Welcome' : `Welcome, ${firstName}`}
        </p>
        <span className='bg-accent text-accent-foreground rounded-full px-2.5 py-0.5 text-xs font-semibold'>
          {progress}
        </span>
      </div>
      <h2 className='mt-2 text-[22px] leading-7 font-semibold'>
        {TITLE_WORDS[steps.length]}
      </h2>
      <ul className='mt-3 space-y-3'>
        {steps.map((step) => {
          const Icon = STEP_ICONS[step.key];
          return (
            <li key={step.key} className='flex items-start gap-3'>
              <span
                className={join(
                  'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
                  !step.isDone && 'border-secondary-foreground/30 border',
                )}
                aria-hidden='true'
              >
                {step.isDone ? (
                  <CircleCheck className='fill-primary text-primary-foreground h-10 w-10' />
                ) : (
                  <Icon className='h-5 w-5' />
                )}
              </span>
              <div className='min-w-0 flex-1'>
                <p
                  className={join(
                    'text-base leading-[22px] font-medium',
                    step.isDone && 'opacity-60',
                  )}
                >
                  {step.title}
                </p>
                <p
                  className={join(
                    'text-sm',
                    step.isDone ? 'opacity-60' : 'opacity-75',
                  )}
                >
                  {step.meta}
                </p>
                {!step.isDone && (
                  <Button
                    type='button'
                    size='md'
                    variant={
                      step.key === firstOpenKey ? 'primary' : 'secondary'
                    }
                    className='mt-3 whitespace-nowrap max-[360px]:-ml-13'
                    onClick={() => onStart(step.key)}
                  >
                    {step.buttonLabel}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <div className='mt-2 flex justify-end'>
        <Button
          type='button'
          variant='tertiary'
          size='sm'
          className='relative h-8 before:absolute before:-inset-x-2 before:-inset-y-1 before:content-[""]'
          onClick={handleNotNow}
        >
          Not now
        </Button>
      </div>
    </section>
  );
}

export default WelcomeBlock;
