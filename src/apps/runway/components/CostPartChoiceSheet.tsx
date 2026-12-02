import { Check, Plus, Undo2 } from 'lucide-react';

import BackLink from '@/components/BackLink';
import FormSheet from '@/components/FormSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import ItemRow from '@apps/runway/components/ItemRow';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { PURCHASE_COST_WORDS } from '@apps/runway/constants';

interface CostPartChoiceSheetProps {
  /** The sentence that compares the charge with the cost; its amounts are masked here. */
  text: string;
  /** What the cost comes to if this charge settles it; masked here. */
  totalText: string;
  hasEarlier: boolean;
  /** The charge is more than the cost has left, so "more charges to come" is not offered; the other way out is back to the list. */
  isOver?: boolean;
  onChoose: (isPart: boolean) => void;
  onClose: () => void;
}

const tile = (icon: React.ReactNode) => (
  <span
    className='border-border bg-accent text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl border'
    aria-hidden='true'
  >
    {icon}
  </span>
);

/** Asks whether a charge against a one-time cost settles it or is one of several charges that pay it. */
function CostPartChoiceSheet({
  text,
  totalText,
  hasEarlier,
  isOver = false,
  onChoose,
  onClose,
}: CostPartChoiceSheetProps) {
  const allName = isOver
    ? PURCHASE_COST_WORDS.partOverAll(totalText)
    : PURCHASE_COST_WORDS.partAll;
  const allSub = PURCHASE_COST_WORDS.partAllSub(totalText, hasEarlier);
  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={onClose}
      title={
        isOver
          ? PURCHASE_COST_WORDS.partOverTitle
          : PURCHASE_COST_WORDS.partTitle
      }
      actions={<ValuesEyeButton />}
    >
      <div className='space-y-3 pb-4'>
        <BackLink label={PURCHASE_COST_WORDS.whichCostTitle} onBack={onClose} />
        <p className='text-muted-foreground text-sm'>
          <MaskedText>{text}</MaskedText>
        </p>
        <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
          <ItemRow
            leading={tile(<Check className='h-5 w-5' />)}
            name={allName}
            nameNode={isOver ? <MaskedText>{allName}</MaskedText> : undefined}
            detail={allSub}
            isAction
            onOpen={() => onChoose(false)}
            ariaLabel={`${allName}, ${allSub}`}
          />
          {isOver ? (
            <ItemRow
              leading={tile(<Undo2 className='h-5 w-5' />)}
              name={PURCHASE_COST_WORDS.partOverOther}
              detail={PURCHASE_COST_WORDS.partOverOtherSub}
              isPrivate={false}
              isAction
              onOpen={onClose}
              ariaLabel={`${PURCHASE_COST_WORDS.partOverOther}, ${PURCHASE_COST_WORDS.partOverOtherSub}`}
            />
          ) : (
            <ItemRow
              leading={tile(<Plus className='h-5 w-5' />)}
              name={PURCHASE_COST_WORDS.partMore}
              detail={PURCHASE_COST_WORDS.partMoreSub}
              isPrivate={false}
              isAction
              onOpen={() => onChoose(true)}
              ariaLabel={`${PURCHASE_COST_WORDS.partMore}, ${PURCHASE_COST_WORDS.partMoreSub}`}
            />
          )}
        </ul>
      </div>
    </FormSheet>
  );
}

export default CostPartChoiceSheet;
