import { toDateInputValue } from '@/utils/dateInputUtils';
import {
  ALERT_REPEAT_MS,
  COOK_RATING_STEP,
  KITCHEN_TIMER_NAME,
  MAX_ALERT_REPEATS,
  MAX_COOK_TIMERS,
  MAX_COOK_DURATION_HOURS,
  MAX_COOKED_SERVINGS,
  MAX_KITCHEN_TIMER_NAME,
  MAX_KITCHEN_TIMER_SECONDS,
  MAX_STEP_TIMERS,
  MIN_COOK_SERVINGS,
  OTHER_TIMER_ROWS,
  SOFT_MAX_COOKS_PER_RECIPE,
} from '@apps/pinch/constants';
import type {
  Cook,
  MealItem,
  PlannedMeal,
  PlateCookRecipe,
  Recipe,
} from '@apps/pinch/types';
import { getLocalTodayDate } from '@apps/pinch/utils/dayKeys';

export interface CookSummary {
  count: number;
  lastCookedAt: number;
  /** Cooks the person rated, and the sum of those ratings. */
  ratedCount: number;
  ratingTotal: number;
  photoCount: number;
}

export interface MarkableRecipe {
  recipe: Recipe;
  servings: number;
}

export const getCookId = (plannedMealId: string, recipeId: string) =>
  `${plannedMealId}__${recipeId}`;

/** The cook that cooking started from a planned meal marks, null for any other start. */
export const getPlannedCookId = (
  plannedMealId: string | null,
  recipeId: string,
) => (plannedMealId === null ? null : getCookId(plannedMealId, recipeId));

const byNewest = (a: Cook, b: Cook) =>
  b.cookedAt - a.cookedAt ||
  b.createdAt - a.createdAt ||
  a.id.localeCompare(b.id);

export const groupCooksByRecipe = (cooks: Cook[]) => {
  const result = [...cooks].sort(byNewest).reduce((byRecipe, cook) => {
    const list = byRecipe.get(cook.recipeId);
    if (list) {
      list.push(cook);
    } else {
      byRecipe.set(cook.recipeId, [cook]);
    }
    return byRecipe;
  }, new Map<string, Cook[]>());

  return result;
};

export const getCookSummaries = (cooks: Cook[]) => {
  const result = cooks.reduce((summaries, cook) => {
    const known = summaries.get(cook.recipeId);
    summaries.set(cook.recipeId, {
      count: (known?.count ?? 0) + 1,
      lastCookedAt: Math.max(known?.lastCookedAt ?? -Infinity, cook.cookedAt),
      ratedCount: (known?.ratedCount ?? 0) + (cook.rating == null ? 0 : 1),
      ratingTotal: (known?.ratingTotal ?? 0) + (cook.rating ?? 0),
      photoCount: (known?.photoCount ?? 0) + getCookPhotoPaths(cook).length,
    });
    return summaries;
  }, new Map<string, CookSummary>());

  return result;
};

export const isCookHistoryFull = (count: number) =>
  count >= SOFT_MAX_COOKS_PER_RECIPE;

export const isValidCookServings = (servings: number) =>
  Number.isFinite(servings) && servings > 0 && servings <= MAX_COOKED_SERVINGS;

/** Now on today, local noon on a day already past, null on a day still ahead. */
export const getPlannedCookedAt = (plannedDate: number, now = Date.now()) => {
  const today = getLocalTodayDate(now);
  if (plannedDate > today) return null;
  if (plannedDate === today) return now;

  const [year, month, day] = toDateInputValue(plannedDate)
    .split('-')
    .map(Number);
  const result = new Date(year, month - 1, day, 12).getTime();

  return result;
};

