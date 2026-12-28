import { useState } from 'react';

import FormSheet from '@/components/FormSheet';
import SearchInput from '@/components/SearchInput';
import SectionDivider from '@/components/SectionDivider';
import { useAppSelector } from '@/store';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import ItemRow from '@apps/runway/components/ItemRow';
import {
  HORIZON_WORDS,
  NEEDS_HOME_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { useEnvelopesByUse } from '@apps/runway/hooks/useEnvelopesByUse';
import {
  selectHorizonItems,
  selectItemLooks,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  describePickEffect,
  describeRunsOut,
} from '@apps/runway/utils/purchaseText';

interface EnvelopePickSheetProps {
  subtitle: string;
  /** What sending the purchase to each envelope does to it, shown on its row. */
  effectOf?: (envelopeId: string) => {
    leftCents: number;
    afterCents: number;
    spillTo: (string | null)[];
  };
  onPick: (envelopeId: string) => void;
  /** Also lists the open Horizon items, each with what sending the purchase there does to it. */
  horizon?: {
    effectOf: NonNullable<EnvelopePickSheetProps['effectOf']>;
    onPick: (itemId: string) => void;
  };
  onClose: () => void;
}

/** Every envelope (and, when asked, every open Horizon event) in one scrolling list under a pinned search, each one tap from being picked. */
function EnvelopePickSheet({
  subtitle,
  effectOf,
  onPick,
  horizon,
  onClose,
}: EnvelopePickSheetProps) {
  const today = todayAsUtcDate();
  const { envelopes, isByUse } = useEnvelopesByUse(today);
  const horizons = useAppSelector((state) => selectHorizonItems(state, today));
  const looks = useAppSelector(selectItemLooks);
  const { isHidden } = useValuesHidden();
  const [query, setQuery] = useState('');
  const matches = (id: string) =>
    (looks.get(id)?.name ?? '')
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  const shown = envelopes.filter(({ item }) => matches(item.id));
  const shownHorizons = horizon
    ? horizons.filter(({ item }) => matches(item.id))
    : [];

  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={onClose}
      title={NEEDS_HOME_WORDS.bulkPickTitle}
    >
      <div className='space-y-3 pb-4'>
        <p className='text-muted-foreground text-sm'>{subtitle}</p>
        {envelopes.length + (horizon ? horizons.length : 0) >=
          RUNWAY_SEARCH_THRESHOLD && (
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={
              horizon && horizons.length > 0
                ? NEEDS_HOME_WORDS.bulkSearchAll
                : NEEDS_HOME_WORDS.bulkSearch
            }
          />
        )}
        {envelopes.length === 0 && !horizon ? (
          <p className='text-muted-foreground text-sm'>
            {NEEDS_HOME_WORDS.bulkNoEnvelopes}
          </p>
        ) : shown.length === 0 && shownHorizons.length === 0 ? (
          <p className='text-muted-foreground text-sm'>
            {NEEDS_HOME_WORDS.bulkNoMatch}
          </p>
        ) : (
          <div className='-mx-1 max-h-[max(14rem,calc(92dvh-15rem))] space-y-3 overflow-y-auto px-1 pb-1'>
            {shown.length > 0 && (
              <>
                {shownHorizons.length > 0 && (
                  <SectionDivider label={NEEDS_HOME_WORDS.bulkEnvelopes} />
                )}
                <div className='space-y-1.5'>
                  {isByUse && (
                    <p className='text-muted-foreground text-xs'>
                      {NEEDS_HOME_WORDS.mostPickedFirst}
                    </p>
                  )}
                  <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                    {shown.map(({ item }) => {
                      const name = looks.get(item.id)?.name ?? item.id;
                      const effect = effectOf ? effectOf(item.id) : null;
                      const lead = effect ? describePickEffect(effect) : null;
                      return (
                        <ItemRow
                          key={item.id}
                          name={name}
                          emoji={looks.get(item.id)?.emoji ?? null}
                          detailLead={lead}
                          detail={
                            effect && !isHidden
                              ? describeRunsOut(
                                  effect.spillTo,
                                  (id) => looks.get(id)?.name ?? 'An envelope',
                                )
                              : null
                          }
                          isPrivate={lead !== null}
                          ariaLabel={lead ? `${name}, ${lead.text}` : name}
                          hiddenAriaLabel={name}
                          isAction
                          onOpen={() => onPick(item.id)}
                        />
                      );
                    })}
                  </ul>
                </div>
              </>
            )}
            {horizon && shownHorizons.length > 0 && (
              <>
                <SectionDivider label={HORIZON_WORDS.title} />
                <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                  {shownHorizons.map(({ item, version }) => {
                    const name = version.payload.name;
                    const lead = describePickEffect(horizon.effectOf(item.id));
                    return (
                      <ItemRow
                        key={item.id}
                        name={name}
                        emoji={looks.get(item.id)?.emoji ?? null}
                        detailLead={lead}
                        isPrivate
                        ariaLabel={`${name}, ${lead.text}`}
                        hiddenAriaLabel={name}
                        isAction
                        onOpen={() => horizon.onPick(item.id)}
                      />
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
    </FormSheet>
  );
}

export default EnvelopePickSheet;
