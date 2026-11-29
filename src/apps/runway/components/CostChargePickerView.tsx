import CantFindItButton from '@/components/CantFindItButton';
import FormSheet from '@/components/FormSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { ChargeList } from '@apps/runway/components/ChargePickerView';
import { AUTO_PAY_WORDS, PURCHASE_COST_WORDS } from '@apps/runway/constants';
import {
  useCostChargeCandidates,
  useSendChargeToCost,
  type CostTarget,
} from '@apps/runway/hooks/useChargeToCost';
import type { OpenPurchase } from '@apps/runway/types';

interface CostChargePickerViewProps {
  target: CostTarget;
  costName: string;
  /** Called once a charge is tied to the cost. */
  onDone: () => void;
  /** Opens the form to add the purchase by hand, which waits for its charge. */
  onAddNew: () => void;
}

/** At Link, the charges near a cost payment's due day, to pick the one that paid it. */
function CostChargePickerView({
  target,
  costName,
  onDone,
  onAddNew,
}: CostChargePickerViewProps) {
  const { candidates, totalCents } = useCostChargeCandidates(target);
  const send = useSendChargeToCost();
  const due = formatDateOrdinalUTC(target.dueOn);

  return (
    <ChargeList
      title={PURCHASE_COST_WORDS.chargeTitle(costName)}
      candidates={candidates}
      emptyText={PURCHASE_COST_WORDS.chargeEmpty(due)}
      searchPlaceholder={PURCHASE_COST_WORDS.chargeSearch}
      getMatchWord={(purchase: OpenPurchase) =>
        purchase.amountCents === totalCents
          ? AUTO_PAY_WORDS.pickSameAmount
          : null
      }
      onPick={(purchase) => send(purchase, target)}
      onDone={onDone}
      lead={
        <p className='text-muted-foreground -mt-2 text-sm'>
          {PURCHASE_COST_WORDS.chargeSub(due)}
        </p>
      }
      foot={
        <CantFindItButton onClick={onAddNew}>
          {PURCHASE_COST_WORDS.notInYet}
        </CantFindItButton>
      }
    />
  );
}

interface CostChargePickerSheetProps extends CostChargePickerViewProps {
  onClose: () => void;
}

export function CostChargePickerSheet({
  onClose,
  ...rest
}: CostChargePickerSheetProps) {
  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={onClose}
      title={rest.costName}
      actions={<ValuesEyeButton />}
    >
      <CostChargePickerView {...rest} />
    </FormSheet>
  );
}

export default CostChargePickerView;
