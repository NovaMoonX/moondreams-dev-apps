import type { ReactNode } from 'react';
import { Info } from 'lucide-react';

import { join } from '@moondreamsdev/dreamer-ui/utils';

import { useValuesHidden } from '@/hooks/useValuesHidden';

/** The tinted note under a row, in the warning tone only when the item is short and amounts are shown. */
function RowNote({
  children,
  isWarning,
}: {
  children: ReactNode;
  isWarning: boolean;
}) {
  const { isHidden } = useValuesHidden();

  return (
    <p
      className={join(
        'mx-3 mb-3 flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm max-[359px]:mx-2 max-[359px]:px-2',
        isWarning && !isHidden
          ? 'bg-(--runway-warning-soft) text-(--runway-warning-ink)'
          : 'bg-accent text-accent-foreground',
      )}
    >
      <Info className='size-4 shrink-0' aria-hidden='true' />
      <span className='min-w-0'>{children}</span>
    </p>
  );
}

export default RowNote;
