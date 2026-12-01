import { Check, Plus } from 'lucide-react';

import BackLink from '@/components/BackLink';
import FormSheet from '@/components/FormSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import ItemRow from '@apps/runway/components/ItemRow';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { PURCHASE_COST_WORDS } from '@apps/runway/constants';

interface CostPartChoiceSheetProps {
  /** The sentence that compares the charge with the cost; its amounts are masked here. */
  text: string;
  /** What the cost comes to if this charge settles it, already masked. */
  totalText: string;
  hasEarlier: boolean;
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
  onChoose,
  onClose,
}: CostPartChoiceSheetProps) {
  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={onClose}
      title={PURCHASE_COST_WORDS.partTitle}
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
            name={PURCHASE_COST_WORDS.partAll}
            detail={PURCHASE_COST_WORDS.partAllSub(totalText, hasEarlier)}
            isPrivate={false}
            isAction
            onOpen={() => onChoose(false)}
            ariaLabel={`${PURCHASE_COST_WORDS.partAll}, ${PURCHASE_COST_WORDS.partAllSub(totalText, hasEarlier)}`}
          />
          <ItemRow
            leading={tile(<Plus className='h-5 w-5' />)}
            name={PURCHASE_COST_WORDS.partMore}
            detail={PURCHASE_COST_WORDS.partMoreSub}
            isPrivate={false}
            isAction
            onOpen={() => onChoose(true)}
            ariaLabel={`${PURCHASE_COST_WORDS.partMore}, ${PURCHASE_COST_WORDS.partMoreSub}`}
          />
        </ul>
      </div>
    </FormSheet>
  );
}

export default CostPartChoiceSheet;
