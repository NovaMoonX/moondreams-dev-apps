import { useCallback, useRef, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import SwipeViews from '@/components/SwipeViews';
import { useAuth } from '@/hooks/useAuth';
import { useKeptHeight } from '@/hooks/useKeptHeight';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useCanSeeDebugDetails } from '@lib/debugProfiles/useCanSeeDebugDetails';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { CARD_WORDS, HOME_CARD_WORDS } from '@apps/runway/constants';
import { useAskOpener } from '@apps/runway/components/ask/useAskOpener';
import { useHomeCards } from '@apps/runway/hooks/useHomeCards';
import HomeCard from '@apps/runway/screens/home/HomeCard';
import HomeCardSheets from '@apps/runway/screens/home/HomeCardSheets';
import { useHomeCardAct } from '@apps/runway/screens/home/useHomeCardAct';
import { useRunHomeCard } from '@apps/runway/screens/home/useRunHomeCard';
import WhyTheseCards from '@apps/runway/screens/home/WhyTheseCards';
import type {
  HomeCard as HomeCardData,
  HomeCardAction,
} from '@apps/runway/utils/homeCards';

// The next card lands under the finger, so a second quick tap must not act on it.
const ACT_PAUSE_MS = 700;
const SLIDE_MS = 220;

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
  const home = useHomeCards();
  const { why, isLoaded, close, undoClose } = home;
  const [actedIds, setActedIds] = useState<ReadonlySet<string>>(new Set());
  const [leaving, setLeaving] = useState<HomeCardData | null>(null);
  const isActLocked = useRef(false);
  const act = useHomeCardAct();
  const cards = home.cards.filter((card) => !actedIds.has(card.id));
  const slideAway = useCallback((node: HTMLDivElement | null) => {
    const slide = node?.animate(
      [
        { transform: 'translateX(0)', opacity: 1 },
        { transform: 'translateX(-100%)', opacity: 0 },
      ],
      { duration: SLIDE_MS, easing: 'ease-in', fill: 'forwards' },
    );
    if (slide) slide.onfinish = () => setLeaving(null);
  }, []);
  const canSeeDebug = useCanSeeDebugDetails();
  const networkStatus = useNetworkStatus();
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [lastIndex, setLastIndex] = useState(0);
  const [open, setOpen] = useState<HomeCardAction | null>(null);
  const [isWhyOpen, setIsWhyOpen] = useState(false);
  const ask = useAskOpener('home', 'card');
  const { run, busyId } = useRunHomeCard({
    close,
    onOpenAsk: ask.open,
    onOpenDoneForYou,
    onOpenSheet: setOpen,
  });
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

  const actOn = (card: HomeCardData) => {
    if (!card.act || isActLocked.current) return;
    if (card.act.kind === 'cardPaid' && networkStatus === 'offline') {
      return void addToast({ title: CARD_WORDS.offline, type: 'error' });
    }
    isActLocked.current = true;
    setTimeout(() => {
      isActLocked.current = false;
    }, ACT_PAUSE_MS);
    const at = cards.findIndex((entry) => entry.id === card.id);
    const next = cards[at + 1]?.id ?? cards[at - 1]?.id ?? null;
    setCurrentId(next);
    setActedIds((ids) => new Set(ids).add(card.id));
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setLeaving(card);
    }
    focusAfterClose(next);
    const release = () =>
      setActedIds(
        (ids) => new Set(Array.from(ids).filter((id) => id !== card.id)),
      );
    const todo = card.act;
    const comeBack = () => {
      setCurrentId(card.id);
      release();
    };
    // After paint, so the next card shows before the write's work starts.
    requestAnimationFrame(() =>
      setTimeout(() => void act(todo, { release, comeBack })),
    );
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
        onAct={() => actOn(card)}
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
        className={join(
          isLoaded && !current && !leaving && !canSeeDebug && 'hidden',
        )}
      >
        {isLoaded && (
          <section aria-label={HOME_CARD_WORDS.rowLabel} className='relative'>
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
            {leaving && (
              <div
                ref={slideAway}
                className='pointer-events-none absolute inset-x-0 top-0 z-10'
                aria-hidden='true'
                inert
              >
                <HomeCard card={leaving} onOpen={() => {}} onClose={null} />
              </div>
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
      {ask.sheet}
      {isWhyOpen && (
        <WhyTheseCards why={why} onClose={() => setIsWhyOpen(false)} />
      )}
    </>
  );
}

export default HomeCardRow;
