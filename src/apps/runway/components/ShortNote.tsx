import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import RowNote from '@apps/runway/components/RowNote';
import { NEEDS_LOOK_WORDS, SHORT_WORDS } from '@apps/runway/constants';
import type { ShortRow } from '@apps/runway/utils/shortItems';

function ShortNote({ short }: { short: ShortRow }) {
  const { isHidden } = useValuesHidden();
  return (
    <RowNote isWarning={!isHidden}>
      {isHidden
        ? NEEDS_LOOK_WORDS.title
        : SHORT_WORDS.rowShort(
            formatCentsShort(short.shortCents),
            formatDateOrdinalUTC(short.on),
          )}
    </RowNote>
  );
}

export default ShortNote;