export const getMarkableRecipes = (
  items: MealItem[],
  recipesById: Map<string, Recipe>,
) => {
  const byRecipe = items.reduce((acc, item) => {
    const recipe = item.kind === 'RECIPE' ? recipesById.get(item.refId) : null;
    if (recipe) {
      acc.set(recipe.id, {
        recipe,
        servings: Math.min(
          MAX_COOKED_SERVINGS,
          (acc.get(recipe.id)?.servings ?? 0) + item.servings,
        ),
      });
    }
    return acc;
  }, new Map<string, MarkableRecipe>());

  return [...byRecipe.values()];
};

export const mergePlannedCook = (existing: Cook | null, incoming: Cook) =>
  existing === null
    ? { isNew: true, cook: incoming }
    : { isNew: false, cook: existing };

/** A cook's photos, cover first; a cook from before `photoPaths` has its single `photoPath` as a one-item list. */
export const getCookPhotoPaths = (
  cook: Partial<Pick<Cook, 'photoPath' | 'photoPaths'>>,
): string[] => {
  if (Array.isArray(cook.photoPaths) && cook.photoPaths.length > 0) {
    return cook.photoPaths;
  }
  return cook.photoPath ? [cook.photoPath] : [];
};

/** Every key a cook now carries, filled in for an older cook on its next write; an older cook's one photo becomes its list. */
export const getMissingCookFields = (existing: Partial<Cook>) => ({
  ...('plannedMealId' in existing ? {} : { plannedMealId: null }),
  ...('rating' in existing ? {} : { rating: null }),
  ...('photoPath' in existing ? {} : { photoPath: null }),
  ...('photoPaths' in existing
    ? {}
    : { photoPaths: getCookPhotoPaths(existing) }),
  ...('durationSeconds' in existing ? {} : { durationSeconds: null }),
  ...('stepTimes' in existing ? {} : { stepTimes: null }),
});

/** How long a cook took, in whole seconds above zero and under the cap, or null for not known. */
export const isValidCookDuration = (seconds: number | null) =>
  seconds === null ||
  (Number.isInteger(seconds) &&
    seconds > 0 &&
    seconds <= MAX_COOK_DURATION_HOURS * 3_600 + 59 * 60);

/** A rating the person can give: half a star to five, in half steps. */
export const isValidCookRating = (rating: number) =>
  Number.isFinite(rating) &&
  rating >= COOK_RATING_STEP &&
  rating <= 5 &&
  Number.isInteger(rating / COOK_RATING_STEP);

/** The average of the ratings given, to one decimal, or null before any. */
export const getRatingAverage = (summary: {
  ratedCount: number;
  ratingTotal: number;
}) =>
  summary.ratedCount === 0
    ? null
    : Math.round((summary.ratingTotal / summary.ratedCount) * 10) / 10;

export const formatCookRating = (rating: number) =>
  Number.isInteger(rating) ? String(rating) : rating.toFixed(1);

/** A new name for every photo of a cook, so a replaced picture is a new address and no cached copy of the old one can show. */
export const getCookPhotoPath = (uid: string, cookId: string, at: number) =>
  `apps/pinch/kitchens/${uid}/cooks/${cookId}/photo-${at}.webp`;

export const getCookServings = (servings: number) =>
  servings > 0 ? Math.min(servings, MAX_COOKED_SERVINGS) : 1;

/** What cooking starts at: the recipe as written, or the plan's count when it asks for more than the recipe makes. */
export const getCookStartServings = (
  recipeServings: number,
  plannedServings: number | null,
) =>
  Math.min(
    MAX_COOKED_SERVINGS,
    Math.max(recipeServings > 0 ? recipeServings : 1, plannedServings ?? 0),
  );

/** Where one recipe of a cooking session is: the step on screen, its servings, what has been ticked as got out and, apart from that, what the person has added while cooking a step, keyed `${stepIndex}:${lineId}` so a line used in two steps is ticked in each. */
export interface PlateCookState {
  stepIndex: number;
  servings: number;
  gotOut: Record<string, boolean>;
  added: Record<string, boolean>;
}

