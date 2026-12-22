import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import SwipeViews from '@/components/SwipeViews';
import { useAuth } from '@/hooks/useAuth';
import { useKeptHeight } from '@/hooks/useKeptHeight';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useCanSeeDebugDetails } from '@lib/debugProfiles/useCanSeeDebugDetails';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { HOME_CARD_WORDS } from '@apps/runway/constants';
import { useHomeCards } from '@apps/runway/hooks/useHomeCards';
import { useReconnectLink } from '@apps/runway/hooks/useReconnectLink';
import HomeCard from '@apps/runway/screens/home/HomeCard';
import HomeCardSheets from '@apps/runway/screens/home/HomeCardSheets';
import WhyTheseCards from '@apps/runway/screens/home/WhyTheseCards';
import type { HomeCardAction } from '@apps/runway/utils/homeCards';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

const PLAN_SECTION_BY_DRAFT = {
  bill: 'bills',
  envelope: 'envelopes',
  goal: 'goals',
  income: 'income',
  card: 'cards',
} as const;

const focusAfterClose = (nextId: string | null) =>
  requestAnimationFrame(() => {
    const next = nextId
      ? document.querySelector<HTMLElement>(
          `[data-home-card="${CSS.escape(nextId)}"]`,
        )
      : document.querySelector<HTMLElement>('[data-money-card]');
    next?.focus({ preventScroll: true });
  });

interface HomeCardRowProps {
  onOpenDoneForYou: () => void;
}

/** What waits on the person, one card at a time, with the doors the cards open. */
function HomeCardRow({ onOpenDoneForYou }: HomeCardRowProps) {
  const uid = useAuth().user?.uid ?? null;
  const { addToast } = useToast();
  const { cards, why, isLoaded, close, undoClose } = useHomeCards();
  const canSeeDebug = useCanSeeDebugDetails();
  const networkStatus = useNetworkStatus();
  const { reconnect } = useReconnectLink();
  const {
    openDay,
    openView,
    openFixes,
    openAllDue,
    openMoreEntry,
    showTab,
    showPlanSection,
    showOnPlan,
    showAddOnTab,
  } = useRunwayUrlState();
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [lastIndex, setLastIndex] = useState(0);
  const [open, setOpen] = useState<HomeCardAction | null>(null);
  const [isWhyOpen, setIsWhyOpen] = useState(false);
  const { ref, minHeight } = useKeptHeight(
    uid === null ? null : `runway.homeCardsHeight.${uid}`,
    isLoaded,
  );

  const found = cards.findIndex((card) => card.id === currentId);
  const index =
    found >= 0 ? found : Math.max(0, Math.min(lastIndex, cards.length - 1));
  const current = cards[index] ?? null;
  const more = cards.find((card) => card.id === 'more')?.more ?? [];

  const show = (id: string) => {
    setCurrentId(id);
    setLastIndex(cards.findIndex((card) => card.id === id));
  };

  const run = (action: HomeCardAction) => {
    const { door } = action;
    if (action.door === 'day') return void openDay(action.dayKey);
    if (action.door === 'reconnect') {
      if (networkStatus === 'offline') {
        return void addToast({ title: HOME_CARD_WORDS.offline, type: 'info' });
      }
      return void reconnect(action.linkId, action.bank, {
        isQuietWhenBack: true,
      }).then((isBack) => {
        if (isBack)
          addToast({
            title: HOME_CARD_WORDS.reconnected(action.bank),
            type: 'success',
          });
      });
    }
    if (door === 'billsDue') {
      showPlanSection('bills');
      showTab('plan');
      return void openAllDue();
    }
    if (door === 'needsHome') return void openView('needsHome');
    if (door === 'rules') return void openView('rules');
    if (door === 'fixes') return void openFixes();
    if (action.door === 'horizonShort') {
      return void showOnPlan('horizon', { itemId: action.itemId });
    }
    if (door === 'spend') return void showTab('spend');
    if (door === 'doneForYou') return onOpenDoneForYou();
    if (door === 'priorities') return void openMoreEntry('priorities');
    if (door === 'settings') return void openMoreEntry('settings');
    if (action.door === 'draft' && action.kind !== 'purchase') {
      const { kind } = action;
      if (kind === 'expense' || kind === 'expectedIncome') {
        return void showAddOnTab(kind, 'days');
      }
      return void showAddOnTab(kind, 'plan', PLAN_SECTION_BY_DRAFT[kind]);
    }
    setOpen(action);
  };

  const dismiss = (id: string) => {
    const next =
      cards[index + 1]?.id ?? (index > 0 ? cards[index - 1].id : null);
    setCurrentId(next);
    void close(id);
    focusAfterClose(next);
  };

  const closeCard = (id: string) => {
    dismiss(id);
    addToast({
      title: HOME_CARD_WORDS.closed,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: HOME_CARD_WORDS.undo,
        onClick: () => {
          setCurrentId(id);
          void undoClose(id);
        },
      },
    });
  };

  const renderCard = (id: string) => {
    const card = cards.find((entry) => entry.id === id);
    if (!card) return null;
    return (
      <HomeCard
        card={card}
        onOpen={() => run(card.action)}
        onClose={
          card.closeIds.length > 0 && card.need === 'know'
            ? () => closeCard(card.id)
            : null
        }
      />
    );
  };

  return (
    <>
      <div
        ref={ref}
        style={{ minHeight: isLoaded ? undefined : minHeight }}
        className={join(isLoaded && !current && !canSeeDebug && 'hidden')}
      >
        {isLoaded && (
          <section aria-label={HOME_CARD_WORDS.rowLabel}>
            {current && (
              <SwipeViews
                views={cards.map((card) => card.id)}
                current={current.id}
                onShow={show}
                renderPeek={renderCard}
              >
                {renderCard(current.id)}
              </SwipeViews>
            )}
            {(cards.length > 1 || canSeeDebug) && (
              <div className='flex min-h-8 items-center justify-center'>
                {cards.length > 1 &&
                  cards.map((card, at) => (
                    <Button
                      key={card.id}
                      type='button'
                      variant='base'
                      size='stripped'
                      className="relative flex h-8 items-center px-1 after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']"
                      aria-label={HOME_CARD_WORDS.position(
                        at + 1,
                        cards.length,
                      )}
                      aria-current={at === index}
                      onClick={() => show(card.id)}
                    >
                      <span
                        className={join(
                          'block h-2 rounded-full',
                          at === index
                            ? 'bg-foreground w-5'
                            : 'bg-foreground/20 w-2',
                        )}
                      />
                    </Button>
                  ))}
                {cards.length > 1 && (
                  <span className='text-muted-foreground ml-2 text-xs tabular-nums'>
                    {HOME_CARD_WORDS.position(index + 1, cards.length)}
                  </span>
                )}
                {canSeeDebug && (
                  <Button
                    type='button'
                    variant='link'
                    size='sm'
                    className='text-muted-foreground! ml-2 text-xs'
                    onClick={() => setIsWhyOpen(true)}
                  >
                    {HOME_CARD_WORDS.why}
                  </Button>
                )}
              </div>
            )}
          </section>
        )}
      </div>
      <HomeCardSheets
        open={open}
        more={more}
        onRun={run}
        onChange={setOpen}
        onDismiss={dismiss}
      />
      {isWhyOpen && (
        <WhyTheseCards why={why} onClose={() => setIsWhyOpen(false)} />
      )}
    </>
  );
}

export default HomeCardRow;
