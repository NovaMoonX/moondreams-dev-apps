import FormSheet from '@/components/FormSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import ItemRow from '@apps/runway/components/ItemRow';
import { AUTO_PAY_WORDS, PURCHASE_COST_WORDS } from '@apps/runway/constants';
import { rankCostPayments } from '@apps/runway/engine/autoPay';
import { useUnpaidCostPayments } from '@apps/runway/hooks/useChargeToCost';
import type { CostTarget } from '@apps/runway/hooks/useChargeToCost';
import type { OpenPurchase } from '@apps/runway/types';

interface ChargeCostPickSheetProps {
  purchase: OpenPurchase;
  itemId: string;
  itemName: string;
  isBusy: boolean;
  onPick: (target: CostTarget) => void;
  /** Sends the charge to the item with no cost marked paid. */
  onNone: () => void;
  onClose: () => void;
}

/** After a charge is sent to a Horizon item with unpaid costs: which of them it paid, the likeliest first. */
function ChargeCostPickSheet({
  purchase,
  itemId,
  itemName,
  isBusy,
  onPick,
  onNone,
  onClose,
}: ChargeCostPickSheetProps) {
  const payments = rankCostPayments(purchase, useUnpaidCostPayments(itemId));

  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={onClose}
      title={PURCHASE_COST_WORDS.whichCostTitle}
      actions={<ValuesEyeButton />}
    >
      <div className='space-y-3 pb-4'>
        <p className='text-muted-foreground text-sm'>
          {PURCHASE_COST_WORDS.whichCostSub(itemName)}
        </p>
        <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
          {payments.map((payment) => (
            <ItemRow
              key={`${payment.costId}|${payment.dueOn}`}
              name={payment.costName}
              detail={formatDateOrdinalUTC(payment.dueOn)}
              figure={formatCents(payment.totalCents)}
              figureWord={
                payment.totalCents === purchase.amountCents
                  ? AUTO_PAY_WORDS.pickSameAmount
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
          <ItemRow
            name={PURCHASE_COST_WORDS.none}
            detail={PURCHASE_COST_WORDS.noneSub(itemName)}
            isPrivate={false}
            isAction
            onOpen={() => (isBusy ? undefined : onNone())}
            ariaLabel={`${PURCHASE_COST_WORDS.none}, ${PURCHASE_COST_WORDS.noneSub(itemName)}`}
          />
        </ul>
      </div>
    </FormSheet>
  );
}

export default ChargeCostPickSheet;