/** The recipes a planned plate cooks together: each one with steps among `cookRecipeIds`, once, in plate order, with the servings its items plan for tonight. */
export const getPlateCookRecipes = (
  items: Pick<MealItem, 'kind' | 'refId' | 'servings'>[],
  recipesById: Map<string, Pick<Recipe, 'steps'>>,
  cookRecipeIds: string[],
) => {
  const allowed = new Set(cookRecipeIds);
  const byRecipe = items.reduce((acc, item) => {
    const recipe =
      item.kind === 'RECIPE' && allowed.has(item.refId)
        ? recipesById.get(item.refId)
        : undefined;
    if (recipe && recipe.steps.length > 0) {
      acc.set(
        item.refId,
        Math.min(
          MAX_COOKED_SERVINGS,
          (acc.get(item.refId) ?? 0) + item.servings,
        ),
      );
    }
    return acc;
  }, new Map<string, number>());

  const result: PlateCookRecipe[] = [...byRecipe].map(
    ([recipeId, servings]) => ({ recipeId, servings }),
  );
  return result;
};

/** Every recipe of a session starts on its first step with nothing ticked, at its own servings (or the plan's when that is more). */
export const getPlateStart = (
  entries: {
    recipeId: string;
    recipeServings: number;
    plannedServings: number | null;
  }[],
) => {
  const result: Record<string, PlateCookState> = Object.fromEntries(
    entries.map(({ recipeId, recipeServings, plannedServings }) => [
      recipeId,
      {
        stepIndex: 0,
        servings: getCookStartServings(recipeServings, plannedServings),
        gotOut: {},
        added: {},
      },
    ]),
  );
  return result;
};

export type PlateNext =
  { kind: 'STEP' } | { kind: 'RECIPE'; recipeId: string } | { kind: 'FINISH' };

/** What the wide button does: the next step, then the next recipe still short of its last step, and Finish only once every recipe is on its last. */
export const getPlateNext = (
  recipes: { recipeId: string; stepIndex: number; stepCount: number }[],
  currentId: string,
): PlateNext => {
  const isWaiting = (recipe: { stepIndex: number; stepCount: number }) =>
    recipe.stepCount > 0 &&
    Math.min(recipe.stepIndex, recipe.stepCount - 1) < recipe.stepCount - 1;
  const at = recipes.findIndex((recipe) => recipe.recipeId === currentId);
  if (at >= 0 && isWaiting(recipes[at])) {
    return { kind: 'STEP' };
  }

  const waiting = [...recipes.slice(at + 1), ...recipes.slice(0, at)].find(
    isWaiting,
  );
  const result: PlateNext = waiting
    ? { kind: 'RECIPE', recipeId: waiting.recipeId }
    : { kind: 'FINISH' };
  return result;
};

/** The dishes a session holds once `incoming` joins: one already there (or repeated) is left out, and only what fits under `max` is taken, in order. */
export const addCookDishes = <T extends { recipeId: string }>(
  current: T[],
  incoming: T[],
  max: number,
) => {
  const known = new Set(current.map((dish) => dish.recipeId));
  const fresh = incoming.filter(
    (dish, at) =>
      !known.has(dish.recipeId) &&
      incoming.findIndex((other) => other.recipeId === dish.recipeId) === at,
  );
  const added = fresh.slice(0, Math.max(0, max - current.length));
  return {
    dishes: [...current, ...added],
    added,
    skippedCount: fresh.length - added.length,
  };
};

/** The dish after `fromId` in line order that is not cooked yet, wrapping round; null when `fromId` is the only one left. */
export const getNextUnfinishedDish = (
  order: string[],
  finishedIds: string[],
  fromId: string,
) => {
  const at = order.indexOf(fromId);
  const after = [...order.slice(at + 1), ...order.slice(0, Math.max(0, at))];
  return after.find((id) => id !== fromId && !finishedIds.includes(id)) ?? null;
};

