import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatCentsShort } from '@/utils/moneyUtils';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { PAYDAY_WORDS } from '@apps/runway/constants';
import { getWeekSpend } from '@apps/runway/utils/homeCards';

function WeeklyShare(props: Parameters<typeof getWeekSpend>[0]) {
  const { isHidden } = useValuesHidden();
  const cents = getWeekSpend(props);
  if (cents === null || isHidden) return null;
  return (
    <p className='font-medium'>
      <MaskedText>{PAYDAY_WORDS.weekly(formatCentsShort(cents))}</MaskedText>
    </p>
  );
}

export default WeeklyShare;
