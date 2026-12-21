import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronRight, Plus } from 'lucide-react';

import { getPlateTitle } from '@apps/pinch/utils/mealFormat';

interface CookDishRowProps {
  /** The dishes besides the one on screen, each with where it is ("Step 1 of 3", "Cooked"). */
  others: { title: string; place: string }[];
  onOpen: () => void;
  onAdd: () => void;
}

const ROW = 'h-10 min-h-0 w-full rounded-xl py-0 text-sm font-normal';

function CookDishRow({ others, onOpen, onAdd }: CookDishRowProps) {
  if (others.length === 0) {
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

  const [only] = others;
  const names =
    others.length === 1
      ? only.title
      : getPlateTitle(others.map((dish) => dish.title)).title;
  const place = others.length === 1 ? only.place : null;

  return (
    <Button
      type='button'
      variant='tertiary'
      aria-label={`Also cooking ${names}${place === null ? '' : `, ${place}`}. Show every dish`}
      className={join(
        ROW,
        'text-foreground! border-border bg-muted/50 hover:bg-muted justify-start gap-1.5 border px-3 text-left',
      )}
      onClick={onOpen}
    >
      <span className='text-muted-foreground shrink-0 text-xs'>
        Also cooking
      </span>
      <span className='min-w-0 truncate font-medium'>{names}</span>
      {place !== null && (
        <span className='text-muted-foreground min-w-0 shrink-[2] truncate text-xs whitespace-nowrap max-[359px]:hidden'>
          · {place}
        </span>
      )}
      <ChevronRight
        className='text-muted-foreground ml-auto h-4 w-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

export default CookDishRow;