export type DishFinish = { kind: 'ALL'; count: number } | { kind: 'ONE' };

/** What the primary on a dish's last step finishes: every dish still cooking when each of them is on its last step, otherwise just this one. */
export const getDishFinish = (
  unfinished: { stepIndex: number; stepCount: number }[],
): DishFinish =>
  unfinished.every(
    (dish) =>
      dish.stepCount === 0 ||
      Math.min(dish.stepIndex, dish.stepCount - 1) >= dish.stepCount - 1,
  )
    ? { kind: 'ALL', count: unfinished.length }
    : { kind: 'ONE' };

const FINISH_TITLE_CHARS = 14;

export const getFinishLabel = (finish: DishFinish, title: string) => {
  if (finish.kind === 'ALL') return finish.count > 1 ? 'Finish all' : 'Finish';
  const trimmed = title.trim();
  return `Finish ${
    trimmed.length > FINISH_TITLE_CHARS
      ? `${trimmed.slice(0, FINISH_TITLE_CHARS - 1).trimEnd()}…`
      : trimmed
  }`;
};

/** Cooks to write, split by the planned meal each belongs to (null for none), in the order first met. */
export const groupByPlannedMeal = <T extends { plannedMealId: string | null }>(
  targets: T[],
) =>
  targets.reduce<{ plannedMealId: string | null; targets: T[] }[]>(
    (groups, target) =>
      groups.some((group) => group.plannedMealId === target.plannedMealId)
        ? groups.map((group) =>
            group.plannedMealId === target.plannedMealId
              ? { ...group, targets: [...group.targets, target] }
              : group,
          )
        : [
            ...groups,
            { plannedMealId: target.plannedMealId, targets: [target] },
          ],
    [],
  );

/** The dishes of today's planned meals the picker offers: each recipe with steps, once, not yet cooked for that meal, with the servings the plan has for it. */
export const getPlanDishChoices = <
  M extends Pick<PlannedMeal, 'id' | 'name' | 'items'>,
>(
  meals: M[],
  recipesById: Map<string, Pick<Recipe, 'steps'>>,
  isCooked: (plannedMealId: string, recipeId: string) => boolean,
) =>
  meals.flatMap((meal) => {
    const all = getPlateCookRecipes(
      meal.items,
      recipesById,
      meal.items.map((item) => item.refId),
    );
    const dishes = all.filter((dish) => !isCooked(meal.id, dish.recipeId));
    return dishes.length === 0 ? [] : [{ meal, dishes }];
  });

/** A timer's name: its step's first words, after its recipe's name when the session cooks several. */
export const getTimerCaption = (timer: {
  stepName: string;
  recipeTitle: string | null;
}) =>
  timer.recipeTitle === null
    ? timer.stepName
    : `${timer.recipeTitle} · ${timer.stepName}`;

export type TimerPushAction = 'keep' | 'leave' | 'cancel';

/** What a timer's scheduled push needs now: `keep` while the timer runs to the deadline it was scheduled for and pushes are on, `leave` when it ended while the page was hidden (the push is what reaches the person), else `cancel` (the page rings by itself, or the timer was paused, reset or changed). */
export const getTimerPushAction = (
  timer: { status: string; endsAt?: number } | undefined,
  scheduledEndsAt: number,
  context: { isOn: boolean; isHidden: boolean },
): TimerPushAction => {
  if (
    context.isOn &&
    timer?.status === 'running' &&
    timer.endsAt === scheduledEndsAt
  ) {
    return 'keep';
  }
  return timer?.status === 'done' && context.isHidden ? 'leave' : 'cancel';
};

type PushClock =
  { status: 'running'; endsAt: number } | { status: 'paused' | 'done' };

/** Only a timer still ahead of its deadline gets a push; one picked up past its end has rung already. */
export const needsTimerPush = (
  timer: PushClock,
  now: number,
): timer is Extract<PushClock, { status: 'running' }> =>
  timer.status === 'running' && timer.endsAt > now;

