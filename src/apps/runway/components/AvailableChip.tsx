import AvailableAmountChip from '@/components/AvailableAmountChip';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import {
  centsToInputValue,
  formatCents,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import { AVAILABLE_WORDS } from '@apps/runway/constants';
import type { Cents } from '@apps/runway/types';

interface AvailableChipProps {
  cents: Cents | null;
  onUse: (value: string) => void;
  current?: string;
  words?: (amount: string) => string;
}

// Not drawn while amounts are made up: a tap would fill the real figure.
function AvailableChip({
  cents,
  onUse,
  current,
  words = AVAILABLE_WORDS.available,
}: AvailableChipProps) {
  const { isHidden, isScrambled, toggle } = useValuesHidden();
  if (cents === null || isScrambled) return null;
  // The chip's figure is a button label, so its wrapper is what tells the sheet's eye a figure is here.
  if (isHidden) {
    return (
      <span className='contents' data-sensitive=''>
        <AvailableAmountChip onClick={toggle}>
          {AVAILABLE_WORDS.hidden}
        </AvailableAmountChip>
      </span>
    );
  }
  const figure = Math.max(0, cents);
  if (current !== undefined && parseMoneyToCents(current) === figure)
    return null;
  const amount = formatCents(figure);
  return (
    <span className='contents' data-sensitive=''>
      <AvailableAmountChip
        ariaLabel={AVAILABLE_WORDS.allOf(amount)}
        onClick={() => onUse(centsToInputValue(figure))}
      >
        {words(amount)}
      </AvailableAmountChip>
    </span>
  );
}

export default AvailableChip;
