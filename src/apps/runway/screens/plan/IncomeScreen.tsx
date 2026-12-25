import { useState } from 'react';
import { Banknote, ChevronRight, Loader } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import EmptyCard from '@/components/EmptyCard';
import FloatingAction from '@/components/FloatingAction';
import SectionHeader from '@/components/SectionHeader';
import { useNow } from '@/hooks/useNow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import GroupTotalHelp from '@apps/runway/components/GroupTotalHelp';
import PlanTotal from '@apps/runway/components/PlanTotal';
import { usePlanTotals } from '@apps/runway/hooks/useGroupFigures';
import { describePlanTotal } from '@apps/runway/utils/billText';
import ItemRow from '@apps/runway/components/ItemRow';
import ItemSheet from '@apps/runway/components/ItemSheet';
import {
  HOURLY_WORDS,
  ITEM_SHEET_R2_WORDS,
  SCHEDULE_LABELS,
} from '@apps/runway/constants';
import { describeRange } from '@apps/runway/utils/rangeText';
import { payLineIdOfDayKey, todayAsUtcDate } from '@apps/runway/engine/dates';
import { toMerchantKey } from '@apps/runway/engine/rules';
import PurchaseMark from '@apps/runway/components/PurchaseMark';
import { effectiveStance, pick } from '@apps/runway/engine/stance';
import IncomeForm from '@apps/runway/forms/IncomeForm';
import {
  selectBills,
  selectEnvelopes,
  selectGoals,
  selectIsPlanItemsLoaded,
  selectComingDays,
  selectResolvedPlan,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import { toOrdinal } from '@apps/runway/utils/monthDays';
import type {
  Pairing,
  PayLineSealed,
  Schedule,
  SourceSealed,
  Stance,
} from '@apps/runway/types';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import { describeDueAnswer } from '@apps/runway/utils/billText';

const MAX_SHOWN_NAMES = 3;

const describePattern = (schedule: Schedule) => {
  if (schedule.kind === 'monthly') {
    return `Monthly, the ${toOrdinal(schedule.monthDays[0])}`;
  }
  if (schedule.kind === 'twiceMonthly') {
    return `Twice a month, the ${schedule.monthDays.map(toOrdinal).join(' and ')}`;
  }
  if (schedule.kind === 'weekly' && schedule.anchor !== null) {
    return (
      describeDueAnswer(schedule, schedule.anchor) ?? SCHEDULE_LABELS.weekly
    );
  }
  return SCHEDULE_LABELS[schedule.kind];
};

const describeTiming = ({ schedule }: PayLineSealed) =>
  schedule.kind === 'once' && schedule.anchor !== null
    ? `Arrives ${formatDateOrdinalUTC(schedule.anchor)}`
    : describePattern(schedule);

const describeEnding = ({ ending }: PayLineSealed) => {
  if (ending.afterCount !== null)
    return `Ends after ${ending.afterCount} payments`;
  if (ending.onDate !== null)
    return `Ends ${formatDateOrdinalUTC(ending.onDate)}`;
  return null;
};

const describeFunds = (names: string[]) => {
  const shown = names.slice(0, MAX_SHOWN_NAMES).join(', ');
  const more = names.length - MAX_SHOWN_NAMES;
  return `First: ${more > 0 ? `${shown} and ${more} more` : shown}`;
};

interface SourceRowProps {
  itemId: string;
  source: SourceSealed;
  funds: string[];
  payCount: number;
  today: number;
}

/** An income source as the head of its pays: its name and what it funds; it opens the source's sheet. */
function SourceRow({ itemId, source, funds, payCount, today }: SourceRowProps) {
  const [isOpen, setIsOpen] = useState(false);
  const fundsLine = describeFunds(funds);
  const pays = payCount === 1 ? '1 pay' : `${payCount} pays`;
  const detail = funds.length > 0 ? fundsLine : pays;

  return (
    <>
      <Button
        type='button'
        variant='tertiary'
        className='text-foreground! h-auto min-h-10 w-full items-center justify-start gap-2 px-0! py-1 text-left font-normal whitespace-normal'
        aria-label={`${source.name}. ${detail}. Open`}
        onClick={() => setIsOpen(true)}
      >
        <span className='min-w-0 flex-1'>
          <span className='block text-lg font-semibold break-words'>
            {source.name}
          </span>
          <span className='text-muted-foreground block text-sm break-words'>
            {detail}
          </span>
        </span>
        <ChevronRight
          className='text-muted-foreground h-4 w-4 shrink-0'
          aria-hidden='true'
        />
      </Button>
      {isOpen && (
        <ItemSheet
          itemId={itemId}
          kind='source'
          today={today}
          figureLabel='Income source'
          fact={funds.length > 0 ? `${pays} · ${fundsLine}` : pays}
          quickChange={{
            label: ITEM_SHEET_R2_WORDS.changeName,
            step: 'sourceName',
          }}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}

interface PayLineRowProps {
  itemId: string;
  payLine: PayLineSealed;
  planStance: Stance;
  today: number;
  /** What the next coming pay brings, in cents, or null when none is coming. */
  nextCents: number | null;
}

/** The logo or website of the newest deposit that landed on this pay, whether linked to a day of it or by a payer the person linked to it; null when none carries one. */
function useDepositBrand(payLineId: string) {
  return useAppSelector(
    (state) => {
      const payerKeys = new Set(
        state.runway.memories.flatMap((memory) =>
          memory.kind === 'payer' && memory.payLineId === payLineId
            ? [memory.merchantKey]
            : [],
        ),
      );
      const newest = state.runway.purchases
        .filter(
          (purchase) =>
            purchase.amountCents < 0 &&
            Boolean(purchase.merchantLogo || purchase.merchantDomain) &&
            ((purchase.incomeDayId !== null &&
              payLineIdOfDayKey(purchase.incomeDayId) === payLineId) ||
              payerKeys.has(toMerchantKey(purchase.merchant) ?? '')),
        )
        .sort((a, b) => b.date - a.date)[0];
      return newest
        ? {
            logo: newest.merchantLogo ?? null,
            domain: newest.merchantDomain ?? null,
          }
        : null;
    },
    (a, b) => a?.logo === b?.logo && a?.domain === b?.domain,
  );
}

/** One pay: its name, when it arrives and its amount; it opens the pay's sheet. */
function PayLineRow({
  itemId,
  payLine,
  planStance,
  today,
  nextCents,
}: PayLineRowProps) {
  const [isOpen, setIsOpen] = useState(false);
  const { openItem, closeOpenItem, showPlanSection } = useRunwayUrlState();
  const request = openItem?.itemId === itemId ? openItem : null;
  const stance = effectiveStance(planStance, payLine.stanceOverride);
  const cents = pick(stance, payLine.amount, 'income');
  const amount = formatCentsShort(cents);
  const timing = [
    describeTiming(payLine),
    payLine.hourly ? HOURLY_WORDS.rowWord : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const depositBrand = useDepositBrand(itemId);
  const { isHidden } = useValuesHidden();
  const { lowCents, highCents } = payLine.amount;
  const set =
    isHidden || lowCents === highCents
      ? amount
      : `${formatCentsShort(lowCents)}–${formatCentsShort(highCents)}`;
  const nextWord =
    isHidden || nextCents === null || nextCents === cents
      ? null
      : `Next ${formatCentsShort(nextCents)}`;

  return (
    <>
      <ItemRow
        name={payLine.name}
        detail={timing}
        figure={set}
        figureWord={nextWord}
        ariaLabel={`${payLine.name}, ${set}${nextWord ? `, ${nextWord}` : ''}. ${timing}. Open`}
        onOpen={() => setIsOpen(true)}
        itemId={itemId}
        leading={
          depositBrand === null ? undefined : (
            <PurchaseMark
              logo={depositBrand.logo}
              domain={depositBrand.domain}
              name={payLine.name}
              emoji={null}
            />
          )
        }
      />
      {(isOpen || request !== null) && (
        <ItemSheet
          itemId={itemId}
          kind='payLine'
          startsAtStep={request?.step ?? undefined}
          presetEventId={request?.eventId ?? undefined}
          presetDayKey={request?.dayKey ?? undefined}
          today={today}
          figureLabel={
            payLine.schedule.kind === 'once'
              ? ITEM_SHEET_R2_WORDS.oncePay
              : 'Each pay'
          }
          figure={set}
          fact={[describeTiming(payLine), describeEnding(payLine)]
            .filter(Boolean)
            .join(' · ')}
          help={describeRange(
            payLine.amount,
            stance,
            'income',
            Boolean(payLine.stanceOverride),
          )}
          quickChange={{
            label: ITEM_SHEET_R2_WORDS.change,
            step: 'amount',
          }}
          onClose={() => {
            setIsOpen(false);
            if (request === null) return;
            closeOpenItem();
            if (request.returnTo !== null)
              void showPlanSection(request.returnTo);
          }}
        />
      )}
    </>
  );
}

function IncomeScreen() {
  const today = todayAsUtcDate(useNow(60_000));
  const stance = useAppSelector(selectStance);
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const bills = useAppSelector((state) => selectBills(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const isLoaded = useAppSelector(selectIsPlanItemsLoaded);
  const total = usePlanTotals(today).income;
  const totalFigure = describePlanTotal({ kind: 'monthly', total });
  const sources = useAppSelector((state) => selectResolvedPlan(state, today));
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const getNextCents = (itemId: string) => {
    const next = comingDays.find((day) => day.payLineId === itemId);
    if (!next) return null;
    return pick(
      effectiveStance(stance, next.stanceOverride),
      next.amount,
      'income',
    );
  };
  const { addRequest, clearAdd } = useRunwayUrlState();
  const [formKey, setFormKey] = useState<number | null>(null);
  const isRequested = addRequest === 'income';
  const namesOf = (pairings: readonly Pairing[] | undefined) =>
    (pairings ?? []).flatMap((pairing) => {
      const target = [...envelopes, ...bills, ...goals].find(
        ({ item }) => item.id === pairing.targetItemId,
      );
      return target ? [target.version.payload.name] : [];
    });

  const getBody = () => {
    if (!isLoaded) {
      return (
        <Loader
          className='text-muted-foreground h-5 w-5 animate-spin'
          role='status'
          aria-label='Loading'
        />
      );
    }
    if (sources.length === 0) {
      return (
        <EmptyCard icon={<Banknote className='h-5 w-5' />}>
          Start with your pay.
        </EmptyCard>
      );
    }
    return (
      <div className='space-y-5'>
        {sources.map((source) => (
          <section key={source.item.id} className='space-y-1'>
            <SourceRow
              itemId={source.item.id}
              source={source.version.payload}
              funds={namesOf(source.version.payload.pairings)}
              payCount={source.payLines.length}
              today={today}
            />
            {source.payLines.length === 0 ? (
              <p className='text-muted-foreground text-sm'>No pay added yet.</p>
            ) : (
              <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                {source.payLines.map(({ item, version }) => (
                  <PayLineRow
                    key={item.id}
                    itemId={item.id}
                    payLine={version.payload}
                    planStance={stance}
                    today={today}
                    nextCents={getNextCents(item.id)}
                  />
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    );
  };

  return (
    <div className='space-y-4'>
      <SectionHeader
        title='Income'
        action={
          isLoaded && totalFigure ? (
            <PlanTotal
              figure={totalFigure}
              help={
                total.total.lowCents !== total.total.highCents ||
                total.oneTime.count > 0 ||
                total.uncounted > 0 ? (
                  <GroupTotalHelp
                    total={total}
                    hasRange={total.total.lowCents !== total.total.highCents}
                    isRangeShown
                    stance={stance}
                    side='income'
                  />
                ) : undefined
              }
            />
          ) : undefined
        }
      />
      {getBody()}
      <FloatingAction
        label='Add income'
        icon={<Banknote className='h-5 w-5' aria-hidden='true' />}
        onClick={() => setFormKey((current) => (current ?? 0) + 1)}
      />
      {(formKey !== null || isRequested) && (
        <IncomeForm
          key={formKey ?? 'requested'}
          isOpen
          title='Income'
          defaultFrequency={null}
          onClose={() => {
            setFormKey(null);
            clearAdd();
          }}
        />
      )}
    </div>
  );
}

export default IncomeScreen;