/** Running and paused timers count against the session's cap; a finished one waits for Dismiss and doesn't. */
export const countLiveTimers = (timers: { status: string }[]) =>
  timers.filter((timer) => timer.status !== 'done').length;

export const canStartTimer = (timers: { status: string }[]) =>
  countLiveTimers(timers) < MAX_COOK_TIMERS;

/** A kitchen timer's name as it is shown: spaces tidied, cut to the cap, the first letter up, and "Timer" when nothing was said. */
export const toKitchenTimerName = (text: string) => {
  const tidy = text
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, MAX_KITCHEN_TIMER_NAME);
  return tidy === ''
    ? KITCHEN_TIMER_NAME
    : `${tidy.charAt(0).toUpperCase()}${tidy.slice(1)}`;
};

/** A kitchen timer being set up on the Timers screen: an optional name and a length, picked from a few or typed as whole minutes under Other. */
export interface KitchenTimerDraft {
  name: string;
  /** A number of minutes as text, or `OTHER` while the typed length is the one. */
  length: string | null;
  otherMinutes: string;
}

export const EMPTY_KITCHEN_TIMER_DRAFT: KitchenTimerDraft = {
  name: '',
  length: null,
  otherMinutes: '',
};

/** Whether `addMs` more fits on a timer with `remainingMs` left without passing a day. */
export const canExtendTimer = (remainingMs: number, addMs: number) =>
  addMs > 0 && remainingMs + addMs <= MAX_KITCHEN_TIMER_SECONDS * 1000;

/** The draft's length in seconds, or null while none is picked or a typed one isn't whole minutes within a day. */
export const getDraftSeconds = (draft: KitchenTimerDraft) => {
  const text =
    draft.length === 'OTHER' ? draft.otherMinutes.trim() : draft.length;
  if (text === null || !/^\d{1,4}$/.test(text)) return null;
  const seconds = Number(text) * 60;
  return seconds > 0 && seconds <= MAX_KITCHEN_TIMER_SECONDS ? seconds : null;
};

/** The other timers the timer view lists: all of them until more than three would hide, then the first few and a count of the rest, which a row opens on the Timers screen. */
export const getVisibleOtherTimers = <T>(others: T[]) => {
  const hidden = others.length - OTHER_TIMER_ROWS;
  return hidden > 3
    ? { shown: others.slice(0, OTHER_TIMER_ROWS), hidden }
    : { shown: others, hidden: 0 };
};

/** The times a step mentions (the first `MAX_STEP_TIMERS`) that have no timer yet, each a card with Start; a started one lives in the timer view or the pill row instead, so no timer shows in two places. */
export const getReadyStepTimers = (
  timers: { recipeId: string | null; stepNumber: number; label: string }[],
  shown: {
    recipeId: string;
    stepNumber: number;
    durations: { seconds: number; label: string }[];
  } | null,
) => {
  const result = (shown?.durations.slice(0, MAX_STEP_TIMERS) ?? []).filter(
    (duration) =>
      !timers.some(
        (timer) =>
          timer.recipeId === shown?.recipeId &&
          timer.stepNumber === shown.stepNumber &&
          timer.label === duration.label,
      ),
  );
  return result;
};

type FocusableTimer = { id: string } & (
  | { status: 'running'; endsAt: number }
  | { status: 'paused' }
  | { status: 'done'; endedAt: number }
);

