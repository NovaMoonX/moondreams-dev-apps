import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { BellRing, Check, ChevronRight, Plus, Timer } from 'lucide-react';

import ProgressRing from '@/components/ProgressRing';
import CoverImage from '@apps/pinch/components/shared/CoverImage';

export interface CookDishCircle {
  id: string;
  title: string;
  coverPath: string | null;
  coverUrl: string | null;
  version: number;
  /** The step bar's own fill (the step on screen over steps), 1 once cooked. */
  progress: number;
  /** Where the dish is, for its label ("Step 2 of 7", "Cooked"). */
  place: string;
  isFinished: boolean;
  /** A timer of this dish has rung and waits, or one is running. */
  timer: 'rang' | 'running' | null;
}

interface CookDishRowProps {
  dishes: CookDishCircle[];
  shownId: string;
  /** Null at six dishes. */
  onAdd: (() => void) | null;
  onShow: (id: string) => void;
  onOpen: () => void;
}

const RING = 34;

const getInitials = (title: string) =>
  title
    .split(/\s+/)
    .filter((word) => /\p{L}/u.test(word))
    .slice(0, 2)
    .map((word) => word.match(/\p{L}/u)?.[0].toUpperCase() ?? '')
    .join('') || '?';

const getLabel = (dish: CookDishCircle, isShown: boolean) =>
  [
    dish.title,
    dish.place,
    dish.timer === 'rang' ? "Time's up" : null,
    dish.timer === 'running' ? 'Timer running' : null,
    isShown ? 'On screen, show every dish' : null,
  ]
    .filter(Boolean)
    .join(', ');

interface DishCircleProps {
  dish: CookDishCircle;
  isShown: boolean;
  onPick: () => void;
}

/** One dish as its photo in a ring of how far it has got, with a bell once its timer rings. */
export function DishCircle({ dish, isShown, onPick }: DishCircleProps) {
  return (
    <Button
      type='button'
      variant='tertiary'
      size='stripped'
      rounded='full'
      className='relative grid size-10 shrink-0 place-items-center p-0'
      aria-label={getLabel(dish, isShown)}
      aria-current={isShown ? 'true' : undefined}
      onClick={onPick}
    >
      <DishMark dish={dish} isShown={isShown} />
    </Button>
  );
}

/** The circle alone, for a row that is already a button. */
export function DishMark({
  dish,
  isShown,
}: {
  dish: CookDishCircle;
  isShown: boolean;
}) {
  const isRang = dish.timer === 'rang' && !isShown;
  return (
    <span
      aria-hidden='true'
      className='relative grid shrink-0 place-items-center'
    >
      <span
        className={join(
          'grid size-10 place-items-center rounded-full',
          isShown && 'bg-foreground/12',
        )}
      >
        <ProgressRing
          value={dish.progress}
          size={RING}
          tone={isRang ? 'alert' : 'default'}
        >
          <CoverImage
            coverPath={dish.coverPath}
            coverUrl={dish.coverUrl}
            version={dish.version}
            size={RING - 8}
            className='rounded-full'
            fallback={
              <span className='bg-accent text-accent-foreground flex h-full w-full items-center justify-center text-[0.6875rem] font-semibold tracking-tight'>
                {getInitials(dish.title)}
              </span>
            }
          />
        </ProgressRing>
      </span>
      {isRang ? (
        <span className='absolute top-0 right-0 grid size-4 place-items-center rounded-full bg-[var(--pinch-drizzle-fill)] text-[var(--pinch-drizzle-fill-foreground)]'>
          <BellRing className='size-2.5' />
        </span>
      ) : dish.isFinished ? (
        <span className='bg-primary text-primary-foreground absolute right-0 bottom-0 grid size-4 place-items-center rounded-full'>
          <Check className='size-2.5' strokeWidth={3} />
        </span>
      ) : dish.timer === 'running' ? (
        <span className='bg-background text-foreground border-border absolute top-0 right-0 grid size-4 place-items-center rounded-full border'>
          <Timer className='size-2.5' />
        </span>
      ) : null}
    </span>
  );
}

/** The dishes of a cook as round photos with how far each has got, the one on screen outlined; a quiet add at one dish. */
function CookDishRow({
  dishes,
  shownId,
  onAdd,
  onShow,
  onOpen,
}: CookDishRowProps) {
  if (dishes.length < 2) {
    return (
      <div className='mt-0.5 flex h-10 items-center'>
        {onAdd !== null && (
          <Button
            type='button'
            variant='tertiary'
            size='sm'
            className='text-muted-foreground! hover:text-foreground! -ml-2 h-10 gap-1 px-2 text-xs font-normal'
            onClick={onAdd}
          >
            <Plus className='size-3.5' aria-hidden='true' />
            Add a dish
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className='mt-0.5 flex h-10 items-center'>
      <ul aria-label='Dishes' className='-ml-[3px] flex min-w-0 items-center'>
        {dishes.map((dish) => (
          <li key={dish.id}>
            <DishCircle
              dish={dish}
              isShown={dish.id === shownId}
              onPick={() => (dish.id === shownId ? onOpen() : onShow(dish.id))}
            />
          </li>
        ))}
      </ul>
      {onAdd !== null && (
        <Button
          type='button'
          variant='tertiary'
          size='stripped'
          rounded='full'
          className='text-muted-foreground! grid size-10 shrink-0 place-items-center p-0'
          aria-label='Add a dish'
          onClick={onAdd}
        >
          <span className='border-border grid size-[30px] place-items-center rounded-full border border-dashed'>
            <Plus className='size-4' aria-hidden='true' />
          </span>
        </Button>
      )}
      <Button
        type='button'
        variant='tertiary'
        size='sm'
        className='text-muted-foreground! hover:text-foreground! -mr-2 ml-auto h-10 min-w-10 shrink-0 justify-center gap-0.5 px-2 text-xs font-normal'
        aria-label={`All ${dishes.length} dishes`}
        onClick={onOpen}
      >
        <span>
          {dishes.length}
          <span className='max-[359px]:hidden'> dishes</span>
        </span>
        <ChevronRight className='size-4' aria-hidden='true' />
      </Button>
    </div>
  );
}

export default CookDishRow;
