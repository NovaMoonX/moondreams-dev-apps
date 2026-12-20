import type { ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

interface AvailableAmountChipProps {
  children: ReactNode;
  onClick: () => void;
  ariaLabel?: string;
}

/** A soft accent pill under an amount figure that states the most it can be, and fills the field when tapped. */
function AvailableAmountChip({
  children,
  onClick,
  ariaLabel,
}: AvailableAmountChipProps) {
  return (
    <Button
      type='button'
      variant='tertiary'
      size='sm'
      rounded='full'
      aria-label={ariaLabel}
      className='bg-accent! text-accent-foreground! h-10 px-3 font-medium tabular-nums'
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

export default AvailableAmountChip;
