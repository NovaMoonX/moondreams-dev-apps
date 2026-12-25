import { Suspense, useEffect, useEffectEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { isPersonBusy } from '@/hooks/useDoneForYouToast';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { restartFirestoreConnection } from '@/lib/firebase/syncWatchdog';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { store, useAppSelector } from '@/store';
import MoneyInSheet from '@apps/runway/components/MoneyInSheet';
import { dayInZone } from '@apps/runway/engine/dates';
import { useRecapInput } from '@apps/runway/components/recap/useRecapInput';
import { HOME_CARD_WORDS, RECAP_WORDS } from '@apps/runway/constants';
import { RecapSheet } from '@apps/runway/lazyParts';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  buildRecap,
  createRecapHold,
  toRecapDay,
} from '@apps/runway/recap/buildRecap';
import {
  keepRecapDecision,
  keepRecapPass,
  readRecapDecision,
  readRecapPass,
  setRecapStatus,
} from '@apps/runway/recap/status';
import { readPlanFromServer } from '@apps/runway/store/listeners/planListener';
import type {
  RecapCard,
  RecapDoor,
  RecapNumber,
  RecapSnapshot,
} from '@apps/runway/recap/types';
import HomeCardSheets from '@apps/runway/screens/home/HomeCardSheets';
import PurchaseScreen from '@apps/runway/screens/spend/PurchaseScreen';
import { useRunHomeCard } from '@apps/runway/screens/home/useRunHomeCard';
import { keepRecap, setRecapOn } from '@apps/runway/store/actions/planActions';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import { formatDayTitle } from '@apps/runway/utils/dayTitle';
import type { HomeCardAction } from '@apps/runway/utils/homeCards';
import type { OpenPlan } from '@apps/runway/types';

// A one-time note waiting to open gets there first.
const LET_OTHERS_OPEN_MS = 900;
// Someone still on the tab a row opened after this long has moved on from the recap.
const STAYED_MS = 5 * 60_000;
const WATCH_MS = 250;
// Long enough for what a row opens to be on screen.
const LEAVE_TICKS = 16;

// A full-screen view counts too: a hidden tab's own is not marked open.
const isAway = () =>
  isPersonBusy() || document.documentElement.hasAttribute('data-subview-open');

// Past this, a phone that came back is treated as offline.
const SERVER_WAIT_MS = 8_000;
// A step back between tabs can still be in flight when its promise settles.
const TAB_CHECK_MS = 50;
const TAB_CHECKS = 40;

const lastTaken = (plan: OpenPlan) =>
  Math.max(0, ...(plan.recapSnapshots ?? []).map((entry) => entry.takenAt));

// The recap's own writes leave `updatedAt` alone, so its fields are compared too.
const hasHeard = (held: OpenPlan | null, server: OpenPlan) =>
  held !== null &&
  held.updatedAt >= server.updatedAt &&
  (held.recapSeenOn ?? 0) >= (server.recapSeenOn ?? 0) &&
  held.recapOffAt === server.recapOffAt &&
  lastTaken(held) >= lastTaken(server);

const pause = (ms: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, ms));

const until = async (
  isDone: () => boolean,
  checks: number,
): Promise<boolean> => {
  if (isDone()) return true;
  if (checks <= 0) return false;
  await pause(TAB_CHECK_MS);
  return until(isDone, checks - 1);
};

const hearFromServer = (uid: string) => {
  if (!navigator.onLine) return Promise.resolve(false);
  const hear = async () => {
    await restartFirestoreConnection();
    const server = await readPlanFromServer(
      uid,
      await getRunwayEncryption(uid),
    );
    if (server === null) return false;
    return until(
      () => hasHeard(store.getState().runway.plan, server),
      SERVER_WAIT_MS / TAB_CHECK_MS,
    );
  };
  return Promise.race([
    hear().catch(() => false),
    pause(SERVER_WAIT_MS).then(() => false),
  ]);
};

const isOnHome = () =>
  (new URLSearchParams(window.location.search).get('tab') ?? 'home') === 'home';

