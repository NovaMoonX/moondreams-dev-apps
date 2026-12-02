import BackLink from '@/components/BackLink';
import CantFindItButton from '@/components/CantFindItButton';
import FormSheet from '@/components/FormSheet';
import DebugDetails from '@/components/DebugDetails';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { ChargeList } from '@apps/runway/components/ChargePickerView';
import { PURCHASE_COST_WORDS } from '@apps/runway/constants';
import {
  useCostChargeCandidates,
  useSendChargeToCost,
  type CostTarget,
} from '@apps/runway/hooks/useChargeToCost';
import { selectItemLooks } from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenPurchase } from '@apps/runway/types';

/** The first row is the closest match only when its amount is the payment's or within this share of it. */
const CLOSE_SHARE = 0.05;

interface CostChargePickerViewProps {
  target: CostTarget;
  /** Called once a charge is tied to the cost. */
  onDone: () => void;
  /** Opens the form to add the purchase by hand, which waits for its charge. */
  onAddNew: () => void;
}

/** At Link, the charges near a cost payment's due day, to pick the one that paid it. */
function CostChargePickerView({
  target,
  onDone,
  onAddNew,
}: CostChargePickerViewProps) {
  const { candidates, totalCents } = useCostChargeCandidates(target);
  const [send, failure, , partChoice] = useSendChargeToCost();
  const looks = useAppSelector(selectItemLooks);
  const due = formatDateOrdinalUTC(target.dueOn);
  const first = candidates[0];
  const isClose =
    first !== undefined &&
    totalCents !== null &&
    Math.abs(first.amountCents - totalCents) <= totalCents * CLOSE_SHARE;

  return (
    <ChargeList
      candidates={candidates}
      emptyText={PURCHASE_COST_WORDS.chargeEmpty}
      searchPlaceholder={PURCHASE_COST_WORDS.chargeSearch}
      getMatchWord={(purchase: OpenPurchase) =>
        isClose && purchase.id === first.id
          ? PURCHASE_COST_WORDS.closestMatch
          : null
      }
      getWhere={(purchase) => {
        if (purchase.needsHome) return PURCHASE_COST_WORDS.chargeInHome;
        const names = [
          ...new Set(
            purchase.lines.flatMap(({ envelopeId }) => {
              const name = envelopeId ? looks.get(envelopeId)?.name : null;
              return name ? [name] : [];
            }),
          ),
        ];
        return names.length === 0
          ? null
          : PURCHASE_COST_WORDS.chargeIn(names.join(', '));
      }}
      onPick={(purchase) => send(purchase, target)}
      onDone={onDone}
      lead={
        <>
          <p className='text-muted-foreground -mt-2 text-sm'>
            {PURCHASE_COST_WORDS.chargeSub(due)}
          </p>
          {partChoice}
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
        </>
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
  costName: string;
  onClose: () => void;
}

export function CostChargePickerSheet({
  onClose,
  costName,
  ...rest
}: CostChargePickerSheetProps) {
  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={onClose}
      title={PURCHASE_COST_WORDS.chargeTitle(costName)}
      actions={<ValuesEyeButton />}
    >
      <div className='flex flex-col gap-4'>
        <BackLink label={costName} onBack={onClose} />
        <CostChargePickerView {...rest} />
      </div>
    </FormSheet>
  );
}

export default CostChargePickerView;
