import { ChevronRight, TriangleAlert } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import BankBadge from '@apps/runway/components/BankBadge';
import { CARD_WORDS } from '@apps/runway/constants';

interface DueCardRowProps {
  /** The sentence that says which card is due and what waits on it. */
  sentence: string;
  /** Why it is still open, shown before "Pay it off". */
  note: string | null;
  /** The card's bank, whose logo leads the row. */
  bank: { name: string; linkId: string | null };
  onOpen: () => void;
}

/** A card that is coming due, as a row of "Things to fix" that opens its Pay off. */
function DueCardRow({ sentence, note, bank, onOpen }: DueCardRowProps) {
  const subtext =
    note === null
      ? CARD_WORDS.dueWarningOpen
      : `${note} · ${CARD_WORDS.dueWarningOpen}`;
  return (
    <Button
      type='button'
      variant='tertiary'
      className='text-foreground! h-auto min-h-14 w-full items-start justify-start gap-3 rounded-none p-3! text-left font-normal whitespace-normal'
      aria-label={`${sentence}. ${subtext}`}
      onClick={onOpen}
    >
      <span className='relative shrink-0' aria-hidden='true'>
        <BankBadge name={bank.name} linkId={bank.linkId} />
        <span className='absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full bg-(--runway-warning-soft) text-(--runway-warning-ink) shadow-[inset_0_0_0_1px_var(--runway-warning-edge)]'>
          <TriangleAlert className='size-2.5' />
        </span>
      </span>
      <span className='min-w-0 flex-1'>
        <span className='block font-medium break-words'>{sentence}</span>
        <span className='text-muted-foreground block text-sm'>{subtext}</span>
      </span>
      <ChevronRight
        className='text-muted-foreground mt-2.5 h-4 w-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

export default DueCardRow;