const isSameFigures = (a: RecapSnapshot, b: RecapSnapshot) =>
  JSON.stringify({ ...a, takenAt: 0 }) === JSON.stringify({ ...b, takenAt: 0 });

const toFirstName = (name: string | null | undefined) =>
  !name || name.includes('@') ? null : name.trim().split(/\s+/)[0];

const toClock = (at: number, now: number) =>
  new Date(at).toLocaleString('en-US', {
    ...(new Date(at).toDateString() === new Date(now).toDateString()
      ? {}
      : { weekday: 'short' }),
    hour: 'numeric',
    minute: '2-digit',
  });

interface RecapHostProps {
  isClear: boolean;
  /** Where the Done for you toast keeps what it last said, so what the recap says is not said again. */
  toastedKey: string;
  onOpenDoneForYou: () => void;
}

interface RecapPassProps extends RecapHostProps {
  isReturn: boolean;
  onGiveUp: () => void;
  /** Nothing more is wanted from this pass, so what it reads can be let go. */
  onFinished: () => void;
}

/** One look at the morning: decides once its figures are read, and shows the recap or drops it. */
function RecapPass({
  isClear,
  toastedKey,
  onOpenDoneForYou,
  onFinished,
  isReturn,
  onGiveUp,
}: RecapPassProps) {
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const { addToast } = useToast();
  const { isScrambled } = useValuesHidden();
  const isOffline = useNetworkStatus() === 'offline';
  const { showTab, openView, openDay, openMoreEntry } = useRunwayUrlState();
  const [purchaseId, setPurchaseId] = useState<string | null>(null);
  const openedDeposit = useAppSelector(
    (state) =>
      state.runway.purchases.find(
        (purchase) =>
          purchase.id === purchaseId &&
          (purchase.needsHome || purchase.incomeDayId !== null),
      ) ?? null,
  );
  const { input, cards, close, nextPay, isFromBank, snapshot } =
    useRecapInput();
  const [openedOn] = useState(() => readRecapDecision(uid)?.on ?? null);
  const [openedAt, setOpenedAt] = useState<number | null>(null);
  const [isSheetHere, setIsSheetHere] = useState(false);
  const [isClosed, setIsClosed] = useState(false);
  const [sheetAction, setSheetAction] = useState<HomeCardAction | null>(null);
  const isKept = useRef(false);
  const isDecided = useRef(false);
  const isTouched = useRef(false);
  const [holdRecap] = useState(() => createRecapHold<typeof cards>());
  const [isTurningOff, setIsTurningOff] = useState(false);
  const [isFresh, setIsFresh] = useState(!isReturn);
  const [scrollTop, setScrollTop] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  // A tap still has its door to run, a sheet it opened to hold, or a way back to wait for.
  const held = useRef({
    isRunning: false,
    hasSheet: false,
    isClosed: false,
    watch: 0,
  });
  useEffect(() => {
    const current = held.current;
    return () => window.clearInterval(current.watch);
  }, []);

  const { why } = buildRecap({ ...input, openedOn });
  const latest = useRef({
    input,
    cards,
    snapshot,
    why,
    isScrambled,
    isClear,
    onFinished,
    onGiveUp,
  });
  useEffect(() => {
    latest.current = {
      input,
      cards,
      snapshot,
      why,
      isScrambled,
      isClear,
      onFinished,
      onGiveUp,
    };
  });

  const release = () => {
    const { isRunning, hasSheet, isClosed: isShut, watch } = held.current;
    if (isShut && !isRunning && !hasSheet && watch === 0) {
      latest.current.onFinished();
    }
  };

  // Several pays that never came are asked about one after another.
  const queue = useRef<{ next: HomeCardAction[]; isAnswered: boolean }>({
    next: [],
    isAnswered: false,
  });

  const takeNext = () => {
    const { next, isAnswered } = queue.current;
    if (sheetAction?.door !== 'latePay') return null;
    const isStillLate = latest.current.cards.some(
      (card) =>
        card.action.door === 'latePay' &&
        card.action.dayKey === sheetAction.dayKey,
    );
    if (!isAnswered && isStillLate) return null;
    queue.current = { next: next.slice(1), isAnswered: false };
    return next[0] ?? null;
  };

  const showSheet = (requested: HomeCardAction | null) => {
    const next = requested ?? takeNext();
    held.current.hasSheet = next !== null;
    setSheetAction(next);
    release();
  };

  const openNeed = (need: RecapCard) => {
    queue.current = { next: need.next ?? [], isAnswered: false };
    if (need.action) return open(need.action);
    act(() => void showTab('home'));
  };

  const { run } = useRunHomeCard({
    close,
    onOpenAsk: () => {},
    onOpenDoneForYou,
    onOpenSheet: showSheet,
  });

  // Over the screen the recap was on, so one Back returns to it.
  const showPurchase = (id: string | null) => {
    held.current.hasSheet = id !== null;
    setPurchaseId(id);
    release();
  };

  useEffect(() => {
    setRecapStatus('pending');
  }, []);

  // A return decides seconds later, never over someone already doing something.
  useEffect(() => {
    if (!isReturn) return;
    const touch = () => {
      isTouched.current = true;
    };
    const events = ['pointerdown', 'keydown', 'input'] as const;
    events.forEach((name) => window.addEventListener(name, touch, true));
    return () =>
      events.forEach((name) => window.removeEventListener(name, touch, true));
  }, [isReturn]);

  const keepFigures = useEffectEvent(() => {
    if (isKept.current || isScrambled || isOffline) return;
    isKept.current = true;
    const { snapshot: figures, input: now } = latest.current;
    const stored = now.snapshots.find((entry) => entry.on === figures.on);
    if (stored && isSameFigures(stored, figures)) return;
    getRunwayEncryption(uid)
      .then((encryption) => keepRecap(uid, encryption, figures, null))
      .catch((error: unknown) =>
        console.error('Today’s figures were not kept', error),
      );
  });

  useEffect(() => {
    if (!isReturn) return;
    const run = { isCurrent: true };
    void hearFromServer(uid).then((isHeard) => {
      if (!run.isCurrent) return;
      if (isHeard) return setIsFresh(true);
      setRecapStatus('done');
      latest.current.onGiveUp();
    });
    return () => {
      run.isCurrent = false;
    };
  }, [isReturn, uid]);

  // It opens by itself, so it waits for its file and never opens empty.
  useEffect(() => {
    void RecapSheet.preload().then((isHere) => {
      if (isHere) return setIsSheetHere(true);
      setRecapStatus('done');
    });
  }, []);

  useEffect(() => {
    // Records read for a newly confirmed day flip the input back and forth; one look per pass.
    if (!isFresh || !input.isLoaded || !isSheetHere || isDecided.current)
      return;
    const decide = () => {
      isDecided.current = true;
      const current = latest.current;
      if (isTouched.current) {
        // Nothing is marked or kept, so the next return looks again.
        setRecapStatus('done');
        current.onGiveUp();
        return;
      }
      if (isReturn) keepFigures();
      const now = Date.now();
      const today = dayInZone(now, null);
      const day = toRecapDay(now, null);
      const decision = buildRecap({ ...current.input, openedOn, now });
      const isBlocked = decision.isShown && (!current.isClear || isAway());
      keepRecapPass(`${uid}:${day}`);
      keepRecapDecision(uid, {
        // Dropped for this load only, so the next open this morning still has it.
        on: isBlocked ? (openedOn ?? 0) : day,
        at: now,
        why: isBlocked
          ? ['Dropped: busy elsewhere', ...decision.why]
          : decision.why,
      });
      if (!decision.isShown || isBlocked) {
        setRecapStatus('done');
        current.onFinished();
        return;
      }
      setOpenedAt(now);
      setRecapStatus('open');
      if (current.cards.some((card) => card.kind === 'doneForYou')) {
        try {
          localStorage.setItem(toastedKey, String(now));
        } catch {
          // Without storage the toast may say it once more.
        }
      }
      if (current.isScrambled) return;
      getRunwayEncryption(uid)
        .then((encryption) =>
          keepRecap(uid, encryption, current.snapshot, today),
        )
        .catch((error: unknown) =>
          console.error('The recap was not marked seen', error),
        );
    };
    const timer = window.setTimeout(decide, LET_OTHERS_OPEN_MS);
    return () => window.clearTimeout(timer);
  }, [
    isFresh,
    isReturn,
    input.isLoaded,
    isSheetHere,
    openedOn,
    uid,
    toastedKey,
  ]);

  // A return keeps them once it has decided, when it knows nobody was busy.
  const canKeep = !isReturn && input.isLoaded && !isScrambled && !isOffline;
  useEffect(() => {
    if (canKeep) keepFigures();
  }, [canKeep]);

  const finish = () => {
    setIsClosed(true);
    setRecapStatus('done');
    held.current.isClosed = true;
    release();
  };

  const act = (door: () => void | Promise<void>) => {
    held.current.isRunning = true;
    afterBackLayersClose(() => {
      void Promise.resolve(door()).then(() => {
        held.current.isRunning = false;
        release();
      });
    });
  };

  // Back from what a row opened lands where the recap was, so it opens there again.
  const visit = (door: () => void, prepare?: () => Promise<void>) =>
    act(async () => {
      if (prepare) await prepare();
      const from = window.location.href;
      const seen = {
        ticks: 0,
        isGone: false,
        clear: 0,
        landed: null as { href: string; at: number } | null,
      };
      const stop = () => {
        window.clearInterval(held.current.watch);
        held.current.watch = 0;
      };
      const check = () => {
        // Yesterday's recap is never brought back.
        const now = toRecapDay(Date.now(), null);
        if (openedAt !== null && now !== toRecapDay(openedAt, null)) {
          stop();
          return release();
        }
        const isClearNow = latest.current.isClear && !isAway();
        const isBack = isClearNow && window.location.href === from;
        if (!seen.isGone) {
          seen.isGone = !isBack;
          seen.ticks += 1;
          if (seen.isGone || seen.ticks < LEAVE_TICKS) return;
          stop();
          return release();
        }
        seen.clear = isClearNow ? seen.clear + 1 : 0;
        if (seen.clear < 2) return;
        // A row that opens a tab leaves nothing on top, so Back from there is still waited for.
        if (!isBack) {
          seen.landed ??= { href: window.location.href, at: Date.now() };
          const isStaying = Date.now() - seen.landed.at > STAYED_MS;
          if (window.location.href === seen.landed.href && !isStaying) return;
        }
        stop();
        if (!isBack) return release();
        held.current.isClosed = false;
        setIsClosed(false);
        setRecapStatus('open');
      };
      held.current.watch = window.setInterval(check, WATCH_MS);
      door();
    });

  const save = async (isOn: boolean) => {
    const failed = isOn ? RECAP_WORDS.turnOnFailed : RECAP_WORDS.turnOffFailed;
    try {
      // A transaction only gives up after a long wait with no connection.
      if (!navigator.onLine || isOffline) throw new Error(failed);
      await setRecapOn(uid, await getRunwayEncryption(uid), isOn);
      return true;
    } catch (error) {
      console.error('The recap setting did not save', error);
      addToast({ title: failed, type: 'error' });
      return false;
    }
  };

  const turnOff = async () => {
    if (isTurningOff) return;
    setIsTurningOff(true);
    const isSaved = await save(false);
    setIsTurningOff(false);
    if (!isSaved) return;
    // A row opened while this saved must not bring the recap back.
    window.clearInterval(held.current.watch);
    held.current.watch = 0;
    finish();
    addToast({
      title: RECAP_WORDS.turnedOff,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: { label: HOME_CARD_WORDS.undo, onClick: () => void save(true) },
    });
  };

  const open = (action: RecapDoor) => {
    if (action.door === 'purchase') {
      return visit(() => showPurchase(action.purchaseId));
    }
    if (action.door === 'history') {
      return visit(() => void openMoreEntry('changeLog'));
    }
    if (action.door !== 'fixes') return visit(() => run(action));
    // The list of fixes is only on Home.
    visit(
      // Its Back entry has to be pushed before the address says it is open, or Back lands on it still open.
      () => flushSync(() => run(action)),
      async () => {
        if (isOnHome()) return;
        void showTab('home');
        await until(isOnHome, TAB_CHECKS);
      },
    );
  };

  const openNumber = (id: RecapNumber['id']) =>
    visit(() => {
      if (id === 'nextPay') return void (nextPay && openDay(nextPay.dayKey));
      if (id === 'all' && isFromBank) {
        return void openMoreEntry('accounts');
      }
      void openView('freeToSpend');
    });

  const isOpen = openedAt !== null && !isClosed;
  const drawn = holdRecap(input, cards);
  const recap =
    openedAt === null
      ? null
      : buildRecap({
          ...drawn.input,
          isOn: true,
          seenOn: null,
          openedOn: null,
          now: openedAt,
        });
  const lastKept = Math.max(
    0,
    ...drawn.input.snapshots.map((entry) => entry.takenAt),
  );

  return (
    <>
      {isOpen && recap && (
        <Suspense fallback={null}>
          <RecapSheet
            recap={recap}
            cards={drawn.cards}
            greeting={RECAP_WORDS.greeting(toFirstName(user?.displayName))}
            date={formatDayTitle(dayInZone(openedAt, null))}
            asOf={
              isOffline && lastKept > 0
                ? RECAP_WORDS.asOf(toClock(lastKept, openedAt))
                : null
            }
            sorted={
              drawn.cards.find((card) => card.kind === 'doneForYou') ?? null
            }
            isExpanded={isExpanded}
            onExpand={() => setIsExpanded(true)}
            scrollTop={scrollTop}
            onScrolled={setScrollTop}
            onClose={finish}
            onTurnOff={() => void turnOff()}
            isTurningOff={isTurningOff}
            onOpenCard={(card) => open(card.action)}
            onOpenNeed={openNeed}
            onOpenChange={open}
            onOpenNumber={openNumber}
          />
        </Suspense>
      )}
      {openedDeposit !== null && (
        <MoneyInSheet
          key={openedDeposit.id}
          purchase={openedDeposit}
          onClose={() => showPurchase(null)}
        />
      )}
      {purchaseId !== null && openedDeposit === null && (
        <PurchaseScreen
          key={purchaseId}
          purchaseId={purchaseId}
          onOpen={showPurchase}
          onClose={() => showPurchase(null)}
        />
      )}
      <HomeCardSheets
        open={sheetAction}
        more={[]}
        onRun={run}
        onChange={showSheet}
        onDismiss={(id) => void close(id)}
        onAskLater={(id) => {
          queue.current.isAnswered = true;
          void close(id);
        }}
      />
    </>
  );
}

/** Looks at the morning when Runway loads and when it comes back into view on a new day. */
function RecapHost(props: RecapHostProps) {
  const uid = useAuth().user?.uid ?? '';
  const [pass, setPass] = useState(() => {
    const day = toRecapDay(Date.now(), null);
    return { day, isOn: readRecapPass() !== `${uid}:${day}`, isReturn: false };
  });

  useEffect(() => {
    if (!pass.isOn) setRecapStatus('done');
  }, [pass.isOn]);

  useEffect(() => {
    const look = () => {
      if (document.visibilityState !== 'visible') return;
      const day = toRecapDay(Date.now(), null);
      setPass((current) =>
        current.day === day ? current : { day, isOn: true, isReturn: true },
      );
    };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);

  if (!pass.isOn) return null;
  return (
    <RecapPass
      key={pass.day}
      {...props}
      isReturn={pass.isReturn}
      onGiveUp={() => setPass({ day: 0, isOn: false, isReturn: true })}
      onFinished={() => setPass((current) => ({ ...current, isOn: false }))}
    />
  );
}

export default RecapHost;
