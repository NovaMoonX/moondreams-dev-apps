import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useStore } from 'react-redux';

import type { AssistantOrbState } from '@/components/AssistantOrb';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useLocalStorageState } from '@/hooks/useLocalStorageState';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronLeft, ListChecks, Pause, Play, Timer } from 'lucide-react';

import { useTurnLogRecording } from '@/hooks/useTurnLog';
import { recordTurn } from '@/lib/speech/turnLog';
import { useLeaveQuestion } from '@/hooks/useLeaveQuestion';
import { useUndoRemoval } from '@/hooks/useUndoRemoval';
import { useUnsavedWork } from '@/hooks/useUnsavedWork';
import Subview from '@/components/Subview';
import UndoSnackbar from '@/components/UndoSnackbar';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useWakeLock } from '@/hooks/useWakeLock';
import { useAppDispatch, useAppSelector, type RootState } from '@/store';
import { generateUuid } from '@/utils';
import { hasDialogOnTop } from '@/utils/dialogUtils';
import {
  findDurations,
  formatClock,
  formatDuration,
} from '@/utils/durationUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateShort } from '@/utils/formatUtils';
import CookAddDishView, {
  type NewCookDish,
} from '@apps/pinch/components/cooking/CookAddDishView';
import CookDishesSheet from '@apps/pinch/components/cooking/CookDishesSheet';
import CookDishRow, {
  type CookDishCircle,
} from '@apps/pinch/components/cooking/CookDishRow';
import CookCaptureView from '@apps/pinch/components/cooking/CookCaptureView';
import { CookConversionContext } from '@apps/pinch/components/cooking/cookConversionContext';
import CookIngredientsView, {
  type CookRow,
} from '@apps/pinch/components/cooking/CookIngredientsView';
import CookGatherView from '@apps/pinch/components/cooking/CookGatherView';
import CookTimerBuzz from '@apps/pinch/components/cooking/CookTimerBuzz';
import CookPantryTake from '@apps/pinch/components/cooking/CookPantryTake';
import CookPutAway from '@apps/pinch/components/cooking/CookPutAway';
import CookRecord, {
  type CookRecordStatus,
} from '@apps/pinch/components/cooking/CookRecord';
import CookReview, {
  type CookReviewEntry,
} from '@apps/pinch/components/cooking/CookReview';
import CookResultCard from '@apps/pinch/components/cooking/CookResultCard';
import type { DockView } from '@apps/pinch/components/cooking/CookStepDock';
import { useLastTimeNote } from '@apps/pinch/hooks/useLastTimeNote';
import CookDictationCard from '@apps/pinch/components/cooking/CookDictationCard';
import CookPepperAnswer from '@apps/pinch/components/cooking/CookPepperAnswer';
import CookStopwatch from '@apps/pinch/components/cooking/CookStopwatch';
import CookStepView, {
  type StepTimerSlot,
} from '@apps/pinch/components/cooking/CookStepView';
import CookRecipeEdit from '@apps/pinch/components/cooking/CookRecipeEdit';
import CookTimerStrip from '@apps/pinch/components/cooking/CookTimerStrip';
import CookTimersView from '@apps/pinch/components/cooking/CookTimersView';
import CookTimerView from '@apps/pinch/components/cooking/CookTimerView';
import RecipeNotes from '@apps/pinch/components/notes/RecipeNotes';
import {
  CookVoiceButton,
  CookCloudListenNotice,
  CookVoiceExplainer,
  CookVoiceLine,
  PepperHeaderOrb,
} from '@apps/pinch/components/cooking/CookVoice';
import {
  COOK_CHOICE_MS,
  COOK_DISH_CAP_LINE,
  KITCHEN_TIMER_NAME,
  MAX_COOK_DISHES,
  MAX_COOK_SERVINGS,
  MAX_COOK_TIMERS,
  MIN_COOK_SERVINGS,
} from '@apps/pinch/constants';
import { useCookActions } from '@apps/pinch/hooks/useCookActions';
import { useCookCapture } from '@apps/pinch/hooks/useCookCapture';
import {
  getRemainingMs,
  useCookTimers,
  type CookTimer,
} from '@apps/pinch/hooks/useCookTimers';
import {
  runCookCommand,
  useCookVoice,
  type CookActionCommand,
  type CookPepperRoute,
  type CookVoiceActions,
  type CookVoiceResult,
} from '@apps/pinch/hooks/useCookVoice';
import { usePepper } from '@apps/pinch/hooks/usePepper';
import { usePepperActions } from '@apps/pinch/hooks/usePepperActions';
import { usePinchOverlay } from '@apps/pinch/hooks/usePinchOverlay';
import { usePantryTake } from '@apps/pinch/hooks/usePantryTake';
import { usePutAway } from '@apps/pinch/hooks/usePutAway';
import {
  selectCooksById,
  selectCookSummaries,
  selectIngredientsById,
  selectNotesById,
  selectNotesByRecipe,
  selectPinchSettings,
  selectPlannedMeals,
  selectRecipes,
  selectRecipesById,
} from '@apps/pinch/store/selectors';
import {
  setCookTiming,
  updateCook,
} from '@apps/pinch/store/actions/cookActions';
import { attachNotesToCook } from '@apps/pinch/store/actions/noteActions';
import { announceCookingSession } from '@apps/pinch/lib/cookingSessionPresence';
import { cancelTimerPush } from '@apps/pinch/lib/timerPush';
import {
  clearCookingSession,
  readCookingSession,
  readPepperHistory,
  writeCookingSession,
  writePepperHistory,
} from '@apps/pinch/lib/cookingSessionStorage';
import type {
  CookingResume,
  CookView,
  PinchSubview,
  PlateCookRecipe,
  Recipe,
  RecipeNote,
  ResumeTimer,
} from '@apps/pinch/types';
import {
  applyResumePositions,
  buildCookingSnapshot,
  getTimerReminderIds,
  toOpenPlate,
} from '@apps/pinch/utils/cookSession';
import {
  GATHER_CLOCK_KEY,
  getCookStepTimes,
  getDishClockMs,
  getStepClockKey,
  moveStepClock,
  readStepClock,
  sumStepClock,
  startStepClock,
  type StepClockTotals,
} from '@apps/pinch/utils/stepClock';
import {
  getLastTimeNote,
  getSpokenEntries,
  groupEntriesByStep,
  isOpenChange,
  resolveNoteStep,
} from '@apps/pinch/utils/notes';
import {
  addCookDishes,
  EMPTY_KITCHEN_TIMER_DRAFT,
  getCookStartServings,
  getDishFinish,
  getFinishLabel,
  getNextUnfinishedDish,
  groupByPlannedMeal,
  getDraftSeconds,
  getFirstSentence,
  getMeanwhile,
  getPlannedCookId,
  getPlateNext,
  getPlateStart,
  getReadyStepTimers,
  getSpokenServings,
  getStepName,
  getTimerNext,
  getTimerRows,
  getTimerSecondary,
  getTimerSlotKey,
  isCookHistoryFull,
  isCookNoteShown,
  toKitchenTimerName,
  type KitchenTimerDraft,
  type PlateCookState,
} from '@apps/pinch/utils/cooks';
import {
  describeAdded,
  describeAmounts,
  matchByName,
  readAddedLines,
  toSpokenAmount,
  describeTimerGuess,
  describeTimerQuestion,
  describeTimersLeft,
  findDishesToAdd,
  matchDishByWholeName,
  isBeforeDeadline,
  pickTimersToTell,
  resolveSwitch,
  resolveVoiceTimers,
  toSingular,
  toSpokenLabel,
  withTimeLeft,
  type CookServingsChange,
  type CookTimerAnswer,
  type CookScrollTo,
  type CookTimerTarget,
  type CookVoiceChoice,
  type CookEntryKind,
  type CookVoiceTimer,
} from '@apps/pinch/utils/cookVoice';
import { getPlateTitle } from '@apps/pinch/utils/mealFormat';
import {
  describeIngredientConversion,
  describeMeasureConversion,
  getConversionLine,
} from '@apps/pinch/utils/cookConversions';
import { getLineKey, getLineName } from '@apps/pinch/utils/freeLines';
import {
  formatReadableAmount,
  stepUpAmount,
} from '@apps/pinch/utils/kitchenMeasure';
import { adaptAmount } from '@apps/pinch/utils/units';
import { scaleAmount } from '@apps/pinch/utils/quantity';
import { formatServings, getAmountWords } from '@apps/pinch/utils/recipeFormat';
import { getLeftoversLine, getRecipeCare } from '@apps/pinch/utils/recipeCare';
import {
  buildPepperScreen,
  buildPepperStanding,
  getPepperProblemLine,
  PEPPER_BODY_LIMITS,
  type PepperView,
} from '@apps/pinch/utils/pepperContext';
import { getRecipeLines } from '@apps/pinch/utils/shopping';
import { matchStepIngredients } from '@apps/pinch/utils/stepIngredients';
import {
  getStepSectionPlace,
  getStepSections,
} from '@apps/pinch/utils/stepSections';
import { toSpokenStep } from '@apps/pinch/utils/spokenStep';
import { getRepeatedLineGroups } from '@apps/pinch/utils/ingredientGroups';
import {
  isPouredIngredient,
  orderDryFirst,
} from '@apps/pinch/utils/measuringTools';
import {
  canCombineGather,
  combineGatherDishes,
  describeGatherLeft,
  describeGatherTools,
  getGatherLayout,
  getGatherTools,
  isGatherLineOut,
  parseGatherLayout,
  planGatherTick,
  planGroupTick,
  type GatherLayout,
} from '@apps/pinch/utils/cookGather';

/** The scrolled box the person is most likely reading inside `root`: the one that can scroll and shows the most of itself on screen. */
const findScrollable = (root: HTMLElement) => {
  const viewHeight = window.innerHeight;
  const ranked = [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))]
    .filter(
      (element) =>
        element.scrollHeight > element.clientHeight + 1 &&
        /auto|scroll/.test(getComputedStyle(element).overflowY),
    )
    .map((element) => {
      const box = element.getBoundingClientRect();
      const shown =
        Math.max(0, Math.min(box.bottom, viewHeight) - Math.max(box.top, 0)) *
        box.width;
      return { element, shown };
    })
    .filter(({ shown }) => shown > 0)
    .sort((a, b) => b.shown - a.shown);
  return ranked.length > 0 ? ranked[0].element : null;
};

/** Taps on Next that land after Finish swapped in Done are ignored for this long, so skimming to the end never leaves at once. */
interface ChangeTarget {
  recipeId: string;
  ids: string[];
  texts: string[];
  title: string;
}

const DONE_GUARD_MS = 600;
const CLOCK_SAVE_MS = 20_000;
/** A spoken command lands up to a couple of seconds after the words, so "next" or "dismiss" this soon after a Time's up was meant before it. */
const VOICE_DONE_GUARD_MS = 2000;
// A server left idle about 15 minutes starts cold, so both of Pepper's are woken on arrival and kept warm while cooking is open.
const PEPPER_WARM_MS = 10 * 60_000;
/** How long after Pepper moves a step the change still counts as Pepper's, not a tap's. */
const PEPPER_MOVE_MS = 2000;

type PendingTimerVerb = 'PAUSE' | 'RESUME' | 'STOP' | 'EXTEND' | 'RENAME';

interface TimerArg {
  ms: number;
  name: string;
}

const NO_ARG: TimerArg = { ms: 0, name: '' };
const NO_RECIPE_NOTES: RecipeNote[] = [];
/** How long "undo that" can take back what was just dictated. */
const UNDO_DICTATION_MS = 60_000;
// A turn that changed the screen already shows its result there, so only a longer reply is worth holding.
const HELD_ACTION_REPLY_CHARS = 120;

interface HeldAnswer {
  turnKey: number;
  /** The recipe and step it was asked on. */
  place: string;
  heard: string;
  text: string;
  isSearching: boolean;
  hasAction: boolean;
}
/** What the mic still does while a tip, note or change is being typed: only the ways out and the timers. */
const VOICE_WHILE_WRITING = new Set<CookActionCommand['kind']>([
  'PAUSE_TIMER',
  'RESUME_TIMER',
  'STOP_TIMER',
  'EXTEND_TIMER',
  'RENAME_TIMER',
  'TIME_LEFT',
  'START_TIMER',
  'TIMER_ANSWER',
]);
const TICK_OFFER_WORDS = /tick (it|them) off|mark (it|them) off/i;
const ADD_OFFER = "Tell me what you add and I'll tick it off.";
const ENTRY_WORDS: Record<CookEntryKind, string> = {
  TIP: 'tip',
  NOTE: 'note',
  CHANGE: 'change',
};

/** A question the voice asked and is waiting on: which of these timers, or how long a new one runs. */
type PendingQuestion =
  | {
      kind: 'TIMER';
      ids: string[];
      verb: PendingTimerVerb;
      ms: number;
      name: string;
      isConfirm?: boolean;
    }
  | { kind: 'LENGTH'; name: string | null }
  | { kind: 'DISH'; change: CookServingsChange }
  | { kind: 'ADD_DISH'; dishes: { id: string; title: string }[]; place: string }
  /** Waiting for the words of a tip, note or change to write for the step on screen. */
  | {
      kind: 'DICTATE';
      token: string;
      entryKind: CookEntryKind;
      recipeId: string;
      stepIndex: number;
    };

const TIMER_VERB_WORDS: Record<PendingTimerVerb, string> = {
  PAUSE: 'pause',
  RESUME: 'resume',
  STOP: 'stop',
  EXTEND: 'extend',
  RENAME: 'rename',
};

const isNamedKitchenTimer = (timer: {
  recipeId: string | null;
  stepName: string;
}) => timer.recipeId === null && timer.stepName !== KITCHEN_TIMER_NAME;

/** A timer as the line under the mic names it: "Pasta water timer", or "10 min timer" when it has no name of its own. */
const showTimerName = (timer: {
  recipeId: string | null;
  stepName: string;
  label: string;
}) =>
  isNamedKitchenTimer(timer)
    ? `${timer.stepName} timer`
    : `${timer.label} timer`;

const getTimerNames = (timer: CookTimer) =>
  [timer.stepName, timer.recipeTitle ?? ''].filter((name) => name !== '');

/** A timer as it is said aloud: "the pasta water timer", "the 10 minute timer". */
const saidTimerName = (timer: {
  recipeId: string | null;
  stepName: string;
  label: string;
}) =>
  isNamedKitchenTimer(timer)
    ? `${timer.stepName.toLowerCase()} timer`
    : `${toSpokenLabel(timer.label)} timer`;

const toVoiceTimerRef = (timer: CookTimer): CookVoiceTimer => ({
  id: timer.id,
  names: getTimerNames(timer),
  label: timer.label,
});

const MAX_TOLD_TIMERS = 4;
const MAX_TOLD_DISH_CHOICES = 4;
const SAVED_DICTATION_MS = 7000;

const LIST_FORMAT = new Intl.ListFormat('en-US', { type: 'conjunction' });
const CHOICE_FORMAT = new Intl.ListFormat('en-US', { type: 'disjunction' });

const done = (show?: string, speak?: string): CookVoiceResult => ({
  ok: true,
  show,
  speak,
});
/** A refusal is shown and said aloud, whatever Read steps aloud is set to. */
const refuse = (reason: string, spoken?: string): CookVoiceResult => ({
  ok: false,
  reason,
  spoken,
});

const createLiveCount = () => {
  const listeners = new Set<() => void>();
  const store = {
    value: 0,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    get: () => store.value,
    set: (next: number) => {
      if (next === store.value) return;
      store.value = next;
      listeners.forEach((listener) => listener());
    },
  };
  return store;
};

