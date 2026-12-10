import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronRight } from 'lucide-react';

import { LEG_MODE_ICONS } from '@apps/waypoint/components/legModeIcons';
import {
  formatLegDistance,
  formatLegLabel,
  formatLegMinutes,
  isTightLeg,
  type DayLeg,
} from '@apps/waypoint/utils/legs';

interface LegRowProps {
  leg: DayLeg;
  /** `null` when the way there is unknown (Google has not answered, or the call failed). */
  minutes: number | null;
  onOpen: (leg: DayLeg) => void;
}

/** A slim row between two stops saying how the group gets from one to the next. */
function LegRow({ leg, minutes, onOpen }: LegRowProps) {
  const isTight = isTightLeg(minutes, leg.gapMinutes);
  const label = formatLegLabel(leg.mode, minutes) ?? formatLegDistance(leg.km);
  const gap = leg.gapMinutes ?? 0;
  const between = gap <= 0 ? 'no gap' : `only a ${formatLegMinutes(gap)} gap`;
  const text = isTight ? `${label} · ${between}` : label;
  return (
    <Button
      type='button'
      variant='tertiary'
      aria-label={`${text}, from ${leg.from.name} to ${leg.to.name}. Change how you get there`}
      onClick={() => onOpen(leg)}
      className={join(
        "relative h-6 min-h-0 w-full justify-start gap-1.5 px-3 py-0 text-xs font-normal before:absolute before:inset-x-0 before:-inset-y-2 before:content-['']",
        isTight
          ? 'dark:text-warning! text-amber-800!'
          : 'text-muted-foreground!',
      )}
    >
      <span className='shrink-0 [&_svg]:size-3' aria-hidden='true'>
        {LEG_MODE_ICONS[leg.mode]}
      </span>
      <span className='shrink-0'>{text}</span>
      {!isTight && (
        <span className='min-w-0 truncate'>from {leg.from.name}</span>
      )}
      <ChevronRight className='ml-auto size-3 shrink-0' aria-hidden='true' />
    </Button>
  );
}

export default LegRow;
