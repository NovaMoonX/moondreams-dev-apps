import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import type { AskScreen } from '@apps/runway/ask/types';
import AskFace from '@apps/runway/components/ask/AskFace';
import { useAskOpener } from '@apps/runway/components/ask/useAskOpener';
import { ASK_WORDS } from '@apps/runway/constants';

interface AskButtonProps {
  screen: AskScreen;
  /** The payday it is asked from. */
  dayKey?: string | null;
  isFaceOnly?: boolean;
}

function AskButton({
  screen,
  dayKey = null,
  isFaceOnly = false,
}: AskButtonProps) {
  const { open, sheet, isNew } = useAskOpener(
    screen,
    dayKey === null ? 'header' : 'day',
    dayKey,
  );

  return (
    <>
      <Button
        type='button'
        variant='secondary'
        size='sm'
        rounded='full'
        className={join(
          "relative h-7 min-w-7 gap-1.5 p-0.5 after:absolute after:-inset-x-1.5 after:-inset-y-1.5 after:content-['']",
          !isFaceOnly && 'min-[360px]:pr-2.5',
        )}
        aria-label={isNew ? ASK_WORDS.isNew : ASK_WORDS.name}
        onClick={open}
      >
        <AskFace size='sm' />
        {!isFaceOnly && (
          <span className='hidden text-sm font-medium min-[360px]:inline'>
            {ASK_WORDS.button}
          </span>
        )}
        {isNew && (
          <span
            className='bg-primary border-background absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2'
            aria-hidden='true'
          />
        )}
      </Button>
      {sheet}
    </>
  );
}

export default AskButton;