function LeaveMessage({
  count,
}: {
  count: ReturnType<typeof createLiveCount>;
}) {
  const going = useSyncExternalStore(count.subscribe, count.get);
  if (going === 0) {
    return <>Your timer has finished. Leaving closes cooking mode.</>;
  }
  return (
    <>
      {going} {going === 1 ? 'timer is' : 'timers are'} still going. Timers only
      run while this screen is open, so leaving stops{' '}
      {going === 1 ? 'it' : 'them'}.
    </>
  );
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.closest('input, textarea, select, [contenteditable="true"]') !== null;

interface RestoredTimer {
  timer: CookTimer;
  reminderId: string | null;
}

const restoreTimers = (
  saved: CookingResume['timers'],
  entries: { recipe: Recipe }[],
) => {
  const restored = saved.flatMap((timer): RestoredTimer[] => {
    const recipe =
      timer.recipeId === null
        ? null
        : entries.find((entry) => entry.recipe.id === timer.recipeId)?.recipe;
    if (recipe === undefined) return [];
    const base = {
      id: generateUuid(),
      recipeId: recipe?.id ?? null,
      recipeTitle: recipe?.title ?? null,
      stepNumber: timer.stepNumber,
      stepName: recipe
        ? getStepName(recipe.steps[timer.stepNumber - 1] ?? '') ||
          `Step ${timer.stepNumber}`
        : (timer.name ?? KITCHEN_TIMER_NAME),
      label: timer.label,
      durationMs: timer.durationMs,
    };
    if (timer.status === 'running') {
      const running: CookTimer = {
        ...base,
        status: 'running',
        startedAt: timer.startedAt,
        endsAt: timer.endsAt,
      };
      return [{ timer: running, reminderId: timer.reminderId }];
    }
    const other: CookTimer =
      timer.status === 'paused'
        ? { ...base, status: 'paused', remainingMs: timer.remainingMs }
        : { ...base, status: 'done', endedAt: timer.endedAt };
    return [{ timer: other, reminderId: null }];
  });
  return {
    timers: restored.map((entry) => entry.timer),
    reminderIds: Object.fromEntries(
      restored.flatMap((entry) =>
        entry.reminderId === null ? [] : [[entry.timer.id, entry.reminderId]],
      ),
    ),
  };
};

interface CookEntry {
  recipe: Recipe;
  isRemoved: boolean;
  /** What the plan has for tonight; null when cooking didn't start from a plan. */
  plannedServings: number | null;
  plannedMealId: string | null;
}

interface CookingSessionProps {
  uid: string;
  /** The recipes this session cooks, in plate order; one for a single recipe. */
  entries: CookEntry[];
  /** The recipe the screen was opened with, which a late close checks it is still showing. */
  openedRecipeId: string;
  plannedMealId: string | null;
  /** The planned meal's day, kept in the saved copy; null when it isn't loaded. */
  plannedMealDate: number | null;
  /** The header: the recipe's name, or the plate's when there are several. */
  title: string;
  /** The plan's own name is the header for the whole session; without one, several dishes show the dish on screen. */
  hasPlanName: boolean;
  sessionId: string;
  /** A saved session to pick up where it was left; null for a fresh start. */
  resume: CookingResume | null;
  addedIds: string[] | null;
  onAddDishes: (dishes: NewCookDish[]) => {
    added: NewCookDish[];
    skippedCount: number;
  };
  onRemoveDish: (recipeId: string) => { dish: NewCookDish; at: number };
  onRestoreDish: (dish: NewCookDish, at: number) => void;
}

function CookingSession({
  uid,
  entries,
  openedRecipeId,
  plannedMealId,
  plannedMealDate,
  title,
  hasPlanName,
  sessionId,
  resume,
  addedIds,
  onAddDishes,
  onRemoveDish,
  onRestoreDish,
}: CookingSessionProps) {
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const { closeSubview, closeSubviewIf, replaceSubviewIf } = usePinchOverlay();
  const { confirm } = useActionModal();
  const [view, setView] = useState<CookView>(() =>
    (resume === null || addedIds !== null) &&
    entries.some(
      (candidate) =>
        candidate.recipe.ingredients.length > 0 &&
        (addedIds === null || addedIds.includes(candidate.recipe.id)),
    )
      ? 'gather'
      : 'steps',
  );
  const [addReturn, setAddReturn] = useState<'steps' | 'gather'>('steps');
  const [addSearch, setAddSearch] = useState('');
  const [gatherIds, setGatherIds] = useState<string[] | null>(addedIds);
  const [addNote, setAddNote] = useState<string | null>(null);
  const [finishedIds, setFinishedIds] = useState<string[]>(() =>
    (resume?.finished ?? []).filter((id) =>
      entries.some((candidate) => candidate.recipe.id === id),
    ),
  );
  const [finishPanel, setFinishPanel] = useState<string[] | null>(null);
  const {
    pending: removalPending,
    showUndo,
    undo: undoRemoval,
  } = useUndoRemoval();
  const shouldKeepPushes = useRef(false);
  const [timerDraft, setTimerDraft] = useState<KitchenTimerDraft>(
    EMPTY_KITCHEN_TIMER_DRAFT,
  );
  const [pending, setPending] = useState<PendingQuestion | null>(null);
  const [heldAnswer, setHeldAnswer] = useState<HeldAnswer | null>(null);
  const [saved, setSaved] = useState<{
    id: string;
    word: string;
    recipeId: string;
    stepIndex: number;
    text: string;
  } | null>(null);
  const [currentId, setCurrentId] = useState(() =>
    resume && entries.some((entry) => entry.recipe.id === resume.currentId)
      ? resume.currentId
      : entries[0].recipe.id,
  );
  const [plate, setPlate] = useState(() =>
    applyResumePositions(
      getPlateStart(
        entries.map((entry) => ({
          recipeId: entry.recipe.id,
          recipeServings: entry.recipe.servings,
          plannedServings: entry.plannedServings,
        })),
      ),
      resume?.positions ?? {},
      Object.fromEntries(
        entries.map((entry) => [entry.recipe.id, entry.recipe.steps.length]),
      ),
    ),
  );
  const [openedUpdatedAt, setOpenedUpdatedAt] = useState(
    () =>
      new Map(
        entries.map((entry) => [entry.recipe.id, entry.recipe.updatedAt]),
      ),
  );
  const [edit, setEdit] = useState<{
    recipeId: string;
    /** The planned changes the form applies; empty changes the recipe with none planned. */
    changeIds: string[];
    token: string;
    isFromFinish: boolean;
  } | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editedIds, setEditedIds] = useState<string[]>([]);
  const [followUps, setFollowUps] = useState<
    Record<string, 'NOTHING' | 'CHANGED'>
  >({});
  const editDirtyRef = useRef(false);
  useUnsavedWork(() => edit !== null && editDirtyRef.current);
  const editBackStepRef = useRef<(() => boolean) | null>(null);
  const isAskingToLeaveEdit = useRef(false);
  const scrollBeforeEdit = useRef(0);
  const scrollAtTap = useRef(0);
  const wasDraftOpen = useRef(false);
  const isEditing = edit !== null;
  const entry =
    entries.find((candidate) => candidate.recipe.id === currentId) ??
    entries[0];
  const { recipe, isRemoved, plannedServings } = entry;
  const recipesById = useAppSelector(selectRecipesById);
  const libraryRecipes = useAppSelector(selectRecipes);
  const {
    stepIndex,
    servings,
    gotOut,
    added: addedAll,
  } = plate[recipe.id] ?? {
    stepIndex: 0,
    servings: getCookStartServings(recipe.servings, plannedServings),
    gotOut: {},
    added: {},
  };
  const isPlate = entries.length > 1;
  const isFinished = finishPanel !== null;
  const [gotItNotes, setGotItNotes] = useState<string[]>([]);
  const [dockOpen, setDockOpen] = useState<{
    key: string;
    view: DockView | null;
  } | null>(null);
  const [openConversion, setOpenConversion] = useState<string | null>(null);
  const conversionState = useMemo(
    () => ({
      openKey: openConversion,
      onToggle: (key: string) =>
        setOpenConversion((current) => (current === key ? null : key)),
    }),
    [openConversion],
  );
  const isAddOfferMade = useRef(false);
  const [isMarking, setIsMarking] = useState(false);
  const [finishingIds, setFinishingIds] = useState<string[]>([]);
  const marksInFlight = useRef(0);
  const [markError, setMarkError] = useState<string | null>(null);
  /** The cooks this screen wrote, by recipe: only these can be taken back with Undo. */
  const [cookedIds, setCookedIds] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(resume?.cooked ?? {}).filter(([id]) =>
        entries.some((candidate) => candidate.recipe.id === id),
      ),
    ),
  );
  const [undoState, setUndoState] = useState<'PENDING' | 'FAILED' | null>(null);
  const finishedAt = useRef(0);
  const guardedUntil = useRef(0);
  const voiceGuardedUntil = useRef(0);
  const hasCoachedNext = useRef(false);
  const hasCoachedUndo = useRef(false);
  const isPepperRun = useRef(false);
  const pepperMovedAt = useRef(0);
  const lastDictated = useRef<{
    id: string;
    at: number;
    recipeId: string;
    stepIndex: number;
  } | null>(null);
  const missedFocus = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const [restored] = useState(() =>
    restoreTimers(resume?.timers ?? [], entries),
  );
  const timers = useCookTimers(restored.timers, restored.reminderIds, {
    isNamingDishes: isPlate,
    shouldKeepPushes,
  });
  const { getReminderId, pushRevision } = timers;
  const [startedAt] = useState(() => resume?.startedAt ?? Date.now());
  const [cookedForMs, setCookedForMs] = useState<number | null>(null);
  const stepClock = useRef(startStepClock(resume?.stepClock ?? {}));
  const [clockStartedAt] = useState(
    () => Date.now() - sumStepClock(resume?.stepClock ?? {}),
  );
  const clockKey = isFinished
    ? null
    : view === 'gather'
      ? GATHER_CLOCK_KEY
      : getStepClockKey(recipe.id, stepIndex);
  useEffect(() => {
    stepClock.current = moveStepClock(stepClock.current, clockKey, Date.now());
  }, [clockKey]);
  const [clockSaves, setClockSaves] = useState(0);
  useEffect(() => {
    const save = () => setClockSaves((count) => count + 1);
    const saveWhenHidden = () => {
      if (document.visibilityState === 'hidden') save();
    };
    const interval = window.setInterval(save, CLOCK_SAVE_MS);
    document.addEventListener('visibilitychange', saveWhenHidden);
    window.addEventListener('pagehide', save);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', saveWhenHidden);
      window.removeEventListener('pagehide', save);
    };
  }, []);
  const finishTiming = useRef<{ totals: StepClockTotals } | null>(null);
  const undoneIds = useRef(new Set<string>());
  const [goingCount] = useState(createLiveCount);
  const isWide = useMediaQuery().isAtLeast('lg');
  const ingredientsById = useAppSelector(selectIngredientsById);
  const matchesByRecipe = useMemo(
    () =>
      new Map(
        entries.map((candidate) => [
          candidate.recipe.id,
          matchStepIngredients(
            candidate.recipe.steps,
            candidate.recipe.ingredients.map((line) => {
              const ingredient =
                line.ingredientId === null
                  ? undefined
                  : ingredientsById.get(line.ingredientId);
              return {
                id: line.id,
                ingredientId: getLineKey(line),
                names: ingredient
                  ? [ingredient.name, ...ingredient.aliases]
                  : line.freeText
                    ? [line.freeText]
                    : [],
                group: line.group ?? null,
              };
            }),
          ),
        ]),
      ),
    [entries, ingredientsById],
  );
  const stepMatches = matchesByRecipe.get(recipe.id) ?? [];
  const { units } = useAppSelector(selectPinchSettings);
  const getRows = useCallback(
    (target: Recipe, targetServings: number) => {
      const repeatedGroups = getRepeatedLineGroups(target.ingredients);
      const result = target.ingredients.map((line) => {
        const scaled =
          line.amount === null
            ? null
            : scaleAmount(line.amount, targetServings, target.servings);
        const adapted =
          scaled === null
            ? null
            : (adaptAmount(scaled, line.unit, units) ?? {
                amount: scaled,
                unit: line.unit,
              });
        const shown =
          adapted === null
            ? null
            : stepUpAmount(adapted.amount, adapted.unit, units);
        const measure =
          shown === null
            ? null
            : {
                ...shown,
                gramsPerMl:
                  line.ingredientId === null
                    ? null
                    : (ingredientsById.get(line.ingredientId)?.gramsPerMl ??
                      null),
              };
        const conversion = measure === null ? null : getConversionLine(measure);
        return {
          id: line.id,
          name: getLineName(line, ingredientsById),
          note: line.note,
          amountText:
            shown === null
              ? (getAmountWords(line) ?? '')
              : formatReadableAmount(shown.amount, shown.unit, units),
          isMeasured: line.amount !== null,
          measure,
          conversion:
            conversion === null
              ? null
              : { key: `${target.id}:${line.id}`, text: conversion },
          group: line.group ?? null,
          groupLabel: repeatedGroups.get(line.id) ?? null,
          isLiquid: isPouredIngredient(
            line.ingredientId === null
              ? undefined
              : ingredientsById.get(line.ingredientId),
          ),
          ingredientKey: getLineKey(line),
        };
      });
      return result;
    },
    [ingredientsById, units],
  );
  const rows = useMemo(
    () => getRows(recipe, servings),
    [getRows, recipe, servings],
  );
  const [storedGatherLayout, setGatherLayout] =
    useLocalStorageState<GatherLayout | null>(
      `pinch:${uid}:cook-gather-layout`,
      null,
      parseGatherLayout,
    );
  const wakeLock = useWakeLock(true);
  const {
    isReady: isCooksReady,
    markRecipeCooked,
    markPlannedPlate,
    undoCooks,
  } = useCookActions(uid);
  const cooksById = useAppSelector(selectCooksById);
  const cookSummaries = useAppSelector(selectCookSummaries);
  const records = useMemo(
    () =>
      entries.map((candidate) => {
        const recipeId = candidate.recipe.id;
        const plannedCookId = getPlannedCookId(
          candidate.plannedMealId,
          recipeId,
        );
        const writtenId = cookedIds[recipeId] ?? null;
        const isUndone =
          writtenId !== null &&
          undoState === 'PENDING' &&
          !cooksById.has(writtenId);
        const isCooked = writtenId !== null && !isUndone;
        const isHistoryFull = isCookHistoryFull(
          cookSummaries.get(recipeId)?.count ?? 0,
        );
        const isAlreadyMarked =
          writtenId === null &&
          !isMarking &&
          !finishingIds.includes(recipeId) &&
          ((plannedCookId !== null && cooksById.has(plannedCookId)) ||
            (finishedIds.includes(recipeId) && !isHistoryFull));
        const recordedCookId = isCooked
          ? writtenId
          : isAlreadyMarked
            ? plannedCookId
            : null;
        return {
          entry: candidate,
          recipeId,
          servings:
            plate[recipeId]?.servings ??
            getCookStartServings(
              candidate.recipe.servings,
              candidate.plannedServings,
            ),
          isCooked,
          isAlreadyMarked,
          recordedCookId,
          isHistoryFull,
        };
      }),
    [
      entries,
      cookedIds,
      finishedIds,
      finishingIds,
      undoState,
      cooksById,
      isMarking,
      plate,
      cookSummaries,
    ],
  );
  const isStillOpen = (current: PinchSubview | null) =>
    current?.kind === 'cook' &&
    current.recipeId === openedRecipeId &&
    (current.plannedMealId ?? null) === plannedMealId;
  const closeIfStillOpen = () => closeSubviewIf(isStillOpen);
  const panelRecords = useMemo(
    () => records.filter((record) => finishPanel?.includes(record.recipeId)),
    [records, finishPanel],
  );
  const isRecorded = panelRecords.some(
    (record) => record.recordedCookId !== null,
  );
  const unfinishedIds = entries
    .map((candidate) => candidate.recipe.id)
    .filter((id) => !finishedIds.includes(id));
  const hasUnfinished = unfinishedIds.length > 0;
  const isFinalPanel = finishPanel !== null && !hasUnfinished;
  const capture = useCookCapture({
    uid,
    initialCaptured: resume?.captured ?? [],
    getCookId: (recipeId) =>
      records.find((record) => record.recipeId === recipeId)?.recordedCookId ??
      null,
    getSteps: (recipeId) =>
      entries.find((candidate) => candidate.recipe.id === recipeId)?.recipe
        .steps ?? [],
  });
  const notesById = useAppSelector(selectNotesById);
  const notesByRecipe = useAppSelector(selectNotesByRecipe);

  const pantryTake = usePantryTake(
    uid,
    useMemo(
      () =>
        panelRecords
          .filter((record) => record.recordedCookId !== null)
          .flatMap((record) =>
            getRecipeLines(
              record.entry.recipe,
              ingredientsById,
              record.servings,
            ).flatMap((line) =>
              line.amount === null
                ? []
                : [
                    {
                      ingredientId: line.ingredientId,
                      amount: line.amount,
                      unit: line.unit,
                    },
                  ],
            ),
          ),
      [panelRecords, ingredientsById],
    ),
  );

  const putAway = usePutAway({
    uid,
    entries: panelRecords.map((record) => ({
      recipe: record.entry.recipe,
      servings: record.servings,
      eatenTonight:
        record.entry.plannedMealId === null
          ? null
          : record.entry.plannedServings,
      cookId: record.recordedCookId,
    })),
  });

  const lastIndex = recipe.steps.length - 1;
  const index = Math.min(stepIndex, lastIndex);
  const hasSteps = recipe.steps.length > 0;
  const positions = entries
    .filter((candidate) => !finishedIds.includes(candidate.recipe.id))
    .map((candidate) => ({
      recipeId: candidate.recipe.id,
      stepIndex: plate[candidate.recipe.id]?.stepIndex ?? 0,
      stepCount: candidate.recipe.steps.length,
    }));
  const next = getPlateNext(positions, recipe.id);
  const isDishDone = finishedIds.includes(recipe.id);
  const finish = getDishFinish(positions);
  const otherDishId = getNextUnfinishedDish(
    entries.map((candidate) => candidate.recipe.id),
    finishedIds,
    recipe.id,
  );
  const otherDish =
    otherDishId === null
      ? null
      : (entries.find((candidate) => candidate.recipe.id === otherDishId)
          ?.recipe ?? null);
  const isTimersView = view === 'timers';
  const isGatherView = view === 'gather';
  const isAddView = view === 'add';
  const isStepsView =
    view === 'steps' ||
    (isWide && !isTimersView && !isGatherView && !isAddView);
  const isFinishShown = isFinished && isStepsView && (hasSteps || isRecorded);
  const canMark =
    isCooksReady && entries.some((candidate) => !candidate.isRemoved);
  const isScaled = recipe.servings > 0 && servings !== recipe.servings;
  const stepMatch = stepMatches[index] ?? null;
  const stepRows =
    stepMatch === null
      ? []
      : stepMatch.lineIds
          .map((id) => rows.find((row) => row.id === id))
          .filter((row) => row !== undefined);
  const added = Object.fromEntries(
    stepRows.map((row) => [row.id, addedAll[`${index}:${row.id}`] === true]),
  );
  const stepText = hasSteps ? recipe.steps[index] : '';
  const stepDurations = useMemo(
    () =>
      findDurations(stepText).map(({ seconds }) => ({
        seconds,
        label: formatDuration(seconds),
      })),
    [stepText],
  );
  const withDone = (
    slots: { seconds: number; label: string }[],
    recipeId: string,
    stepNumber: number,
  ): StepTimerSlot[] =>
    slots.map((slot) => ({
      ...slot,
      isDone: timers.finishedSlots.has(
        getTimerSlotKey({ recipeId, stepNumber, label: slot.label }),
      ),
    }));
  const readySlots = withDone(
    getReadyStepTimers(
      timers.timers,
      isStepsView && !isFinishShown && hasSteps
        ? {
            recipeId: recipe.id,
            stepNumber: index + 1,
            durations: stepDurations,
          }
        : null,
    ),
    recipe.id,
    index + 1,
  );
  const isCaptureWriting = capture.isOpen && capture.draft?.isReading !== true;
  const isDraftOpen = isCaptureWriting || (isFinishShown && putAway.isOpen);
  const focused = isDraftOpen || isEditing ? null : timers.focused;
  const focusedEntry =
    focused === null
      ? null
      : (entries.find(
          (candidate) => candidate.recipe.id === focused.recipeId,
        ) ?? null);
  const focusedSteps = focusedEntry?.recipe.steps ?? [];
  const focusedIndex =
    focused === null
      ? 0
      : Math.max(0, Math.min(focused.stepNumber, focusedSteps.length) - 1);
  const focusedStepText = focusedSteps[focusedIndex] ?? '';
  const timerNext =
    focused === null || isFinishShown ? null : getTimerNext(positions, focused);
  const timerSecondary =
    focused === null ? null : getTimerSecondary(timerNext, focused.status);
  const meanwhileTarget =
    focused === null || focused.status === 'done' || isFinishShown
      ? null
      : getMeanwhile(positions, focused.recipeId, timerNext);
  const meanwhileEntry =
    meanwhileTarget === null
      ? null
      : (entries.find(
          (candidate) => candidate.recipe.id === meanwhileTarget.recipeId,
        ) ?? null);
  const backLabel = isFinishShown
    ? 'Back'
    : isStepsView
      ? `Back to step ${index + 1}`
      : isTimersView
        ? 'Back to timers'
        : 'Back to ingredients';
  const dishes = entries.map((candidate) => {
    const stepCount = candidate.recipe.steps.length;
    const at = Math.min(
      plate[candidate.recipe.id]?.stepIndex ?? 0,
      stepCount - 1,
    );
    return {
      id: candidate.recipe.id,
      title: candidate.recipe.title,
      status: stepCount === 0 ? 'No steps' : `Step ${at + 1} of ${stepCount}`,
      isFinished: finishedIds.includes(candidate.recipe.id),
      isGathering:
        isGatherView &&
        (gatherIds === null || gatherIds.includes(candidate.recipe.id)),
    };
  });
  const getDishTimer = (id: string): CookDishCircle['timer'] => {
    const own = timers.timers.filter((timer) => timer.recipeId === id);
    if (own.some((timer) => timer.status === 'done')) return 'rang';
    return own.some((timer) => timer.status === 'running') ? 'running' : null;
  };
  const dishCircles = entries.map((candidate, at): CookDishCircle => {
    const dish = dishes[at];
    const { steps, coverPath, coverUrl, updatedAt } = candidate.recipe;
    const stepIndex = plate[dish.id]?.stepIndex ?? 0;
    const getProgress = () => {
      if (dish.isFinished) return 1;
      if (dish.isGathering || steps.length === 0) return 0;
      return Math.min(stepIndex + 1, steps.length) / steps.length;
    };
    return {
      id: dish.id,
      title: dish.title,
      coverPath: coverPath ?? null,
      coverUrl: coverUrl ?? null,
      version: updatedAt,
      progress: getProgress(),
      place: dish.isFinished
        ? 'Cooked'
        : dish.isGathering
          ? 'Getting ingredients out'
          : dish.status,
      isFinished: dish.isFinished,
      timer:
        dish.isFinished && getDishTimer(dish.id) !== 'rang'
          ? null
          : getDishTimer(dish.id),
    };
  });

  const stepPlace = getStepSectionPlace(
    recipe.steps,
    getStepSections(recipe),
    index,
  );
  const spokenStep = toSpokenStep({
    number: index + 1,
    count: recipe.steps.length,
    text: stepText,
    section:
      stepPlace === null
        ? null
        : { name: stepPlace.name, isStart: stepPlace.position === 1 },
    dishTitle: isPlate ? recipe.title : null,
  });
  /** The tips, planned changes and notes for a step (the whole recipe's too on the first); the note the first step leads with is left out unless asked for, since its card is on screen. */
  const getEntriesAt = (target: Recipe, at: number, withLastTime: boolean) => {
    const all = notesByRecipe.get(target.id) ?? NO_RECIPE_NOTES;
    const groups = groupEntriesByStep(all, target.steps);
    const lastTimeId = withLastTime
      ? null
      : (getLastTimeNote(all, target.steps)?.id ?? null);
    return [
      ...(at === 0 ? groups.wholeRecipe : []),
      ...(groups.byStep.get(at) ?? []),
    ].filter((entry) => entry.id !== lastTimeId);
  };
  const stepEntries = getEntriesAt(recipe, index, false);
  /** What is read after a step when the person asked for it, one view at a time and only the views the step's bubbles draw, each with the entries its panel lists, so what is heard is what is on screen. */
  const getSpokenSegments = () => {
    const lastEntry =
      index !== 0
        ? null
        : getLastTimeNote(
            notesByRecipe.get(recipe.id) ?? NO_RECIPE_NOTES,
            recipe.steps,
          );
    return [
      {
        view: 'LAST' as const,
        text: getSpokenEntries(
          lastEntry === null ? [] : [lastEntry],
          'NOTES',
          formatDateShort,
        ),
      },
      {
        view: 'TIP' as const,
        text: getSpokenEntries(stepEntries, 'TIPS', formatDateShort),
      },
      {
        view: 'NOTE' as const,
        text: getSpokenEntries(stepEntries, 'NOTES', formatDateShort),
      },
      {
        view: 'CHANGE' as const,
        text: getSpokenEntries(stepEntries, 'CHANGES', formatDateShort),
      },
    ].flatMap((segment) =>
      segment.text === null ? [] : [{ view: segment.view, text: segment.text }],
    );
  };
  const isOnStep =
    focused === null && isStepsView && hasSteps && !isFinishShown;
  const dockKey = `${recipe.id}:${index}`;
  const leadingNote = useLastTimeNote(index === 0 ? recipe.id : null);
  const isLeadingNoteOpen =
    isOnStep &&
    !isEditing &&
    !capture.isOpen &&
    leadingNote !== null &&
    isCookNoteShown(index, gotItNotes, recipe.id);
  const shownView =
    dockOpen?.key === dockKey
      ? dockOpen.view
      : isLeadingNoteOpen
        ? 'LAST'
        : null;
  const showDockView = (view: DockView | null) =>
    setDockOpen({ key: dockKey, view });
  const clearDockView = () =>
    setDockOpen((current) => (current?.view === null ? current : null));
  const voice = useCookVoice({
    uid,
    dictationKey: pending?.kind === 'DICTATE' ? pending.token : null,
    onShowView: (view) => showDockView(view),
    openView: shownView === 'AMOUNTS' ? null : shownView,
    step:
      isStepsView &&
      hasSteps &&
      !isFinishShown &&
      !isEditing &&
      !capture.isOpen &&
      focused === null
        ? {
            key: `${recipe.id}:${index}`,
            spoken: spokenStep,
            notesSegments: getSpokenSegments(),
          }
        : null,
    peekStepOffer: () =>
      isAddOfferMade.current || isWide || stepRows.length < 2
        ? null
        : ADD_OFFER,
    commitStepOffer: () => {
      isAddOfferMade.current = true;
    },
    onTurnOn: timers.prepareSound,
    isAlarmRinging: timers.timers.some((timer) => timer.status === 'done'),
    runningTimers: timers.timers.filter((timer) => timer.status === 'running')
      .length,
    lastRingAt: timers.timers.reduce<number | null>(
      (latest, timer) =>
        timer.status === 'done' && (latest === null || timer.endedAt > latest)
          ? timer.endedAt
          : latest,
      null,
    ),
  });

  const updateRecipe = (recipeId: string, patch: Partial<PlateCookState>) =>
    setPlate((current) => {
      const known = current[recipeId];
      return known
        ? { ...current, [recipeId]: { ...known, ...patch } }
        : current;
    });
  const setStepIndex = (next: number) =>
    updateRecipe(recipe.id, { stepIndex: next });
  const setServings = (next: number) =>
    updateRecipe(recipe.id, { servings: next });

  const scrollToTop = () =>
    rootRef.current
      ?.closest<HTMLElement>('[data-subview-scroller]')
      ?.scrollTo({ top: 0 });

  /** The open step panel's body when it has more than fits, else the subview's own scroller. */
  const getScrollTarget = () => {
    const root = rootRef.current;
    const inSheet = Array.from(
      document.querySelectorAll<HTMLElement>('[role="dialog"]'),
    )
      .filter((dialog) => root === null || !dialog.contains(root))
      .map(findScrollable)
      .find((found) => found !== null);
    if (inSheet !== undefined && inSheet !== null) return inSheet;
    const panel = document.querySelector<HTMLElement>(
      '#cook-step-panel [data-cook-scroll]',
    );
    if (panel !== null && panel.scrollHeight > panel.clientHeight + 1) {
      return panel;
    }
    return (
      (root === null ? null : findScrollable(root)) ??
      root?.closest<HTMLElement>('[data-subview-scroller]') ??
      null
    );
  };
  const getScrollTop = (target: HTMLElement, to: CookScrollTo) => {
    const max = target.scrollHeight - target.clientHeight;
    const page = Math.round(target.clientHeight * 0.8);
    const wanted = {
      DOWN: target.scrollTop + page,
      UP: target.scrollTop - page,
      TOP: 0,
      BOTTOM: max,
    }[to];
    return Math.min(max, Math.max(0, wanted));
  };

  const goBy = (direction: 1 | -1) => {
    if (isFinished) {
      if (direction === -1) {
        finishTiming.current = null;
        setFinishPanel(null);
      }
      return;
    }
    const next = index + direction;
    if (next < 0 || next > lastIndex) {
      return;
    }
    setStepIndex(next);
    scrollToTop();
  };

  const noteTap = (what: string) => recordTurn('action', what);

  const goByHand = (how: string, direction: 1 | -1) => {
    const next = index + direction;
    if (!isFinished && next >= 0 && next <= lastIndex) {
      noteTap(`${how}: step ${index + 1} → ${next + 1}`);
    }
    goBy(direction);
  };

  useEffect(
    () => goingCount.set(timers.liveCount),
    [goingCount, timers.liveCount],
  );

  useEffect(() => announceCookingSession(sessionId), [sessionId]);

  const tyingToCook = useRef(new Set<string>());
  useEffect(() => {
    records.forEach((record) => {
      if (record.recordedCookId === null) return;
      const recipeNotes = notesByRecipe.get(record.recipeId) ?? NO_RECIPE_NOTES;
      const pending = capture.captured.filter((id) => {
        const note = recipeNotes.find((found) => found.id === id);
        return (
          note !== undefined &&
          !tyingToCook.current.has(id) &&
          note.kind !== 'TIP' &&
          (note.cookId == null || !cooksById.has(note.cookId))
        );
      });
      if (pending.length === 0) return;
      pending.forEach((id) => tyingToCook.current.add(id));
      void dispatch(
        attachNotesToCook({
          uid,
          recipeId: record.recipeId,
          cookId: record.recordedCookId,
          noteIds: pending,
        }),
      ).finally(() => pending.forEach((id) => tyingToCook.current.delete(id)));
    });
  }, [records, capture.captured, notesByRecipe, cooksById, dispatch, uid]);

  useEffect(() => {
    if (!hasUnfinished) {
      shouldKeepPushes.current = false;
      clearCookingSession(uid, sessionId);
      return;
    }
    const loadedMeals = selectPlannedMeals(store.getState());
    const openPlate = toOpenPlate(
      entries.map((entry) => ({
        recipeId: entry.recipe.id,
        servings: entry.plannedServings ?? entry.recipe.servings,
        plannedMealId: entry.plannedMealId,
        plannedMealDate:
          entry.plannedMealId === null
            ? null
            : (loadedMeals.find((meal) => meal.id === entry.plannedMealId)
                ?.date ?? null),
      })),
      openedRecipeId,
      plannedMealId,
    );
    shouldKeepPushes.current = writeCookingSession(
      buildCookingSnapshot({
        uid,
        sessionId,
        now: Date.now(),
        open: {
          recipeId: openedRecipeId,
          servings:
            openPlate === null ? (entries[0]?.plannedServings ?? null) : null,
          plannedMealId,
          plannedMealDate,
          plate: openPlate,
        },
        currentId,
        positions: Object.fromEntries(
          Object.entries(plate).filter(([id]) =>
            entries.some((entry) => entry.recipe.id === id),
          ),
        ),
        finished: finishedIds,
        cooked: cookedIds,
        captured: capture.captured,
        startedAt,
        stepClock: readStepClock(stepClock.current, Date.now()),
        timers: timers.timers.map((timer): ResumeTimer => {
          const name = timer.recipeId === null ? timer.stepName : null;
          return timer.status === 'running'
            ? { ...timer, name, reminderId: getReminderId(timer.id) }
            : { ...timer, name };
        }),
      }),
    );
  }, [
    uid,
    sessionId,
    startedAt,
    hasUnfinished,
    finishedIds,
    cookedIds,
    store,
    clockKey,
    clockSaves,
    entries,
    openedRecipeId,
    plannedMealId,
    plannedMealDate,
    currentId,
    plate,
    capture.captured,
    timers.timers,
    getReminderId,
    pushRevision,
  ]);

  const ask = async (options: Parameters<typeof confirm>[0]) => {
    const isConfirmed = await confirm(options);
    if (missedFocus.current) {
      missedFocus.current = false;
      focusPrimary();
    }
    return isConfirmed;
  };

  useLeaveQuestion(() => timers.liveCount > 0 || hasUnfinished);

  /** With a dish still cooking leaving keeps the session to pick up later, so it asks the same whether or not timers run; once every dish is cooked (or this is the finish tap) it asks only about live timers. */
  const confirmLeave = async (isFinishing: boolean) => {
    if (hasUnfinished && !isFinishing) {
      return ask({
        title: 'Leave cooking?',
        message:
          "Your place is kept: pick it up from any Pinch tab. Timers keep their time but won't ring here while you're away.",
        confirmText: 'Leave',
        cancelText: 'Keep cooking',
      });
    }
    if (timers.liveCount === 0) return true;

    const isConfirmed = await ask({
      title: 'Stop timers and leave?',
      message: <LeaveMessage count={goingCount} />,
      confirmText: 'Leave',
      cancelText: 'Keep cooking',
      destructive: true,
    });
    return isConfirmed;
  };

  /** On Done, once for each recipe with a change still planned until one says yes: the next screen is that recipe's form with the changes applied. "Not now" leaves them planned. */
  const askToUpdate = async (
    targets: ChangeTarget[],
  ): Promise<ChangeTarget | null> => {
    const [first, ...rest] = targets;
    if (first === undefined) return null;

    const name = isPlate ? first.title : 'the recipe';
    const planned =
      first.texts.length === 1
        ? `You planned this change: “${first.texts[0]}”`
        : `You planned ${first.texts.length} changes.`;
    const isConfirmed = await ask({
      title: `Update ${name}?`,
      message: `${planned} Update ${name} with ${first.texts.length === 1 ? 'it' : 'them'} now? Not now keeps ${first.texts.length === 1 ? 'it' : 'them'} planned.`,
      confirmText: 'Update now',
      cancelText: 'Not now',
    });
    return isConfirmed ? first : askToUpdate(rest);
  };

  const confirmDiscardOf = (title: string, message: string) =>
    ask({
      title,
      message,
      confirmText: 'Discard',
      cancelText: 'Keep editing',
      destructive: true,
    });

  const confirmDiscard = async () => {
    if (capture.hasDraft && capture.draft?.noteId != null) {
      return confirmDiscardOf(
        'Discard your changes?',
        'The entry stays as it was saved.',
      );
    }
    if (capture.hasDraft) {
      return confirmDiscardOf(
        'Discard this entry?',
        "It isn't saved yet. Discarding it loses what you typed.",
      );
    }
    if (putAway.hasDraft) {
      return confirmDiscardOf(
        'Discard this box?',
        "It isn't saved yet. Discarding it loses what you chose.",
      );
    }
    return true;
  };

  const leaveNow = (then?: PinchSubview, isKeeping = false) => {
    recordTurn('action', 'left cooking');
    if (!isKeeping) {
      shouldKeepPushes.current = false;
      clearCookingSession(uid, sessionId);
    }
    if (then === undefined) closeIfStillOpen();
    else replaceSubviewIf(isStillOpen, then);
  };

  const leave = async (isFinishing = false) => {
    if (!(await confirmDiscard())) return;
    if (!(await confirmLeave(isFinishing))) return;
    leaveNow(undefined, hasUnfinished && !isFinishing);
  };

  const getOverlay = () =>
    rootRef.current?.closest<HTMLElement>('[data-subview-scroller]') ?? null;

  const startEdit = async (recipeId: string, changeIds: string[]) => {
    if (isEditing || !(await confirmDiscard())) return;
    const target = entries.find(
      (candidate) => candidate.recipe.id === recipeId,
    );
    if (!target) return;
    voice.stop();
    setDockOpen(null);
    scrollBeforeEdit.current = getOverlay()?.scrollTop ?? 0;
    editDirtyRef.current = false;
    setEditTitle(target.recipe.title);
    setEdit({
      recipeId,
      changeIds,
      token: generateUuid(),
      isFromFinish: isFinished,
    });
  };

  const leaveEdit = async () => {
    if (editBackStepRef.current?.()) return;
    if (isAskingToLeaveEdit.current) return;
    if (editDirtyRef.current) {
      isAskingToLeaveEdit.current = true;
      const isConfirmed = await ask({
        title: 'Discard your changes?',
        message: "They aren't saved yet. Going back to cooking loses them.",
        confirmText: 'Discard',
        cancelText: 'Keep editing',
        destructive: true,
      }).finally(() => {
        isAskingToLeaveEdit.current = false;
      });
      if (!isConfirmed) return;
    }
    setEdit(null);
  };

  const finishEdit = (saved: NonNullable<typeof edit>) => {
    setEditedIds((current) =>
      current.includes(saved.recipeId) ? current : [...current, saved.recipeId],
    );
    if (saved.isFromFinish) {
      setFollowUps((current) => ({ ...current, [saved.recipeId]: 'CHANGED' }));
    }
    setEdit((current) => (current?.token === saved.token ? null : current));
  };

  const chooseNothing = (recipeId: string) =>
    setFollowUps((current) => ({ ...current, [recipeId]: 'NOTHING' }));

  useLayoutEffect(() => {
    if (wasDraftOpen.current && !isDraftOpen && isFinishShown) {
      getOverlay()?.scrollTo({ top: scrollAtTap.current });
    }
    wasDraftOpen.current = isDraftOpen;
  }, [isDraftOpen, isFinishShown]);

  useLayoutEffect(() => {
    if (edit === null) {
      getOverlay()?.scrollTo({ top: scrollBeforeEdit.current });
    }
  }, [edit]);

  const cancelCapture = async () => {
    if (!(await confirmDiscard())) return;
    capture.cancel();
    focusPrimary();
  };

  const deleteCaptured = async () => {
    const kind = capture.draft?.kind;
    if (kind === undefined) return;
    const word = kind === 'CHANGE' ? 'change' : kind === 'TIP' ? 'tip' : 'note';
    const isConfirmed = await ask({
      title: `Delete this ${word}?`,
      message: `It comes off the recipe's notes. This can't be undone.`,
      confirmText: 'Delete',
      cancelText: 'Keep it',
      destructive: true,
    });
    if (isConfirmed) {
      await capture.remove();
      focusPrimary();
    }
  };

  const focusPrimary = () =>
    window.requestAnimationFrame(() =>
      primaryRef.current?.focus({ preventScroll: true }),
    );

  const saveServings = async (id: string, next: number) => {
    const cook = selectCooksById(store.getState()).get(id);
    if (!cook || cook.servings === next) return;
    setMarkError(null);
    try {
      await dispatch(
        updateCook({ uid, id, servings: next, cookedAt: cook.cookedAt }),
      ).unwrap();
    } catch (error) {
      setMarkError(getErrorMessage(error, 'Unable to save the servings.'));
    }
  };

  const changeServings = (recipeId: string, next: number) => {
    updateRecipe(recipeId, { servings: next });
    const recordedCookId =
      records.find((record) => record.recipeId === recipeId)?.recordedCookId ??
      null;
    if (recordedCookId !== null) void saveServings(recordedCookId, next);
  };

  const getMarkable = (scope: string[]) =>
    records.filter(
      (record) =>
        scope.includes(record.recipeId) &&
        record.recordedCookId === null &&
        !record.isAlreadyMarked &&
        !record.isHistoryFull &&
        !record.entry.isRemoved,
    );
  const markable = getMarkable(finishPanel ?? []);

  const writeCooks = async (
    targets: { recipeId: string; servings: number; entry: CookEntry }[],
  ) => {
    const groups = groupByPlannedMeal(
      targets.map((target) => ({
        ...target,
        plannedMealId: target.entry.plannedMealId,
      })),
    );
    const written = await Promise.all(
      groups.map(async (group) => {
        if (group.plannedMealId !== null) {
          const results = await markPlannedPlate({
            plannedMealId: group.plannedMealId,
            entries: group.targets.map((target) => ({
              recipeId: target.recipeId,
              servings: target.servings,
            })),
            cookedAt: Date.now(),
          });
          return results
            .filter((result) => result.isNew)
            .map((result) => [result.recipeId, result.id] as const);
        }
        const ids = await Promise.all(
          group.targets.map((target) =>
            markRecipeCooked(target.entry.recipe, target.servings, {
              isToasted: false,
            }),
          ),
        );
        return group.targets.map(
          (target, at) => [target.recipeId, ids[at]] as const,
        );
      }),
    );
    return written.flat();
  };

  /** The cooks written, or null when the write failed or one is already under way. */
  const markCooked = async (scope: string[], isQueued = false) => {
    const targets = getMarkable(scope);
    if (isMarking && !isQueued) return null;
    if (!canMark || targets.length === 0) return [];
    setMarkError(null);
    setIsMarking(true);
    marksInFlight.current += 1;
    const settle = () => {
      marksInFlight.current -= 1;
      if (marksInFlight.current === 0) setIsMarking(false);
    };
    try {
      const written = await writeCooks(targets);
      setUndoState((current) => (current === 'PENDING' ? current : null));
      setCookedIds((current) => ({
        ...current,
        ...Object.fromEntries(written),
      }));
      settle();
      return written;
    } catch (error) {
      setMarkError(getErrorMessage(error, 'Unable to mark this as cooked.'));
      settle();
      return null;
    }
  };

  const saveTiming = async (
    cooks: (readonly [string, string])[],
    totals: StepClockTotals,
  ) => {
    if (cooks.length === 0) return;
    try {
      await dispatch(
        setCookTiming({
          uid,
          timings: cooks.map(([recipeId, id]) => {
            const steps =
              entries.find((candidate) => candidate.recipe.id === recipeId)
                ?.recipe.steps ?? [];
            const durationSeconds = Math.round(
              getDishClockMs(totals, recipeId, steps.length) / 1_000,
            );
            return {
              id,
              durationSeconds: durationSeconds > 0 ? durationSeconds : null,
              stepTimes: getCookStepTimes(totals, recipeId, steps),
            };
          }),
        }),
      ).unwrap();
    } catch (error) {
      if (cooks.every(([, id]) => undoneIds.current.has(id))) return;
      setMarkError(getErrorMessage(error, 'Unable to save how long it took.'));
    }
  };

  const showRecipe = (recipeId: string) => {
    setCurrentId(recipeId);
    scrollToTop();
  };

  const undoMarked = async () => {
    const scope = finishPanel ?? [];
    const ids = Object.entries(cookedIds)
      .filter(([recipeId]) => scope.includes(recipeId))
      .map(([, id]) => id);
    if (ids.length === 0 || undoState !== null) return;
    setMarkError(null);
    setUndoState('PENDING');
    ids.forEach((id) => undoneIds.current.add(id));
    try {
      await undoCooks(ids);
      setFollowUps((current) =>
        Object.fromEntries(
          Object.entries(current).filter(
            ([recipeId]) => !scope.includes(recipeId),
          ),
        ),
      );
      setCookedIds((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([, id]) => !ids.includes(id)),
        ),
      );
      setUndoState(null);
      setFinishedIds((current) => current.filter((id) => !scope.includes(id)));
      setFinishPanel(null);
      showRecipe(scope[0]);
    } catch (error) {
      ids.forEach((id) => undoneIds.current.delete(id));
      setUndoState('FAILED');
      setMarkError(
        `Couldn't undo that. ${getErrorMessage(error, 'You can delete it from the cooking history.')}`,
      );
    }
  };

  const openPanel = (scope: string[]) => {
    voice.stop();
    // eslint-disable-next-line react-hooks/purity -- runs from a tap; once the voice actions are connected the compiler flags every clock read here
    finishedAt.current = Date.now();
    const totals = readStepClock(stepClock.current, finishedAt.current);
    finishTiming.current = { totals };
    setCookedForMs(
      scope.length === 1
        ? getDishClockMs(
            totals,
            scope[0],
            entries.find((candidate) => candidate.recipe.id === scope[0])
              ?.recipe.steps.length ?? 0,
          )
        : sumStepClock(totals),
    );
    setFinishPanel(scope);
    scrollToTop();
    focusPrimary();
    return totals;
  };

  const finishDishes = (scope: string[]) => {
    const totals = openPanel(scope);
    const recorded = records.flatMap((record) =>
      scope.includes(record.recipeId) && record.recordedCookId !== null
        ? [[record.recipeId, record.recordedCookId] as const]
        : [],
    );
    recorded.forEach(([recipeId, id]) => {
      const record = records.find(
        (candidate) => candidate.recipeId === recipeId,
      );
      if (record) void saveServings(id, record.servings);
    });
    setFinishedIds((current) => Array.from(new Set([...current, ...scope])));
    setFinishingIds((current) => [...current, ...scope]);
    // Finished at the tap, and each write starts at its tap: a write's promise waits on the server,
    // so offline a dish chained behind another would never reach Firestore's queue.
    void markCooked(scope, true).then((written) => {
      setFinishingIds((current) => current.filter((id) => !scope.includes(id)));
      if (written === null) {
        setFinishedIds((current) =>
          current.filter((id) => !scope.includes(id)),
        );
        return;
      }
      return saveTiming([...recorded, ...written], totals);
    });
  };

  const handleNext = () => {
    if (hasSteps && index < lastIndex) {
      noteTap(`tap Next: step ${index + 1} → ${index + 2}`);
      goBy(1);
      return;
    }
    if (!hasSteps) {
      if (otherDishId !== null) {
        noteTap('tap Next: next dish');
        showRecipe(otherDishId);
        focusPrimary();
      }
      return;
    }
    if (!canMark) {
      noteTap('tap Finish');
      void leave(true);
      return;
    }
    if (isDishDone) {
      noteTap('tap Finish: opened the finished dish');
      openPanel([recipe.id]);
      return;
    }
    noteTap('tap Finish');
    finishDishes(finish.kind === 'ALL' ? unfinishedIds : [recipe.id]);
  };

  const backToCooking = () => {
    const target = getNextUnfinishedDish(
      entries.map((candidate) => candidate.recipe.id),
      finishedIds,
      finishPanel?.[0] ?? recipe.id,
    );
    setFinishPanel(null);
    if (target !== null) showRecipe(target);
    focusPrimary();
  };

  const showDishFromStrip = (recipeId: string) => {
    noteTap(
      `showed ${entries.find((candidate) => candidate.recipe.id === recipeId)?.recipe.title ?? 'a dish'}`,
    );
    if (!finishedIds.includes(recipeId)) {
      showRecipe(recipeId);
      return;
    }
    setCurrentId(recipeId);
    openPanel([recipeId]);
  };

  const handleDone = async () => {
    // eslint-disable-next-line react-hooks/purity -- runs from a tap; once the voice actions are connected the compiler flags every clock read here
    if (Date.now() - finishedAt.current < DONE_GUARD_MS) return;
    if (!(await confirmDiscard())) return;
    if (!(await confirmLeave(true))) return;
    noteTap('tap Done');
    const target = await askToUpdate(changeTargets);
    leaveNow(
      target === null
        ? undefined
        : { kind: 'recipe', id: target.recipeId, fromChangeIds: target.ids },
    );
  };

  const toggleGotOut = useCallback(
    (id: string, isOut: boolean) =>
      setPlate((current) => {
        const known = current[recipe.id];
        return known
          ? {
              ...current,
              [recipe.id]: {
                ...known,
                gotOut: { ...known.gotOut, [id]: isOut },
              },
            }
          : current;
      }),
    [recipe.id],
  );
  const toggleGotOutFor = (recipeId: string, id: string, isOut: boolean) =>
    setPlate((current) => {
      const known = current[recipeId];
      return known
        ? {
            ...current,
            [recipeId]: {
              ...known,
              gotOut: { ...known.gotOut, [id]: isOut },
            },
          }
        : current;
    });
  const setAddedIds = (
    ids: string[],
    isAdded: boolean,
    step = index,
    recipeId = recipe.id,
  ) =>
    setPlate((current) => {
      const known = current[recipeId];
      return known
        ? {
            ...current,
            [recipeId]: {
              ...known,
              added: {
                ...known.added,
                ...Object.fromEntries(
                  ids.map((id) => [`${step}:${id}`, isAdded]),
                ),
              },
            },
          }
        : current;
    });
  const toggleAdded = (id: string, isAdded: boolean) =>
    setAddedIds([id], isAdded);
  const resetGotOutFor = (recipeId: string) =>
    updateRecipe(recipeId, { gotOut: {} });
  const resetGotOut = useCallback(
    () =>
      setPlate((current) => {
        const known = current[recipe.id];
        return known
          ? { ...current, [recipe.id]: { ...known, gotOut: {} } }
          : current;
      }),
    [recipe.id],
  );

  const noteTick = (recipeId: string, lineId: string, state: string) => {
    const line = entries
      .find((candidate) => candidate.recipe.id === recipeId)
      ?.recipe.ingredients.find((found) => found.id === lineId);
    noteTap(
      `tap: ${line ? getLineName(line, ingredientsById) : lineId} ${state}`,
    );
  };
  const noteServings = (recipeId: string, next: number) =>
    noteTap(
      `tap: servings ${plate[recipeId]?.servings ?? 'as planned'} → ${next}`,
    );

  const startTimer = (
    target: Recipe,
    stepNumber: number,
    seconds: number,
    label: string,
  ) =>
    timers.start(
      {
        recipeId: target.id,
        recipeTitle: target.title,
        stepNumber,
        stepName:
          getStepName(target.steps[stepNumber - 1] ?? '') ||
          `Step ${stepNumber}`,
      },
      seconds,
      label,
    );

  /** A timer the person named for something no step mentions; it runs in the background and never takes the screen. */
  const startKitchenTimer = (name: string, seconds: number) =>
    timers.start(
      {
        recipeId: null,
        recipeTitle: null,
        stepNumber: 0,
        stepName: toKitchenTimerName(name),
      },
      seconds,
      formatDuration(seconds),
      false,
    );
  const draftSeconds = getDraftSeconds(timerDraft);
  const handleStartDraft = () => {
    if (draftSeconds === null || timers.isFull) return;
    noteTap('tap Start timer');
    if (startKitchenTimer(timerDraft.name, draftSeconds) !== null) {
      setTimerDraft(EMPTY_KITCHEN_TIMER_DRAFT);
    }
  };
  const getStartNote = () => {
    if (timers.isFull) {
      return `${MAX_COOK_TIMERS} timers are going. Another can start once one finishes or is reset.`;
    }
    if (draftSeconds !== null) return null;
    return timerDraft.length === 'OTHER'
      ? 'Type whole minutes, up to 1,440.'
      : 'Pick a length to start.';
  };

  const jumpTo = (recipeId: string, stepIndex: number) => {
    const target = entries.find(
      (candidate) => candidate.recipe.id === recipeId,
    );
    if (!target) return;
    timers.unfocus();
    updateRecipe(recipeId, {
      stepIndex: Math.max(
        0,
        Math.min(stepIndex, target.recipe.steps.length - 1),
      ),
    });
    setCurrentId(recipeId);
    if (view !== 'steps') recordTurn('state', `view: ${view} → steps`);
    setView('steps');
    setFinishPanel(null);
    scrollToTop();
  };

  const openAdd = (search = '') => {
    setAddSearch(search);
    if (!isAddView) setAddReturn(isGatherView ? 'gather' : 'steps');
    timers.unfocus();
    showView('add');
  };
  const closeAdd = () => showView(addReturn);
  const showExistingDish = (recipeId: string) => {
    setView('steps');
    setFinishPanel(null);
    showDishFromStrip(recipeId);
  };
  const addDishes = (list: NewCookDish[]) => {
    const { added, skippedCount } = onAddDishes(list);
    recordTurn(
      'action',
      `added ${added.map((dish) => recipesById.get(dish.recipeId)?.title ?? 'a dish').join(', ') || 'no dish'}${skippedCount > 0 ? `, ${skippedCount} already cooking` : ''}`,
    );
    if (added.length === 0) {
      closeAdd();
      return;
    }
    const addedRecipes = added.flatMap((dish) => {
      const found = recipesById.get(dish.recipeId);
      return found ? [{ dish, recipe: found }] : [];
    });
    setPlate((current) => ({
      ...current,
      ...getPlateStart(
        addedRecipes.map(({ dish, recipe: found }) => ({
          recipeId: found.id,
          recipeServings: found.servings,
          plannedServings: dish.plannedServings,
        })),
      ),
    }));
    setOpenedUpdatedAt(
      (current) =>
        new Map([
          ...current,
          ...addedRecipes.map(
            ({ recipe: found }) => [found.id, found.updatedAt] as const,
          ),
        ]),
    );
    const toGather = addedRecipes
      .filter(({ recipe: found }) => found.ingredients.length > 0)
      .map(({ recipe: found }) => found.id);
    setCurrentId(added[0].recipeId);
    setFinishPanel(null);
    setGatherIds(toGather);
    setAddNote(
      skippedCount > 0 ? `Added ${added.length}. ${COOK_DISH_CAP_LINE}` : null,
    );
    showView(toGather.length > 0 ? 'gather' : 'steps');
  };
  const canStopDish = unfinishedIds.length > 1;
  const [isDishesOpen, setIsDishesOpen] = useState(false);
  const stopDish = (id: string) => {
    const stopped = entries.find((candidate) => candidate.recipe.id === id);
    if (stopped === undefined) return;
    const saved = timers
      .removeDish(id)
      .map((timer): ResumeTimer =>
        timer.status === 'running'
          ? { ...timer, name: null, reminderId: null }
          : { ...timer, name: null },
      );
    const nextId = getNextUnfinishedDish(
      entries.map((candidate) => candidate.recipe.id),
      finishedIds,
      id,
    );
    const { dish, at } = onRemoveDish(id);
    if (id === currentId) setCurrentId(nextId ?? entries[0].recipe.id);
    showView('steps');
    showUndo(`Took ${stopped.recipe.title} off`, () => {
      onRestoreDish(dish, at);
      timers.restore(restoreTimers(saved, [stopped]).timers);
      setCurrentId(id);
    });
  };

  const askToStopDish = async (id: string) => {
    setIsDishesOpen(false);
    const target = entries.find((candidate) => candidate.recipe.id === id);
    noteTap(`tap: take ${target?.recipe.title ?? 'a dish'} off`);
    const live = timers.timers.filter(
      (timer) => timer.recipeId === id && timer.status !== 'done',
    );
    if (target === undefined) return;
    if (live.length > 0) {
      const first = live[0];
      // eslint-disable-next-line react-hooks/purity -- runs from a tap; once the voice actions are connected the compiler flags every clock read here
      const left = formatClock(getRemainingMs(first, Date.now()));
      const isConfirmed = await ask({
        title: `Take ${target.recipe.title} off?`,
        message:
          live.length === 1
            ? `Its ${left} timer stops.`
            : `Its ${live.length} timers stop.`,
        confirmText: 'Take it off',
        cancelText: 'Keep it',
        destructive: true,
      });
      if (!isConfirmed) return;
    }
    stopDish(id);
  };

  const endCook = async () => {
    setIsDishesOpen(false);
    const liveCount = timers.timers.filter(
      (timer) => timer.status !== 'done',
    ).length;
    const names = LIST_FORMAT.format(
      unfinishedIds.flatMap((id) => {
        const found = entries.find((candidate) => candidate.recipe.id === id);
        return found ? [found.recipe.title] : [];
      }),
    );
    const isConfirmed = await ask({
      title: 'End this cook?',
      message: `${names} ${unfinishedIds.length === 1 ? 'is' : 'are'} still cooking. ${
        liveCount === 0
          ? 'Nothing is marked as cooked.'
          : `${liveCount === 1 ? '1 timer stops' : `${liveCount} timers stop`}, and nothing is marked as cooked.`
      }`,
      confirmText: 'End this cook',
      cancelText: 'Keep cooking',
      destructive: true,
    });
    if (!isConfirmed) return;
    timers.clear();
    leaveNow();
  };

  const backToStep = () => {
    timers.unfocus();
    scrollToTop();
  };

  const endTimer = (id: string) => {
    timers.dismiss(id);
    scrollToTop();
  };

  const goNextFromTimer = () => {
    if (focused === null || timerNext === null) return;
    if (focused.status === 'done') timers.dismiss(focused.id);
    if (timerNext.kind === 'STEP') {
      jumpTo(timerNext.recipeId, timerNext.stepIndex);
      return;
    }
    const target = positions.find(
      (position) => position.recipeId === timerNext.recipeId,
    );
    jumpTo(timerNext.recipeId, target?.stepIndex ?? 0);
  };

  const handleTimerSwipe = (direction: 1 | -1) =>
    direction === 1 ? goNextFromTimer() : backToStep();

  const tapPause = (id: string) => {
    recordTurn('action', 'tap Pause');
    timers.pause(id);
  };
  const tapResume = (id: string) => {
    recordTurn('action', 'tap Resume');
    timers.resume(id);
  };
  const tapExtend = (id: string, ms: number) => {
    recordTurn('action', 'tap add time');
    timers.extend(id, ms);
  };
  const tapEnd = (id: string) => {
    recordTurn('action', 'tap Reset or Dismiss');
    endTimer(id);
  };
  const swipeTimer = (direction: 1 | -1) => {
    recordTurn(
      'action',
      `swipe ${direction === 1 ? 'on' : 'back'} from a timer`,
    );
    handleTimerSwipe(direction);
  };

  const focusKey =
    focused === null ? null : `${focused.id}:${focused.status === 'done'}`;
  const shownFocusKey = useRef(focusKey);
  useEffect(() => {
    if (shownFocusKey.current === focusKey) {
      return;
    }
    const wasShown = shownFocusKey.current !== null;
    shownFocusKey.current = focusKey;
    if (focusKey !== null) {
      // eslint-disable-next-line react-hooks/purity -- runs in an effect; once the voice actions are connected the compiler flags every clock read here
      const shownAt = Date.now();
      guardedUntil.current = shownAt + DONE_GUARD_MS;
      if (focusKey.endsWith(':true')) {
        voiceGuardedUntil.current = shownAt + VOICE_DONE_GUARD_MS;
      }
    }
    if (focusKey !== null && !wasShown) {
      rootRef.current
        ?.closest<HTMLElement>('[data-subview-scroller]')
        ?.scrollTo({ top: 0 });
    }
    const frame = window.requestAnimationFrame(() => {
      if (hasDialogOnTop()) {
        missedFocus.current = true;
        return;
      }
      primaryRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusKey]);

  const showView = (next: CookView) => {
    if (next !== view) recordTurn('state', `view: ${view} → ${next}`);
    setView(next);
    scrollToTop();
    focusPrimary();
  };

  const handleShowTimers = () => {
    timers.unfocus();
    showView('timers');
  };

  useEffect(() => {
    if (
      isEditing ||
      capture.isOpen ||
      (focused === null && (!isStepsView || !hasSteps))
    ) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isTyping(event.target) ||
        hasDialogOnTop()
      ) {
        return;
      }
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      if (focused === null) {
        goByHand('arrow key', direction);
        return;
      }
      noteTap(`arrow key ${event.key} on a timer`);
      handleTimerSwipe(direction);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const showStepsView = () => {
    if (!isStepsView) showView('steps');
  };

  useEffect(() => {
    if (pending === null) return;
    const timeoutId = window.setTimeout(() => setPending(null), COOK_CHOICE_MS);
    return () => window.clearTimeout(timeoutId);
  }, [pending]);
  const voiceStep =
    focused !== null && focusedEntry !== null
      ? {
          recipe: focusedEntry.recipe,
          stepNumber: focusedIndex + 1,
          text: focusedStepText,
        }
      : { recipe, stepNumber: index + 1, text: stepText };
  const spokenShownStep =
    focused !== null && focusedEntry !== null
      ? toSpokenStep({
          number: focusedIndex + 1,
          count: focusedSteps.length,
          text: focusedStepText,
          section: null,
          dishTitle: isPlate ? focusedEntry.recipe.title : null,
        })
      : spokenStep;
  const getVoiceTimers = () =>
    withTimeLeft(timers.timers, getRemainingMs).map((timer) => ({
      ...timer,
      names: getTimerNames(timer),
      endedAt: timer.status === 'done' ? timer.endedAt : undefined,
    }));
  type VoiceTimer = ReturnType<typeof getVoiceTimers>[number];
  const noTimer = (target: CookTimerTarget, state: string) => {
    if (target.name !== null) {
      return refuse(`No ${target.name} timer is ${state}.`);
    }
    return target.seconds === null
      ? refuse(`No timer is ${state}.`)
      : refuse(`No ${formatDuration(target.seconds)} timer is ${state}.`);
  };
  const capRefusal = refuse(
    `${MAX_COOK_TIMERS} timers are going already.`,
    `${MAX_COOK_TIMERS} timers are already going. Reset or finish one first.`,
  );

  const showDish = (recipeId: string) => {
    if (focused === null) {
      showRecipe(recipeId);
      return;
    }
    jumpTo(recipeId, plate[recipeId]?.stepIndex ?? 0);
  };
  const getTitle = (recipeId: string) =>
    entries.find((candidate) => candidate.recipe.id === recipeId)?.recipe
      .title ?? 'the next recipe';
  const isRingingInFront = focused?.status === 'done';
  const isAnyRinging = timers.timers.some((timer) => timer.status === 'done');
  const isJustRung = () =>
    isRingingInFront && isBeforeDeadline(voiceGuardedUntil.current);
  const justRang = (goal: string) =>
    refuse(
      `Just rang: say that again ${goal}.`,
      `The timer just rang. Say that again ${goal}.`,
    );
  const ringingRefusal = refuse(
    'That timer is ringing. Say “dismiss”.',
    'That timer is ringing. Say dismiss.',
  );
  const finishRefusal = () => {
    if (!hasSteps) return refuse('This recipe has no steps yet.');
    if (next.kind === 'FINISH') {
      return refuse(
        'Last step: tap Finish yourself.',
        "That's the last step. Tap Finish when you're done.",
      );
    }
    return refuse(
      'Finish is on the last step.',
      "Finish is on the last step. Tap it yourself when you're done.",
    );
  };
  const getVoiceServings = (recipeId: string) => {
    const entry = entries.find((candidate) => candidate.recipe.id === recipeId);
    return (
      plate[recipeId]?.servings ??
      (entry
        ? getCookStartServings(entry.recipe.servings, entry.plannedServings)
        : voiceStep.recipe.servings)
    );
  };
  const gatherEntries = entries.filter(
    (candidate) =>
      gatherIds === null || gatherIds.includes(candidate.recipe.id),
  );
  const getGatherDishes = () =>
    (gatherEntries.length > 0 ? gatherEntries : entries).map((candidate) => {
      const state = plate[candidate.recipe.id];
      const dishServings =
        state?.servings ??
        getCookStartServings(
          candidate.recipe.servings,
          candidate.plannedServings,
        );
      return {
        recipe: candidate.recipe,
        rows: getRows(candidate.recipe, dishServings),
        hasWrittenAmounts: (
          matchesByRecipe.get(candidate.recipe.id) ?? []
        ).some((match) => match.hasWrittenAmount),
        servings: dishServings,
        plannedServings: candidate.plannedServings,
        gotOut: state?.gotOut ?? {},
      };
    });
  const getLineNames = (line: Recipe['ingredients'][number]) => {
    const ingredient =
      line.ingredientId === null
        ? undefined
        : ingredientsById.get(line.ingredientId);
    if (ingredient) return [ingredient.name, ...ingredient.aliases];
    return line.freeText ? [line.freeText] : [];
  };
  const getGatherItems = (dishes: ReturnType<typeof getGatherDishes>) => {
    const namesByKey = new Map(
      entries.flatMap((candidate) =>
        candidate.recipe.ingredients.map(
          (line) => [getLineKey(line), getLineNames(line)] as const,
        ),
      ),
    );
    return combineGatherDishes(dishes, units).map((line) => ({
      key: line.key,
      name: line.name,
      names: [line.name, ...(namesByKey.get(line.key) ?? [])],
      sources: line.sources,
      isOut: isGatherLineOut(line, dishes),
      isAnyOut: line.sources.some(
        ({ recipeId, lineId }) =>
          dishes.find((dish) => dish.recipe.id === recipeId)?.gotOut[lineId] ===
          true,
      ),
    }));
  };
  const getGatherVoiceRows = () => {
    const dishes = getGatherDishes();
    return dishes.flatMap((dish) =>
      dish.rows.map((row) => ({
        ...row,
        dishTitle: dish.recipe.title,
        groupLabel: isPlate
          ? [dish.recipe.title, row.groupLabel].filter(Boolean).join(', ')
          : row.groupLabel,
      })),
    );
  };
  const getVoiceRows = () =>
    isGatherView
      ? getGatherDishes().flatMap((dish) => dish.rows)
      : voiceStep.recipe.id === recipe.id
        ? rows
        : getRows(
            voiceStep.recipe,
            plate[voiceStep.recipe.id]?.servings ?? voiceStep.recipe.servings,
          );

  /** A question from a Pepper turn is a line to say, never a pending voice question: the person's answer goes back to Pepper as the next turn. */
  const askAloud = (show: string, speak: string): CookVoiceResult =>
    isPepperRun.current ? refuse(show, speak) : done(show, speak);
  const askWhich = (
    verb: PendingTimerVerb,
    asked: VoiceTimer[],
    arg: TimerArg,
    missed: string | null = null,
  ): CookVoiceResult => {
    if (!isPepperRun.current) {
      setPending({
        kind: 'TIMER',
        ids: asked.map((timer) => timer.id),
        verb,
        ...arg,
      });
    }
    const { show, speak } = describeTimerQuestion(
      asked.map((timer) => ({
        name:
          timer.recipeId === null && !isNamedKitchenTimer(timer)
            ? `${timer.label} timer`
            : timer.stepName,
        label: timer.label,
      })),
      TIMER_VERB_WORDS[verb],
      missed,
    );
    return askAloud(show, speak);
  };
  const askGuess = (
    verb: PendingTimerVerb,
    guess: VoiceTimer,
    arg: TimerArg,
    missed: string,
  ): CookVoiceResult => {
    if (!isPepperRun.current) {
      setPending({
        kind: 'TIMER',
        ids: [guess.id],
        verb,
        isConfirm: true,
        ...arg,
      });
    }
    const { show, speak } = describeTimerGuess(guess.stepName, missed);
    return askAloud(show, speak);
  };
  const askLength = (name: string | null): CookVoiceResult => {
    if (!isPepperRun.current) setPending({ kind: 'LENGTH', name });
    return askAloud(
      name === null ? 'How long?' : `How long for ${name}?`,
      name === null
        ? 'How long should the timer run?'
        : `How long for the ${name} timer?`,
    );
  };
  const startKitchenByVoice = (
    name: string | null,
    seconds: number,
  ): CookVoiceResult => {
    if (timers.isFull) return capRefusal;
    const id = startKitchenTimer(name ?? '', seconds);
    if (id === null) return capRefusal;
    const label = formatDuration(seconds);
    const shownName = name === null ? null : toKitchenTimerName(name);
    return done(
      `Started the ${shownName === null ? label : shownName} timer`,
      `Started a ${toSpokenLabel(label)}${shownName === null ? '' : ` ${shownName.toLowerCase()}`} timer.`,
    );
  };
  const applyToTimer = (
    verb: PendingTimerVerb,
    id: string,
    arg: TimerArg,
  ): CookVoiceResult => {
    const timer = getVoiceTimers().find((candidate) => candidate.id === id);
    if (!timer) return refuse('That timer is gone.');
    const name = showTimerName(timer);
    const spoken = saidTimerName(timer);
    if (verb === 'PAUSE') {
      if (timer.status !== 'running')
        return refuse(`The ${name} isn't running.`);
      timers.pause(id);
      return done(`Paused the ${name}`, `Paused the ${spoken}.`);
    }
    if (verb === 'RESUME') {
      if (timer.status !== 'paused') return refuse(`The ${name} isn't paused.`);
      timers.resume(id);
      return done(`Resumed the ${name}`, `Resumed the ${spoken}.`);
    }
    if (verb === 'EXTEND') {
      if (!timers.extend(id, arg.ms)) {
        return timer.status === 'done' && timers.isFull
          ? capRefusal
          : refuse('A timer can run for a day at most.');
      }
      const added = formatDuration(arg.ms / 1000);
      return done(
        `Added ${added} to the ${name}`,
        `Added ${toSpokenLabel(added)} to the ${spoken}.`,
      );
    }
    if (verb === 'RENAME') {
      const newName = toKitchenTimerName(arg.name);
      timers.rename(id, newName);
      return done(
        `Renamed the ${name} to ${newName}`,
        `Renamed the ${spoken} to ${newName}.`,
      );
    }
    if (timer.status === 'done') {
      if (timer.id === focused?.id && isJustRung()) {
        return justRang('to dismiss it');
      }
      endTimer(id);
      return done(`Dismissed the ${name}`, `Dismissed the ${spoken}.`);
    }
    if (timer.status === 'running') {
      timers.pause(id);
      return done(
        'Paused. Say “stop” again to reset it.',
        `Paused the ${spoken}. Say stop again to reset it.`,
      );
    }
    endTimer(id);
    return done(`Reset the ${name}`, `Reset the ${spoken}.`);
  };
  const applyToAll = (
    verb: PendingTimerVerb,
    ids: string[],
    arg: TimerArg,
  ): CookVoiceResult => {
    if (ids.length === 1) return applyToTimer(verb, ids[0], arg);
    const results = ids.map((id) => applyToTimer(verb, id, arg));
    const count = results.filter((result) => result.ok).length;
    if (count === 0) return results[0];
    const text =
      verb === 'PAUSE'
        ? `Paused ${count} timers`
        : verb === 'RESUME'
          ? `Resumed ${count} timers`
          : `Added ${formatDuration(arg.ms / 1000)} to ${count} timers`;
    return done(text, `${text}.`);
  };
  /** Stop on several: ring first (dismissed), else what runs is paused, else what is paused is reset, the same two taps "stop" takes on one. */
  const stopAll = (list: VoiceTimer[]): CookVoiceResult => {
    const ringing = list.filter((timer) => timer.status === 'done');
    const running = list.filter((timer) => timer.status === 'running');
    const act =
      ringing.length > 0 ? ringing : running.length > 0 ? running : list;
    if (act.length === 1) return applyToTimer('STOP', act[0].id, NO_ARG);
    if (ringing.length > 0 && isRingingInFront && isJustRung()) {
      return justRang('to dismiss them');
    }
    act.forEach((timer) => applyToTimer('STOP', timer.id, NO_ARG));
    if (ringing.length > 0) {
      return done(
        `Dismissed ${act.length} timers`,
        `Dismissed ${act.length} timers.`,
      );
    }
    return running.length > 0
      ? done(
          `Paused ${act.length} timers. Say “stop all” again to reset them.`,
          `Paused ${act.length} timers. Say stop all again to reset them.`,
        )
      : done(`Reset ${act.length} timers`, `Reset ${act.length} timers.`);
  };
  const applyResolution = (
    verb: PendingTimerVerb,
    resolution: ReturnType<typeof resolveVoiceTimers<VoiceTimer>>,
    arg: TimerArg,
    target: CookTimerTarget,
    state: string,
  ): CookVoiceResult => {
    if (resolution.kind === 'NONE') return noTimer(target, state);
    if (resolution.kind === 'GUESS') {
      return askGuess(verb, resolution.timer, arg, target.name ?? '');
    }
    if (resolution.kind === 'ASK') {
      return askWhich(verb, resolution.timers, arg, resolution.missed ?? null);
    }
    if (resolution.kind === 'ONE') {
      return applyToTimer(verb, resolution.timer.id, arg);
    }
    return verb === 'STOP'
      ? stopAll(resolution.timers)
      : applyToAll(
          verb,
          resolution.timers.map((timer) => timer.id),
          arg,
        );
  };
  const resolveTimers = (
    statuses: CookTimer['status'][],
    target: CookTimerTarget,
  ) =>
    resolveVoiceTimers(getVoiceTimers(), {
      statuses,
      target,
      focusedId: focused?.id ?? null,
    });
  const isUntargeted = (target: CookTimerTarget) =>
    target.seconds === null && target.name === null && !target.isAll;

  const readGatherLeft = (): CookVoiceResult => {
    const dishes = getGatherDishes();
    const answer = describeGatherLeft(
      dishes,
      getGatherLayout(storedGatherLayout, dishes),
      units,
    );
    return done(answer.show, answer.speak);
  };

  const applyVoiceServings = (
    target: Recipe,
    change: CookServingsChange,
  ): CookVoiceResult => {
    const current = getVoiceServings(target.id);
    const next = getSpokenServings(current, change);
    if (next < MIN_COOK_SERVINGS) {
      return refuse(
        'Half a serving is the least.',
        'Half a serving is the least I can make it.',
      );
    }
    if (next > MAX_COOK_SERVINGS) {
      return refuse(`${MAX_COOK_SERVINGS} servings is the most.`);
    }
    const lead = isPlate ? `${target.title}: ` : '';
    if (next === current) {
      return done(
        `${lead}Already ${formatServings(next)}`,
        `${lead}It's already ${formatServings(next)}.`,
      );
    }
    updateRecipe(target.id, { servings: next });
    const was = `${next > current ? 'up' : 'down'} from ${Math.round(current * 100) / 100}`;
    return done(
      `${lead}Now ${formatServings(next)}, ${was}`,
      `${lead}Okay, ${formatServings(next)}, ${was}. The amounts are updated.`,
    );
  };

  /** Why a tip, note or change can't be written from the step on screen right now, or null. */
  const getEntryBlock = () => {
    if (focused !== null || !isStepsView || !hasSteps || isFinishShown) {
      return 'Go to a step to add that.';
    }
    if (capture.isOpen) {
      return isCaptureWriting
        ? 'Finish writing this one first.'
        : 'Close this one first.';
    }
    if (!capture.isAvailable(recipe.id) || isRemoved) {
      return "Your notes aren't ready, or this recipe's are full.";
    }
    return null;
  };

  const isDishCapReached = entries.length >= MAX_COOK_DISHES;
  const dishCapRefusal = refuse(
    COOK_DISH_CAP_LINE,
    `${COOK_DISH_CAP_LINE} Finish one to add another.`,
  );
  const addDishById = (recipeId: string): CookVoiceResult => {
    const existing = entries.find(
      (candidate) => candidate.recipe.id === recipeId,
    );
    if (existing) {
      const { title } = existing.recipe;
      const state = finishedIds.includes(recipeId) ? 'cooked' : 'cooking';
      showExistingDish(recipeId);
      return done(
        `${title} is already ${state}`,
        `The ${title} is already ${state}.`,
      );
    }
    if (isDishCapReached) return dishCapRefusal;
    const found = recipesById.get(recipeId);
    if (!found) return refuse("I couldn't find that recipe.");
    addDishes([{ recipeId, plannedServings: null, plannedMealId: null }]);
    return done(
      `Added ${found.title}`,
      found.ingredients.length > 0
        ? `Added the ${found.title}. Get its ingredients out.`
        : `Added the ${found.title}.`,
    );
  };
  const switchToDish = (
    recipeId: string | null,
    candidates: string[],
  ): CookVoiceResult => {
    if (recipeId === null) {
      const titles = entries
        .filter((candidate) => candidates.includes(candidate.recipe.id))
        .map((candidate) => candidate.recipe.title);
      return refuse(
        `Which one: ${CHOICE_FORMAT.format(titles)}?`,
        `Say more of the name: ${CHOICE_FORMAT.format(titles)}.`,
      );
    }
    const target = entries.find(
      (candidate) => candidate.recipe.id === recipeId,
    );
    if (!target) return refuse('That dish isn’t on this plate.');
    if (finishedIds.includes(recipeId)) {
      showExistingDish(recipeId);
      return done(
        `Showing ${target.recipe.title}. It's cooked`,
        `The ${target.recipe.title} is already cooked.`,
      );
    }
    if (target.recipe.id === recipe.id && focused === null) {
      return done(`You're on ${recipe.title}`);
    }
    showDish(target.recipe.id);
    return done(`Showing ${target.recipe.title}`, '');
  };

  const getAddPlace = () =>
    `${recipe.id}:${plate[recipe.id]?.stepIndex ?? 0}:${view}`;
  const getAddDishRefusal = (): CookVoiceResult | null => {
    if (isFinishShown) {
      return refuse(
        'Cooking is finished.',
        'Cooking is finished. Start a new cook to add a dish.',
      );
    }
    if (isRingingInFront) {
      return refuse(
        'Dismiss the timer first.',
        'The timer is ringing. Dismiss it first.',
      );
    }
    if (isEditing || capture.isOpen) {
      return refuse('Finish what you are writing first.');
    }
    return isDishCapReached ? dishCapRefusal : null;
  };
  const makeVoiceActions = (): CookVoiceActions => ({
    next: () => {
      if (timerSecondary === 'NEXT') {
        if (isJustRung()) return justRang('to go on');
        const crossesTo =
          timerNext?.kind === 'RECIPE' ? getTitle(timerNext.recipeId) : null;
        goNextFromTimer();
        return done(
          crossesTo === null ? undefined : `Showing ${crossesTo}`,
          '',
        );
      }
      if (timerSecondary === 'BACK') {
        backToStep();
        return done(backLabel, '');
      }
      if (focused !== null) {
        return refuse(
          "Time's up: say “dismiss” first.",
          'The timer is ringing. Say dismiss to go back to your step.',
        );
      }
      if (isGatherView) {
        showView('steps');
        return done();
      }
      if (!isStepsView) return refuse('Say “steps” to go back to the steps.');
      if (next.kind === 'FINISH') return finishRefusal();
      if (next.kind === 'STEP') {
        goBy(1);
        return done();
      }
      showRecipe(next.recipeId);
      focusPrimary();
      return done(`Showing ${getTitle(next.recipeId)}`, '');
    },
    back: () => {
      if (focused !== null) {
        backToStep();
        return done();
      }
      if (isGatherView) {
        return refuse("You haven't started yet. Say “next” to start cooking.");
      }
      if (!isStepsView) {
        showView('steps');
        return done();
      }
      if (!hasSteps) return refuse('This recipe has no steps yet.');
      if (index <= 0) return refuse("You're on the first step.");
      goBy(-1);
      return done();
    },
    repeat: () =>
      voiceStep.text === ''
        ? refuse('This recipe has no steps yet.')
        : done(undefined, spokenShownStep),
    showIngredients: () => {
      if (focused !== null) backToStep();
      if (isGatherView) return done();
      if (isWide) {
        return focused !== null
          ? done()
          : refuse('The ingredients are already beside the steps.');
      }
      if (view !== 'ingredients') showView('ingredients');
      return done();
    },
    showSteps: () => {
      if (focused !== null) backToStep();
      showStepsView();
      return done();
    },
    finish: finishRefusal,
    showTimers: () => {
      timers.unfocus();
      if (view !== 'timers') showView('timers');
      return done();
    },
    startTimer: (seconds, name) => {
      if (name === null) {
        const durations = findDurations(voiceStep.text).map((found) => ({
          seconds: found.seconds,
          label: formatDuration(found.seconds),
        }));
        const ready = getReadyStepTimers(timers.timers, {
          recipeId: voiceStep.recipe.id,
          stepNumber: voiceStep.stepNumber,
          durations,
        });
        const slot =
          seconds === null
            ? (ready[0] ?? durations[0])
            : durations.find((candidate) => candidate.seconds === seconds);
        if (slot) {
          const existing = timers.timers.find(
            (timer) =>
              timer.recipeId === voiceStep.recipe.id &&
              timer.stepNumber === voiceStep.stepNumber &&
              timer.label === slot.label,
          );
          if (existing?.status === 'running') {
            timers.focus(existing.id);
            return done(`The ${slot.label} timer is already going`);
          }
          if (existing?.status === 'paused') {
            timers.resume(existing.id);
            timers.focus(existing.id);
            return done(`Resumed the ${slot.label} timer`);
          }
          if (existing) timers.dismiss(existing.id);
          if (timers.isFull) return capRefusal;
          const id = startTimer(
            voiceStep.recipe,
            voiceStep.stepNumber,
            slot.seconds,
            slot.label,
          );
          if (id === null) return capRefusal;
          const hasNext =
            getTimerNext(positions, {
              recipeId: voiceStep.recipe.id,
              stepNumber: voiceStep.stepNumber,
            }) !== null;
          const coaching = hasCoachedNext.current
            ? ''
            : ` ${hasNext ? 'Say next step to keep going.' : 'Say back to see the step.'}`;
          hasCoachedNext.current = true;
          return done(
            `Started the ${slot.label} timer`,
            `Started the ${toSpokenLabel(slot.label)} timer.${coaching}`,
          );
        }
      }
      return seconds === null
        ? askLength(name)
        : startKitchenByVoice(name, seconds);
    },
    pauseTimer: (target) => {
      if (isAnyRinging && isUntargeted(target)) return ringingRefusal;
      return applyResolution(
        'PAUSE',
        resolveTimers(['running'], target),
        NO_ARG,
        target,
        'going',
      );
    },
    resumeTimer: (target) => {
      if (isAnyRinging && isUntargeted(target)) return ringingRefusal;
      return applyResolution(
        'RESUME',
        resolveTimers(['paused'], target),
        NO_ARG,
        target,
        'paused',
      );
    },
    stopTimer: (target, scope) => {
      const ringing = resolveTimers(['done'], target);
      if (ringing.kind !== 'NONE') {
        return applyResolution('STOP', ringing, NO_ARG, target, 'going');
      }
      if (scope === 'RINGING') return refuse('No timer is ringing.');
      return applyResolution(
        'STOP',
        resolveTimers(['running', 'paused'], target),
        NO_ARG,
        target,
        'going',
      );
    },
    extendTimer: (seconds, target) =>
      applyResolution(
        'EXTEND',
        resolveTimers(['running', 'paused', 'done'], target),
        { ms: seconds * 1000, name: '' },
        target,
        'going',
      ),
    renameTimer: (target, name) =>
      applyResolution(
        'RENAME',
        resolveTimers(['running', 'paused', 'done'], target),
        { ms: 0, name },
        target,
        'going',
      ),
    timeLeft: (target) => {
      const all = getVoiceTimers();
      const getTold = () => {
        if (isUntargeted(target)) {
          return pickTimersToTell(all, focused?.id ?? null);
        }
        const resolution = resolveVoiceTimers(all, {
          statuses: ['running', 'paused', 'done'],
          target,
          focusedId: null,
        });
        if (resolution.kind === 'NONE') return [];
        const list =
          resolution.kind === 'ONE' || resolution.kind === 'GUESS'
            ? [resolution.timer]
            : resolution.timers;
        return [
          ...list.filter((timer) => timer.status === 'done'),
          ...list
            .filter((timer) => timer.status === 'running')
            .sort((a, b) => a.remainingMs - b.remainingMs),
          ...list.filter((timer) => timer.status === 'paused'),
        ];
      };
      const told = getTold();
      if (told.length === 0) {
        return isUntargeted(target) || target.isAll
          ? refuse('No timer is going.')
          : noTimer(target, 'going');
      }
      const { show, speak } = describeTimersLeft(
        told.slice(0, MAX_TOLD_TIMERS).map((timer) => ({
          label: timer.label,
          name: timer.stepName,
          callName: isNamedKitchenTimer(timer) ? timer.stepName : null,
          dishTitle: isPlate ? timer.recipeTitle : null,
          status: timer.status,
          remainingMs: timer.remainingMs,
          clock: formatClock(timer.remainingMs),
        })),
        Math.max(0, told.length - MAX_TOLD_TIMERS),
      );
      return done(show, speak);
    },
    dishTimeLeft: (recipeId) => {
      const dishTimers = getVoiceTimers().filter(
        (timer) => timer.recipeId === recipeId,
      );
      if (dishTimers.length === 0) {
        const title = getTitle(recipeId);
        return refuse(
          `No timer is going for ${title}.`,
          `No timer is going for the ${title}.`,
        );
      }
      const { show, speak } = describeTimersLeft(
        dishTimers.slice(0, MAX_TOLD_TIMERS).map((timer) => ({
          label: timer.label,
          name: timer.stepName,
          callName: null,
          dishTitle: null,
          status: timer.status,
          remainingMs: timer.remainingMs,
          clock: formatClock(timer.remainingMs),
        })),
        Math.max(0, dishTimers.length - MAX_TOLD_TIMERS),
      );
      return done(show, speak);
    },
    answerTimer: (answer: CookTimerAnswer) => {
      const question = pending;
      setPending(null);
      if (answer.kind === 'NEVER_MIND')
        return done('Okay, never mind.', 'Okay.');
      if (question === null) return refuse('Nothing was asked.');
      if (answer.kind === 'LENGTH') {
        return question.kind === 'LENGTH'
          ? startKitchenByVoice(question.name, answer.seconds)
          : refuse('That was not a length.');
      }
      if (question.kind !== 'TIMER') return refuse('That was not a timer.');
      const live = getVoiceTimers().filter(
        (timer) =>
          answer.ids.includes(timer.id) && question.ids.includes(timer.id),
      );
      if (live.length === 0) return refuse('That timer is gone.');
      const arg = { ms: question.ms, name: question.name };
      if (live.length > 1 && !answer.isAll) {
        return askWhich(question.verb, live, arg);
      }
      return question.verb === 'STOP'
        ? stopAll(live)
        : applyToAll(
            question.verb,
            live.map((timer) => timer.id),
            arg,
          );
    },
    amount: (lineIds, query) => {
      const voiceRows = isGatherView ? getGatherVoiceRows() : getVoiceRows();
      const found = lineIds.flatMap((id) =>
        voiceRows.filter((row) => row.id === id),
      );
      if (found.length === 0) {
        return refuse(
          `I can't find “${query}” in this recipe's ingredients.`,
          `I can't find ${query} in this recipe's ingredients.`,
        );
      }
      const { show, speak } = describeAmounts(found);
      return done(show, speak);
    },
    convert: (lineIds, query, unit) => {
      const voiceRows: (CookRow & { dishTitle?: string })[] = isGatherView
        ? getGatherVoiceRows()
        : getVoiceRows();
      const found = lineIds.flatMap((id) =>
        voiceRows.filter((row) => row.id === id),
      );
      if (found.length === 0) {
        const sentence = `I couldn't find ${query} in this recipe.`;
        return refuse(sentence, sentence);
      }
      const answers = found.map((row) =>
        describeIngredientConversion(
          isPlate && row.dishTitle !== undefined
            ? { ...row, name: `${row.name} for ${row.dishTitle}` }
            : row,
          unit,
          toSpokenAmount,
        ),
      );
      const show = answers.map((answer) => answer.show).join(' ');
      const speak = answers.map((answer) => answer.speak).join(' ');
      if (!answers.every((answer) => answer.ok)) return refuse(show, speak);
      const shown = found.find((row) => row.conversion !== null);
      if (isGatherView && shown?.conversion) {
        const dishes = getGatherDishes();
        setOpenConversion(
          getGatherLayout(storedGatherLayout, dishes) === 'ALL'
            ? `all:${shown.ingredientKey}`
            : shown.conversion.key,
        );
      }
      return done(show, speak);
    },
    convertAmount: (amount, from, to) => {
      const answer = describeMeasureConversion(
        amount,
        from,
        to,
        toSpokenAmount,
      );
      return answer.ok
        ? done(answer.show, answer.speak)
        : refuse(answer.show, answer.speak);
    },
    switchRecipe: switchToDish,
    switchDish: (query) => {
      const found = resolveSwitch(
        query,
        entries.map((candidate) => ({
          id: candidate.recipe.id,
          title: candidate.recipe.title,
        })),
        recipe.id,
      );
      return found
        ? switchToDish(found.recipeId, found.candidates)
        : refuse(
            `No dish called ${query} on the line.`,
            `I couldn't find a dish called ${query} on the line.`,
          );
    },
    addDish: (query, isAsked) => {
      if (pending !== null) return refuse('Answer the question first.');
      const refusal = getAddDishRefusal();
      if (refusal !== null) return refusal;
      if (query === null) {
        openAdd();
        return done(
          'Pick a dish to add',
          'Pick the dish to add on the screen.',
        );
      }
      const pool = [
        ...entries.map((candidate) => candidate.recipe),
        ...libraryRecipes.filter((candidate) => candidate.steps.length > 0),
      ].filter(
        (candidate, at, all) =>
          all.findIndex((other) => other.id === candidate.id) === at,
      );
      const searchWords = query.split(' ').map(toSingular).join(' ');
      const matches = findDishesToAdd(query, pool);
      if (matches.length === 0) {
        const [stepless] = findDishesToAdd(
          query,
          libraryRecipes.filter((candidate) => candidate.steps.length === 0),
        );
        if (stepless !== undefined) {
          return refuse(
            `${stepless.title} has no steps to cook`,
            `${stepless.title} has no steps yet, so it can't be cooked here.`,
          );
        }
        openAdd(searchWords);
        return done(
          `No recipe called ${query} · Pick one`,
          `I couldn't find a recipe called ${query}. Have a look on the screen.`,
        );
      }
      const [exact] = matchDishByWholeName(query, matches);
      const fresh = matches.filter(
        (candidate) =>
          !entries.some((entry) => entry.recipe.id === candidate.id),
      );
      if (exact === undefined && fresh.length === 0) {
        return addDishById(matches[0].id);
      }
      const isSure = exact !== undefined || (fresh.length === 1 && !isAsked);
      if (isSure) return addDishById(exact ?? fresh[0].id);
      if (fresh.length > MAX_TOLD_DISH_CHOICES) {
        openAdd(searchWords);
        return done(
          `${fresh.length} recipes match · Pick one`,
          `I found ${fresh.length} recipes with ${query}. Pick one on the screen, or say more of the name.`,
        );
      }
      const titles = fresh.map((candidate) => candidate.title);
      setPending({
        kind: 'ADD_DISH',
        dishes: fresh.map((candidate) => ({
          id: candidate.id,
          title: candidate.title,
        })),
        place: getAddPlace(),
      });
      const question =
        fresh.length === 1
          ? `Add ${titles[0]} to the cook?`
          : `Which one? ${CHOICE_FORMAT.format(titles)}?`;
      return done(question, question);
    },
    listDishes: () => {
      const told = entries.map((candidate) => {
        const { id, title, steps } = candidate.recipe;
        return finishedIds.includes(id)
          ? `${title} is cooked`
          : `${title} on step ${(plate[id]?.stepIndex ?? 0) + 1} of ${steps.length}`;
      });
      const text = isPlate
        ? `${told.join(', ')}.`
        : `You're cooking ${told[0]}.`;
      return done(text, text);
    },
    readTips: () => {
      const text = getSpokenEntries(
        getEntriesAt(voiceStep.recipe, voiceStep.stepNumber - 1, true),
        'TIPS',
        formatDateShort,
      );
      if (text === null) return refuse('No tips for this step.');
      if (isOnStep && stepEntries.some((entry) => entry.kind === 'TIP')) {
        showDockView('TIP');
      }
      return done('Reading the tips', text);
    },
    readNotes: () => {
      const text = getSpokenEntries(
        getEntriesAt(voiceStep.recipe, voiceStep.stepNumber - 1, true),
        'NOTES',
        formatDateShort,
      );
      if (text === null) return refuse('No notes for this step.');
      if (isOnStep && stepEntries.some((entry) => entry.kind === 'NOTE')) {
        showDockView('NOTE');
      }
      return done('Reading the notes', text);
    },
    readChanges: () => {
      const text = getSpokenEntries(
        getEntriesAt(voiceStep.recipe, voiceStep.stepNumber - 1, true),
        'CHANGES',
        formatDateShort,
      );
      if (text === null) return refuse('No planned changes for this step.');
      if (isOnStep && stepEntries.some((entry) => entry.kind === 'CHANGE')) {
        showDockView('CHANGE');
      }
      return done('Reading the changes', text);
    },
    showEntries: (kind) => {
      const word = ENTRY_WORDS[kind];
      if (!isOnStep) return refuse('Go to a step to see that.');
      const count = stepEntries.filter((entry) => entry.kind === kind).length;
      if (count === 0) {
        return refuse(`No ${word}s for this step.`);
      }
      showDockView(kind);
      const label = `${count} ${count === 1 ? word : `${word}s`}`;
      return done(`Showing ${label}`, `Showing ${label}.`);
    },
    showStepAmounts: () => {
      if (!isOnStep) return refuse('Go to a step to see that.');
      if (stepRows.length === 0) {
        return refuse("This step doesn't name any ingredients.");
      }
      if (!isWide) showDockView('AMOUNTS');
      const { show, speak } = describeAmounts(orderDryFirst(stepRows).rows);
      return done(show, `For this step: ${speak}`);
    },
    showLastNote: () => {
      if (!isOnStep) return refuse('Go to a step to see that.');
      if (index !== 0) {
        return refuse('The note from last time is on the first step.');
      }
      const text =
        leadingNote === null
          ? null
          : getSpokenEntries([leadingNote], 'NOTES', formatDateShort);
      if (text === null)
        return refuse("You haven't left a note from last time.");
      showDockView('LAST');
      return done('Last time', text);
    },
    closeEntries: () => {
      if (shownView === null) {
        if (shownAnswer === null) return refuse('Nothing is open.');
        setHeldAnswer(null);
        return done('Closed');
      }
      showDockView(null);
      return done('Closed');
    },
    addEntry: (kind) => {
      const block = getEntryBlock();
      if (block !== null) return refuse(block);
      showDockView(null);
      setPending({
        kind: 'DICTATE',
        token: generateUuid(),
        entryKind: kind,
        recipeId: recipe.id,
        stepIndex: index,
      });
      const word = ENTRY_WORDS[kind];
      return done(`Say your ${word}`, `Go ahead. Say your ${word}.`);
    },
    dictation: (text) => {
      const question = pending;
      setPending(null);
      if (question === null || question.kind !== 'DICTATE') {
        return refuse('Nothing was asked.');
      }
      if (!isDictationHere(question))
        return refuse('That step is no longer open.');
      const word = ENTRY_WORDS[question.entryKind];
      const id = generateUuid();
      setSaved({
        id,
        word,
        recipeId: question.recipeId,
        stepIndex: question.stepIndex,
        text,
      });
      window.setTimeout(
        () => setSaved((current) => (current?.id === id ? null : current)),
        SAVED_DICTATION_MS,
      );
      lastDictated.current = {
        id,
        at: Date.now(),
        recipeId: question.recipeId,
        stepIndex: question.stepIndex,
      };
      void capture
        .quickAdd({
          id,
          recipeId: question.recipeId,
          kind: question.entryKind,
          text,
          stepIndex: question.stepIndex,
        })
        .catch(() => {
          lastDictated.current = null;
          setSaved(null);
          voice.speak(`Sorry, I couldn't save that ${word}.`);
        });
      const coaching = hasCoachedUndo.current
        ? ''
        : ' Say undo that to take it back.';
      hasCoachedUndo.current = true;
      return done(
        `Saved your ${word} for step ${question.stepIndex + 1}`,
        `Saved your ${word} for step ${question.stepIndex + 1}: ${text.length > 80 ? `${text.slice(0, 80)}…` : text}.${coaching}`,
      );
    },
    undoEntry: () => {
      const last = lastDictated.current;
      const written = last === null ? undefined : notesById.get(last.id);
      // Only what the voice just wrote, still as it wrote it, on the step it is on: never an entry turned into a tweak or edited since.
      if (
        last === null ||
        written === undefined ||
        written.kind === 'TWEAK' ||
        written.updatedAt !== written.createdAt ||
        Date.now() - last.at > UNDO_DICTATION_MS ||
        isFinishShown ||
        last.recipeId !== recipe.id ||
        last.stepIndex !== index
      ) {
        return refuse('There is nothing to undo.');
      }
      lastDictated.current = null;
      setSaved(null);
      void capture
        .removeById(last.id)
        .catch(() => voice.speak("Sorry, I couldn't take that back."));
      return done('Took that back', 'Okay, I took that back.');
    },
    cycleRecipe: (direction) => {
      if (!isPlate) return refuse('Only one recipe is cooking.');
      const at = entries.findIndex(
        (candidate) => candidate.recipe.id === recipe.id,
      );
      const target =
        entries[(at + direction + entries.length) % entries.length].recipe;
      showDish(target.id);
      return done(`Showing ${target.title}`, '');
    },
    setServings: (change, recipeId) => {
      if (isFinishShown) {
        return refuse(
          'Set Servings made on screen.',
          'Cooking is finished. Set the servings made on the screen.',
        );
      }
      const named = entries.find(
        (candidate) => candidate.recipe.id === recipeId,
      );
      if (isGatherView && isPlate && !named) {
        setPending({ kind: 'DISH', change });
        const question = `Which dish: ${CHOICE_FORMAT.format(entries.map((candidate) => candidate.recipe.title))}?`;
        return done(question, question);
      }
      return applyVoiceServings(named?.recipe ?? voiceStep.recipe, change);
    },
    answerDish: (recipeId) => {
      const question = pending;
      setPending(null);
      if (question?.kind === 'ADD_DISH') {
        if (question.place !== getAddPlace()) {
          return refuse('That question has passed. Say the dish again.');
        }
        if (!question.dishes.some((dish) => dish.id === recipeId)) {
          return refuse('That was not one of them.');
        }
        return getAddDishRefusal() ?? addDishById(recipeId);
      }
      if (question?.kind !== 'DISH') return refuse('Nothing was asked.');
      const target = entries.find(
        (candidate) => candidate.recipe.id === recipeId,
      );
      return target
        ? applyVoiceServings(target.recipe, question.change)
        : refuse('That dish isn’t on this plate.');
    },
    tellServings: () => {
      const target = voiceStep.recipe;
      const current = getVoiceServings(target.id);
      const lead = isPlate ? `${target.title}: ` : '';
      const written =
        target.servings > 0 && target.servings !== current
          ? ` · the recipe makes ${target.servings}`
          : '';
      return done(
        `${lead}Making ${formatServings(current)}${written}`,
        `${lead}You're making ${formatServings(current)}.${written === '' ? '' : ` The recipe makes ${target.servings}.`}`,
      );
    },
    startCooking: () => {
      if (!isGatherView) return refuse("You're already cooking.");
      showView('steps');
      return done();
    },
    gotIngredient: (queries, isOut) => {
      if (!isGatherView) {
        return refuse('Ticking is on the “Get your ingredients out” screen.');
      }
      const dishes = getGatherDishes();
      const plan = planGatherTick(
        queries,
        getGatherItems(dishes),
        isOut,
        isPlate,
      );
      if (!plan.ok) return refuse(plan.show, plan.speak);
      plan.sources.forEach(({ recipeId, lineId }) =>
        toggleGotOutFor(recipeId, lineId, isOut),
      );
      return done(plan.show, plan.speak);
    },
    gotGroup: (group, isOut) => {
      if (!isGatherView) {
        return refuse('Ticking is on the “Get your ingredients out” screen.');
      }
      const plan = planGroupTick(group, getGatherDishes(), isOut);
      if (!plan.ok) return refuse(plan.show, plan.speak);
      plan.sources.forEach(({ recipeId, lineId }) =>
        toggleGotOutFor(recipeId, lineId, isOut),
      );
      return done(plan.show, plan.speak);
    },
    markAdded: (queries, isAdded) => {
      if (!isOnStep || isWide) {
        return refuse('Go to a step to mark what you added.');
      }
      const { lineIds, outside } = readAddedLines(queries, voiceContext.lines);
      isAddOfferMade.current = true;
      const hit = stepRows.filter((row) => lineIds.includes(row.id));
      const changing = hit.filter(
        (row) => (added[row.id] === true) !== isAdded,
      );
      const isAddedAfter = (row: CookRow) =>
        hit.some((each) => each.id === row.id)
          ? isAdded
          : added[row.id] === true;
      const getNames = (list: CookRow[]) =>
        Array.from(new Set(list.map((row) => row.name)));
      const text = describeAdded({
        names: getNames(changing),
        already: getNames(hit.filter((row) => !changing.includes(row))),
        outside: outside.map((name) => {
          const lineId = matchByName(name, voiceContext.lines)[0]?.id;
          const at = stepMatches.findIndex(
            (match, matchIndex) =>
              matchIndex !== index && match.lineIds.includes(lineId ?? ''),
          );
          return { name, step: at === -1 ? null : at + 1 };
        }),
        isAdded,
        left: stepRows.filter((row) => !isAddedAfter(row)).length,
      });
      if (changing.length === 0) return refuse(text);
      setAddedIds(
        changing.map((row) => row.id),
        isAdded,
      );
      return done(text, text);
    },
    markAllAdded: () => {
      if (!isOnStep || isWide) {
        return refuse('Go to a step to mark what you added.');
      }
      if (stepRows.length === 0) {
        return refuse("This step doesn't name any ingredients.");
      }
      isAddOfferMade.current = true;
      setAddedIds(
        stepRows.map((row) => row.id),
        true,
      );
      const text = "That's everything for this step.";
      return done(text, text);
    },
    scroll: (to) => {
      const target = getScrollTarget();
      if (target === null || target.scrollHeight <= target.clientHeight + 1) {
        return refuse("Everything's already on screen.");
      }
      const top = getScrollTop(target, to);
      target.scrollTo({ top, behavior: 'smooth' });
      const max = target.scrollHeight - target.clientHeight;
      const text =
        top >= max - 1 && (to === 'DOWN' || to === 'BOTTOM')
          ? "That's the bottom."
          : top <= 0 && (to === 'UP' || to === 'TOP')
            ? "That's the top."
            : to === 'UP'
              ? 'Scrolled up.'
              : 'Scrolled down.';
      return done(text, text);
    },
    tickAll: () => {
      if (!isGatherView) {
        return refuse('Ticking is on the “Get your ingredients out” screen.');
      }
      const dishes = getGatherDishes();
      const items = getGatherItems(dishes);
      if (items.every((item) => item.isOut)) {
        return refuse('Everything is already ticked.');
      }
      dishes.forEach((dish) =>
        dish.rows.forEach((row) =>
          toggleGotOutFor(dish.recipe.id, row.id, true),
        ),
      );
      const count =
        getGatherLayout(storedGatherLayout, dishes) === 'ALL'
          ? items.filter((item) => !item.isOut).length
          : dishes.reduce(
              (sum, dish) =>
                sum +
                dish.rows.filter((row) => dish.gotOut[row.id] !== true).length,
              0,
            );
      const text = `Ticked all ${count}.`;
      return done(text, text);
    },
    untickAll: () => {
      if (!isGatherView) {
        return refuse('Ticking is on the “Get your ingredients out” screen.');
      }
      const dishes = getGatherDishes();
      const ticked = dishes.map((dish) => ({
        dish,
        rows: dish.rows.filter((row) => dish.gotOut[row.id] === true),
      }));
      if (ticked.every(({ rows }) => rows.length === 0)) {
        return refuse('Nothing is ticked.');
      }
      ticked.forEach(({ dish, rows }) =>
        rows.forEach((row) => toggleGotOutFor(dish.recipe.id, row.id, false)),
      );
      const count =
        getGatherLayout(storedGatherLayout, dishes) === 'ALL'
          ? getGatherItems(dishes).filter((item) => item.isAnyOut).length
          : ticked.reduce((sum, { rows }) => sum + rows.length, 0);
      const text = `Unticked all ${count}.`;
      return done(text, text);
    },
    readLeft: readGatherLeft,
    readTools: () => {
      if (!isGatherView && view !== 'ingredients' && !(isWide && isStepsView)) {
        return refuse('Say “ingredients” to see what to measure with.');
      }
      const answer = describeGatherTools(
        getGatherTools(
          isGatherView ? getGatherDishes().flatMap((dish) => dish.rows) : rows,
          units,
        ),
      );
      return done(answer.show, answer.speak);
    },
    setGatherLayout: (layout) => {
      if (!isGatherView || !canCombineGather(getGatherDishes())) {
        return refuse("There's only one way to list these.");
      }
      const text =
        layout === 'ALL'
          ? 'Showing them all together.'
          : `Showing them by ${isPlate ? 'dish' : 'part'}.`;
      setGatherLayout(layout);
      return done(text, text);
    },
  });
  const voiceStepMatch =
    matchesByRecipe.get(voiceStep.recipe.id)?.[voiceStep.stepNumber - 1] ??
    null;
  /** A dictation waits only for the step it was asked on, with the composer closed, nothing ringing and no timer on screen: anything else the person did since means they are not saying a tip. */
  const isDictationHere = (question: { recipeId: string; stepIndex: number }) =>
    question.recipeId === recipe.id &&
    question.stepIndex === index &&
    isStepsView &&
    focused === null &&
    !capture.isOpen &&
    !isAnyRinging &&
    !isFinishShown &&
    !isEditing;
  const getVoiceChoice = (): CookVoiceChoice | null => {
    if (!voice.isOn || pending === null) return null;
    if (pending.kind === 'LENGTH') return { kind: 'LENGTH' };
    if (pending.kind === 'DISH') {
      return isGatherView && isPlate
        ? {
            kind: 'DISH',
            dishes: entries.map((candidate) => ({
              id: candidate.recipe.id,
              title: candidate.recipe.title,
            })),
          }
        : null;
    }
    if (pending.kind === 'ADD_DISH') {
      return { kind: 'DISH', dishes: pending.dishes };
    }
    if (pending.kind === 'DICTATE') {
      return isDictationHere(pending)
        ? { kind: 'DICTATE', entryKind: pending.entryKind }
        : null;
    }
    const asked = pending.ids.flatMap((id) =>
      timers.timers.filter((timer) => timer.id === id),
    );
    return asked.length === 0
      ? null
      : {
          kind: 'TIMER',
          timers: asked.map(toVoiceTimerRef),
          isConfirm: pending.isConfirm === true,
        };
  };
  const getDictationCard = () => {
    if (pending?.kind === 'DICTATE' && isDictationHere(pending)) {
      return (
        <CookDictationCard
          word={ENTRY_WORDS[pending.entryKind]}
          stepNumber={index + 1}
          phase='WAITING'
          heard={voice.heardWords}
          isListening={voice.status === 'listening'}
          savedText=''
          onCancel={() => setPending(null)}
          onUndo={() => undefined}
        />
      );
    }
    if (saved?.recipeId === recipe.id && saved.stepIndex === index) {
      return (
        <CookDictationCard
          word={saved.word}
          stepNumber={index + 1}
          phase='SAVED'
          heard=''
          isListening={false}
          savedText={saved.text}
          onCancel={() => undefined}
          onUndo={() => makeVoiceActions().undoEntry()}
        />
      );
    }
    return null;
  };
  const dictationCard = getDictationCard();
  /** The answer Pepper holds for the step on screen, until it is dismissed, another question replaces it or the step changes; a short reply to a turn that already changed the screen isn't held. */
  const getShownAnswer = () => {
    if (heldAnswer === null || !isOnStep || heldAnswer.place !== dockKey) {
      return null;
    }
    if (heldAnswer.text.trim() === '' && !heldAnswer.isSearching) return null;
    if (
      heldAnswer.hasAction &&
      heldAnswer.text.length < HELD_ACTION_REPLY_CHARS
    ) {
      return null;
    }
    return heldAnswer;
  };
  const shownAnswer = getShownAnswer();
  const getAnswerCard = () =>
    shownAnswer === null ? null : (
      <CookPepperAnswer
        heard={shownAnswer.heard}
        text={shownAnswer.text}
        isSearching={shownAnswer.isSearching}
        onReadAloud={() => {
          recordTurn('action', 'tap: Read aloud on the answer');
          pepper.cancel();
          void voice.speakInOrder(shownAnswer.text, { canAnswer: false });
        }}
        onDismiss={() => {
          recordTurn('action', 'tap: dismissed the answer');
          setHeldAnswer(null);
        }}
      />
    );
  const voiceContext = {
    recipes: entries.map((candidate) => ({
      id: candidate.recipe.id,
      title: candidate.recipe.title,
    })),
    library: libraryRecipes
      .filter((candidate) => candidate.steps.length > 0)
      .map((candidate) => ({ id: candidate.id, title: candidate.title })),
    shownRecipeId: voiceStep.recipe.id,
    timers: timers.timers.map(toVoiceTimerRef),
    choice: getVoiceChoice(),
    isGathering: isGatherView,
    isStepView: isOnStep && !isWide,
    lines: (isGatherView
      ? entries.flatMap((candidate) => candidate.recipe.ingredients)
      : voiceStep.recipe.ingredients
    ).map((line) => ({
      id: line.id,
      names: getLineNames(line),
      isInStep:
        !isGatherView && (voiceStepMatch?.lineIds.includes(line.id) ?? false),
    })),
  };
  const { connect: connectVoice } = voice;
  const runCookAction = (command: CookActionCommand) =>
    capture.isOpen && !VOICE_WHILE_WRITING.has(command.kind)
      ? refuse(
          isCaptureWriting
            ? 'Finish writing this one first.'
            : 'Close this one first.',
        )
      : runCookCommand(command, makeVoiceActions());
  const runVoiceCommand = useEffectEvent(runCookAction);
  useEffect(() => connectVoice(runVoiceCommand, voiceContext));
  const goToStepForPepper = (step: number): CookVoiceResult => {
    if (focused !== null) {
      return refuse(
        "Time's up: dismiss it first.",
        'The timer is ringing. Dismiss it first.',
      );
    }
    if (isFinishShown) {
      return refuse('Cooking is finished. Tap Back to return to a step.');
    }
    if (!hasSteps) return refuse('This recipe has no steps yet.');
    if (step > recipe.steps.length) {
      return refuse(`This recipe has ${recipe.steps.length} steps.`);
    }
    showStepsView();
    setStepIndex(step - 1);
    pepperMovedAt.current = Date.now();
    scrollToTop();
    return done();
  };
  const runCookForPepper = (command: CookActionCommand) => {
    isPepperRun.current = true;
    try {
      const result = runCookAction(command);
      if (result.ok && (command.kind === 'NEXT' || command.kind === 'BACK')) {
        pepperMovedAt.current = Date.now();
      }
      return result;
    } finally {
      isPepperRun.current = false;
    }
  };
  const getTickChanges = (queries: string[], isOut: boolean) => {
    if (!isGatherView) return [];
    const dishes = getGatherDishes();
    const plan = planGatherTick(
      queries,
      getGatherItems(dishes),
      isOut,
      isPlate,
    );
    return plan.ok
      ? plan.sources.filter(
          ({ recipeId, lineId }) =>
            (dishes.find((dish) => dish.recipe.id === recipeId)?.gotOut[
              lineId
            ] ===
              true) !==
            isOut,
        )
      : [];
  };
  const pepperActions = usePepperActions({
    uid,
    runCook: runCookForPepper,
    getTickChanges,
    getGroupTickChanges: (group, isOut) => {
      if (!isGatherView) return [];
      const plan = planGroupTick(group, getGatherDishes(), isOut);
      return plan.ok ? plan.sources : [];
    },
    setTicks: (lines, isOut) =>
      lines.forEach(({ recipeId, lineId }) =>
        toggleGotOutFor(recipeId, lineId, isOut),
      ),
    getAddedChanges: (queries, isAdded) => {
      if (!isOnStep || isWide) return null;
      const { lineIds } = readAddedLines(queries, voiceContext.lines);
      return {
        recipeId: recipe.id,
        step: index,
        lineIds: stepRows
          .filter(
            (row) =>
              lineIds.includes(row.id) && (added[row.id] === true) !== isAdded,
          )
          .map((row) => row.id),
      };
    },
    setAdded: (change, isAdded) =>
      setAddedIds(change.lineIds, isAdded, change.step, change.recipeId),
    goToStep: goToStepForPepper,
    say: (text) => voice.speak(text),
    capture,
    shown: {
      recipeId: voiceStep.recipe.id,
      servings: getVoiceServings(voiceStep.recipe.id),
      stepCount: voiceStep.recipe.steps.length,
    },
    recipeIds: entries.map((candidate) => candidate.recipe.id),
    entryBlock: getEntryBlock(),
    isWriting: capture.isOpen,
    isDishAmbiguous: isGatherView && isPlate,
  });
  const isPepperOn = useIsGateOpen('pinch', 'pepper');
  // A question the app already answered says that answer itself when Pepper can't.
  const pepperFallback = useRef<string | null>(null);
  const [logSession] = useState(
    () =>
      `Cooking ${entries.map((candidate) => candidate.recipe.title).join(' + ')}`,
  );
  useTurnLogRecording(logSession);
  const shownForLog = isAddView
    ? 'adding a dish'
    : isGatherView
      ? `getting the ingredients out for ${recipe.title}`
      : isFinishShown
        ? `finished ${recipe.title}`
        : `${voiceStep.recipe.title}, step ${voiceStep.stepNumber} of ${voiceStep.recipe.steps.length}`;
  useEffect(() => {
    recordTurn('state', `screen: ${shownForLog}`);
  }, [shownForLog]);
  useEffect(() => {
    const noteVisibility = () =>
      recordTurn('browser', `page ${document.visibilityState}`);
    const noteOnline = () => recordTurn('browser', 'back online');
    const noteOffline = () => recordTurn('browser', 'went offline');
    document.addEventListener('visibilitychange', noteVisibility);
    window.addEventListener('online', noteOnline);
    window.addEventListener('offline', noteOffline);
    return () => {
      document.removeEventListener('visibilitychange', noteVisibility);
      window.removeEventListener('online', noteOnline);
      window.removeEventListener('offline', noteOffline);
    };
  }, []);
  useEffect(() => {
    if (wakeLock.hasFailed) {
      recordTurn('browser', 'the screen could not be kept awake');
    }
  }, [wakeLock.hasFailed]);
  const pepperAsked = useRef<{
    turnKey: number;
    place: string;
    heard: string;
    hasAction: boolean;
  }>({ turnKey: 0, place: '', heard: '', hasAction: false });
  // Keyed by the session, never its dishes: a dish joining mid-cook keeps the talk, and a new cook starts afresh.
  const plateKey = `session:${sessionId}`;
  const [pickedUpHistory] = useState(() =>
    resume === null ? [] : readPepperHistory(uid, plateKey, Date.now()),
  );
  const pepper = usePepper({
    initialHistory: pickedUpHistory,
    onHistory: (lines) => writePepperHistory(uid, plateKey, lines, Date.now()),
    speak: (text, { canAnswer }) => voice.speakInOrder(text, { canAnswer }),
    onStart: ({ turnKey, heard }) => {
      pepperAsked.current = {
        turnKey,
        place: dockKey,
        heard,
        hasAction: false,
      };
      setHeldAnswer(null);
    },
    onText: ({ turnKey, text, isSearching }) => {
      const asked = pepperAsked.current;
      if (asked.turnKey !== turnKey) return;
      setHeldAnswer({
        turnKey,
        place: asked.place,
        heard: asked.heard,
        text,
        isSearching,
        hasAction: asked.hasAction,
      });
    },
    onAction: (action) => {
      pepperAsked.current.hasAction = true;
      const askedKey = pepperAsked.current.turnKey;
      setHeldAnswer((current) =>
        current?.turnKey === askedKey
          ? { ...current, hasAction: true }
          : current,
      );
      const result = pepperActions.run(action);
      if (result.isEnding === true) voice.endAfterReply();
      if (result.said === undefined) return;
      void voice.speakInOrder(result.said, {
        canAnswer: pepperActions.hasPending(),
      });
    },
    onReply: (text) => {
      if (TICK_OFFER_WORDS.test(text)) isAddOfferMade.current = true;
    },
    onProblem: (held) => {
      const askedKey = pepperAsked.current.turnKey;
      setHeldAnswer((current) =>
        current?.turnKey === askedKey && current.text.trim() === ''
          ? null
          : current,
      );
      const fallback = pepperFallback.current;
      pepperFallback.current = null;
      void voice.speakInOrder(fallback ?? getPepperProblemLine(held), {
        canAnswer: false,
      });
    },
  });
  const pepperStatus = useRef(pepper.status);
  useEffect(() => {
    pepperStatus.current = pepper.status;
  });
  const getPepperView = (): PepperView => {
    if (isFinishShown) return 'finish';
    if (isGatherView) return 'gather';
    if (isTimersView || focused !== null) return 'timers';
    return view === 'ingredients' && !isWide ? 'ingredients' : 'steps';
  };
  const getPepperGatherLayout = () => {
    if (!isGatherView) return null;
    const dishes = getGatherDishes();
    if (!canCombineGather(dishes)) return null;
    return {
      isTogether: getGatherLayout(storedGatherLayout, dishes) === 'ALL',
      groupWord: isPlate ? ('dish' as const) : ('part' as const),
    };
  };
  const askPepper: CookPepperRoute['ask'] = (heard, alternatives, lookup) => {
    pepperFallback.current =
      lookup === undefined || lookup.fallback.trim() === ''
        ? null
        : lookup.fallback;
    const pepperView = getPepperView();
    const isStepShown = pepperView === 'steps' && hasSteps;
    const shownSteps = voiceStep.recipe.steps;
    const sectionName = isStepShown
      ? getStepSectionPlace(
          shownSteps,
          getStepSections(voiceStep.recipe),
          voiceStep.stepNumber - 1,
        )?.name
      : null;
    const now = Date.now();
    const standing = buildPepperStanding(
      entries.map((candidate) => ({
        title: candidate.recipe.title,
        servings: candidate.recipe.servings,
        lines: getRows(candidate.recipe, candidate.recipe.servings),
        steps: candidate.recipe.steps,
        sections: getStepSections(candidate.recipe),
        keeping: getLeftoversLine(getRecipeCare(candidate.recipe)),
      })),
    );
    const screen = buildPepperScreen({
      isAddOffered: isAddOfferMade.current,
      view: pepperView,
      recipeTitle: voiceStep.recipe.title,
      step: isStepShown
        ? {
            number: voiceStep.stepNumber,
            count: shownSteps.length,
            text: voiceStep.text,
            section: sectionName ?? null,
          }
        : null,
      servings: entries.map((candidate) => ({
        title: candidate.recipe.title,
        servings: getVoiceServings(candidate.recipe.id),
      })),
      dishes: isPlate
        ? entries.map((candidate) => ({
            title: candidate.recipe.title,
            step: (plate[candidate.recipe.id]?.stepIndex ?? 0) + 1,
            count: candidate.recipe.steps.length,
            isFinished: finishedIds.includes(candidate.recipe.id),
            isShown: candidate.recipe.id === voiceStep.recipe.id,
          }))
        : [],
      timers: timers.timers.map((timer) => ({
        name: isNamedKitchenTimer(timer)
          ? timer.stepName
          : `${timer.label}, ${timer.stepName}`,
        dish: isPlate ? timer.recipeTitle : null,
        status: timer.status,
        leftMs: getRemainingMs(timer, now),
      })),
      stepLines: isStepShown
        ? stepRows.map((row) => ({
            name: row.name,
            amountText: row.amountText,
            isAdded: added[row.id] === true,
          }))
        : [],
      gather: isGatherView
        ? getGatherDishes().map((dish) => ({
            dish: isPlate ? dish.recipe.title : null,
            lines: dish.rows.map((row) => ({
              name: row.name,
              amountText: row.amountText,
              isOut: dish.gotOut[row.id] === true,
              group: row.group,
            })),
          }))
        : null,
      entries: (notesByRecipe.get(voiceStep.recipe.id) ?? NO_RECIPE_NOTES)
        .filter((note) => note.kind !== 'TWEAK')
        .map((note) => {
          const at = resolveNoteStep(note, shownSteps);
          return {
            id: note.id,
            kind:
              note.kind === 'TIP'
                ? 'tip'
                : note.kind === 'CHANGE'
                  ? 'change'
                  : 'note',
            text: note.text ?? '',
            reason: note.reason,
            step: at === null ? null : at + 1,
          };
        }),
      lookedUp: lookup?.found ?? null,
      tools:
        isGatherView || view === 'ingredients'
          ? describeGatherTools(
              getGatherTools(
                isGatherView
                  ? getGatherDishes().flatMap((dish) => dish.rows)
                  : rows,
                units,
              ),
            ).show
          : null,
      gatherLayout: getPepperGatherLayout(),
    });
    void pepper.ask({
      standing,
      screen,
      heard: heard.slice(0, PEPPER_BODY_LIMITS.heard),
      alternatives: alternatives
        .slice(0, PEPPER_BODY_LIMITS.alternatives)
        .map((guess) => guess.slice(0, PEPPER_BODY_LIMITS.heard)),
    });
  };
  const pepperRoute: CookPepperRoute = {
    isBusy: () =>
      pepperStatus.current === 'thinking' ||
      pepperStatus.current === 'speaking',
    takeMove: () => {
      const isMove = Date.now() - pepperMovedAt.current < PEPPER_MOVE_MS;
      pepperMovedAt.current = 0;
      return isMove;
    },
    hasPending: pepperActions.hasPending,
    answerPending: pepperActions.answerPending,
    clearPending: pepperActions.clearPending,
    ask: askPepper,
    cancel: pepper.cancel,
    getHeldAnswer: () => {
      const shown = getShownAnswer();
      return shown === null || shown.text.trim() === '' ? null : shown.text;
    },
    dropHeldAnswer: () => setHeldAnswer(null),
  };
  const { connectPepper } = voice;
  useEffect(() => connectPepper(isPepperOn ? pepperRoute : null));
  const warmers = useRef({ pepper: pepper.warm, speech: voice.warmSpeech });
  useEffect(() => {
    warmers.current = { pepper: pepper.warm, speech: voice.warmSpeech };
  });
  const warmedAt = useRef(0);
  useEffect(() => {
    if (!isPepperOn) return;
    const warm = async () => {
      const isDue = Date.now() - warmedAt.current >= PEPPER_WARM_MS - 5000;
      if (
        !isDue ||
        document.visibilityState !== 'visible' ||
        !navigator.onLine
      ) {
        return;
      }
      warmedAt.current = Date.now();
      void warmers.current.speech?.();
      const isWarm = await warmers.current.pepper();
      if (!isWarm) warmedAt.current = 0;
    };
    const warmSoon = () => void warm();
    warmSoon();
    const id = window.setInterval(warmSoon, PEPPER_WARM_MS);
    document.addEventListener('visibilitychange', warmSoon);
    window.addEventListener('online', warmSoon);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', warmSoon);
      window.removeEventListener('online', warmSoon);
    };
  }, [isPepperOn]);
  const getPepperOrbState = (): AssistantOrbState => {
    if (!isPepperOn || !voice.isOn) return 'off';
    if (pepper.status === 'thinking') return 'thinking';
    if (pepper.status === 'speaking' || voice.status === 'speaking') {
      return 'speaking';
    }
    if (voice.phase !== 'WAITING' && voice.status === 'listening') {
      return 'listening';
    }
    return 'waiting';
  };
  const pepperOrbState = getPepperOrbState();
  const namedLines = voiceContext.lines.filter((line) => line.names.length > 0);
  const stepLines = namedLines.filter((line) => line.isInStep);
  const ingredientExample = (
    [...(stepLines.length > 0 ? stepLines : namedLines)].sort(
      (a, b) => a.names[0].split(' ').length - b.names[0].split(' ').length,
    )[0]?.names[0] ?? 'garlic'
  ).toLowerCase();
  const dishExample = isPlate
    ? (entries
        .find((candidate) => candidate.recipe.id !== recipe.id)
        ?.recipe.title.split(' ')
        .at(-1)
        ?.toLowerCase() ?? null)
    : null;

  const getRecordStatus = (): CookRecordStatus => {
    if (
      isMarking ||
      (finishPanel ?? []).some((id) => finishingIds.includes(id))
    )
      return 'SAVING';
    if (panelRecords.some((record) => record.isCooked)) return 'NEW';
    if (panelRecords.some((record) => record.isAlreadyMarked)) return 'EARLIER';
    return 'NONE';
  };
  const recordStatus = getRecordStatus();
  const getRecordProblem = () => {
    if (markError) return { text: markError, isError: true };
    const full = panelRecords.filter(
      (record) => record.recordedCookId === null && record.isHistoryFull,
    );
    if (full.length === 0 || (recordStatus !== 'NONE' && !isPlate)) {
      return null;
    }
    return {
      text: isPlate
        ? `${LIST_FORMAT.format(full.map((record) => record.entry.recipe.title))} ${full.length === 1 ? 'has' : 'have'} a full history. Delete an older cook to add more.`
        : "This recipe's history is full. Delete an older cook to add more.",
      isError: false,
    };
  };
  const recordedEntries = panelRecords.filter(
    (record) =>
      record.recordedCookId !== null &&
      (!isPlate || putAway.getEntry(record.recipeId)?.isBulk === true),
  );
  const followUpRecords = panelRecords.filter(
    (record) => record.recordedCookId !== null,
  );
  const allRecordedRecords = records.filter(
    (record) => record.recordedCookId !== null,
  );
  const getReviewEntries = (
    recipeId: string,
    isIncludingEarlier = false,
  ): CookReviewEntry[] => {
    const steps =
      entries.find((candidate) => candidate.recipe.id === recipeId)?.recipe
        .steps ?? [];
    const toEntry = (found: RecipeNote) => ({
      note: found,
      stepAt: resolveNoteStep(found, steps),
    });
    const written = capture.captured.flatMap((id) => {
      const found = notesById.get(id);
      return found !== undefined &&
        found.recipeId === recipeId &&
        found.kind !== 'TWEAK'
        ? [toEntry(found)]
        : [];
    });
    if (!isIncludingEarlier) return written;
    const earlier = (notesByRecipe.get(recipeId) ?? NO_RECIPE_NOTES)
      .filter(
        (found) => isOpenChange(found) && !capture.captured.includes(found.id),
      )
      .map(toEntry)
      .reverse();
    return [...earlier, ...written];
  };
  /** The recipes with a change still planned: Done asks about each in turn whether to update it now. */
  const changeTargets = allRecordedRecords.flatMap((record) => {
    const changes = getReviewEntries(record.recipeId, true).filter((entry) =>
      isOpenChange(entry.note),
    );
    return changes.length === 0
      ? []
      : [
          {
            recipeId: record.recipeId,
            ids: changes.map((entry) => entry.note.id),
            texts: changes.map((entry) => entry.note.text ?? ''),
            title: record.entry.recipe.title,
          },
        ];
  });
  const hasFollowUps = panelRecords.some(
    (record) =>
      getReviewEntries(record.recipeId).length > 0 ||
      followUps[record.recipeId] === 'CHANGED' ||
      (putAway.getEntry(record.recipeId)?.saved.length ?? 0) > 0,
  );
  const getFollowUpDone = (recipeId: string) =>
    followUps[recipeId] === 'CHANGED' ? 'Recipe changed.' : null;
  const openCaptureTitle =
    entries.find((candidate) => candidate.recipe.id === capture.draft?.recipeId)
      ?.recipe.title ?? null;

  const getTimerNote = () => {
    if (focused === null || focused.status === 'done') return null;

    const parts = [
      timers.isNoticeShown
        ? 'Keep this screen open: timers stop if you leave it.'
        : null,
      !wakeLock.isSupported || wakeLock.hasFailed
        ? 'This browser can’t keep the screen awake, so it may dim.'
        : null,
    ].filter((part) => part !== null);
    return parts.length === 0 ? null : parts.join(' ');
  };
  const isEditedHere = editedIds.includes(recipe.id);
  const isChanged =
    isRemoved ||
    recipe.isArchived === true ||
    (!isEditedHere && recipe.updatedAt !== openedUpdatedAt.get(recipe.id));

  const getStepAction = () => {
    if (index < lastIndex && hasSteps)
      return { label: 'Next', aria: undefined };
    if (!hasSteps) {
      return {
        label: otherDish ? `Next: ${otherDish.title}` : 'Next',
        aria: otherDish ? `Next: ${otherDish.title}` : undefined,
      };
    }
    if (isDishDone) return { label: 'Finish', aria: undefined };
    return {
      label: getFinishLabel(finish, recipe.title),
      aria: finish.kind === 'ONE' ? `Finish ${recipe.title}` : undefined,
    };
  };
  const stepAction = getStepAction();
  const stepActionLabel = stepAction.label;
  const stepActionAria = stepAction.aria;

  const dishStrip =
    !isFinishShown &&
    focused === null &&
    !isAddView &&
    !isEditing &&
    (isPlate || isStepsView || isGatherView) ? (
      <CookDishRow
        dishes={dishCircles}
        shownId={recipe.id}
        onAdd={isDishCapReached ? null : () => openAdd()}
        onShow={showDishFromStrip}
        onOpen={() => setIsDishesOpen(true)}
      />
    ) : null;
  const isDishStripInStep = isStepsView && hasSteps && !isWide;
  const readEntries = (kind: 'TIP' | 'NOTE' | 'CHANGE') =>
    voice.speak(
      getSpokenEntries(
        stepEntries.filter((entry) => entry.kind === kind),
        kind === 'TIP' ? 'TIPS' : kind === 'NOTE' ? 'NOTES' : 'CHANGES',
        formatDateShort,
      ) ?? '',
    );
  const openStepCapture = () =>
    capture.open({ recipeId: recipe.id, stepIndex: index, kind: 'TIP' });
  const lastTime =
    index === 0
      ? {
          recipeId: recipe.id,
          isDismissed: !isCookNoteShown(index, gotItNotes, recipe.id),
          onGotIt: () => setGotItNotes((current) => [...current, recipe.id]),
        }
      : null;
  const notesDoor = (
    <RecipeNotes
      recipeId={recipe.id}
      onAdd={null}
      onEdit={null}
      onApplyChange={(noteId) => void startEdit(recipe.id, [noteId])}
    />
  );
  const timersButton = (
    <Button
      type='button'
      variant='secondary'
      size='icon'
      rounded='full'
      className='size-10 shrink-0'
      aria-label={
        timers.liveCount > 0 ? `Timers, ${timers.liveCount} going` : 'Timers'
      }
      onClick={handleShowTimers}
    >
      <Timer className='h-4 w-4' aria-hidden='true' />
    </Button>
  );
  const ingredientsButton = isWide ? null : (
    <Button
      type='button'
      variant='secondary'
      className='h-10 shrink-0 gap-2 px-4 text-sm max-[379px]:w-10 max-[379px]:px-0'
      aria-label='Ingredients'
      onClick={() => showView('ingredients')}
    >
      <ListChecks className='h-4 w-4' aria-hidden='true' />
      <span className='max-[379px]:hidden'>Ingredients</span>
    </Button>
  );
  const stepContent = hasSteps ? (
    <CookStepView
      key={`steps-${recipe.id}`}
      steps={recipe.steps}
      sections={getStepSections(recipe)}
      index={index}
      ingredients={isWide ? [] : stepRows}
      added={added}
      onToggleAdded={(id, isAdded) => {
        noteTick(recipe.id, id, isAdded ? 'added' : 'not added');
        toggleAdded(id, isAdded);
      }}
      isAmountNoteShown={
        isScaled && stepMatch !== null && stepMatch.hasWrittenAmount
      }
      timerSlots={readySlots}
      isTimersFull={timers.isFull}
      action={
        <div className='flex shrink-0 items-center gap-2'>
          {timersButton}
          {ingredientsButton}
        </div>
      }
      lastTime={lastTime}
      entries={stepEntries}
      onEditEntry={capture.view}
      onApplyChange={isWide ? null : (id) => void startEdit(recipe.id, [id])}
      onReadEntries={voice.isSupported ? readEntries : null}
      shownView={shownView}
      onShowView={(next) => {
        noteTap(
          next === null ? 'tap: closed the panel' : `tap: opened ${next} panel`,
        );
        showDockView(next);
      }}
      onDockGone={clearDockView}
      onAddEntry={
        capture.isAvailable(recipe.id) && !isRemoved ? openStepCapture : null
      }
      dictation={dictationCard}
      answer={getAnswerCard()}
      dishes={isDishStripInStep ? dishStrip : null}
      onStartTimer={(stepNumber, seconds, label) => {
        noteTap('tap start a timer');
        startTimer(recipe, stepNumber, seconds, label);
      }}
      onSwipe={(direction) => goByHand('swipe', direction)}
    />
  ) : (
    <div className='flex flex-1 flex-col items-center gap-3 py-2'>
      <p className='text-muted-foreground text-center text-sm'>
        This recipe has no steps yet.
      </p>
      {ingredientsButton}
    </div>
  );
  const getUpNext = () => {
    if (timerNext === null) return null;
    const target = entries.find(
      (candidate) => candidate.recipe.id === timerNext.recipeId,
    );
    if (!target) return null;
    const stepIndex =
      timerNext.kind === 'STEP'
        ? timerNext.stepIndex
        : Math.min(
            plate[target.recipe.id]?.stepIndex ?? 0,
            target.recipe.steps.length - 1,
          );
    const text = getFirstSentence(target.recipe.steps[stepIndex] ?? '');
    if (!text) return null;
    return {
      caption:
        timerNext.kind === 'STEP'
          ? target.recipe.id === focused?.recipeId
            ? `Up next · Step ${stepIndex + 1}`
            : `Up next · ${target.recipe.title}, step ${stepIndex + 1}`
          : `Up next · ${target.recipe.title}`,
      text,
    };
  };
  const getTimerContent = () => {
    if (focused === null) return null;
    const focusedRecipe = focusedEntry?.recipe ?? null;
    const focusedServings =
      focusedEntry === null
        ? 0
        : (plate[focusedEntry.recipe.id]?.servings ??
          getCookStartServings(
            focusedEntry.recipe.servings,
            focusedEntry.plannedServings,
          ));
    const focusedRows =
      focusedRecipe === null
        ? []
        : focusedRecipe.id === recipe.id
          ? rows
          : getRows(focusedRecipe, focusedServings);
    const match =
      focusedRecipe === null
        ? null
        : (matchesByRecipe.get(focusedRecipe.id)?.[focusedIndex] ?? null);
    const stepRowsOfTimer =
      match === null
        ? []
        : match.lineIds
            .map((id) => focusedRows.find((row) => row.id === id))
            .filter((row) => row !== undefined);
    const isFocusedScaled =
      focusedRecipe !== null &&
      focusedRecipe.servings > 0 &&
      focusedServings !== focusedRecipe.servings;
    return (
      <CookTimerView
        key={focused.id}
        timer={focused}
        recipeTitle={isPlate ? (focusedRecipe?.title ?? null) : null}
        step={
          focusedRecipe === null
            ? null
            : {
                number: focusedIndex + 1,
                count: Math.max(1, focusedSteps.length),
                text: focusedStepText,
                rows: stepRowsOfTimer,
                isAmountNoteShown:
                  isFocusedScaled && match !== null && match.hasWrittenAmount,
              }
        }
        others={getTimerRows(timers.timers, focused.id)}
        readySlots={
          timers.isFull || focused.recipeId === null
            ? []
            : withDone(
                getReadyStepTimers(timers.timers, {
                  recipeId: focused.recipeId,
                  stepNumber: focused.stepNumber,
                  durations: findDurations(focusedStepText).map(
                    ({ seconds }) => ({
                      seconds,
                      label: formatDuration(seconds),
                    }),
                  ),
                }),
                focused.recipeId,
                focused.stepNumber,
              )
        }
        upNext={getUpNext()}
        meanwhile={
          meanwhileTarget === null || meanwhileEntry === null
            ? null
            : {
                title: meanwhileEntry.recipe.title,
                stepNumber: meanwhileTarget.stepIndex + 1,
                stepCount: meanwhileEntry.recipe.steps.length,
              }
        }
        note={getTimerNote()}
        buzz={focused.status === 'running' ? <CookTimerBuzz uid={uid} /> : null}
        onTick={timers.settle}
        backLabel={timerSecondary === 'BACK' ? secondaryLabels.text : null}
        onBack={backToStep}
        isFull={timers.isFull}
        onPause={tapPause}
        onResume={tapResume}
        onExtend={tapExtend}
        onReset={tapEnd}
        onFocus={timers.focus}
        onShowAll={handleShowTimers}
        onMeanwhile={handleMeanwhile}
        onStart={(seconds, label) => {
          if (focusedRecipe !== null) {
            noteTap('tap start a timer');
            startTimer(focusedRecipe, focused.stepNumber, seconds, label);
          }
        }}
        onSwipe={swipeTimer}
      />
    );
  };
  const focusedVerb =
    focused?.status === 'running'
      ? 'Pause'
      : focused?.status === 'paused'
        ? 'Resume'
        : 'Dismiss';
  const isGuarded = () => Date.now() < guardedUntil.current;
  const handleFocusedAction = () => {
    if (focused === null || isGuarded()) return;
    noteTap(`tap ${focusedVerb}`);
    if (focused.status === 'running') timers.pause(focused.id);
    else if (focused.status === 'paused') timers.resume(focused.id);
    else endTimer(focused.id);
  };
  const handleMeanwhile = () => {
    if (meanwhileTarget !== null) {
      jumpTo(meanwhileTarget.recipeId, meanwhileTarget.stepIndex);
    }
  };
  const handleSecondary = () => {
    if (timerSecondary === 'BACK') {
      backToStep();
      return;
    }
    if (focused?.status === 'done' && isGuarded()) return;
    goNextFromTimer();
  };
  const getSecondaryLabels = () => {
    if (timerSecondary === 'BACK') {
      const isOtherDish =
        isPlate && isStepsView && focused?.recipeId !== recipe.id;
      return {
        text: isOtherDish ? `Back to ${recipe.title}` : backLabel,
        aria:
          isPlate && isStepsView && !isOtherDish
            ? `${backLabel} of ${recipe.title}`
            : undefined,
      };
    }
    if (timerNext?.kind === 'RECIPE') {
      const title =
        entries.find((candidate) => candidate.recipe.id === timerNext.recipeId)
          ?.recipe.title ?? 'the next recipe';
      return { text: 'Next recipe', aria: `Next recipe: ${title}` };
    }
    return { text: 'Next', aria: undefined };
  };
  const secondaryLabels = getSecondaryLabels();
  const ingredientsContent = (
    <CookIngredientsView
      recipe={recipe}
      rows={rows}
      stepLineIds={isWide ? (stepMatch?.lineIds ?? null) : null}
      hasWrittenAmounts={stepMatches.some((match) => match.hasWrittenAmount)}
      servings={servings}
      plannedServings={plannedServings}
      gotOut={gotOut}
      onServingsChange={(next) => {
        noteServings(recipe.id, next);
        setServings(next);
      }}
      onToggle={(id, isOut) => {
        noteTick(recipe.id, id, isOut ? 'got out' : 'not got out');
        toggleGotOut(id, isOut);
      }}
      onReset={() => {
        noteTap('tap: unticked the ingredients');
        resetGotOut();
      }}
    />
  );

  return (
    <CookConversionContext.Provider value={conversionState}>
      <Subview
        overlay
        isTitleWrapped
        isTitleHeightKept={entries.length > 1}
        className={
          isEditing
            ? undefined
            : 'lg:max-w-5xl [@media(max-height:500px)]:max-w-4xl'
        }
        title={
          isEditing ? editTitle : isPlate && !hasPlanName ? recipe.title : title
        }
        headerAction={
          isFinishShown || isEditing ? null : (
            <div
              className={join(
                'flex items-center',
                isPepperOn && voice.isSupported ? 'gap-3' : 'gap-1',
              )}
            >
              <CookStopwatch startedAt={clockStartedAt} />
              {voice.isSupported &&
                (isPepperOn ? (
                  <PepperHeaderOrb voice={voice} state={pepperOrbState} />
                ) : (
                  <CookVoiceButton voice={voice} />
                ))}
            </div>
          )
        }
        onClose={closeSubview}
        onBack={() => {
          if (isEditing) {
            void leaveEdit();
          } else if (capture.isOpen) {
            void cancelCapture();
          } else if (focused !== null) {
            backToStep();
          } else if (isAddView) {
            closeAdd();
          } else if (isGatherView) {
            void leave();
          } else if (isStepsView && shownView !== null) {
            noteTap('tap back: closed the panel');
            showDockView(null);
          } else if (isStepsView) {
            void leave();
          } else {
            showView('steps');
          }
        }}
      >
        <div
          ref={rootRef}
          onClickCapture={() => {
            if (!isDraftOpen)
              scrollAtTap.current = getOverlay()?.scrollTop ?? 0;
          }}
          className={join(
            'flex flex-1 flex-col gap-4 [@media(max-height:500px)]:gap-2',
            isEditing && 'hidden!',
          )}
        >
          {!isDishStripInStep && dishStrip}
          {focused !== null ? (
            getTimerContent()
          ) : capture.isOpen && !isFinishShown ? (
            <CookCaptureView
              capture={capture}
              steps={recipe.steps}
              caption={isPlate ? recipe.title : null}
              backLabel='Back to the step'
              onBack={() => void cancelCapture()}
              onDelete={() => void deleteCaptured()}
            />
          ) : isAddView ? (
            <CookAddDishView
              key={addSearch}
              initialQuery={addSearch}
              dishIds={entries.map((candidate) => candidate.recipe.id)}
              onBack={closeAdd}
              onAdd={addDishes}
              onShow={showExistingDish}
            />
          ) : isTimersView ? (
            <CookTimersView
              timers={getTimerRows(timers.timers, null)}
              draft={timerDraft}
              isFull={timers.isFull}
              onDraftChange={setTimerDraft}
              onBack={() => showView('steps')}
              onTick={timers.settle}
              onFocus={timers.focus}
              onPause={tapPause}
              onResume={tapResume}
              onExtend={tapExtend}
              onEnd={tapEnd}
            />
          ) : isFinishShown ? (
            <div className='mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 py-6 [@media(max-height:600px)]:gap-3 [@media(max-height:600px)]:py-2'>
              <div className='text-center'>
                <p className='text-2xl leading-snug font-medium'>Nice work</p>
                {cookedForMs !== null && cookedForMs >= 60_000 && (
                  <p className='text-muted-foreground mt-1 text-sm'>
                    Cooked in{' '}
                    {formatDuration(Math.floor(cookedForMs / 60_000) * 60)}
                  </p>
                )}
              </div>
              {!capture.isOpen && !putAway.isOpen && (
                <CookRecord
                  status={recordStatus}
                  rows={panelRecords.map((record) => ({
                    id: record.recipeId,
                    label: isPlate
                      ? record.entry.recipe.title
                      : 'Servings made',
                    servings: record.servings,
                    isRecorded: record.recordedCookId !== null,
                  }))}
                  caption={isPlate ? 'Servings made' : null}
                  onServingsChange={(recipeId, next) => {
                    noteServings(recipeId, next);
                    changeServings(recipeId, next);
                  }}
                  undoState={
                    !hasFollowUps &&
                    (panelRecords.some((record) => record.isCooked) ||
                      undoState === 'PENDING')
                      ? (undoState ?? 'READY')
                      : null
                  }
                  onUndo={() => void undoMarked()}
                  onMark={
                    markable.length === 0 || undoState === 'PENDING'
                      ? null
                      : () =>
                          void markCooked(finishPanel ?? []).then((written) => {
                            if (written === null) return;
                            const scope = finishPanel ?? [];
                            setFinishedIds((current) =>
                              Array.from(new Set([...current, ...scope])),
                            );
                            return finishTiming.current === null
                              ? undefined
                              : saveTiming(
                                  written,
                                  finishTiming.current.totals,
                                );
                          })
                  }
                  problem={getRecordProblem()}
                />
              )}
              {!capture.isOpen &&
                !putAway.isOpen &&
                followUpRecords.map((record) => (
                  <CookResultCard
                    key={record.recipeId}
                    uid={uid}
                    cookId={record.recordedCookId ?? ''}
                    caption={isPlate ? record.entry.recipe.title : null}
                  />
                ))}
              {!capture.isOpen && !putAway.isOpen && isRecorded && (
                <CookPantryTake take={pantryTake} />
              )}
              {!capture.isOpen &&
                recordedEntries.map((record) => (
                  <CookPutAway
                    key={record.recipeId}
                    putAway={putAway}
                    recipeId={record.recipeId}
                    care={getRecipeCare(record.entry.recipe)}
                    caption={isPlate ? record.entry.recipe.title : null}
                  />
                ))}
              {isRecorded && capture.isOpen && (
                <CookCaptureView
                  capture={capture}
                  steps={
                    entries.find(
                      (candidate) =>
                        candidate.recipe.id === capture.draft?.recipeId,
                    )?.recipe.steps ?? []
                  }
                  caption={isPlate ? openCaptureTitle : null}
                  backLabel='Back'
                  onBack={() => void cancelCapture()}
                  onDelete={() => void deleteCaptured()}
                />
              )}
              {!capture.isOpen &&
                !putAway.isOpen &&
                followUpRecords.map((record) => {
                  const reviewEntries = getReviewEntries(record.recipeId, true);
                  const plannedChanges = reviewEntries.filter((entry) =>
                    isOpenChange(entry.note),
                  );
                  return (
                    <CookReview
                      key={record.recipeId}
                      caption={isPlate ? record.entry.recipe.title : null}
                      entries={reviewEntries}
                      canAdd={capture.isAvailable(record.recipeId)}
                      isNothingChosen={followUps[record.recipeId] === 'NOTHING'}
                      doneText={getFollowUpDone(record.recipeId)}
                      plannedChangeCount={plannedChanges.length}
                      onAdd={() =>
                        capture.open({
                          recipeId: record.recipeId,
                          stepIndex: null,
                          kind: 'NOTE',
                        })
                      }
                      onEdit={capture.view}
                      onChangeRecipe={() => void startEdit(record.recipeId, [])}
                      onNothing={() => chooseNothing(record.recipeId)}
                    />
                  );
                })}
              {!capture.isOpen && !putAway.isOpen && (
                <Button
                  type='button'
                  variant='secondary'
                  className='border-border h-10 gap-1 self-center border'
                  onClick={() => {
                    noteTap('tap Back to the last step');
                    setFinishPanel(null);
                  }}
                >
                  <ChevronLeft className='h-4 w-4' />
                  Back to the last step
                </Button>
              )}
            </div>
          ) : isGatherView ? (
            <CookGatherView
              dishes={getGatherDishes()}
              addedTitle={
                gatherEntries.length > 0 &&
                gatherEntries.length < entries.length
                  ? getPlateTitle(
                      gatherEntries.map((candidate) => candidate.recipe.title),
                    ).title
                  : null
              }
              note={addNote}
              onServingsChange={(recipeId, next) => {
                noteServings(recipeId, next);
                updateRecipe(recipeId, { servings: next });
              }}
              onToggle={(recipeId, id, isOut) => {
                noteTick(recipeId, id, isOut ? 'got out' : 'not got out');
                toggleGotOutFor(recipeId, id, isOut);
              }}
              onReset={(recipeId) => {
                noteTap('tap: unticked the ingredients');
                resetGotOutFor(recipeId);
              }}
              storedLayout={storedGatherLayout}
              onLayoutChange={setGatherLayout}
            />
          ) : isWide ? (
            <div className='grid flex-1 grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)] items-stretch gap-10'>
              <div className='flex flex-col gap-4'>{stepContent}</div>
              <div className='border-border space-y-6 border-l pl-8'>
                {ingredientsContent}
              </div>
            </div>
          ) : isStepsView ? (
            stepContent
          ) : (
            <div className='space-y-6'>
              {ingredientsContent}
              {notesDoor}
            </div>
          )}
          <div role='status' className='space-y-1 empty:hidden'>
            {isChanged && focused === null && (
              <p className='text-muted-foreground text-xs'>
                This recipe was changed or removed elsewhere.
              </p>
            )}
            {isEditedHere &&
              !isChanged &&
              focused === null &&
              !isFinishShown && (
                <p className='text-muted-foreground text-xs'>
                  Cooking now follows your changes.
                </p>
              )}
          </div>
          <div
            className={join(
              'form-footer pb-[calc(0.75rem+env(safe-area-inset-bottom))]!',
              isWide &&
                !isFinishShown &&
                !isTimersView &&
                !isGatherView &&
                focused === null &&
                'grid grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)] gap-x-10',
            )}
          >
            <div
              className={join(
                'flex flex-col gap-2 [@media(max-height:500px)]:flex-row [@media(max-height:500px)]:gap-3',
                focused !== null &&
                  'lg:[@media(min-height:501px)]:mx-auto lg:[@media(min-height:501px)]:max-w-xl',
                isFinishShown &&
                  focused === null &&
                  'lg:[@media(min-height:501px)]:mx-auto lg:[@media(min-height:501px)]:max-w-md',
                isGatherView &&
                  focused === null &&
                  'lg:mx-auto lg:w-full lg:max-w-2xl',
              )}
            >
              {!isFinishShown && (
                <CookVoiceLine
                  voice={voice}
                  isPepperOn={isPepperOn}
                  isAnswerShown={shownAnswer !== null}
                  isNextShown={
                    isStepsView && focused === null && next.kind !== 'FINISH'
                  }
                  ingredientExample={ingredientExample}
                  dishExample={dishExample}
                  className='[@media(max-height:500px)]:max-w-44 [@media(max-height:500px)]:shrink-0'
                />
              )}
              {isTimersView && focused === null && getStartNote() !== null && (
                <p role='status' className='text-muted-foreground text-xs'>
                  {getStartNote()}
                </p>
              )}
              <CookTimerStrip
                timers={
                  focused === null && !isTimersView
                    ? getTimerRows(timers.timers, null)
                    : []
                }
                className='[@media(max-height:500px)]:min-w-0 [@media(max-height:500px)]:flex-1 [@media(max-height:500px)]:self-center'
                onTick={timers.settle}
                onFocus={isDraftOpen ? null : timers.focus}
              />
              <div className='flex gap-3 [@media(max-height:500px)]:min-w-0 [@media(max-height:500px)]:flex-1'>
                {focused !== null ? (
                  <>
                    {timerSecondary === 'NEXT' && (
                      <Button
                        type='button'
                        variant='secondary'
                        className={join(
                          'h-14 shrink-0 px-5 text-base',
                          '[@media(max-height:500px)]:h-11',
                        )}
                        aria-label={secondaryLabels.aria}
                        onClick={handleSecondary}
                      >
                        {secondaryLabels.text}
                      </Button>
                    )}
                    <Button
                      ref={primaryRef}
                      type='button'
                      className={join(
                        'h-14 min-w-0 flex-1 gap-2 text-lg',
                        '[@media(max-height:500px)]:h-11',
                      )}
                      aria-label={`${focusedVerb} the ${focused.label} timer`}
                      onClick={handleFocusedAction}
                    >
                      {focused.status === 'running' && (
                        <Pause className='h-5 w-5' aria-hidden='true' />
                      )}
                      {focused.status === 'paused' && (
                        <Play className='h-5 w-5' aria-hidden='true' />
                      )}
                      {focusedVerb}
                    </Button>
                  </>
                ) : isAddView ? null : isFinishShown &&
                  isRecorded &&
                  putAway.isOpen ? (
                  <>
                    <Button
                      type='button'
                      variant='secondary'
                      className={join(
                        'h-14 shrink-0 px-6 text-base',
                        '[@media(max-height:500px)]:h-11',
                      )}
                      disabled={putAway.isSaving}
                      onClick={putAway.skip}
                    >
                      Skip
                    </Button>
                    <Button
                      type='button'
                      className={join(
                        'h-14 min-w-0 flex-1 text-lg',
                        '[@media(max-height:500px)]:h-11',
                      )}
                      loading={putAway.isSaving}
                      disabled={putAway.isSaving || !putAway.canSave}
                      onClick={() => void putAway.save()}
                    >
                      Save
                    </Button>
                  </>
                ) : capture.draft?.isReading &&
                  (isRecorded || !isFinishShown) ? (
                  <>
                    <Button
                      type='button'
                      variant='secondary'
                      className={join(
                        'h-14 shrink-0 px-6 text-base',
                        '[@media(max-height:500px)]:h-11',
                      )}
                      onClick={() => void cancelCapture()}
                    >
                      Close
                    </Button>
                    <Button
                      type='button'
                      className={join(
                        'h-14 min-w-0 flex-1 text-lg',
                        '[@media(max-height:500px)]:h-11',
                      )}
                      onClick={capture.startEditing}
                    >
                      Edit
                    </Button>
                  </>
                ) : capture.isOpen && (isRecorded || !isFinishShown) ? (
                  <>
                    <Button
                      type='button'
                      variant='secondary'
                      className={join(
                        'h-14 shrink-0 px-6 text-base',
                        '[@media(max-height:500px)]:h-11',
                      )}
                      disabled={capture.isSaving}
                      onClick={() => void cancelCapture()}
                    >
                      Cancel
                    </Button>
                    <Button
                      type='button'
                      className={join(
                        'h-14 min-w-0 flex-1 text-lg',
                        '[@media(max-height:500px)]:h-11',
                      )}
                      loading={capture.isSaving}
                      disabled={capture.isSaving || !capture.canSave}
                      onClick={() => {
                        noteTap(
                          `tap Save ${capture.draft?.kind}: ${capture.draft?.text}`,
                        );
                        void capture.save();
                      }}
                    >
                      Save
                    </Button>
                  </>
                ) : isFinishShown ? (
                  <>
                    <Button
                      ref={primaryRef}
                      type='button'
                      className={join(
                        'h-14 min-w-0 flex-1 text-lg',
                        '[@media(max-height:500px)]:h-11',
                      )}
                      onClick={() =>
                        isFinalPanel ? void handleDone() : backToCooking()
                      }
                    >
                      {isFinalPanel ? 'Done' : 'Back to cooking'}
                    </Button>
                  </>
                ) : isTimersView ? (
                  <>
                    <Button
                      ref={primaryRef}
                      type='button'
                      className={join(
                        'h-14 min-w-0 flex-1 gap-2 text-lg',
                        '[@media(max-height:500px)]:h-11',
                      )}
                      disabled={draftSeconds === null || timers.isFull}
                      onClick={handleStartDraft}
                    >
                      <Play className='h-5 w-5' aria-hidden='true' />
                      Start timer
                    </Button>
                  </>
                ) : isGatherView ? (
                  <Button
                    ref={primaryRef}
                    type='button'
                    className={join(
                      'h-14 min-w-0 flex-1 text-lg',
                      '[@media(max-height:500px)]:h-11',
                    )}
                    onClick={() => {
                      noteTap('tap Start cooking');
                      setAddNote(null);
                      showView('steps');
                    }}
                  >
                    Start cooking
                  </Button>
                ) : isStepsView ? (
                  <>
                    <Button
                      type='button'
                      variant='secondary'
                      className={join(
                        'h-14 shrink-0 px-6 text-base',
                        '[@media(max-height:500px)]:h-11',
                      )}
                      aria-label='Back to the previous step'
                      disabled={index <= 0}
                      onClick={() => goByHand('tap Back', -1)}
                    >
                      Back
                    </Button>
                    <Button
                      ref={primaryRef}
                      type='button'
                      className={join(
                        'h-14 min-w-0 flex-1 text-lg',
                        '[@media(max-height:500px)]:h-11',
                      )}
                      aria-label={stepActionAria}
                      disabled={!hasSteps && otherDish === null}
                      onClick={handleNext}
                    >
                      <span className='min-w-0 truncate'>
                        {stepActionLabel}
                      </span>
                    </Button>
                  </>
                ) : (
                  <Button
                    ref={primaryRef}
                    type='button'
                    className={join(
                      'h-14 min-w-0 flex-1 text-lg',
                      '[@media(max-height:500px)]:h-11',
                    )}
                    onClick={() => showView('steps')}
                  >
                    Back to the steps
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
        {edit !== null && (
          <CookRecipeEdit
            key={edit.token}
            uid={uid}
            recipeId={edit.recipeId}
            changeIds={edit.changeIds}
            isDirtyRef={editDirtyRef}
            backStepRef={editBackStepRef}
            onTitleChange={setEditTitle}
            onLeave={() => void leaveEdit()}
            onSaved={() => finishEdit(edit)}
          />
        )}
        <UndoSnackbar pending={removalPending} onUndo={undoRemoval} />
        {isDishesOpen && (
          <CookDishesSheet
            dishes={dishCircles}
            shownId={recipe.id}
            timers={timers.timers}
            onClose={() => setIsDishesOpen(false)}
            onShow={(id) => {
              setIsDishesOpen(false);
              showExistingDish(id);
            }}
            onTakeOff={canStopDish ? (id) => void askToStopDish(id) : null}
            onAdd={() => {
              setIsDishesOpen(false);
              openAdd();
            }}
            isAtCap={entries.length >= MAX_COOK_DISHES}
            onFinishAll={
              finish.kind === 'ALL' && finish.count > 1 && canMark
                ? () => {
                    setIsDishesOpen(false);
                    setView('steps');
                    finishDishes(unfinishedIds);
                  }
                : null
            }
            onEnd={() => void endCook()}
          />
        )}
        <CookVoiceExplainer
          voice={voice}
          ingredientExample={ingredientExample}
        />
        {voice.isOn && <CookCloudListenNotice voice={voice} />}
      </Subview>
    </CookConversionContext.Provider>
  );
}

interface CookingSubviewProps {
  uid: string;
  recipeId: string;
  servings?: number;
  plannedMealId: string | null;
  plate?: PlateCookRecipe[];
  resume?: CookingResume;
  addedIds?: string[];
}

const pickRecipes = (
  live: Map<string, Recipe>,
  ids: string[],
  fallback: Map<string, Recipe>,
) =>
  new Map(
    ids.flatMap((id) => {
      const recipe = live.get(id) ?? fallback.get(id);
      return recipe ? [[id, recipe] as const] : [];
    }),
  );

function CookingSubview({
  uid,
  recipeId,
  servings,
  plannedMealId,
  plate,
  resume,
  addedIds,
}: CookingSubviewProps) {
  const { closeSubview } = usePinchOverlay();
  const store = useStore<RootState>();
  const recipesById = useAppSelector(selectRecipesById);
  const plannedMeal = useAppSelector((state) =>
    plannedMealId === null
      ? null
      : (selectPlannedMeals(state).find((meal) => meal.id === plannedMealId) ??
        null),
  );
  const [planned, setPlanned] = useState<NewCookDish[]>(() =>
    plate
      ? plate.map((entry) => {
          const mealId =
            entry.plannedMealId === undefined
              ? plannedMealId
              : entry.plannedMealId;
          return {
            recipeId: entry.recipeId,
            plannedServings: mealId === null ? null : entry.servings,
            plannedMealId: mealId,
          };
        })
      : [
          {
            recipeId,
            plannedServings: plannedMealId === null ? null : (servings ?? null),
            plannedMealId,
          },
        ],
  );
  const addDishes = (list: NewCookDish[]) => {
    const result = addCookDishes(planned, list, MAX_COOK_DISHES);
    if (result.added.length > 0) setPlanned(result.dishes);
    return result;
  };
  const removeDish = (id: string) => {
    const at = planned.findIndex((dish) => dish.recipeId === id);
    setPlanned((current) => current.filter((dish) => dish.recipeId !== id));
    return { dish: planned[at], at };
  };
  const restoreDish = (dish: NewCookDish, at: number) =>
    setPlanned((current) =>
      current.length >= MAX_COOK_DISHES ||
      current.some((other) => other.recipeId === dish.recipeId)
        ? current
        : [...current.slice(0, at), dish, ...current.slice(at)],
    );
  const ids = useMemo(() => planned.map((entry) => entry.recipeId), [planned]);
  const [lastSeen, setLastSeen] = useState(() =>
    pickRecipes(recipesById, ids, new Map()),
  );

  useEffect(
    () =>
      store.subscribe(() => {
        const live = selectRecipesById(store.getState());
        setLastSeen((current) =>
          ids.every(
            (id) => (live.get(id) ?? current.get(id)) === current.get(id),
          )
            ? current
            : pickRecipes(live, ids, current),
        );
      }),
    [store, ids],
  );

  const entries = useMemo(
    () =>
      planned.flatMap((entry) => {
        const live = recipesById.get(entry.recipeId);
        const recipe = live ?? lastSeen.get(entry.recipeId);
        return recipe
          ? [
              {
                recipe,
                isRemoved: live === undefined,
                plannedServings: entry.plannedServings,
                plannedMealId: entry.plannedMealId,
              },
            ]
          : [];
      }),
    [planned, recipesById, lastSeen],
  );

  const [sessionId] = useState(() => resume?.sessionId ?? generateUuid());
  const isEmpty = entries.length === 0;
  useEffect(() => {
    if (!isEmpty) return;
    const stored = readCookingSession(uid, Date.now());
    if (stored === null || stored.sessionId !== sessionId) return;
    getTimerReminderIds(stored.resume.timers).forEach(cancelTimerPush);
    clearCookingSession(uid, sessionId);
  }, [isEmpty, uid, sessionId]);

  if (entries.length === 0) {
    return (
      <Subview overlay title='Cooking' onClose={closeSubview}>
        <p className='text-muted-foreground py-6 text-center text-sm'>
          {planned.length > 1
            ? "These recipes aren't in your kitchen anymore."
            : "This recipe isn't in your kitchen anymore."}
        </p>
      </Subview>
    );
  }

  const isOneMeal =
    plannedMealId !== null &&
    entries.every((entry) => entry.plannedMealId === plannedMealId);
  const planName = isOneMeal ? (plannedMeal?.name?.trim() ?? '') : '';
  const getTitle = () =>
    entries.length === 1
      ? entries[0].recipe.title
      : planName ||
        getPlateTitle(entries.map((entry) => entry.recipe.title)).title;

  return (
    <CookingSession
      uid={uid}
      entries={entries}
      openedRecipeId={recipeId}
      plannedMealId={plannedMealId}
      plannedMealDate={plannedMeal?.date ?? null}
      title={getTitle()}
      hasPlanName={planName !== ''}
      sessionId={sessionId}
      resume={resume ?? null}
      addedIds={addedIds ?? null}
      onAddDishes={addDishes}
      onRemoveDish={removeDish}
      onRestoreDish={restoreDish}
    />
  );
}

export default CookingSubview;
