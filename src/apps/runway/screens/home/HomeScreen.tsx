import { Fragment, useState, type ReactNode } from 'react';
import { ChevronRight, Home, ShoppingBag, SlidersHorizontal } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import EmptyCard from '@/components/EmptyCard';
import FloatingAction from '@/components/FloatingAction';
import FormSheet from '@/components/FormSheet';
import SectionHeader from '@/components/SectionHeader';
import ShowMoreButton from '@/components/ShowMoreButton';
import { useAuth } from '@/hooks/useAuth';
import { useKeptHeight } from '@/hooks/useKeptHeight';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { HoldsThroughLine } from '@apps/runway/components/CoverageHeadline';
import { useAutoChecks } from '@apps/runway/hooks/useAutoPay';
import CardMoveHomeRows from '@apps/runway/components/CardMoveHomeRows';
import type { OpenedCard } from '@apps/runway/components/CardSheets';
import DueBillsCard from '@apps/runway/components/DueBillsCard';
import ReconnectLinkRows from '@apps/runway/components/ReconnectLinkRows';
import HomeCards from '@apps/runway/screens/home/HomeCards';
import { useHomeSections } from '@apps/runway/hooks/useHomeSections';
import HomeAccountsCard from '@apps/runway/components/HomeAccountsCard';
import { getWaitingCardMoves } from '@apps/runway/hooks/useOpenCardMoves';
import {
  selectCardMoveRows,
  selectCardMovesSaved,
  selectLandedMoveIds,
} from '@apps/runway/store/selectors/cardMoveSelectors';
import HoldsPromptRow from '@apps/runway/components/HoldsPromptRow';
import BankBackedRow from '@apps/runway/components/BankBackedRow';
import EmailOverdueRow from '@apps/runway/components/EmailOverdueRow';
import NeedsHomeDoor from '@apps/runway/components/NeedsHomeDoor';
import LevelGate from '@apps/runway/components/LevelGate';
import EnvelopeTile from '@apps/runway/components/EnvelopeTile';
import HomePinsList from '@apps/runway/components/HomePinsList';
import CustomizeHomeSheet from '@apps/runway/components/CustomizeHomeSheet';
import type { HomeSectionId } from '@apps/runway/types';
import { useNotSharedFixes } from '@apps/runway/hooks/useNotSharedFixes';
import { useHomePins } from '@apps/runway/hooks/useHomePins';
import { orderHomeTiles } from '@apps/runway/utils/homePins';
import IncomeDayCard from '@apps/runway/components/IncomeDayCard';
import LookaheadWarnings from '@apps/runway/components/LookaheadWarnings';
import MoneyCard from '@apps/runway/components/MoneyCard';
import {
  CARD_DUE_WARN_DAYS,
  HOME_PIN_WORDS,
  HOME_SECTIONS_WORDS,
  HOME_TILE_COUNT,
  HOME_WORDS,
  SPEND_WORDS,
} from '@apps/runway/constants';
import {
  selectBankDueByCard,
  selectCardsWithBankDue,
} from '@apps/runway/store/selectors/cardStatementSelectors';
import { getDueCards } from '@apps/runway/engine/cards';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import DraftPickUpRow from '@apps/runway/components/DraftPickUpRow';
import HorizonNudge from '@apps/runway/components/HorizonNudge';
import MainAccountNudge from '@apps/runway/components/MainAccountNudge';
import { useMainAccountAsk } from '@apps/runway/hooks/useMainAccountAsk';
import PrioritiesNudge from '@apps/runway/components/PrioritiesNudge';
import RulesNeedHomeRow from '@apps/runway/components/RulesNeedHomeRow';
import TrackInviteCard from '@apps/runway/components/TrackInviteCard';
import { selectHomeMoves } from '@apps/runway/store/selectors/moveSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import PurchaseForm from '@apps/runway/forms/PurchaseForm';
import {
  selectBalances,
  selectHeadStart,
} from '@apps/runway/store/selectors/billCoverSelectors';
import { selectRangeSides } from '@apps/runway/store/selectors/lookaheadSelectors';
import {
  selectHasIncome,
  selectEnvelopes,
  selectIsDaysLoaded,
  selectIsLedgerReady,
  selectIsPlanItemsLoaded,
  selectListedDays,
  selectPairedBy,
  selectRulesNeedingHome,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getHomeHorizonShort } from '@apps/runway/utils/lookaheadText';
