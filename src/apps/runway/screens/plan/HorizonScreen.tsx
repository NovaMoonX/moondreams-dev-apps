import { useState } from 'react';
import { CalendarClock, ChevronDown } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import BehindTheScenesRow from '@/components/debug/BehindTheScenesRow';
import WhyList from '@/components/debug/WhyList';
import DetailSheet from '@/components/DetailSheet';
import EmptyCard from '@/components/EmptyCard';
import FloatingAction from '@/components/FloatingAction';
import SearchInput from '@/components/SearchInput';
import SectionHeader from '@/components/SectionHeader';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import HorizonRow from '@apps/runway/components/HorizonRow';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import {
  HORIZON_END_WORDS,
  HORIZON_WORDS,
  SHORT_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  isHorizonCountedAt,
  usePriorityDial,
} from '@apps/runway/hooks/usePriorityDial';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import { useShortItems } from '@apps/runway/hooks/useShortItems';
import HorizonSheet from '@apps/runway/screens/plan/HorizonSheet';
import HorizonForm from '@apps/runway/forms/HorizonForm';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import {
  selectAllHorizonItems,
  selectDoneHorizonItems,
  selectHorizonItems,
  selectIsPlanItemsLoaded,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

function ShortReasons({
  today,
  itemIds,
}: {
  today: number;
  itemIds: readonly string[];
}) {
  const shorts = useShortItems(today).filter(({ itemId }) =>
    itemIds.includes(itemId),
  );
  const mask = useMaskedText();
  const [isOpen, setIsOpen] = useState(false);
  if (shorts.length === 0) return null;
  return (
    <>
      <BehindTheScenesRow
        label={SHORT_WORDS.why}
        onClick={() => setIsOpen(true)}
      />
      {isOpen && (
        <DetailSheet
          isOpen
          title={SHORT_WORDS.why}
          onClose={() => setIsOpen(false)}
        >
          <WhyList
            rule={SHORT_WORDS.whyRule}
            emptyText={SHORT_WORDS.whyNone}
            items={shorts.map((short) => ({
              id: short.itemId,
              label: short.name,
              detail: mask(
                `${SHORT_WORDS.whySource[short.source]} · ${formatCents(short.shortCents)} on ${formatDateOrdinalUTC(short.on)}`,
              ),
            }))}
          />
        </DetailSheet>
      )}
    </>
  );
}

function HorizonScreen() {
  const today = todayAsUtcDate(useNow(60_000));
  const isLoaded = useAppSelector(selectIsPlanItemsLoaded);
  const items = useAppSelector((state) => selectHorizonItems(state, today));
  const done = useAppSelector((state) => selectDoneHorizonItems(state, today));
  const stance = useAppSelector(selectStance);
  const { dial } = usePriorityDial();
  const [isDoneOpen, setIsDoneOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const { openItem, closeOpenItem } = useRunwayUrlState();
  const everything = useAppSelector((state) =>
    selectAllHorizonItems(state, today),
  );
  const [formKey, setFormKey] = useState<number | null>(null);
  const [query, setQuery] = useState('');

  const hasSearch = items.length + done.length >= RUNWAY_SEARCH_THRESHOLD;
  const needle = hasSearch ? query.trim().toLowerCase() : '';
  const matches = ({ version }: (typeof items)[number]) =>
    [version.payload.name, ...version.payload.costs.map(({ name }) => name)]
      .join(' ')
      .toLowerCase()
      .includes(needle);
  const visible = items.filter(matches);
  const doneVisible = done.filter(matches);
  const isDoneShown = isDoneOpen || needle !== '';
  const shownId = openId ?? openItem?.itemId ?? null;
  const opened = everything.find(({ item }) => item.id === shownId) ?? null;
  const { isHidden } = useValuesHidden();
  const shorts = useShortItems(today);
  const shownIds = new Set(items.map(({ item }) => item.id));

  const getBody = () => {
    if (!isLoaded) {
      return (
        <p className='text-muted-foreground text-sm'>{HORIZON_WORDS.loading}</p>
      );
    }
    if (items.length === 0 && done.length === 0) {
      return (
        <EmptyCard icon={<CalendarClock className='h-5 w-5' />}>
          <span className='block font-semibold'>
            {HORIZON_WORDS.emptyTitle}
          </span>
          {HORIZON_WORDS.emptyBody}
        </EmptyCard>
      );
    }
    return (
      <div className='space-y-3'>
        {isHidden && shorts.some(({ itemId }) => shownIds.has(itemId)) && (
          <NeedsALookRow />
        )}
        {hasSearch && (
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={HORIZON_WORDS.searchPlaceholder}
          />
        )}
        {items.length === 0 ? null : visible.length === 0 ? (
          <p className='text-muted-foreground text-sm'>
            {HORIZON_WORDS.noMatch}
          </p>
        ) : (
          <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
            {visible.map(({ item, version }) => (
              <HorizonRow
                key={item.id}
                itemId={item.id}
                horizon={version.payload}
                today={today}
                stance={stance}
                isFaded={!isHorizonCountedAt(version.payload, dial)}
              />
            ))}
          </ul>
        )}
        {doneVisible.length > 0 && (
          <div className='space-y-2'>
            <Button
              type='button'
              variant='tertiary'
              size='sm'
              className='text-muted-foreground! -ml-2 gap-1 font-medium'
              aria-expanded={isDoneShown}
              onClick={() => setIsDoneOpen(!isDoneOpen)}
            >
              {HORIZON_END_WORDS.doneCaption(doneVisible.length)}
              <ChevronDown
                className={join(
                  'h-4 w-4 transition-transform',
                  isDoneShown && 'rotate-180',
                )}
                aria-hidden='true'
              />
            </Button>
            {isDoneShown && (
              <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                {doneVisible.map(({ item, version }) => (
                  <HorizonRow
                    key={item.id}
                    onOpenItem={setOpenId}
                    itemId={item.id}
                    horizon={version.payload}
                    today={today}
                    stance={stance}
                  />
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className='space-y-4'>
      <SectionHeader title={HORIZON_WORDS.title} />
      {getBody()}
      {!isHidden && (
        <ShortReasons
          today={today}
          itemIds={items.map(({ item }) => item.id)}
        />
      )}
      <FloatingAction
        label={HORIZON_WORDS.addLabel}
        icon={<CalendarClock className='h-5 w-5' aria-hidden='true' />}
        onClick={() => setFormKey((current) => (current ?? 0) + 1)}
      />
      {opened && (
        <HorizonSheet
          itemId={opened.item.id}
          horizon={opened.version.payload}
          today={today}
          stance={stance}
          onClose={() => {
            if (openId === null) closeOpenItem();
            setOpenId(null);
          }}
        />
      )}
      {formKey !== null && (
        <HorizonForm
          key={formKey}
          isOpen
          title={HORIZON_WORDS.formTitle}
          onClose={() => setFormKey(null)}
        />
      )}
    </div>
  );
}

export default HorizonScreen;
