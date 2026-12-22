import { useEffect, useMemo, useSyncExternalStore } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import {
  clearFormDraft,
  getKeptFormDraftsVersion,
  readFormDraft,
  subscribeKeptFormDrafts,
  writeFormDraft,
} from '@lib/app/formDrafts';
import { clearFallback, reportFallback } from '@lib/fallbacks/fallbacks';
import { FORM_DRAFT_PREFIX } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { setSetupAnswers } from '@apps/runway/store/actions/planActions';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectBills,
  selectEnvelopes,
  selectGoals,
  selectIsPlanItemsLoaded,
  selectResolvedPlan,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  EMPTY_SETUP_ANSWERS,
  SETUP_STORAGE_KEY,
  fromPlanIncomes,
  parseSetupAnswers,
  readDeviceSetup,
  type SetupAnswers,
} from '@apps/runway/utils/setupAnswers';
import {
  START_DRAFT_KEY,
  clearStartDraft,
} from '@apps/runway/utils/startDraft';

/** `kept`: the latest answers are on this device only (always so when signed out). */
export type SetupStatus = 'loading' | 'saved' | 'saving' | 'kept';

const DRAFT_KEY = `${FORM_DRAFT_PREFIX}setup`;
const FALLBACK_KEY = 'runway.setup.save';

const listeners = new Set<() => void>();
const version = { current: 0 };
/** Signed-in answers the sealed draft could not take yet. */
const held = new Map<string, SetupAnswers>();
const flights = new Map<string, Promise<boolean>>();
/** The signed-out answers when the browser refuses storage. */
const memory: { current: string | null } = { current: null };

const announce = () => {
  version.current += 1;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  const unsubscribe = subscribeKeptFormDrafts(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    unsubscribe();
    window.removeEventListener('storage', listener);
  };
};

const getSnapshot = () => `${version.current}:${getKeptFormDraftsVersion()}`;

const readRaw = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const stamp = (answers: SetupAnswers, previous: number): SetupAnswers => ({
  ...answers,
  savedAt: Math.max(Date.now(), previous + 1),
});

const writeDevice = (answers: SetupAnswers) => {
  const raw = JSON.stringify(answers);
  try {
    window.localStorage.setItem(SETUP_STORAGE_KEY, raw);
    memory.current = null;
  } catch {
    memory.current = raw;
  }
  clearStartDraft();
  announce();
};

