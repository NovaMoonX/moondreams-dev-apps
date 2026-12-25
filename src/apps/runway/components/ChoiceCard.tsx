import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check } from 'lucide-react';

interface ChoiceCardProps {
  label: string;
  meaning: string;
  isChosen: boolean;
  onPick: () => void;
  isDisabled?: boolean;
  isMarked?: boolean;
}

/** One answer of a pick-one question whose choices each need a line of meaning; its parent is the `radiogroup`. */
function ChoiceCard({
  label,
  meaning,
  isChosen,
  onPick,
  isDisabled = false,
  isMarked = false,
}: ChoiceCardProps) {
  return (
    <Button
      type='button'
      variant='tertiary'
      role='radio'
      aria-checked={isChosen}
      disabled={isDisabled}
      className={join(
        'text-foreground! border-border h-auto w-full items-center justify-start gap-3 rounded-2xl border px-3! py-2! text-left font-normal whitespace-normal',
        isChosen &&
          'bg-accent! shadow-[inset_0_0_0_1.5px_var(--color-primary)]',
      )}
      onClick={onPick}
    >
      {isMarked && (
        <span
          aria-hidden='true'
          className={join(
            'grid size-5 shrink-0 place-items-center rounded-full border',
            isChosen
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border',
          )}
        >
          {isChosen && <Check className='size-3.5' />}
        </span>
      )}
      <span className='min-w-0'>
        <span className='block text-[15px] leading-[1.125rem] font-medium'>
          {label}
        </span>
        <span className='text-muted-foreground block text-[13px] leading-[1.125rem] text-pretty'>
          {meaning}
        </span>
      </span>
    </Button>
  );
}

export default ChoiceCard;