import { describePairedBy } from '@apps/runway/utils/fundingText';
import { describeRangeBasis } from '@apps/runway/utils/rangeText';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import { useDueBillEntries } from '@apps/runway/hooks/useDueBillEntries';
import { useDueCostRows } from '@apps/runway/hooks/useDueCostRows';
import {
  useNoticeWarnings,
  useSubscriptionTasks,
} from '@apps/runway/hooks/useBankNotices';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import { isTrackingLevel } from '@apps/runway/engine/level';
import { getListedCards } from '@apps/runway/engine/moveTick';

function HomeScreen() {
  const today = todayAsUtcDate(useNow(60_000));
  const uid = useAuth().user?.uid ?? null;
  const mainAsk = useMainAccountAsk();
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
  const { ref: warningSlotRef, minHeight: warningSlotHeight } = useKeptHeight(
    uid === null ? null : `runway.homeWarningHeight.${uid}`,
    lookahead !== null,
  );
  const dueCosts = useDueCostRows(lookahead, today);
  const dueBills = useDueBillEntries(lookahead, today);
  const { checks } = useAutoChecks();
  const notSharedFixes = useNotSharedFixes();
  const noticeWarnings = useNoticeWarnings();
  const subscriptionTasks = useSubscriptionTasks();
  const rangeSides = useAppSelector((state) => selectRangeSides(state, today));
  const stance = useAppSelector(selectStance);
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const pairedBy = useAppSelector((state) => selectPairedBy(state, today));
  const { open } = useAppSelector((state) => selectListedDays(state, today));
  const bankDueCards = useAppSelector(selectCardsWithBankDue);
  const bankDue = useAppSelector(selectBankDueByCard);
  const homeMoves = useAppSelector((state) =>
    selectIsLedgerReady(state) ? selectHomeMoves(state, today) : null,
  );
  const isTrack = useAppSelector((state) =>
    isTrackingLevel(selectLevel(state)),
  );
  const isLink = useAppSelector((state) => selectLevel(state) === 'link');
  const rulesNeedingHome = useAppSelector((state) =>
    selectRulesNeedingHome(state, today),
  );
  const moves = useAppSelector((state) => state.runway.moves);
  const startDate = useAppSelector(
    (state) => state.runway.plan?.startDate ?? 0,
  );
  const { pins } = useHomePins(today);
  const { sections } = useHomeSections();
  const [isCustomizing, setIsCustomizing] = useState(false);
  const isAllHidden = sections.every(
    (entry) => !entry.isShown || (entry.id === 'cards' && !isTrack),
  );
  const [isAddingPurchase, setIsAddingPurchase] = useState(false);
  const [isArranging, setIsArranging] = useState(false);
  const [movedCard, setMovedCard] = useState<OpenedCard | null>(null);
  const moveRows = useAppSelector(selectCardMoveRows);
  const savedMoves = useAppSelector(selectCardMovesSaved);
  const landedMoves = useAppSelector(selectLandedMoveIds);
  const { openView, openDay, showTab, showPlanSection } = useRunwayUrlState();

  if (!isLoaded) {
    return <p className='text-muted-foreground text-sm'>Getting your plan.</p>;
  }

  if (hasIncome && !isLedgerReady && !hasHeadStart) {
    return <p className='text-muted-foreground text-sm'>Getting your plan.</p>;
  }

  if (!hasIncome) {
    return (
      <EmptyCard
        icon={<Home className='h-5 w-5' />}
        action={
          <Button onClick={() => openView('start')}>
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
  const dueCards =
    isTrack && isLedgerReady
      ? getDueCards(
          getListedCards(bankDueCards, balances.reserveByCard),
          balances.reserveByCard,
          moves,
          today,
          CARD_DUE_WARN_DAYS,
          startDate,
          bankDue,
        )
      : [];
  const waitingMoves = getWaitingCardMoves(
    moveRows,
    savedMoves,
    landedMoves,
    dueCards,
  );
  const hasRanges = rangeSides.income || rangeSides.expense;
  const isSettled = isLedgerReady && lookahead !== null;
  const hasWarnings =
    dueCards.length > 0 ||
    homeMoves !== null ||
    notSharedFixes.length > 0 ||
    noticeWarnings.length > 0 ||
    (lookahead !== null &&
      lookahead.problems.length +
        lookahead.undated.length +
        getHomeHorizonShort(lookahead, today).length >
        0);

  const isQuietSlotHeld =
    lookahead === null ||
    hasWarnings ||
    dueBills.length > 0 ||
    dueCosts.length > 0 ||
    checks.length > 0 ||
    subscriptionTasks.length > 0;
  const hasRulesRow = isLink && rulesNeedingHome.length > 0 && !isQuietSlotHeld;
  const isMainAskShown = mainAsk.isAsked && !isQuietSlotHeld && !hasRulesRow;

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
      <div className='space-y-2'>
        <div ref={warningSlotRef} style={{ minHeight: warningSlotHeight }}>
          {hasWarnings ? (
            <LookaheadWarnings
              lookahead={lookahead}
              dueCards={dueCards}
              moves={homeMoves}
            />
          ) : lookahead ? (
            <HoldsThroughLine lookahead={lookahead} today={today} />
          ) : (
            <div className='min-h-10' aria-hidden='true' />
          )}
        </div>
        <MoneyCard
          today={today}
          lookahead={lookahead}
          rangeNote={hasRanges ? describeRangeBasis(stance, rangeSides) : null}
          onOpen={() => openView('freeToSpend')}
        />
      </div>
      <BankBackedRow />
      {isLedgerReady && (
        <>
          <ReconnectLinkRows />
          <CardMoveHomeRows
            waiting={waitingMoves}
            openedCard={movedCard}
            onOpenedChange={setMovedCard}
          />
          <HoldsPromptRow
            isHeldBack={isMainAskShown || waitingMoves.length > 0}
          />
          {!hasWarnings && <EmailOverdueRow />}
          <LevelGate level='track'>
            <NeedsHomeDoor />
          </LevelGate>
          <DueBillsCard lookahead={lookahead} today={today} overflow='door' />
          {!isAddingPurchase && (
            <DraftPickUpRow
              isTrack={isTrack}
              onPickUpPurchase={() => setIsAddingPurchase(true)}
            />
          )}
          {hasRulesRow && <RulesNeedHomeRow rules={rulesNeedingHome} />}
          <MainAccountNudge
            isAsked={mainAsk.isAsked}
            onDismiss={mainAsk.dismiss}
            isHeldBack={isQuietSlotHeld || hasRulesRow}
            otherwise={
              <PrioritiesNudge
                isHeldBack={isQuietSlotHeld || hasRulesRow}
                otherwise={<HorizonNudge otherwise={<TrackInviteCard />} />}
              />
            }
          />
        </>
      )}
      {sections.map((entry) =>
        entry.isShown ? (
          <Fragment key={entry.id}>{sectionNodes[entry.id]}</Fragment>
        ) : null,
      )}
      {isAllHidden && (
        <EmptyCard
          icon={<SlidersHorizontal className='h-5 w-5' />}
          action={
            <Button
              variant='secondary'
              size='sm'
              onClick={() => setIsCustomizing(true)}
            >
              {HOME_SECTIONS_WORDS.emptyAction}
            </Button>
          }
        >
          {HOME_SECTIONS_WORDS.empty}
        </EmptyCard>
      )}
      {isCustomizing && (
        <CustomizeHomeSheet onClose={() => setIsCustomizing(false)} />
      )}
      {isArranging && (
        <FormSheet
          isOpen
          isDrawerWhenShort
          title={HOME_PIN_WORDS.title}
          onClose={() => setIsArranging(false)}
        >
          <div className='space-y-3'>
            <p className='text-muted-foreground text-sm'>
              {HOME_PIN_WORDS.subtitle}
            </p>
            <HomePinsList today={today} />
          </div>
        </FormSheet>
      )}
      {isSettled && envelopes.length > 0 && (
        <LevelGate level='track'>
          <FloatingAction
            label={SPEND_WORDS.newPurchase}
            icon={<ShoppingBag className='h-5 w-5' aria-hidden='true' />}
            onClick={() => setIsAddingPurchase(true)}
          />
        </LevelGate>
      )}
      {isAddingPurchase && (
        <PurchaseForm isOpen onClose={() => setIsAddingPurchase(false)} />
      )}
    </div>
  );
}

export default HomeScreen;
