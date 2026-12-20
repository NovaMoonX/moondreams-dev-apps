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

/** What can be put in the amount, as a tap that fills it; while amounts are hidden it is a door that shows them, and it is absent while they are made up (a tap would fill the real figure) or once the field already holds it. */
function AvailableChip({
  cents,
  onUse,
  current,
  words = AVAILABLE_WORDS.available,
}: AvailableChipProps) {
  const { isHidden, isScrambled, toggle } = useValuesHidden();
  if (cents === null || isScrambled) return null;
  if (isHidden) {
    return (
      <AvailableAmountChip onClick={toggle}>
        {AVAILABLE_WORDS.hidden}
      </AvailableAmountChip>
    );
  }
  const figure = Math.max(0, cents);
  if (current !== undefined && parseMoneyToCents(current) === figure)
    return null;
  const amount = formatCents(figure);
  return (
    <AvailableAmountChip
      ariaLabel={AVAILABLE_WORDS.allOf(amount)}
      onClick={() => onUse(centsToInputValue(figure))}
    >
      {words(amount)}
    </AvailableAmountChip>
  );
}

export default AvailableChip;
