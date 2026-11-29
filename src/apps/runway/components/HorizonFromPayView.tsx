import { useDeferredValue, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import AmountHero from '@/components/AmountHero';
import BackLink from '@/components/BackLink';
import ClearOfFooter from '@/components/ClearOfFooter';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup, type PillOption } from '@/components/PillGroup';
import { useAuth } from '@/hooks/useAuth';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import {
  centsToInputValue,
  formatCents,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import {
  ActionSection,
  ActionTitle,
} from '@apps/runway/components/ActionSection';
import EffectPreview from '@apps/runway/components/EffectPreview';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import {
  HORIZON_WORDS,
  MAX_PURCHASE_CENTS,
  PAY_SHARE_WORDS,
} from '@apps/runway/constants';
import type { ComingDay } from '@apps/runway/engine/comingDays';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { saveHorizonFromPay } from '@apps/runway/store/actions/dayActions';
import type { PreviewChange } from '@apps/runway/store/selectors/previewSelectors';

const MAX_PAYS_SHOWN = 12;

interface HorizonFromPayViewProps {
  itemId: string;
  name: string;
  /** The coming pays the person can pick from. */
  days: readonly ComingDay[];
  initialDayKey?: string | null;
  /** An amount to start the field on; the person can change it. */
  initialCents?: number | null;
  /** Said beside each pay when the pays come from more than one income. */
  isNamingSource?: boolean;
  onBack: () => void;
  onDone: () => void;
}

/** What one coming pay puts toward a Horizon item on top of its costs: both doors (the item's "Put more toward it" and a pay's "Add to this pay") end here, with one write. */
function HorizonFromPayView({
  itemId,
  name,
  days,
  initialDayKey = null,
  initialCents = null,
  isNamingSource = false,
  onBack,
  onDone,
}: HorizonFromPayViewProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const mask = useMaskedText();
  const { isHidden } = useValuesHidden();
  const shown = days.slice(0, MAX_PAYS_SHOWN);
  const [dayKey, setDayKey] = useState<string | null>(
    initialDayKey ?? (shown.length === 1 ? shown[0].dayKey : null),
  );
  const day = shown.find((entry) => entry.dayKey === dayKey) ?? null;
  const previous = useAppSelector((state) =>
    dayKey === null
      ? undefined
      : state.runway.days.find((entry) => entry.id === dayKey)?.override
          .horizonCents?.[itemId],
  );
  const [amount, setAmount] = useState(() =>
    initialCents === null || isHidden ? '' : centsToInputValue(initialCents),
  );
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = parseMoneyToCents(amount);
  const target =
    parsed !== null && parsed >= 0 && parsed <= MAX_PURCHASE_CENTS
      ? parsed
      : null;
  const current = previous ?? 0;
  const settledTarget = useDeferredValue(target);
  const changeJson =
    day !== null && settledTarget !== null && settledTarget !== current
      ? JSON.stringify({
          kind: 'dayHorizon',
          day: {
            dayKey: day.dayKey,
            payLineId: day.payLineId,
            sourceId: day.sourceId,
            on: day.on,
          },
          itemId,
          cents: settledTarget,
        } satisfies PreviewChange)
      : null;
  const getBlocker = () => {
    if (day === null) return HORIZON_WORDS.putPayNeedsDay;
    if (target === null || (target === 0 && previous === undefined))
      return HORIZON_WORDS.putPayNeedsAmount;
    return target === current ? HORIZON_WORDS.putPayUnchanged : null;
  };
  const blocker = getBlocker();

  const options: PillOption<string>[] = shown.map((entry) => ({
    value: entry.dayKey,
    label: HORIZON_WORDS.putPayDay(
      isNamingSource ? (entry.sourceName ?? entry.payLineName) : null,
      formatDateOrdinalUTC(entry.on),
    ),
  }));

  const save = async () => {
    if (!user || day === null || target === null || blocker !== null) return;
    if (isSaving) return;
    setError(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const dayRef = {
        payLineId: day.payLineId,
        sourceId: day.sourceId,
        expectedOn: day.on,
      };
      const date = formatDateOrdinalUTC(day.on);
      const summaryOf = (cents: number) =>
        cents > 0
          ? HORIZON_WORDS.putPaySummary(name, formatCents(cents), date)
          : HORIZON_WORDS.putPayRemovedSummary(name, date);
      await saveHorizonFromPay(user.uid, encryption, dayRef, itemId, target, {
        itemId,
        summary: summaryOf(target),
        note: null,
      });
      addToast({
        title: mask(
          target > 0
            ? HORIZON_WORDS.putPayDone(formatCents(target), name, date)
            : HORIZON_WORDS.putPayRemovedDone(name, date),
        ),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: PAY_SHARE_WORDS.undo,
          onClick: () =>
            void saveHorizonFromPay(
              user.uid,
              encryption,
              dayRef,
              itemId,
              current,
              { itemId, summary: summaryOf(current), note: null },
            ).catch((undoError: unknown) =>
              addToast({
                title: PAY_SHARE_WORDS.undoFailed,
                description: getErrorMessage(undoError, ''),
                type: 'error',
              }),
            ),
        },
      });
      onDone();
    } catch (saveError) {
      setError(getErrorMessage(saveError, PAY_SHARE_WORDS.saveFailed));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className='flex flex-1 flex-col gap-3 [&_.form-footer]:mt-auto'>
      <BackLink onBack={onBack} />
      <ActionTitle>{HORIZON_WORDS.putPayTitle(name)}</ActionTitle>
      {shown.length === 0 ? (
        <p className='text-muted-foreground text-sm'>
          {HORIZON_WORDS.putPayNone}
        </p>
      ) : (
        <>
          {shown.length > 1 && (
            <ActionSection caption={HORIZON_WORDS.putPayWhich}>
              <PillGroup
                label={HORIZON_WORDS.putPayPicks}
                options={options}
                value={dayKey}
                onChange={setDayKey}
              />
            </ActionSection>
          )}
          <ClearOfFooter>
            <AmountHero
              label={HORIZON_WORDS.putPayAmount}
              value={amount}
              onChange={setAmount}
              disabled={isSaving}
              hint={HORIZON_WORDS.putPayOnTop(name)}
            />
          </ClearOfFooter>
          <EffectPreview changeJson={changeJson} />
        </>
      )}
      <ModalFooterActions
        note={error ?? (shown.length === 0 ? null : blocker)}
        cancelAction={
          <Button
            type='button'
            variant='secondary'
            onClick={onBack}
            disabled={isSaving}
          >
            Cancel
          </Button>
        }
        rightActions={
          <Button
            type='button'
            className='whitespace-nowrap max-sm:px-3'
            loading={isSaving}
            disabled={isSaving || blocker !== null}
            onClick={() => void save()}
          >
            {target === 0
              ? HORIZON_WORDS.putPayRemove
              : target === null
                ? HORIZON_WORDS.putPayEmpty
                : mask(HORIZON_WORDS.putPayAction(formatCents(target)))}
          </Button>
        }
      />
    </div>
  );
}

export default HorizonFromPayView;
