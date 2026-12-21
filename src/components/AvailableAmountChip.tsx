import type { ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

interface AvailableAmountChipProps {
  children: ReactNode;
  onClick: () => void;
  ariaLabel?: string;
}

/** A pill under an amount that states what is available and fills it on a tap. */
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
