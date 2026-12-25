import { use } from 'react';

import { PillGroup } from '@/components/PillGroup';
import { ActionSection } from '@apps/runway/components/ActionSection';

import { useAppSelector } from '@/store';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import ChangeChoicesView from '@apps/runway/components/ChangeChoicesView';
import EffectPreview from '@apps/runway/components/EffectPreview';
import FromWhenPicker from '@apps/runway/components/FromWhenPicker';
import PartOfPicker from '@apps/runway/components/PartOfPicker';
import { getPayStartOptions } from '@apps/runway/utils/fromWhen';
import { ChangeFlowContext } from '@apps/runway/forms/changeFlowContext';
import { CHANGE_WORDS } from '@apps/runway/constants';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import {
  selectAllCards,
  selectPairedBy,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { FundingRule } from '@apps/runway/types';
import { describeReplaced } from '@apps/runway/utils/changeText';
import { describePairedBy } from '@apps/runway/utils/fundingText';
import { getCardNamer } from '@apps/runway/engine/pairing';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';

/** What an edit adds under its form: when it starts. The days it moves are listed here only when `isOpen`, since a change of which pay covers a bill is about the days. */
function ChangeSection({
  isIdleShown = false,
  isOpen = false,
  isQuickPay = false,
  isPayAmount = false,
}: {
  isIdleShown?: boolean;
  isOpen?: boolean;
  isQuickPay?: boolean;
  /** The form is changing what one pay brings, so it asks which pays by date. */
  isPayAmount?: boolean;
}) {
  const value = use(ChangeFlowContext);
  const today = todayAsUtcDate();
  const pairedBy = useAppSelector((state) => selectPairedBy(state, today));
  const allCards = useAppSelector(selectAllCards);
  const mask = useMaskedText();
  if (!value || value.flow.isMoneyless || value.flow.isIdleThroughout)
    return null;
  if (value.flow.isUnchanged && !isIdleShown) return null;
  const { flow, kind, itemId } = value;
  const { setWarningBox } = flow;
  const pairedText = describePairedBy(
    pairedBy[itemId] ?? [],
    flow.candidate !== null && 'funding' in flow.candidate
      ? (flow.candidate.funding as FundingRule)
      : undefined,
    kind === 'goal' ? 'goal' : 'envelope',
  );
  const replacedText = describeReplaced(flow.replaced, getCardNamer(allCards));

  const isAskedFirst = flow.isPlanning || value.isPause;
  const fromWhen = (
    <FromWhenPicker
      value={flow.from}
      onChange={flow.setFrom}
      today={flow.today}
      days={flow.days}
      kind={kind}
      presetDayKey={flow.presetDayKey}
      isPlanning={flow.isPlanning}
      isPause={value.isPause}
    />
  );

  const payStart = isPayAmount
    ? getPayStartOptions({
        days: flow.days,
        from: flow.from,
        presetDayKey: flow.presetDayKey,
        today: flow.today,
        isOnce: value.isOncePay === true,
      })
    : null;
  const payPills = payStart && payStart.options.length > 0 && (
    <ActionSection caption={CHANGE_WORDS.forHowLong}>
      <PillGroup
        label={CHANGE_WORDS.forHowLong}
        options={payStart.options}
        value={payStart.chosen}
        onChange={(choice) => {
          const picked = payStart.options.find(
            (option) => option.value === choice,
          );
          if (picked) flow.setFrom(picked.from);
        }}
      />
    </ActionSection>
  );

  const replacedOn = payStart?.chosen ? flow.getReplacedOn(flow.from) : [];

  if (isQuickPay)
    return (
      <div ref={setWarningBox} className='space-y-2'>
        {payPills}
        {replacedOn.length > 0 && (
          <p className='text-muted-foreground text-sm text-pretty'>
            {CHANGE_WORDS.replacesOn(replacedOn.map(formatDateOrdinalUTC))}
          </p>
        )}
      </div>
    );

  return (
    <div ref={setWarningBox} className='space-y-3'>
      {payPills}
      {isAskedFirst && fromWhen}
      {flow.isLinkable && (
        <PartOfPicker value={flow.eventId} onChange={flow.setEventId} />
      )}
      {replacedText && (
        <p className='text-muted-foreground text-sm text-pretty'>
          {mask(replacedText)}
        </p>
      )}
      {isOpen && !flow.isUnchanged && (
        <EffectPreview
          changeJson={flow.changeJson}
          emptyText={pairedText ?? undefined}
          holds={flow.holds}
          choices={<ChangeChoicesView choices={flow.choices} />}
          warningActions={value.warningActions}
        />
      )}
      {!isAskedFirst && !payPills && fromWhen}
    </div>
  );
}

export default ChangeSection;
