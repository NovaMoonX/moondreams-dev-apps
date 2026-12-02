import { Plus, X } from 'lucide-react';

import BackLink from '@/components/BackLink';
import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { useAppSelector } from '@/store';
import { formatCents } from '@/utils/moneyUtils';
import ItemRow from '@apps/runway/components/ItemRow';
import {
  AUTO_PAY_WORDS,
  NEEDS_HOME_WORDS,
  PURCHASE_COST_WORDS,
  RANGE_END_WORDS,
} from '@apps/runway/constants';
import { rankCostPayments } from '@apps/runway/engine/autoPay';
import { getRangeEnd } from '@apps/runway/engine/stance';
import { useUnpaidCostPayments } from '@apps/runway/hooks/useChargeToCost';
import type {
  ChargeFailure,
  CostTarget,
} from '@apps/runway/hooks/useChargeToCost';
import { selectStance } from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenPurchase } from '@apps/runway/types';

/** A cost's row line: its day (or what it has so far), then what the charge leaves on it. */
const getEffect = (
  payment: {
    isSettled: boolean;
    soFarCents: number;
    totalCents: number;
    dueOn: number;
  },
  chargeCents: number,
) => {
  if (payment.isSettled)
    return PURCHASE_COST_WORDS.addToIt(
      formatCents(payment.soFarCents),
      formatCents(payment.soFarCents + chargeCents),
    );
  const lead =
    payment.soFarCents > 0
      ? PURCHASE_COST_WORDS.soFarLead(formatCents(payment.soFarCents))
      : formatDateOrdinalUTC(payment.dueOn);
  const left = payment.totalCents - chargeCents;
  if (left > 0)
    return PURCHASE_COST_WORDS.chargeLeaves(lead, formatCents(left));
  if (left === 0) return PURCHASE_COST_WORDS.chargePaysOff(lead);
  return PURCHASE_COST_WORDS.chargeOver(lead, formatCents(-left));
};

interface ChargeCostPickSheetProps {
  purchase: OpenPurchase;
  itemId: string;
  itemName: string;
  isBusy: boolean;
  failure?: ChargeFailure | null;
  /** Back to the list of envelopes it came from. */
  onBack: () => void;
  onPick: (target: CostTarget) => void;
  /** Sends the charge to the item with no cost marked paid. */
  onNone: () => void;
  /** What a cost made from the charge is called; null when the item can't take another cost. */
  newCostName: string | null;
  newCostNote: string | null;
  onNewCost: () => void;
  onClose: () => void;
}

/** After a charge is sent to a Horizon item with unpaid costs: which of them it paid, the likeliest first. */
function ChargeCostPickSheet({
  purchase,
  itemId,
  itemName,
  isBusy,
  failure = null,
  onBack,
  onPick,
  onNone,
  newCostName,
  newCostNote,
  onNewCost,
  onClose,
}: ChargeCostPickSheetProps) {
  const offered = useUnpaidCostPayments(itemId);
  const end = getRangeEnd(useAppSelector(selectStance), 'expense');
  const payments = [
    ...rankCostPayments(
      purchase,
      offered.filter(({ isSettled }) => !isSettled),
    ),
    ...offered.filter(({ isSettled }) => isSettled),
  ];

  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={onClose}
      title={PURCHASE_COST_WORDS.whichCostTitle}
      actions={<ValuesEyeButton />}
    >
      <div className='space-y-3 pb-4'>
        <BackLink label={NEEDS_HOME_WORDS.bulkPickTitle} onBack={onBack} />
        <p className='text-muted-foreground text-sm'>
          {PURCHASE_COST_WORDS.whichCostSub(itemName)}
        </p>
        <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
          {payments.map((payment) => (
            <ItemRow
              key={`${payment.costId}|${payment.dueOn}`}
              name={payment.costName}
              detail={getEffect(payment, purchase.amountCents)}
              figure={
                payment.isSettled
                  ? undefined
                  : payment.isUpTo
                    ? PURCHASE_COST_WORDS.upToFigure(
                        formatCents(payment.totalCents),
                      )
                    : formatCents(payment.totalCents)
              }
              figureWord={
                payment.isSettled
                  ? null
                  : payment.totalCents === purchase.amountCents
                    ? AUTO_PAY_WORDS.pickSameAmount
                    : payment.soFarCents > 0
                      ? PURCHASE_COST_WORDS.leftWord
                      : payment.isRange && !payment.isUpTo
                        ? PURCHASE_COST_WORDS.atRangeEnd(RANGE_END_WORDS[end])
                        : null
              }
              isAction
              onOpen={() =>
                isBusy
                  ? undefined
                  : onPick({
                      itemId,
                      costId: payment.costId,
                      dueOn: payment.dueOn,
                    })
              }
              ariaLabel={`${payment.costName}, ${formatDateOrdinalUTC(payment.dueOn)}`}
            />
          ))}
          {newCostName !== null && (
            <ItemRow
              leading={
                <span
                  className='border-border bg-accent text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl border'
                  aria-hidden='true'
                >
                  <Plus className='h-5 w-5' />
                </span>
              }
              name={PURCHASE_COST_WORDS.newCost}
              detail={PURCHASE_COST_WORDS.newCostSub(newCostName)}
              isPrivate={false}
              isAction
              onOpen={() => (isBusy ? undefined : onNewCost())}
              ariaLabel={`${PURCHASE_COST_WORDS.newCost}, ${PURCHASE_COST_WORDS.newCostSub(newCostName)}`}
            />
          )}
          <ItemRow
            leading={
              <span
                className='border-border bg-accent text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl border'
                aria-hidden='true'
              >
                <X className='h-5 w-5' />
              </span>
            }
            name={PURCHASE_COST_WORDS.none}
            detail={PURCHASE_COST_WORDS.noneSub(itemName)}
            isPrivate={false}
            isAction
            onOpen={() => (isBusy ? undefined : onNone())}
            ariaLabel={`${PURCHASE_COST_WORDS.none}, ${PURCHASE_COST_WORDS.noneSub(itemName)}`}
          />
        </ul>
        {newCostName === null && newCostNote !== null && (
          <p className='text-muted-foreground text-sm'>{newCostNote}</p>
        )}
        {failure && (
          <DebugDetails
            message={failure.message}
            trace={
              failure.stack === null
                ? null
                : { label: 'Stack trace', text: failure.stack }
            }
          />
        )}
      </div>
    </FormSheet>
  );
}

export default ChargeCostPickSheet;
