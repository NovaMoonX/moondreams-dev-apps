import type { MouseEvent } from 'react';
import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronRight } from 'lucide-react';
import SelectCheck from '@apps/waypoint/components/SelectCheck';
import type { useLongPress } from '@/hooks/useLongPress';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import type { MarkRef } from '@apps/waypoint/marks';

interface SlimTimelineRowProps {
  mark: MarkRef;
  label: string;
  name?: string;
  /** Already formatted, e.g. "3:00 PM". */
  time?: string;
  ariaLabel: string;
  className?: string;
  onOpen: () => void;
  /** Set while the timeline is picking several: the row shows a tick and a tap toggles it. */
  isSelected?: boolean;
  pressProps?: Omit<ReturnType<typeof useLongPress>, 'onClick'> & {
    onClick: (event: MouseEvent<HTMLElement>) => void;
  };
}

function SlimTimelineRow({
  mark,
  label,
  name,
  time,
  ariaLabel,
  className,
  onOpen,
  isSelected,
  pressProps,
}: SlimTimelineRowProps) {
  return (
    <Button
      type='button'
      variant='tertiary'
      aria-label={ariaLabel}
      title={name ? `${label} · ${name}` : label}
      onClick={onOpen}
      {...pressProps}
      className={join(
        'bg-muted/60 border-border/60 text-foreground! h-auto min-h-11 w-full justify-start gap-3 rounded-lg border px-3 py-2 text-left text-sm font-normal',
        isSelected && 'border-primary!',
        className,
      )}
    >
      {isSelected !== undefined && <SelectCheck isSelected={isSelected} />}
      <span className='w-5 shrink-0 text-center' aria-hidden='true'>
        <WaypointMark mark={mark} />
      </span>
      <span className='line-clamp-2 min-w-0 flex-1'>
        <span className='font-medium'>{label}</span>
        {name && <span className='text-muted-foreground'> · {name}</span>}
      </span>
      {time && (
        <span className='text-muted-foreground shrink-0 text-xs whitespace-nowrap'>
          {time}
        </span>
      )}
      <ChevronRight
        className='text-muted-foreground h-4 w-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

export default SlimTimelineRow;
