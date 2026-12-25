import BeforeAfterRow from '@/components/BeforeAfterRow';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { getLineTitle } from '@apps/runway/engine/differences';
import ItemBadge from '@apps/runway/components/ItemBadge';
import { useRecordedEmoji } from '@apps/runway/hooks/useItemEmoji';
import ItemRow from '@apps/runway/components/ItemRow';
import {
  CONFIRM_WORDS,
  DRAFT_WORDS,
  HORIZON_WORDS,
  PRIORITY_LABELS,
  RECORD_WORDS,
} from '@apps/runway/constants';
import type { RecordLine } from '@apps/runway/types';

interface RecordLineRowProps {
  line: RecordLine;
  /** What the line was planned at, shown when it differs from what was confirmed. */
  plannedCents?: number;
  /** The person's note on the change. */
  note?: string | null;
  /** A heading above already says the line got less, so a hidden row doesn't repeat it. */
  isShortSaidAbove?: boolean;
}

/** One line of a confirmed day, as it was kept with the name it had then. */
function RecordLineRow({
  line,
  plannedCents,
  note,
  isShortSaidAbove = false,
}: RecordLineRowProps) {
  // A bill's gap is a shortfall at any priority; a Want or Should only got less.
  const isBill = useAppSelector((state) =>
    state.runway.items.some(
      (item) => item.id === line.itemId && item.kind === 'bill',
    ),
  );
  const mask = useMaskedText();
  const emoji = useRecordedEmoji(line.emoji, line.itemId);
  const { isHidden } = useValuesHidden();
  const name = getLineTitle(line) || DRAFT_WORDS.billFallback;
  const costItem = line.costName === null ? '' : line.name;
  const isChanged = plannedCents !== undefined && plannedCents !== line.cents;
  const isShortfall = isBill || line.tier === 'must';
  // Beside its planned amount, a line got less than that plan, not than its usual share.
  const lessCents =
    isChanged && !isShortfall ? plannedCents - line.cents : line.shortBy;
  const shortText =
    lessCents <= 0 || (isHidden && isShortSaidAbove)
      ? null
      : isHidden
        ? RECORD_WORDS.shortHidden
        : (isShortfall ? RECORD_WORDS.short : RECORD_WORDS.less)(
            formatCentsShort(lessCents),
          );

  if (isChanged) {
    return (
      <BeforeAfterRow
        title={name}
        leading={<ItemBadge name={name} emoji={emoji} itemId={line.itemId} />}
        before={mask(formatCents(plannedCents))}
        after={mask(formatCents(line.cents))}
        beforeLabel={CONFIRM_WORDS.planned}
        afterLabel={CONFIRM_WORDS.confirmed}
        detail={
          shortText || note ? (
            <p className='text-sm break-words'>
              {[shortText, note].filter(Boolean).join('. ')}
            </p>
          ) : undefined
        }
      />
    );
  }

  return (
    <ItemRow
      logoItemId={line.itemId}
      name={name}
      emoji={emoji}
      detail={
        shortText ??
        (costItem
          ? HORIZON_WORDS.costLineDetail(
              costItem,
              line.repaysFree
                ? HORIZON_WORDS.lineBack
                : PRIORITY_LABELS[line.tier],
            )
          : line.repaysFree
            ? HORIZON_WORDS.lineBack
            : PRIORITY_LABELS[line.tier])
      }
      isDetailStrong={shortText !== null && !isHidden}
      figure={formatCents(line.cents)}
      ariaLabel={`${name}: ${formatCents(line.cents)}${shortText ? `, ${shortText.toLowerCase()}` : ''}`}
    />
  );
}

export default RecordLineRow;
