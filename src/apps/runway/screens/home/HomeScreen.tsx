import { Fragment, useState, type ReactNode } from 'react';
import { ChevronRight, Home, ShoppingBag } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import EmptyCard from '@/components/EmptyCard';
import FloatingAction from '@/components/FloatingAction';
import FormSheet from '@/components/FormSheet';
import SectionHeader from '@/components/SectionHeader';
import ShowMoreButton from '@/components/ShowMoreButton';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import CustomizeHomeSheet from '@apps/runway/components/CustomizeHomeSheet';
import EnvelopeTile from '@apps/runway/components/EnvelopeTile';
import HomeAccountsCard from '@apps/runway/components/HomeAccountsCard';
import HomePinsList from '@apps/runway/components/HomePinsList';
import IncomeDayCard from '@apps/runway/components/IncomeDayCard';
import LevelGate from '@apps/runway/components/LevelGate';
import FixesSheet from '@apps/runway/components/FixesSheet';
import MoneyCard from '@apps/runway/components/MoneyCard';
import {
  HOME_CARD_WORDS,
  HOME_PIN_WORDS,
  HOME_SECTIONS_WORDS,
  HOME_TILE_COUNT,
  HOME_WORDS,
  SHORT_PHONE_CLASS,
  SPEND_WORDS,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { isTrackingLevel } from '@apps/runway/engine/level';
import PurchaseForm from '@apps/runway/forms/PurchaseForm';
import { useHomePins } from '@apps/runway/hooks/useHomePins';
import { useIsOutOfView } from '@apps/runway/hooks/useIsOutOfView';
import {
  useHomeSections,
  useNewHomeSections,
} from '@apps/runway/hooks/useHomeSections';
import HomeCardRow from '@apps/runway/screens/home/HomeCardRow';
import HomeCards from '@apps/runway/screens/home/HomeCards';
import {
  selectBalances,
  selectHeadStart,
} from '@apps/runway/store/selectors/billCoverSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectRangeSides } from '@apps/runway/store/selectors/lookaheadSelectors';
import {
  selectAccounts,
  selectAllCards,
  selectEnvelopes,
  selectHasIncome,
  selectIsAccountsLoaded,
  selectIsDaysLoaded,
  selectIsLedgerReady,
  selectIsPlanItemsLoaded,
  selectListedDays,
  selectPairedBy,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { HomeSectionId } from '@apps/runway/types';
import { describePairedBy } from '@apps/runway/utils/fundingText';
import { orderHomeTiles } from '@apps/runway/utils/homePins';
import { describeRangeBasis } from '@apps/runway/utils/rangeText';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

interface HomeScreenProps {
  onOpenDoneForYou: () => void;
}

function HomeScreen({ onOpenDoneForYou }: HomeScreenProps) {
  const today = todayAsUtcDate(useNow(60_000));
  const isItemsLoaded = useAppSelector(selectIsPlanItemsLoaded);
  const isDaysLoaded = useAppSelector(selectIsDaysLoaded);
  const isLedgerReady = useAppSelector(selectIsLedgerReady);
  const hasHeadStart = useAppSelector(
    (state) => selectHeadStart(state) !== null,
  );
  const isLoaded = isItemsLoaded && (isDaysLoaded || hasHeadStart);
  const hasIncome = useAppSelector((state) => selectHasIncome(state, today));
  const balances = useAppSelector(selectBalances);
  const lookahead = useDeferredLookahead(today, isLedgerReady);
  const rangeSides = useAppSelector((state) => selectRangeSides(state, today));
  const stance = useAppSelector(selectStance);
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const pairedBy = useAppSelector((state) => selectPairedBy(state, today));
  const { open } = useAppSelector((state) => selectListedDays(state, today));
  const isTrack = useAppSelector((state) =>
    isTrackingLevel(selectLevel(state)),
  );
  const hasAccounts = useAppSelector(
    (state) => selectAccounts(state).length > 0,
  );
  const hasCards = useAppSelector((state) => selectAllCards(state).length > 0);
  const { pins } = useHomePins(today);
  const { sections } = useHomeSections();
  const [customizing, setCustomizing] = useState<HomeSectionId[] | null>(null);
  const [isAddingPurchase, setIsAddingPurchase] = useState(false);
  const [addRef, isAddGone] = useIsOutOfView();
  const [isArranging, setIsArranging] = useState(false);
  const { openDay, showTab, showPlanSection } = useRunwayUrlState();
  const isAccountsLoaded = useAppSelector(selectIsAccountsLoaded);
  const hasContent: Partial<Record<HomeSectionId, boolean>> = {
    accounts: hasAccounts,
    cards: isTrack && hasCards,
    envelopes: envelopes.length > 0,
  };
  const { newIds, markSeen } = useNewHomeSections(
    hasContent,
    isLoaded && isLedgerReady && isAccountsLoaded,
  );

  if (!isLoaded || (hasIncome && !isLedgerReady && !hasHeadStart)) {
    return <p className='text-muted-foreground text-sm'>Getting your plan.</p>;
  }

  if (!hasIncome) {
    return (
      <EmptyCard
        icon={<Home className='h-5 w-5' />}
        action={
          <Button
            onClick={() => {
              showPlanSection('income');
              showTab('plan');
            }}
          >
            {HOME_WORDS.getStarted}
          </Button>
        }
      >
        {HOME_WORDS.noIncome}
      </EmptyCard>
    );
  }

  const nextDay = open.find((day) => day.status !== 'notArrived') ?? null;
  const hasMoney = ({ item }: (typeof envelopes)[number]) =>
    (balances.assignedByItem[item.id] ?? 0) !== 0;
  const shown = orderHomeTiles(envelopes, pins, hasMoney, HOME_TILE_COUNT);
  const hasRanges = rangeSides.income || rangeSides.expense;
  const isSettled = isLedgerReady && lookahead !== null;
  const customize = () => {
    setCustomizing(newIds);
    markSeen();
  };

  const sectionNodes: Record<HomeSectionId, ReactNode> = {
    accounts: isLedgerReady ? <HomeAccountsCard today={today} /> : null,
    cards: isLedgerReady && isTrack ? <HomeCards today={today} /> : null,
    envelopes:
      isSettled && envelopes.length > 0 ? (
        <div className='space-y-2'>
          <SectionHeader
            title={HOME_WORDS.envelopes}
            action={
              envelopes.length > shown.length && (
                <ShowMoreButton
                  isHeaderAction
                  onClick={() => {
                    showPlanSection('envelopes');
                    showTab('plan');
                  }}
                >
                  See all
                </ShowMoreButton>
              )
            }
          />
          <ul className='grid grid-cols-2 gap-2'>
            {shown.map(({ item, version }) => (
              <EnvelopeTile
                key={item.id}
                itemId={item.id}
                envelope={version.payload}
                cents={balances.assignedByItem[item.id] ?? 0}
                pairedNote={describePairedBy(pairedBy[item.id] ?? [])}
                today={today}
                look='tile'
                isPinned={pins.includes(item.id)}
              />
            ))}
          </ul>
          {pins.length >= 2 && (
            <Button
              type='button'
              variant='tertiary'
              className="text-muted-foreground! relative h-7 justify-start gap-0.5 px-0! text-sm font-normal after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-['']"
              onClick={() => setIsArranging(true)}
            >
              {HOME_PIN_WORDS.arrange}
              <ChevronRight className='h-4 w-4' aria-hidden='true' />
            </Button>
          )}
        </div>
      ) : null,
    nextIncome:
      isSettled && nextDay ? (
        <div className='space-y-2'>
          <SectionHeader title={HOME_WORDS.nextIncome} />
          <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
            <IncomeDayCard
              day={nextDay}
              onOpen={() => openDay(nextDay.dayKey)}
            />
          </ul>
        </div>
      ) : null,
  };

  return (
    <div className='space-y-6'>
      <div className='space-y-3'>
        <HomeCardRow onOpenDoneForYou={onOpenDoneForYou} />
        <MoneyCard
          today={today}
          rangeNote={hasRanges ? describeRangeBasis(stance, rangeSides) : null}
          lookahead={lookahead}
          action={
            isSettled && envelopes.length > 0 ? (
              <LevelGate level='track'>
                <div
                  ref={addRef}
                  className={join('shrink-0', SHORT_PHONE_CLASS.onlyShort)}
                >
                  <Button
                    type='button'
                    size='stripped'
                    rounded='full'
                    aria-label={SPEND_WORDS.newPurchase}
                    className='h-10 min-w-10 shrink-0 gap-1.5 px-3 text-sm font-medium max-[359px]:px-0'
                    onClick={() => setIsAddingPurchase(true)}
                  >
                    <ShoppingBag className='h-5 w-5' aria-hidden='true' />
                    <span className='max-[359px]:hidden'>
                      {SPEND_WORDS.addShort}
                    </span>
                  </Button>
                </div>
              </LevelGate>
            ) : null
          }
        />
      </div>
      {sections.map((entry) =>
        entry.isShown ? (
          <Fragment key={entry.id}>{sectionNodes[entry.id]}</Fragment>
        ) : null,
      )}
      <Button
        type='button'
        variant='tertiary'
        className='text-muted-foreground! border-border h-12 w-full rounded-2xl border border-dashed text-sm font-medium'
        aria-label={
          newIds.length > 0
            ? `${HOME_CARD_WORDS.customize}, ${HOME_SECTIONS_WORDS.newItems}`
            : HOME_CARD_WORDS.customize
        }
        onClick={customize}
      >
        {HOME_CARD_WORDS.customize}
        {newIds.length > 0 && (
          <span
            className='bg-primary ml-2 size-2 rounded-full'
            aria-hidden='true'
          />
        )}
      </Button>
      <FixesSheet lookahead={lookahead} />
      {customizing !== null && (
        <CustomizeHomeSheet
          newIds={customizing}
          onClose={() => setCustomizing(null)}
        />
      )}
      {isArranging && (
        <FormSheet
          isOpen
          isDrawerWhenShort
          title={HOME_PIN_WORDS.title}
          onClose={() => setIsArranging(false)}
        >
          <HomePinsList today={today} />
        </FormSheet>
      )}
      {isSettled && envelopes.length > 0 && (
        <LevelGate level='track'>
          <div className={isAddGone ? undefined : SHORT_PHONE_CLASS.onlyTall}>
            <FloatingAction
              label={SPEND_WORDS.newPurchase}
              icon={<ShoppingBag className='h-5 w-5' aria-hidden='true' />}
              onClick={() => setIsAddingPurchase(true)}
            />
          </div>
        </LevelGate>
      )}
      {isAddingPurchase && (
        <PurchaseForm isOpen onClose={() => setIsAddingPurchase(false)} />
      )}
    </div>
  );
}

export default HomeScreen;
