import { TriangleAlert } from 'lucide-react';

import { join } from '@moondreamsdev/dreamer-ui/utils';

import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import { NEEDS_LOOK_WORDS, SHORT_WORDS } from '@apps/runway/constants';
import type { ShortRow } from '@apps/runway/utils/shortItems';

function ShortNote({ short }: { short: ShortRow }) {
  const { isHidden } = useValuesHidden();
  return (
    <p
      className={join(
        'flex items-start gap-1.5 pr-3 pb-2 pl-16 text-sm',
        isHidden ? 'text-muted-foreground' : 'text-(--runway-warning-ink)',
      )}
    >
      <TriangleAlert
        className='mt-0.5 h-3.5 w-3.5 shrink-0'
        aria-hidden='true'
      />
      {isHidden
        ? NEEDS_LOOK_WORDS.short
        : SHORT_WORDS.rowShort(
            formatCentsShort(short.shortCents),
            formatDateOrdinalUTC(short.on),
          )}
    </p>
  );
}

export default ShortNote;