const clearDevice = () => {
  memory.current = null;
  try {
    window.localStorage.removeItem(SETUP_STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
  clearStartDraft();
  announce();
};

/** Parsed drafts by their stored object, so an unchanged draft stays the same object between renders. */
const opened = new WeakMap<object, SetupAnswers | null>();

const readLocal = (uid: string): SetupAnswers | null => {
  const kept = held.get(uid);
  if (kept) return kept;
  const draft = readFormDraft(uid, DRAFT_KEY, null);
  if (typeof draft !== 'object' || draft === null) return null;
  if (!opened.has(draft)) opened.set(draft, parseSetupAnswers(draft, null));
  return opened.get(draft) ?? null;
};

const writePending = async (uid: string, savedAt: number): Promise<void> => {
  const value = readLocal(uid);
  if (value === null || value.savedAt <= savedAt) return;
  await setSetupAnswers(uid, await getRunwayEncryption(uid), value);
  return writePending(uid, value.savedAt);
};

/** Writes what is waiting to the plan, one write at a time, the latest answers last; false when a write failed. */
const flush = (uid: string): Promise<boolean> => {
  const running = flights.get(uid);
  if (running) return running;
  const run = writePending(uid, 0)
    .then(() => {
      clearFallback(FALLBACK_KEY);
      return true;
    })
    .catch((error: unknown) => {
      reportFallback({
        key: FALLBACK_KEY,
        feature: 'Runway',
        wanted: 'the setup answers saved to the account',
        used: 'the answers kept on this device',
        reason: 'saving them to the plan failed',
        cause: {
          stage: 'setSetupAnswers',
          detail: error instanceof Error ? error.message : String(error),
        },
      });
      return false;
    })
    .finally(() => {
      flights.delete(uid);
      announce();
    });
  flights.set(uid, run);
  announce();
  return run;
};

/** Saves a signed-in person's answers: held on the device at once, then written to the plan. True once the plan has them. */
export function saveSignedInSetup(uid: string, answers: SetupAnswers) {
  const next = stamp(
    answers,
    Math.max(readLocal(uid)?.savedAt ?? 0, answers.savedAt),
  );
  if (writeFormDraft(uid, DRAFT_KEY, null, next)) held.delete(uid);
  else held.set(uid, next);
  announce();
  return flush(uid);
}

/** The first-run setup's answers: on the plan when signed in, on this device when not. */
export function useSetupAnswers(): {
  answers: SetupAnswers;
  save: (next: SetupAnswers) => void;
  clear: () => void;
  status: SetupStatus;
} {
  const { user, loading } = useAuth();
  const uid = user?.uid ?? null;
  const now = useNow(60_000);
  const today = todayAsUtcDate(now);
  useSyncExternalStore(subscribe, getSnapshot);

  const isPlanLoaded = useAppSelector(
    (state) => state.runway.isLoaded && state.runway.plan !== null,
  );
  const isItemsLoaded = useAppSelector(selectIsPlanItemsLoaded);
  const isPlanEmpty = useAppSelector(
    (state) => state.runway.items.length === 0,
  );
  const planSetup = useAppSelector((state) => state.runway.plan?.setup ?? null);
  const sources = useAppSelector((state) => selectResolvedPlan(state, today));
  const hasItems = useAppSelector(
    (state) =>
      selectBills(state, today).length > 0 ||
      selectEnvelopes(state, today).length > 0 ||
      selectGoals(state, today).length > 0,
  );
  const level = useAppSelector(selectLevel);

  const setupRaw = readRaw(SETUP_STORAGE_KEY) ?? memory.current;
  const draftRaw = readRaw(START_DRAFT_KEY);
  const device = useMemo(
    () => readDeviceSetup(setupRaw, draftRaw, now),
    [setupRaw, draftRaw, now],
  );
  const local = uid === null ? null : readLocal(uid);
  const remote = useMemo(() => parseSetupAnswers(planSetup, null), [planSetup]);
  const seeded = useMemo(() => {
    const incomes = sources.flatMap(({ item, version: source, payLines }) =>
      payLines.map(({ item: line, version: pay }) => ({
        id: line.id,
        value: {
          sourceId: item.id,
          sourceName: source.payload.name,
          payLineName: pay.payload.name,
          amount: pay.payload.amount,
          stanceOverride: pay.payload.stanceOverride,
          accountId: pay.payload.accountId,
          isKeptFree: pay.payload.isKeptFree,
          schedule: pay.payload.schedule,
          ending: pay.payload.ending,
          startDate: pay.effectiveFrom,
        },
      })),
    );
    return incomes.length === 0 || hasItems
      ? null
      : fromPlanIncomes(incomes, level);
  }, [sources, hasItems, level]);

  const isReady = !loading && (uid === null || (isPlanLoaded && isItemsLoaded));
  const remoteAt = remote?.savedAt ?? -1;
  const isAhead = local !== null && local.savedAt > remoteAt;
  // Signed-out answers win over a plan with no items, unless the account's own are newer.
  const adopted =
    uid !== null &&
    isReady &&
    isPlanEmpty &&
    device !== null &&
    device.way !== null &&
    device.savedAt > remoteAt
      ? device
      : null;
  const isAdopting =
    adopted !== null && (local === null || local.savedAt < adopted.savedAt);
  const getAnswers = () => {
    if (!isReady) return EMPTY_SETUP_ANSWERS;
    if (uid === null) return device ?? EMPTY_SETUP_ANSWERS;
    if (isAdopting) return adopted;
    if (isAhead) return local;
    return remote ?? local ?? seeded ?? EMPTY_SETUP_ANSWERS;
  };
  const answers = getAnswers();
  const isSaving = uid !== null && flights.has(uid);
  const getStatus = (): SetupStatus => {
    if (!isReady) return 'loading';
    if (uid === null || isAdopting) return 'kept';
    if (!isAhead) return 'saved';
    return isSaving ? 'saving' : 'kept';
  };
  const waitingAt = isReady && isAhead ? local.savedAt : null;

  useEffect(() => {
    if (uid === null || waitingAt === null) return;
    const retry = () => void flush(uid);
    retry();
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [uid, waitingAt]);

  useEffect(() => {
    if (uid === null || !isAdopting) return;
    void saveSignedInSetup(uid, adopted!);
  }, [uid, isAdopting, adopted]);

  const isDeviceStale =
    uid !== null && isReady && device !== null && remoteAt >= device.savedAt;
  useEffect(() => {
    if (isDeviceStale) clearDevice();
  }, [isDeviceStale]);

  const isShown = local !== null && remote !== null && !isAhead;
  useEffect(() => {
    if (uid === null || !isShown) return;
    held.delete(uid);
    clearFormDraft(uid, DRAFT_KEY);
  }, [uid, isShown]);

  const save = (next: SetupAnswers) => {
    if (uid === null) writeDevice(stamp(next, answers.savedAt));
    else void saveSignedInSetup(uid, { ...next, savedAt: answers.savedAt });
  };
  const clear = () => {
    if (uid === null) clearDevice();
    // Saved as empty rather than removed, so a seeded plan does not fill it in again.
    else save(EMPTY_SETUP_ANSWERS);
  };

  return { answers, save, clear, status: getStatus() };
}

/** Clears answers given signed out in this browser; true when they held something the plan never took. */
export const dropLeftoverSetup = (planSetup: unknown): boolean => {
  const device = readDeviceSetup(
    readRaw(SETUP_STORAGE_KEY) ?? memory.current,
    readRaw(START_DRAFT_KEY),
    Date.now(),
  );
  if (device === null) return false;
  clearDevice();
  return (
    device.way !== null &&
    device.savedAt > (parseSetupAnswers(planSetup, null)?.savedAt ?? -1)
  );
};
