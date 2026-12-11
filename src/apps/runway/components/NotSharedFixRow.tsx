import { ChevronRight, TriangleAlert } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import { LINK_WORDS } from '@apps/runway/constants';
import type { NotSharedFix } from '@apps/runway/hooks/useNotSharedFixes';

interface NotSharedFixRowProps {
  fix: NotSharedFix;
  onOpen: () => void;
}

/** A card or account its bank stopped sharing, as a row of "Things to fix" that opens its sheet, where Share it again lives. */
function NotSharedFixRow({ fix, onOpen }: NotSharedFixRowProps) {
  const title = LINK_WORDS.notSharedTitle(fix.bankName, fix.name);
  return (
    <Button
      type='button'
      variant='tertiary'
      className='text-foreground! h-auto min-h-14 w-full items-start justify-start gap-3 rounded-none p-3! text-left font-normal whitespace-normal'
      aria-label={`${title}. ${LINK_WORDS.notSharedFixSub}`}
      onClick={onOpen}
    >
      <span
        className='grid size-9 shrink-0 place-items-center rounded-full bg-(--runway-warning-soft) text-(--runway-warning-ink) shadow-[inset_0_0_0_1px_var(--runway-warning-edge)]'
        aria-hidden='true'
      >
        <TriangleAlert className='h-4 w-4' />
      </span>
      <span className='min-w-0 flex-1'>
        <span className='block font-medium break-words'>{title}</span>
        <span className='text-muted-foreground block text-sm'>
          {LINK_WORDS.notSharedFixSub}
        </span>
      </span>
      <ChevronRight
        className='text-muted-foreground mt-2.5 h-4 w-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

export default NotSharedFixRow;
