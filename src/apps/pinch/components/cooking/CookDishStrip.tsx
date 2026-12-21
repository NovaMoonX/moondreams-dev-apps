import { useEffect, useRef } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Plus } from 'lucide-react';

import LockedButton from '@/components/LockedButton';
import TickMark from '@/components/TickMark';
import { COOK_DISH_CAP_LINE } from '@apps/pinch/constants';

interface CookDish {
  id: string;
  title: string;
  status: string;
  isFinished: boolean;
}

interface CookDishStripProps {
  dishes: CookDish[];
  value: string;
  onChange: (id: string) => void;
  onAdd: () => void;
  addLock: boolean;
}

const ADD_LOOK = 'border border-dashed border-[var(--pinch-drizzle)]/60';

function CookDishStrip({
  dishes,
  value,
  onChange,
  onAdd,
  addLock,
}: CookDishStripProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    const button = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!list || !button) {
      return;
    }
    const left = button.offsetLeft - list.offsetLeft;
    const isHidden =
      left < list.scrollLeft ||
      left + button.offsetWidth > list.scrollLeft + list.clientWidth;
    if (isHidden) {
      list.scrollTo({ left: left - 16 });
    }
  }, [value]);

  const isAlone = dishes.length < 2;
  const addDoor = addLock ? (
    <LockedButton
      label='Add a dish'
      title='Six dishes at once'
      size='sm'
      className={join(
        ADD_LOOK,
        'h-10 shrink-0 rounded-full px-4 text-sm font-normal whitespace-nowrap',
      )}
    >
      <p>{COOK_DISH_CAP_LINE} Finish one to add another.</p>
    </LockedButton>
  ) : (
    <Button
      type='button'
      variant='secondary'
      size='sm'
      rounded='full'
      className={join(
        ADD_LOOK,
        'shrink-0 gap-1.5 text-sm font-normal whitespace-nowrap',
        isAlone
          ? "relative h-8 min-h-0 px-3 py-0 before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']"
          : 'h-10 w-10 p-0',
      )}
      aria-label={isAlone ? undefined : 'Add a dish'}
      onClick={onAdd}
    >
      <Plus
        className={isAlone ? 'h-3.5 w-3.5' : 'h-4 w-4'}
        aria-hidden='true'
      />
      {isAlone && 'Add a dish'}
    </Button>
  );

  if (isAlone) {
    return <div className='flex justify-end'>{addDoor}</div>;
  }

  return (
    <div
      ref={listRef}
      role='group'
      aria-label='Dishes'
      className='-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4'
    >
      {dishes.map((dish) => {
        const isShown = dish.id === value;
        return (
          <Button
            key={dish.id}
            type='button'
            variant='tertiary'
            aria-pressed={isShown}
            aria-label={
              dish.isFinished
                ? `${dish.title}, cooked`
                : isShown
                  ? dish.title
                  : `${dish.title}, ${dish.status}`
            }
            className={join(
              'text-foreground! h-10 min-w-0 snap-start gap-2 rounded-xl border px-3 text-left font-normal',
              dishes.length > 2
                ? 'max-w-[70%] flex-none sm:max-w-72'
                : 'min-w-28 flex-1 basis-0 justify-start sm:max-w-72',
              isShown
                ? 'bg-background border-[var(--pinch-drizzle)] shadow-[inset_0_0_0_0.5px_var(--pinch-drizzle)]'
                : 'border-border bg-muted/50 hover:bg-muted',
            )}
            onClick={() => onChange(dish.id)}
          >
            {dish.isFinished && <TickMark variant='soft' />}
            <span
              className={join(
                'min-w-0 truncate text-sm',
                isShown && 'font-medium',
              )}
            >
              {dish.title}
            </span>
            {(dish.isFinished || !isShown) && (
              <span className='text-muted-foreground shrink-0 text-xs whitespace-nowrap'>
                {dish.isFinished ? 'Cooked' : dish.status.replace('Step ', '')}
              </span>
            )}
          </Button>
        );
      })}
      {addDoor}
    </div>
  );
}

export default CookDishStrip;