/** The timer the timer view shows: the Time's up that has waited longest (it stays in front until dismissed, and a later finish queues behind it whatever started first), else the one the person started or tapped, which keeps focus while paused, else the running one ending soonest. */
export const getFocusedTimerId = (
  timers: FocusableTimer[],
  pickedId: string | null,
) => {
  const picked = timers.find((timer) => timer.id === pickedId) ?? null;
  const getFocused = () => {
    const firstDone = timers.reduce<FocusableTimer | null>(
      (best, timer) =>
        timer.status === 'done' &&
        (best?.status !== 'done' || timer.endedAt < best.endedAt)
          ? timer
          : best,
      null,
    );
    if (firstDone) return firstDone;
    if (picked) return picked;
    const soonest = timers.reduce<FocusableTimer | null>(
      (best, timer) =>
        timer.status === 'running' &&
        (best?.status !== 'running' || timer.endsAt < best.endsAt)
          ? timer
          : best,
      null,
    );
    return soonest ?? timers[0] ?? null;
  };
  const result = getFocused()?.id ?? null;
  return result;
};

/** When each timer in `finished` rang, in the order they rang: its deadline, kept past `lastEndedAt` (the latest Time's up already waiting) so a clock stepped back never lets a later finish rank before one that is showing. */
export const getEndedAts = (
  finished: { id: string; endsAt: number }[],
  lastEndedAt: number,
) => {
  const ordered = [...finished].sort((a, b) => a.endsAt - b.endsAt);
  const result = ordered.reduce<{ last: number; ends: Map<string, number> }>(
    (acc, timer) => {
      const at = Math.max(timer.endsAt, acc.last + 1);
      return { last: at, ends: new Map([...acc.ends, [timer.id, at]]) };
    },
    { last: lastEndedAt, ends: new Map() },
  ).ends;
  return result;
};

