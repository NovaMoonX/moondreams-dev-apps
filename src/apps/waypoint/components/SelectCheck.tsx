import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check } from 'lucide-react';

/** The 24px tick at a row's leading edge while the timeline is picking several. */
function SelectCheck({
  isSelected,
  className,
}: {
  isSelected: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden='true'
      className={join(
        'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2',
        isSelected
          ? 'bg-primary border-primary text-white'
          : 'border-muted-foreground/50 bg-background/80',
        className,
      )}
    >
      {isSelected && <Check className='h-3.5 w-3.5' strokeWidth={3} />}
    </span>
  );
}

export default SelectCheck;
