import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronRight, Plus } from 'lucide-react';

interface CookDishRowProps {
  dishCount: number;
  shownTitle: string;
  place: string;
  /** The place in fewer words, for a phone under 360px wide. */
  shortPlace: string;
  onOpen: () => void;
  onAdd: () => void;
}

const ROW = 'h-10 min-h-0 w-full rounded-xl py-0 text-sm font-normal';

function CookDishRow({
  dishCount,
  shownTitle,
  place,
  shortPlace,
  onOpen,
  onAdd,
}: CookDishRowProps) {
  if (dishCount < 2) {
    return (
      <Button
        type='button'
        variant='secondary'
        className={join(
          ROW,
          'justify-center gap-1.5 border border-dashed border-[var(--pinch-drizzle)]/60',
        )}
        onClick={onAdd}
      >
        <Plus className='h-4 w-4' aria-hidden='true' />
        Add a dish
      </Button>
    );
  }

  return (
    <Button
      type='button'
      variant='tertiary'
      aria-label={`${shownTitle}, ${place}. ${dishCount} dishes. Show them all`}
      className={join(
        ROW,
        'text-foreground! border-border bg-muted/50 hover:bg-muted justify-start gap-2 border px-3 text-left',
      )}
      onClick={onOpen}
    >
      <span className='min-w-0 truncate font-medium'>{shownTitle}</span>
      <span className='text-muted-foreground min-w-0 shrink-[2] truncate text-xs max-[359px]:hidden'>
        · {place}
      </span>
      <span
        aria-hidden='true'
        className='text-muted-foreground shrink-0 text-xs min-[360px]:hidden'
      >
        · {shortPlace}
      </span>
      <span className='text-muted-foreground ml-auto shrink-0 text-xs whitespace-nowrap max-[379px]:hidden'>
        {dishCount} dishes
      </span>
      <ChevronRight
        className={join(
          'text-muted-foreground h-4 w-4 shrink-0',
          'max-[379px]:ml-auto',
        )}
        aria-hidden='true'
      />
    </Button>
  );
}

export default CookDishRow;
