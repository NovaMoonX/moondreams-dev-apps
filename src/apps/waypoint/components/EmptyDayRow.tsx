import { Button } from '@moondreamsdev/dreamer-ui/components';
import {
  Calendar,
  CalendarPlus,
  ChevronRight,
  type LucideIcon,
} from 'lucide-react';

interface EmptyDayRowProps {
  /** "Nothing on Sat yet", or "Sat and Sun: nothing yet" for a run. */
  title: string;
  /** Without it the row only says so: no meta, no chevron. */
  onOpen?: () => void;
}

const renderTile = (Icon: LucideIcon) => (
  <span className='border-muted-foreground/60 text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-xl border border-dashed'>
    <Icon className='size-4' aria-hidden='true' />
  </span>
);

/** One quiet row where an empty day's stops would be, opening the ways to fill it. */
function EmptyDayRow({ title, onOpen }: EmptyDayRowProps) {
  if (!onOpen) {
    return (
      <div
        data-empty-day=''
        className='flex min-h-16 items-center gap-3 px-4 py-2'
      >
        {renderTile(Calendar)}
        <p className='text-muted-foreground min-w-0 flex-1 font-medium'>
          {title}
        </p>
      </div>
    );
  }
  return (
    <Button
      type='button'
      variant='tertiary'
      data-empty-day=''
      onClick={onOpen}
      className='text-foreground! h-auto min-h-16 w-full justify-start gap-3 rounded-lg bg-transparent px-4! py-2 text-left font-normal'
    >
      {renderTile(CalendarPlus)}
      <span className='min-w-0 flex-1'>
        <span className='line-clamp-1 font-medium'>{title}</span>
        <span className='text-muted-foreground line-clamp-1 text-sm'>
          See ways to fill it
        </span>
      </span>
      <ChevronRight
        className='text-muted-foreground size-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

export default EmptyDayRow;
