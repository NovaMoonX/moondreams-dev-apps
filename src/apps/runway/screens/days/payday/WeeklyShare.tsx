import FoldedSection from '@/components/FoldedSection';
import SensitiveValue from '@/components/SensitiveValue';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { PAYDAY_WORDS } from '@apps/runway/constants';
import { toWeekShares } from '@apps/runway/utils/setupPlan';

function WeeklyShare({ cents }: { cents: number }) {
  const { isHidden } = useValuesHidden();
  if (cents <= 0) return null;
  const weeks = toWeekShares(cents);
  return (
    <div className='space-y-1'>
      <p className='font-medium'>
        {isHidden ? (
          PAYDAY_WORDS.weeklyHidden
        ) : (
          <MaskedText>
            {PAYDAY_WORDS.weekly(formatCentsShort(weeks[0]))}
          </MaskedText>
        )}
      </p>
      <FoldedSection label={PAYDAY_WORDS.byWeek} count={weeks.length}>
        <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
          {weeks.map((share, index) => (
            <li
              key={index}
              className='flex min-h-11 items-center justify-between gap-3 px-3'
            >
              <span>{PAYDAY_WORDS.week(index + 1)}</span>
              <span className='tabular-nums'>
                <SensitiveValue>{formatCents(share)}</SensitiveValue>
              </span>
            </li>
          ))}
        </ul>
      </FoldedSection>
    </div>
  );
}

export default WeeklyShare;
