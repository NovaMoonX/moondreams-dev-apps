import { useEffect, useRef, useState } from 'react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { hasDialogOnTop } from '@/utils/dialogUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { dayInZone } from '@apps/runway/engine/dates';
import RecapSheet from '@apps/runway/components/recap/RecapSheet';
import { useRecapInput } from '@apps/runway/components/recap/useRecapInput';
import { RECAP_WORDS } from '@apps/runway/constants';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { buildRecap } from '@apps/runway/recap/buildRecap';
import {
  keepRecapDecision,
  readRecapDecision,
  setRecapStatus,
} from '@apps/runway/recap/status';
import type { RecapNumber, RecapSnapshot } from '@apps/runway/recap/types';
import HomeCardSheets from '@apps/runway/screens/home/HomeCardSheets';
import { useRunHomeCard } from '@apps/runway/screens/home/useRunHomeCard';
import { keepRecap, setRecapOn } from '@apps/runway/store/actions/planActions';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import { formatDayTitle } from '@apps/runway/utils/dayTitle';
import type { HomeCard, HomeCardAction } from '@apps/runway/utils/homeCards';

// A one-time note waiting to open gets there first.
const LET_OTHERS_OPEN_MS = 900;
const RECHECK_MS = 400;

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

function RecapHost({ isClear, toastedKey, onOpenDoneForYou }: RecapHostProps) {
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const { addToast } = useToast();
  const { isScrambled } = useValuesHidden();
  const isOffline = useNetworkStatus() === 'offline';
  const { showTab, openView, openDay, openMoreEntry } = useRunwayUrlState();
  const { input, cards, close, nextPay, isFromBank, snapshot } =
    useRecapInput();
  const [openedOn] = useState(() => readRecapDecision(uid)?.on ?? null);
  const [openedAt, setOpenedAt] = useState<number | null>(null);
  const [isClosed, setIsClosed] = useState(false);
  const [sheetAction, setSheetAction] = useState<HomeCardAction | null>(null);
  const isKept = useRef(false);

  const decision = buildRecap({ ...input, openedOn });
  const latest = useRef({ input, snapshot, why: decision.why, isScrambled });
  useEffect(() => {
    latest.current = { input, snapshot, why: decision.why, isScrambled };
  });

  const { run } = useRunHomeCard({
    close,
    onOpenAsk: () => {},
    onOpenDoneForYou,
    onOpenSheet: setSheetAction,
  });

  const isDue = decision.isShown && openedAt === null;
  const isDecidedHidden =
    openedAt === null &&
    decision.hiddenReason !== null &&
    decision.hiddenReason !== 'loading';

  useEffect(() => {
    if (!input.isLoaded || !isDecidedHidden) return;
    setRecapStatus('done');
    keepRecapDecision(uid, {
      on: dayInZone(Date.now(), null),
      at: Date.now(),
      why: latest.current.why,
    });
  }, [input.isLoaded, isDecidedHidden, uid]);

  useEffect(() => {
    if (!isDue || !isClear) return;
    const open = () => {
      if (hasDialogOnTop()) return;
      window.clearInterval(timer.every);
      const { snapshot: figures, why, isScrambled: isMadeUp } = latest.current;
      const now = Date.now();
      const today = dayInZone(now, null);
      setOpenedAt(now);
      setRecapStatus('open');
      keepRecapDecision(uid, { on: today, at: now, why });
      try {
        localStorage.setItem(toastedKey, String(now));
      } catch {
        // Without storage the toast may say it once more.
      }
      if (isMadeUp) return;
      getRunwayEncryption(uid)
        .then((encryption) => keepRecap(uid, encryption, figures, today))
        .catch((error: unknown) =>
          console.error('The recap was not marked seen', error),
        );
    };
    const timer = { first: 0, every: 0 };
    timer.first = window.setTimeout(() => {
      timer.every = window.setInterval(open, RECHECK_MS);
    }, LET_OTHERS_OPEN_MS);
    return () => {
      window.clearTimeout(timer.first);
      window.clearInterval(timer.every);
    };
  }, [isDue, isClear, uid, toastedKey]);

  const canKeep = input.isLoaded && !isScrambled && !isOffline;
  useEffect(() => {
    if (!canKeep || isKept.current) return;
    isKept.current = true;
    const { snapshot: figures, input: now } = latest.current;
    const stored = now.snapshots.find((entry) => entry.on === figures.on);
    if (stored && isSameFigures(stored, figures)) return;
    getRunwayEncryption(uid)
      .then((encryption) => keepRecap(uid, encryption, figures, null))
      .catch((error: unknown) =>
        console.error('Today’s figures were not kept', error),
      );
  }, [canKeep, uid]);

  const finish = () => {
    setIsClosed(true);
    setRecapStatus('done');
  };

  const turnOff = async () => {
    finish();
    try {
      await setRecapOn(uid, await getRunwayEncryption(uid), false);
      addToast({ title: RECAP_WORDS.turnedOff, type: 'success' });
    } catch (error) {
      addToast({
        title: getErrorMessage(error, 'The setting did not save.'),
        type: 'error',
      });
    }
  };

  const openNumber = (id: RecapNumber['id']) =>
    afterBackLayersClose(() => {
      if (id === 'nextPay') return void (nextPay && openDay(nextPay.dayKey));
      if (id === 'all' && isFromBank) {
        return void openMoreEntry('accounts');
      }
      void openView('freeToSpend');
    });

  const openCard = (card: HomeCard) =>
    afterBackLayersClose(() => run(card.action));

  const isOpen = openedAt !== null && !isClosed;
  const recap =
    openedAt === null
      ? null
      : buildRecap({
          ...input,
          isOn: true,
          seenOn: null,
          openedOn: null,
          now: openedAt,
        });
  const lastKept = Math.max(
    0,
    ...input.snapshots.map((entry) => entry.takenAt),
  );

  return (
    <>
      {isOpen && recap && (
        <RecapSheet
          recap={recap}
          cards={cards}
          greeting={RECAP_WORDS.greeting(toFirstName(user?.displayName))}
          date={formatDayTitle(dayInZone(openedAt, null))}
          asOf={
            isOffline && lastKept > 0
              ? RECAP_WORDS.asOf(toClock(lastKept, openedAt))
              : null
          }
          sorted={cards.find((card) => card.kind === 'doneForYou') ?? null}
          onClose={finish}
          onTurnOff={() => void turnOff()}
          onOpenCard={openCard}
          onOpenHome={() => afterBackLayersClose(() => void showTab('home'))}
          onOpenNumber={openNumber}
        />
      )}
      <HomeCardSheets
        open={sheetAction}
        more={[]}
        onRun={run}
        onChange={setSheetAction}
        onDismiss={(id) => void close(id)}
        onAskLater={(id) => void close(id)}
      />
    </>
  );
}

export default RecapHost;
