import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

interface FoldedSectionProps {
  label: string;
  count: number;
  isInitiallyOpen?: boolean;
  children: ReactNode;
}

/** A named group the screen starts folded to one divider line with its count, for what the person may look at but needn't act on. */
function FoldedSection({
  label,
  count,
  isInitiallyOpen = false,
  children,
}: FoldedSectionProps) {
  const [isOpen, setIsOpen] = useState(isInitiallyOpen);

  return (
    <section aria-label={label} className='space-y-2'>
      <div className='flex items-center gap-2'>
        <div className='border-border flex-1 border-t' />
        <Button
          type='button'
          variant='tertiary'
          size='sm'
          aria-expanded={isOpen}
          className='text-muted-foreground! relative h-auto min-h-10 gap-1 px-2 text-sm font-medium'
          onClick={() => setIsOpen(!isOpen)}
        >
          {label}
          <span className='font-normal tabular-nums'>· {count}</span>
          <ChevronDown
            className={join('h-4 w-4', isOpen && 'rotate-180')}
            aria-hidden='true'
          />
        </Button>
        <div className='border-border flex-1 border-t' />
      </div>
      {isOpen && children}
    </section>
  );
}

export default FoldedSection;
