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
import { requestPaydayWalk } from '@apps/runway/utils/paydaySteps';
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

interface CardDotsProps {
  ids: string[];
  index: number;
  onShow: (id: string) => void;
}

// One control for the whole strip: seven 40px targets would not fit side by side.
function CardDots({ ids, index, onShow }: CardDotsProps) {
  const position = HOME_CARD_WORDS.position(index + 1, ids.length);
  const showAt = (at: number) =>
    onShow(ids[Math.max(0, Math.min(ids.length - 1, at))]);
  return (
    <div
      role='group'
      aria-label={HOME_CARD_WORDS.group(position)}
      className='shrink-0'
    >
      <Button
        type='button'
        variant='base'
        size='stripped'
        className='flex h-10 min-w-24 items-center justify-center gap-2 px-3'
        aria-label={HOME_CARD_WORDS.step}
        onClick={(event) => {
          // A keyboard or screen reader press has no side, so it goes round.
          if (event.detail === 0) return onShow(ids[(index + 1) % ids.length]);
          const { left, width } = event.currentTarget.getBoundingClientRect();
          showAt(event.clientX < left + width / 2 ? index - 1 : index + 1);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          showAt(event.key === 'ArrowLeft' ? index - 1 : index + 1);
        }}
      >
        {ids.map((id, at) => (
          <span
            key={id}
            className={join(
              'block h-2 shrink-0 rounded-full',
              at === index ? 'bg-foreground w-5' : 'bg-foreground/20 w-2',
            )}
            aria-hidden='true'
          />
        ))}
        <span
          className='text-muted-foreground text-xs whitespace-nowrap tabular-nums'
          aria-hidden='true'
        >
          {position}
        </span>
      </Button>
    </div>
  );
}

function HomeCardRow({ onOpenDoneForYou }: HomeCardRowProps) {
  const uid = useAuth().user?.uid ?? null;
  const { addToast } = useToast();
  const { cards, why, isLoaded, close, undoClose } = useHomeCards();
  const canSeeDebug = useCanSeeDebugDetails();
  const networkStatus = useNetworkStatus();
  const { reconnect, busyId } = useReconnectLink();
  const {
    openDay,
    openView,
    openFixes,
    openMoreEntry,
    showTab,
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
    if (action.door === 'payday') {
      requestPaydayWalk(action.dayKey);
      return void openDay(action.dayKey);
    }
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
    if (action.door === 'bill') {
      return void showOnPlan('bills', { itemId: action.itemId });
    }
    if (door === 'needsHome') return void openView('needsHome');
    if (door === 'rules') return void openView('rules');
    if (door === 'fixes') return void openFixes();
    if (door === 'findRoom') return void openView('findRoom');
    if (door === 'freeToSpend') return void openView('freeToSpend');
    if (action.door === 'horizonShort') {
      return void showOnPlan('horizon', { itemId: action.itemId });
    }
    if (door === 'spend') return void showTab('spend');
    if (door === 'doneForYou') return onOpenDoneForYou();
    if (door === 'priorities') return void openMoreEntry('priorities');
    if (door === 'settings') {
      if (networkStatus !== 'offline') void close('settingsMoved');
      return void openMoreEntry('settings');
    }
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
    if (networkStatus === 'offline') {
      return void addToast({ title: HOME_CARD_WORDS.offline, type: 'info' });
    }
    const at = cards.findIndex((card) => card.id === id);
    if (id === current?.id) {
      const next = cards[at + 1]?.id ?? cards[at - 1]?.id ?? null;
      setCurrentId(next);
      focusAfterClose(next);
    }
    void close(id);
  };

  const closeCard = (id: string, title: string = HOME_CARD_WORDS.closed) => {
    dismiss(id);
    // Closing is a write the server must take, so offline nothing closed and there is nothing to undo.
    if (networkStatus === 'offline') return;
    addToast({
      title,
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
        isBusy={
          card.action.door === 'reconnect' && card.action.linkId === busyId
        }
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
              <div className='flex min-h-10 items-center justify-center'>
                {cards.length > 1 && (
                  <CardDots
                    ids={cards.map((card) => card.id)}
                    index={index}
                    onShow={show}
                  />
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
        onAskLater={(id) => closeCard(id, HOME_CARD_WORDS.lateAsked)}
      />
      {isWhyOpen && (
        <WhyTheseCards why={why} onClose={() => setIsWhyOpen(false)} />
      )}
    </>
  );
}

export default HomeCardRow;
