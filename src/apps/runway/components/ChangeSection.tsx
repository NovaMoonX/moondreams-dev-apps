import { use } from 'react';

import { useAppSelector } from '@/store';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import ChangeChoicesView from '@apps/runway/components/ChangeChoicesView';
import EffectPreview from '@apps/runway/components/EffectPreview';
import FromWhenPicker from '@apps/runway/components/FromWhenPicker';
import PartOfPicker from '@apps/runway/components/PartOfPicker';
import { ChangeFlowContext } from '@apps/runway/forms/changeFlowContext';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import {
  selectAllCards,
  selectPairedBy,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { FundingRule } from '@apps/runway/types';
import { describeReplaced } from '@apps/runway/utils/changeText';
import { describePairedBy } from '@apps/runway/utils/fundingText';
import { getCardNamer } from '@apps/runway/engine/pairing';

/** What an edit adds under its form: when it starts and what it does to each upcoming income day, listed day by day when `isOpen` (a change of which pay covers a bill is about the days). */
function ChangeSection({
  isIdleShown = false,
  isOpen = false,
}: {
  isIdleShown?: boolean;
  isOpen?: boolean;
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

  return (
    <div ref={setWarningBox} className='space-y-3'>
      {isAskedFirst && fromWhen}
      {flow.isLinkable && (
        <PartOfPicker value={flow.eventId} onChange={flow.setEventId} />
      )}
      {replacedText && (
        <p className='text-muted-foreground text-sm text-pretty'>
          {mask(replacedText)}
        </p>
      )}
      {!flow.isUnchanged && (
        <EffectPreview
          isCompact={!isOpen}
          changeJson={flow.changeJson}
          emptyText={pairedText ?? undefined}
          holds={flow.holds}
          choices={<ChangeChoicesView choices={flow.choices} />}
          warningActions={value.warningActions}
        />
      )}
      {!isAskedFirst && fromWhen}
    </div>
  );
}

export default ChangeSection;
