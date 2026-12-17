import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import SectionDivider from '@/components/SectionDivider';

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
  const bodyId = useId();

  return (
    <div className='space-y-2'>
      <SectionDivider
        label={
          <Button
            type='button'
            variant='tertiary'
            size='sm'
            aria-expanded={isOpen}
            aria-controls={bodyId}
            className='text-muted-foreground! h-auto min-h-10 gap-1 px-2 text-sm font-medium'
            onClick={() => setIsOpen(!isOpen)}
          >
            {label}
            <span className='font-normal tabular-nums'>· {count}</span>
            <ChevronDown
              className={join('h-4 w-4', isOpen && 'rotate-180')}
              aria-hidden='true'
            />
          </Button>
        }
      />
      <div id={bodyId} hidden={!isOpen} className='space-y-2'>
        {isOpen && children}
      </div>
    </div>
  );
}

export default FoldedSection;
