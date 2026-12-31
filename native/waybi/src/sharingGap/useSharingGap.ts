import { useToast } from '@moondreams/native-ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import {
  getBatteryLog,
  getLastTrackedPoint,
  getSpotTimes,
  getTrackingStatus,
  isTrackingAvailable,
  markBattery,
  resumeTracking,
} from '../../modules/waybi-tracking';
import { useShowError } from '@/debug/DebugDetails';
import { loadSuggestionMemory, quietSpans } from '@/places/suggestionsStore';

import { alreadyTold, findGap, gapLogLine, type GapPhase, keptOnReturn, LOOK_BACK_MS, nextPhase, phaseAtOpen } from './gapModel';
import { keepGapMemory, loadGapMemory, markTold, toldToMs } from './gapStore';
import { useTrialGap } from './trialGap';

const TICK_MS = 1_000;
/** Enough of the battery log to reach back over a long stop. */
const SAVER_ROWS = 2_000;

/** When this phone kept its spots, the last one before `fromMs` too, so a stop longer than the look back still shows. */
function spotTimes(fromMs: number, nowMs: number): number[] {
  const times = getSpotTimes(fromMs, nowMs);
  const last = getLastTrackedPoint();
  return last && !times.includes(last.atMs) ? [...times, last.atMs] : times;
}

export type SharingGap = {
  /** The card above the people list: starting again, not back yet, or back with its times. */
  phase: GapPhase | null;
  /** Power saving is on now, and its card wasn't closed before. */
  isSaving: boolean;
  closeBack: () => void;
  closeSaving: () => void;
  startAgain: () => void;
};

/**
 * What the map says about sharing that stopped (Nova, Dec 29). Opening Waybi starts it again by itself
 * (src/tracking/useResumeOnOpen.ts); this says so, says when it's back and what was missed, and offers a button only
 * when it isn't. `sharesSpot` is whether any circle sees this person's spot now: with none (Hidden, on a break, only
 * Arrive & leave) nothing here shows.
 */
export function useSharingGap(input: {
  inFront: boolean;
  /** Null until this person's circles are read. */
  sharesSpot: boolean | null;
  /** The newest spot the server has from this phone. */
  sentMs: number | null;
  /** A permission is missing: its own banner says what to do, so these cards keep quiet. */
  isBlocked: boolean;
}): SharingGap {
  const { inFront, sharesSpot, sentMs, isBlocked } = input;
  const { addToast } = useToast();
  const showError = useShowError();
  const trial = useTrialGap();
  const [phase, setPhase] = useState<GapPhase | null>(null);
  const [saverOn, setSaverOn] = useState(false);
  const [savingClosed, setSavingClosed] = useState(true);
  const gapClosed = useRef(false);
  const works = Platform.OS === 'android' && isTrackingAvailable;

  // Each time Waybi comes to the front: whether sharing stopped since it was last open.
  const [opening, setOpening] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setPhase(keptOnReturn);
      setOpening((n) => n + 1);
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    // Only an opening counts: circles read again with Waybi in the background would find a stop nobody is there to see.
    if (!works || !sharesSpot || AppState.currentState !== 'active') return;
    let stopped = false;
    // Read before anything waits: the first new spot can come within a second or two.
    const nowMs = Date.now();
    let times: number[] = [];
    try {
      times = spotTimes(nowMs - LOOK_BACK_MS, nowMs);
    } catch (error) {
      console.warn('Waybi could not read when it last kept a spot', error);
    }
    void Promise.all([loadGapMemory(), loadSuggestionMemory()]).then(([kept, suggestions]) => {
      if (stopped) return;
      gapClosed.current = kept.gapClosed;
      setSavingClosed(kept.savingClosed);
      const oldest = times.length > 0 ? Math.min(...times) : nowMs;
      const gap = findGap({
        times,
        openedBeforeMs: kept.openedAtMs,
        nowMs,
        quiet: quietSpans(suggestions, nowMs),
        saverRows: getBatteryLog(oldest - LOOK_BACK_MS, SAVER_ROWS),
      });
      const found = phaseAtOpen(gap, kept.gapClosed, nowMs, toldToMs());
      // A stop that isn't over keeps its card.
      if (found) setPhase(found);
      // The run log says why, for a message nobody can explain (Nova, Dec 31).
      if (found && gap) markBattery(gapLogLine(found.kind, gap, nowMs, times.length)).catch(() => undefined);
      if (found?.kind === 'back') markTold(found.gap.toMs);
      void keepGapMemory({ openedAtMs: nowMs });
    });
    return () => {
      stopped = true;
    };
  }, [works, sharesSpot, opening]);

  // Whether power saving is on, read as the map comes to the front.
  useEffect(() => {
    if (!works || !inFront) return;
    const read = async () => {
      try {
        setSaverOn(getTrackingStatus().powerSave === true);
      } catch (error) {
        console.warn('Waybi could not read power saving', error);
      }
    };
    void read();
  }, [works, inFront, opening]);

  // Watched while it's starting or late, each second, until the server has a new spot.
  useEffect(() => {
    if (phase === null || phase.kind === 'back') return;
    const timer = setInterval(() => {
      const next = nextPhase(phase, sentMs, Date.now());
      if (next === phase) return;
      if (next.kind === 'back') {
        // A slow phone can tick again before the timer is gone: said once, then never for this stop.
        if (alreadyTold(next.gap, toldToMs())) {
          setPhase((now) => (now === phase ? null : now));
          return;
        }
        markTold(next.gap.toMs);
      }
      if (next.kind === 'back' && gapClosed.current) {
        // Someone who closed the card before gets one line that goes away by itself.
        setPhase(null);
        addToast({ title: "You're sharing again", type: 'success' });
      } else setPhase(next);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [phase, sentMs, addToast]);

  const closeBack = useCallback(() => {
    setPhase(null);
    gapClosed.current = true;
    void keepGapMemory({ gapClosed: true });
  }, []);
  const closeSaving = useCallback(() => {
    setSavingClosed(true);
    void keepGapMemory({ savingClosed: true });
  }, []);
  const startAgain = useCallback(() => {
    setPhase((now) => (now === null ? now : { kind: 'starting', gap: now.gap, sinceMs: Date.now() }));
    resumeTracking().catch((error: unknown) => showError("Couldn't start your location. Try again.", error));
  }, [showError]);

  const quiet = isBlocked || !sharesSpot;
  if (trial)
    return {
      phase: trial.kind === 'saving' ? null : trial,
      isSaving: trial.kind === 'saving',
      closeBack,
      closeSaving,
      startAgain,
    };
  return {
    phase: quiet ? null : phase,
    isSaving: !quiet && saverOn && !savingClosed,
    closeBack,
    closeSaving,
    startAgain,
  };
}
