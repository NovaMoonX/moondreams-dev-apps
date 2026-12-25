import HelpTip from '@/components/HelpTip';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { CONFIRM_FLOW_WORDS } from '@apps/runway/constants';
import type { Cents, DateOnly } from '@apps/runway/types';

interface PlanShareNoteProps {
  planCents?: Cents;
  isOneTime?: boolean;
  /** No deposit is matched, so the share leaves what the accounts already hold. */
  isUnmatched: boolean;
  payOn?: DateOnly | null;
  className?: string;
}

function PlanShareNote({
  planCents = 0,
  isOneTime = false,
  isUnmatched,
  payOn = null,
  className,
}: PlanShareNoteProps) {
  const { isHidden } = useValuesHidden();
  if (!isUnmatched) {
    return planCents > 0 ? (
      <p className={join('text-muted-foreground text-sm', className)}>
        <MaskedText>
          {CONFIRM_FLOW_WORDS.payToPlan(formatCents(planCents), isOneTime)}
        </MaskedText>
      </p>
    ) : null;
  }
  return (
    <div className={className}>
      <HelpTip
        title={CONFIRM_FLOW_WORDS.awayTitle}
        infoLabel={CONFIRM_FLOW_WORDS.awayLine(
          isHidden || planCents === 0 ? null : formatCents(planCents),
        )}
        className='text-sm!'
      >
        <p>
          {payOn === null
            ? CONFIRM_FLOW_WORDS.notInBank
            : CONFIRM_FLOW_WORDS.notInBankFor(formatDateOrdinalUTC(payOn))}
        </p>
      </HelpTip>
    </div>
  );
}

export default PlanShareNote;