/** How long ago a Time's up rang, to the minute: "Rang just now" under one. */
export const getRangAgo = (ageMs: number) => {
  const minutes = Math.floor(Math.max(0, ageMs) / 60_000);
  if (minutes < 1) return 'Rang just now';
  if (minutes < 60) return `Rang ${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `Rang ${hours} h ago` : `Rang ${hours} h ${rest} min ago`;
};

export interface AlertRing {
  id: string;
  lastAt: number;
  repeats: number;
}

/** The Time's ups whose next repeat is due: a minute after each last buzzed, and never past `MAX_ALERT_REPEATS`. */
export const getAlertRepeatsDue = (rings: AlertRing[], now: number) =>
  rings
    .filter(
      (ring) =>
        ring.repeats < MAX_ALERT_REPEATS &&
        ring.lastAt + ALERT_REPEAT_MS <= now,
    )
    .map((ring) => ring.id);

/** When the soonest repeat of an undismissed Time's up is due, or null once every one has used its repeats. */
export const getNextAlertRepeatAt = (rings: AlertRing[]) => {
  const due = rings
    .filter((ring) => ring.repeats < MAX_ALERT_REPEATS)
    .map((ring) => ring.lastAt + ALERT_REPEAT_MS);
  const result = due.length === 0 ? null : Math.min(...due);
  return result;
};

/** A timer's slot on a step: the same recipe, step and length, whichever timer ran there. */
export const getTimerSlotKey = (timer: {
  recipeId: string | null;
  stepNumber: number;
  label: string;
}) => `${timer.recipeId}:${timer.stepNumber}:${timer.label}`;

export interface TimerFocus {
  /** Whether the timer view is up; false while the timers run in the background. */
  isShown: boolean;
  /** The timer the person started or tapped last; a finished one still comes first. */
  pickedId: string | null;
}

/** A finish brings the timer view up over whatever shows, and keeps what the person was watching so Dismiss returns to it. */
export const getFocusAfterFinish = (focus: TimerFocus): TimerFocus => ({
  isShown: true,
  pickedId: focus.isShown ? focus.pickedId : null,
});

/** Ending the timer in focus (Reset or Dismiss) shows the next finished one, else the one still picked, else closes the view; ending another timer changes nothing. */
export const getFocusAfterDismiss = (
  timers: FocusableTimer[],
  focus: TimerFocus,
  id: string,
): TimerFocus => {
  if (getFocusedTimerId(timers, focus.pickedId) !== id) {
    return focus;
  }
  const rest = timers.filter((timer) => timer.id !== id);
  const pickedId = focus.pickedId === id ? null : focus.pickedId;
  const result = {
    isShown:
      focus.isShown &&
      rest.some((timer) => timer.status === 'done' || timer.id === pickedId),
    pickedId,
  };
  return result;
};

/** Every timer but the one in focus, finished ones first, then in the order they started, so pausing one never moves it under the finger. */
export const getTimerRows = <T extends { id: string; status: string }>(
  timers: T[],
  focusedId: string | null,
) => {
  const others = timers.filter((timer) => timer.id !== focusedId);
  const result = [
    ...others.filter((timer) => timer.status === 'done'),
    ...others.filter((timer) => timer.status !== 'done'),
  ];
  return result;
};

export type TimerNext =
  | { kind: 'STEP'; recipeId: string; stepIndex: number }
  | { kind: 'RECIPE'; recipeId: string };

/** What follows a timer's step, for "Up next": its recipe's next step, or on that recipe's last step the next recipe still short of its own last; nothing once the person is already on that step or past it, or every recipe is on its last. */
export const getTimerNext = (
  recipes: { recipeId: string; stepIndex: number; stepCount: number }[],
  timer: { recipeId: string | null; stepNumber: number },
): TimerNext | null => {
  const own = recipes.find((recipe) => recipe.recipeId === timer.recipeId);
  if (!own || own.stepIndex >= timer.stepNumber) {
    return null;
  }
  if (timer.stepNumber < own.stepCount) {
    return {
      kind: 'STEP',
      recipeId: own.recipeId,
      stepIndex: timer.stepNumber,
    };
  }

  const next = getPlateNext(
    recipes.map((recipe) =>
      recipe.recipeId === own.recipeId
        ? { ...recipe, stepIndex: Math.max(0, recipe.stepCount - 1) }
        : recipe,
    ),
    own.recipeId,
  );
  const result = next.kind === 'RECIPE' ? next : null;
  return result;
};

export type TimerSecondary = 'NEXT' | 'BACK' | null;

/** The footer's secondary beside Pause, Resume or Dismiss: Next only while the timer's next step is still ahead of the person; otherwise a live timer offers a way back to the step they were on (a peek from a pill), and a Time's up over a later step offers nothing, so two buttons never end at the same screen. */
export const getTimerSecondary = (
  next: TimerNext | null,
  status: 'running' | 'paused' | 'done',
): TimerSecondary => {
  if (next !== null) return 'NEXT';
  return status === 'done' ? null : 'BACK';
};

/** On a plate, the other recipe still short of its last step while the timer's runs (waiting is the moment to start it), with the step it would open on; nothing on a lone recipe, when "Up next" already names that recipe or when no other recipe has a step to do. */
export const getMeanwhile = (
  recipes: { recipeId: string; stepIndex: number; stepCount: number }[],
  timerRecipeId: string | null,
  next: TimerNext | null,
) => {
  const own = recipes.find((recipe) => recipe.recipeId === timerRecipeId);
  if (recipes.length < 2 || !own) {
    return null;
  }

  const other = getPlateNext(
    recipes.map((recipe) =>
      recipe.recipeId === own.recipeId
        ? { ...recipe, stepIndex: Math.max(0, recipe.stepCount - 1) }
        : recipe,
    ),
    own.recipeId,
  );
  const target =
    other.kind === 'RECIPE'
      ? recipes.find((recipe) => recipe.recipeId === other.recipeId)
      : undefined;
  if (
    !target ||
    (next?.kind === 'RECIPE' && next.recipeId === target.recipeId)
  ) {
    return null;
  }

  const result = {
    recipeId: target.recipeId,
    stepIndex: Math.min(target.stepIndex, target.stepCount - 1),
  };
  return result;
};

/** A whole serving a tap, and a half only below one. */
export const stepCookServings = (current: number, direction: 1 | -1) => {
  if (direction === 1) {
    return Math.min(
      MAX_COOKED_SERVINGS,
      current < 1 ? 1 : Math.floor(current) + 1,
    );
  }
  const next = Math.ceil(current) - 1;
  return next >= 1 ? next : MIN_COOK_SERVINGS;
};

/** The servings a spoken change asks for, before any limit: a number or a multiple rounds to a half, and servings added or taken away move as the stepper does. */
export const getSpokenServings = (
  current: number,
  change:
    | { kind: 'TO'; servings: number }
    | { kind: 'BY'; delta: number }
    | { kind: 'TIMES'; factor: number },
) => {
  if (change.kind === 'TO') return Math.round(change.servings * 2) / 2;
  if (change.kind === 'TIMES') {
    return Math.max(
      MIN_COOK_SERVINGS,
      Math.round(current * change.factor * 2) / 2,
    );
  }
  const reached = current + change.delta;
  const isPastEnd =
    reached >= MAX_COOKED_SERVINGS + 1 ||
    (reached < MIN_COOK_SERVINGS && Math.abs(change.delta) > 1);
  if (isPastEnd) return reached;
  const direction = change.delta > 0 ? 1 : -1;
  return Array.from({ length: Math.abs(change.delta) }).reduce<number>(
    (servings) => stepCookServings(servings, direction),
    current,
  );
};

const TRAILING_LITTLE_WORDS = new Set([
  'a',
  'an',
  'and',
  'at',
  'for',
  'in',
  'into',
  'of',
  'on',
  'or',
  'the',
  'to',
  'with',
]);

/** A step up to its first sentence end (a stop, question or exclamation mark before a capital or a digit) or its first line break, for "Up next". */
export const getFirstSentence = (text: string) => {
  const trimmed = text.trim();
  const end = trimmed.search(/[.!?](?=\s+[\p{Lu}\d])|\n/u);
  const result = end < 0 ? trimmed : trimmed.slice(0, end + 1).trim();
  return result;
};

/** A step's first few words ("Brown the beef"), so two timers are told apart by what is cooking, cut before a little word or a number left at the end ("Simmer for 2 minutes" is "Simmer"). */
export const getStepName = (step: string) => {
  const words = step
    .replace(/[^\p{L}\p{N}'\s-]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3);
  const kept = words.reduceRight<string[]>(
    (acc, word) =>
      acc.length === 0 &&
      (TRAILING_LITTLE_WORDS.has(word.toLowerCase()) || /^\p{N}+$/u.test(word))
        ? acc
        : [word, ...acc],
    [],
  );

  return kept.join(' ');
};

const SUMMARY_NAMED_LINES = 3;
const SUMMARY_FORMAT = new Intl.ListFormat('en-US', { type: 'conjunction' });

/** What the tray under a step says before it is opened: how many lines the step names, and the first three of them with their amounts ("Soy sauce ¼ cup, Garlic 4, Black pepper 1 tsp, and 2 more"). */
export const getAmountsSummary = (
  rows: { name: string; amountText: string }[],
) => {
  const named = rows
    .slice(0, SUMMARY_NAMED_LINES)
    .map((row) => [row.name, row.amountText].filter(Boolean).join(' '));
  const more = rows.length - named.length;
  const result = {
    count: rows.length,
    caption: `For this step · ${rows.length} ${rows.length === 1 ? 'item' : 'items'}`,
    text: SUMMARY_FORMAT.format(more > 0 ? [...named, `${more} more`] : named),
  };
  return result;
};

/** The recipe's note card shows where the cook starts (the first step) until the person says "Got it" for this cook. */
export const isCookNoteShown = (
  stepIndex: number,
  dismissedRecipeIds: string[],
  recipeId: string,
) => stepIndex === 0 && !dismissedRecipeIds.includes(recipeId);
