import { memo } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronRight } from 'lucide-react';

import { useLongPress } from '@/hooks/useLongPress';
import { useAppSelector } from '@/store';
import EatByBadge from '@apps/pinch/components/containers/EatByBadge';
import { selectUnitSettings } from '@apps/pinch/store/selectors';
import {
  getStockFlag,
  getStockSummaryParts,
  type StockView,
} from '@apps/pinch/utils/packages';

interface PantryRowProps {
  view: StockView;
  name: string;
  /** The person's window for "due soon". */
  soonDays: number;
  onOpen: (ingredientId: string) => void;
  /** Press and hold (right-click on a computer): starts picking several. */
  onLongPress?: (ingredientId: string) => void;
}

/** One ingredient and what is on hand of it: how many packages, how much in all and the one date that matters, so five cartons read as one line that opens them. */
function PantryRow({
  view,
  name,
  soonDays,
  onOpen,
  onLongPress,
}: PantryRowProps) {
  const longPress = useLongPress(() => onLongPress?.(view.ingredientId));
  const units = useAppSelector(selectUnitSettings);
  const parts = getStockSummaryParts(view, units);
  const flag = getStockFlag(view, undefined, soonDays);

  return (
    <Button
      type='button'
      variant='tertiary'
      {...(onLongPress ? longPress : {})}
      onClick={(event) => {
        if (onLongPress) longPress.onClick(event);
        if (!event.defaultPrevented) onOpen(view.ingredientId);
      }}
      className={join(
        'h-auto min-h-14 w-full items-start justify-start gap-3 px-0! py-2 text-left',
        onLongPress && 'select-none [-webkit-touch-callout:none]',
      )}
    >
      <span className='min-w-0 flex-1'>
        <span className='text-foreground block font-medium wrap-break-word'>
          {name}
        </span>
        <span className='text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-normal'>
          {parts.map((part) => (
            <span key={part} className='whitespace-nowrap'>
              {part}
            </span>
          ))}
          {flag !== null &&
            (flag.state === 'LATER' ? (
              <span className='whitespace-nowrap'>{flag.label}</span>
            ) : (
              <EatByBadge state={flag.state} label={flag.label} />
            ))}
        </span>
      </span>
      <ChevronRight
        className='text-muted-foreground mt-2.5 h-5 w-5 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

export default memo(PantryRow);
