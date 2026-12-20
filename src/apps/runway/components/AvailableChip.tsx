import AvailableAmountChip from '@/components/AvailableAmountChip';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { centsToInputValue, formatCents } from '@/utils/moneyUtils';
import { AVAILABLE_WORDS } from '@apps/runway/constants';
import type { Cents } from '@apps/runway/types';

interface AvailableChipProps {
  cents: Cents | null;
  onUse: (value: string) => void;
  words?: (amount: string) => string;
}

/** What can be put in the amount, as a tap that fills it; while amounts are hidden it is a door that shows them. */
function AvailableChip({
  cents,
  onUse,
  words = AVAILABLE_WORDS.available,
}: AvailableChipProps) {
  const { isHidden, toggle } = useValuesHidden();
  if (cents === null) return null;
  if (isHidden) {
    return (
      <AvailableAmountChip onClick={toggle}>
        {AVAILABLE_WORDS.hidden}
      </AvailableAmountChip>
    );
  }
  const amount = formatCents(Math.max(0, cents));
  return (
    <AvailableAmountChip
      ariaLabel={AVAILABLE_WORDS.allOf(amount)}
      onClick={() => onUse(centsToInputValue(Math.max(0, cents)))}
    >
      {words(amount)}
    </AvailableAmountChip>
  );
}

export default AvailableChip;
