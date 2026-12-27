import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight, PiggyBank } from 'lucide-react';

import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatCentsShort } from '@/utils/moneyUtils';
import { FORM_FLOW_WORDS, ITEM_SHEET_R2_WORDS } from '@apps/runway/constants';
import { isEnvelopeFull } from '@apps/runway/engine/convertItem';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import type { Cents } from '@apps/runway/types';

interface FillLimitRowProps {
  limitCents: Cents;
  heldCents: Cents;
  /** Where filling starts again, while the envelope rests until then. */
  waitingBelowCents: Cents | null;
  /** Opens the limit question; null draws the fact alone. */
  onOpen: (() => void) | null;
}

/** An envelope's limit on its sheet, with how close it is; full and waiting read like any other while amounts are hidden. */
function FillLimitRow({
  limitCents,
  heldCents,
  waitingBelowCents,
  onOpen,
}: FillLimitRowProps) {
  const mask = useMaskedText();
  const { isHidden } = useValuesHidden();
  const title = mask(`${FORM_FLOW_WORDS.max} ${formatCentsShort(limitCents)}`);
  const getStatus = () => {
    const held = ITEM_SHEET_R2_WORDS.limitHolds(
      formatCentsShort(Math.max(0, heldCents)),
    );
    if (isHidden) return held;
    if (waitingBelowCents !== null)
      return ITEM_SHEET_R2_WORDS.waitingBelow(
        formatCentsShort(waitingBelowCents),
      );
    return isEnvelopeFull(limitCents, heldCents)
      ? ITEM_SHEET_R2_WORDS.limitFull
      : held;
  };
  const status = mask(getStatus());
  const percent = Math.min(100, Math.max(0, (heldCents / limitCents) * 100));
  const content = (
    <>
      <PiggyBank
        className='text-muted-foreground h-4 w-4 shrink-0'
        aria-hidden='true'
      />
      <span className='min-w-0 flex-1'>
        <span className='block text-[15px] leading-5 font-medium break-words'>
          {title}
        </span>
        <span className='text-muted-foreground block text-[13px]'>
          {status}
        </span>
        {!isHidden && (
          <span
            className='bg-muted mt-2 flex h-1.5 w-full overflow-hidden rounded-full'
            aria-hidden='true'
          >
            <span
              className='runway-fill-in h-full'
              style={{ width: `${percent}%` }}
            />
          </span>
        )}
      </span>
    </>
  );

  return (
    <div className='border-border overflow-hidden rounded-2xl border'>
      {onOpen === null ? (
        <div className='flex min-h-11 items-center gap-3 px-3 py-2'>
          {content}
        </div>
      ) : (
        <Button
          type='button'
          variant='tertiary'
          className='text-foreground! h-auto min-h-11 w-full items-center justify-start gap-3 rounded-none px-3! py-2 text-left font-normal whitespace-normal'
          aria-label={`${title}. ${status}`}
          onClick={onOpen}
        >
          {content}
          <ChevronRight
            className='text-muted-foreground h-4 w-4 shrink-0'
            aria-hidden='true'
          />
        </Button>
      )}
    </div>
  );
}

export default FillLimitRow;
