import { useRef } from 'react';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import { useAppSelector } from '@/store';
import { useLeaveQuestion } from '@/hooks/useLeaveQuestion';
import SwipeViews, { type SwipeViewsHandle } from '@/components/SwipeViews';
import PlanOverview from '@apps/runway/components/PlanOverview';
import { PLAN_SECTIONS, PLAN_SELECT_WORDS } from '@apps/runway/constants';
import {
  PlanSelectLockContext,
  type PlanSelectLock,
} from '@apps/runway/hooks/usePlanSelection';
import ByPriorityView from '@apps/runway/screens/plan/ByPriorityView';
import CardsScreen from '@apps/runway/screens/plan/CardsScreen';
import BillsScreen from '@apps/runway/screens/plan/BillsScreen';
import EnvelopesScreen from '@apps/runway/screens/plan/EnvelopesScreen';
import GoalsScreen from '@apps/runway/screens/plan/GoalsScreen';
import HorizonScreen from '@apps/runway/screens/plan/HorizonScreen';
import IncomeScreen from '@apps/runway/screens/plan/IncomeScreen';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectHasEverHadIncome } from '@apps/runway/store/selectors/runwaySelectors';
import type { PlanSection } from '@apps/runway/types';
import {
  RunwayPreviewContext,
  useRunwayUrlState,
} from '@apps/runway/useRunwayUrlState';
import { isTrackingLevel } from '@apps/runway/engine/level';

const viewSections = PLAN_SECTIONS.filter((value) => value !== 'more');

const trackedSections = viewSections;
const untrackedSections = viewSections.filter((value) => value !== 'cards');

function SectionView({ section }: { section: PlanSection }) {
  if (section === 'envelopes') return <EnvelopesScreen />;
  if (section === 'goals') return <GoalsScreen />;
  if (section === 'horizon') return <HorizonScreen />;
  if (section === 'bills') return <BillsScreen />;
  if (section === 'cards') return <CardsScreen />;
  if (section === 'income') return <IncomeScreen />;
  return <ByPriorityView />;
}

function PlanScreen() {
  const { planSection: requestedSection, showPlanSection } =
    useRunwayUrlState();
  const hasIncome = useAppSelector(selectHasEverHadIncome);
  // Cards are part of tracking, like the Spend tab: hidden, not disabled, at Plan.
  const isTracking = isTrackingLevel(useAppSelector(selectLevel));
  // A plan with no income yet has nothing to rank, so it starts there.
  const getSection = (): PlanSection => {
    if (!hasIncome) return 'income';
    const isGone =
      requestedSection === 'more' ||
      (requestedSection === 'cards' && !isTracking);
    return isGone ? 'priority' : requestedSection;
  };
  const planSection = getSection();

  const swipeRef = useRef<SwipeViewsHandle<PlanSection>>(null);
  const selectLockRef = useRef<PlanSelectLock | null>(null);
  const { confirm } = useActionModal();
  useLeaveQuestion(() => (selectLockRef.current?.count ?? 0) > 0);
  const sections = isTracking ? trackedSections : untrackedSections;

  const select = async (section: PlanSection) => {
    if (section === planSection) return;
    const lock = selectLockRef.current;
    if (lock) {
      const noun = PLAN_SELECT_WORDS.noun[lock.view];
      const isLeaving =
        lock.count === 0 ||
        (await confirm({
          title: PLAN_SELECT_WORDS.leaveTitle,
          message: PLAN_SELECT_WORDS.leaveBody(lock.count, noun),
          confirmText: PLAN_SELECT_WORDS.leave,
        }));
      if (!isLeaving) return;
      lock.exit();
    }
    swipeRef.current?.show(section);
  };

  return (
    <PlanSelectLockContext.Provider value={selectLockRef}>
      <SwipeViews
        ref={swipeRef}
        views={sections}
        current={planSection}
        onShow={showPlanSection}
        isPaused={() => selectLockRef.current !== null}
        className='space-y-4 [@media(max-height:599px)]:space-y-2'
        bodyClassName='space-y-4 [@media(max-height:599px)]:space-y-2'
        header={
          hasIncome && (
            <PlanOverview
              sections={sections}
              current={planSection}
              onSelect={(section) => void select(section)}
            />
          )
        }
        renderPeek={(section) => (
          <RunwayPreviewContext.Provider value>
            <SectionView section={section} />
          </RunwayPreviewContext.Provider>
        )}
      >
        {planSection === 'priority' && <ByPriorityView />}
        {planSection === 'envelopes' && <EnvelopesScreen />}
        {planSection === 'goals' && <GoalsScreen />}
        {planSection === 'horizon' && <HorizonScreen />}
        {planSection === 'bills' && <BillsScreen />}
        {planSection === 'cards' && <CardsScreen />}
        {planSection === 'income' && <IncomeScreen />}
      </SwipeViews>
    </PlanSelectLockContext.Provider>
  );
}

export default PlanScreen;
