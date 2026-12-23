import { toLocalDateInputValue } from '@/utils/dateInputUtils';
import { formatList } from '@/utils/formatUtils';
import {
  CONTAINER_POOR_FREEZE_DAYS,
  BULK_MEAL_SERVINGS,
  CONTAINER_EAT_SOON_DAYS,
  CONTAINER_FREEZER_DATE_DAYS,
  CONTAINER_PLACE_LABELS,
  CONTAINER_SITTING_SERVINGS,
  CONTAINER_THAWED_DAYS,
  MAX_CONTAINERS_PER_PUT_AWAY,
  MAX_CONTAINER_HISTORY,
  MAX_CONTAINER_NOTE_LENGTH,
  MAX_CONTAINER_SERVINGS,
  MAX_CONTAINER_TITLE_LENGTH,
  MAX_EAT_BY_DATE,
  MIN_EAT_BY_DATE,
  SOFT_MAX_CONTAINERS,
} from '@apps/pinch/constants';
import type {
  Container,
  ContainerEvent,
  ContainerEventKind,
  ContainerPlace,
  Meal,
  MealItem,
  Recipe,
  RecipeCare,
} from '@apps/pinch/types';
import {
  DAY_MS,
  formatDayShort,
  getLocalTodayDate,
  getPlannedDayKey,
} from '@apps/pinch/utils/dayKeys';
import { formatCareDays } from '@apps/pinch/utils/recipeCare';
import { formatServings } from '@apps/pinch/utils/recipeFormat';
import {
  BUILT_IN_USUAL_DAYS,
  type UsualDays,
} from '@apps/pinch/utils/settings';

export type EatByState = 'PAST' | 'SOON' | 'LATER';

export type ContainerFields = Partial<
  Pick<Container, 'servings' | 'status' | 'place' | 'eatBy'>
> &
  Pick<Container, 'history' | 'updatedAt'>;

export type ContainerPlan = { fields: ContainerFields } | { error: string };

export interface StockSummary {
  fridge: number;
  freezer: number;
  containers: number;
  nearestEatBy: number | null;
  fridgeEatBy: number | null;
  freezerEatBy: number | null;
}

/** What a stock row or line reads: how many, and the nearest eat-by, in each place. */
export type PlaceStock = Pick<
  StockSummary,
  'fridge' | 'freezer' | 'fridgeEatBy' | 'freezerEatBy'
>;

export type EatByMove = 'FRIDGE' | 'FREEZER' | 'THAW';

export interface EatByDefault {
  eatBy: number;
  days: number;
  isFromRecipe: boolean;
  /** The days are the person's own number from Settings, not the built-in one (a fridge or freezer start only). */
  isFromSettings: boolean;
  isKept: boolean;
  wasPast: boolean;
  doesNotFreeze: boolean;
}

export const isValidContainerServings = (servings: number) =>
  Number.isInteger(servings) &&
  servings >= 1 &&
  servings <= MAX_CONTAINER_SERVINGS;

export const isValidEatBy = (eatBy: number) =>
  Number.isInteger(eatBy) &&
  eatBy % DAY_MS === 0 &&
  eatBy >= MIN_EAT_BY_DATE &&
  eatBy <= MAX_EAT_BY_DATE;

export const isContainerListFull = (inStockCount: number, adding = 1) =>
  inStockCount + adding > SOFT_MAX_CONTAINERS;

export const getDaysLeft = (eatBy: number, now = Date.now()) =>
  Math.round((eatBy - getLocalTodayDate(now)) / DAY_MS);

/** Past, due within `soonDays` (a box's own window, or the person's lead days for a package), or later: the one rule a box and a package share. */
export const getEatByState = (
  eatBy: number,
  now = Date.now(),
  soonDays = CONTAINER_EAT_SOON_DAYS,
): EatByState => {
  const days = getDaysLeft(eatBy, now);
  if (days < 0) return 'PAST';
  return days <= soonDays ? 'SOON' : 'LATER';
};

const weekdayFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});

/** "today", "tomorrow", a date; a date within the week is its weekday ("Fri") when `withWeekday` is on. */
export const getEatByPhrase = (
  eatBy: number,
  now = Date.now(),
  withWeekday = false,
) => {
  const days = getDaysLeft(eatBy, now);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (withWeekday && days > 1 && days < 7)
    return weekdayFormatter.format(eatBy);
  return formatDayShort(getPlannedDayKey(eatBy), now);
};

/** The one eat-by item a row shows: tinted when it is due, plain otherwise. A package says "Use" where a box says "Eat". */
export const getEatByLabel = (
  eatBy: number,
  now = Date.now(),
  verb: 'Eat' | 'Use' = 'Eat',
) => {
  const days = getDaysLeft(eatBy, now);
  if (days < 0) return 'Past its date';
  if (days === 0) return `${verb} today`;
  const label = `${verb} by ${getEatByPhrase(eatBy, now, verb === 'Use')}`;
  return label;
};

/** When it last went into the freezer, which is what a freezer row leads with. */
export const getFrozenAt = (
  container: Pick<Container, 'history' | 'createdAt'>,
) =>
  container.history.filter((event) => event.kind === 'FREEZE').at(-1)?.at ??
  container.createdAt;

/** "Frozen Oct 5", the frozen instant's local day through the cached day formatters. */
export const getFrozenText = (
  container: Pick<Container, 'history' | 'createdAt'>,
  now = Date.now(),
) =>
  `Frozen ${formatDayShort(toLocalDateInputValue(getFrozenAt(container)), now)}`;

/** A fridge row always names its eat-by; a freezer row only once it is past or within a week. */
export const isEatByShown = (
  container: Pick<Container, 'place' | 'eatBy'>,
  now = Date.now(),
) =>
  container.place === 'FRIDGE' ||
  getDaysLeft(container.eatBy, now) <= CONTAINER_FREEZER_DATE_DAYS;

export const getEatByDefault = (
  move: EatByMove,
  care: RecipeCare | null,
  now = Date.now(),
  currentEatBy: number | null = null,
  usual: UsualDays = BUILT_IN_USUAL_DAYS,
): EatByDefault => {
  const today = getLocalTodayDate(now);
  const recipeDays =
    (move === 'FREEZER' ? care?.freezerDays : care?.fridgeDays) ?? null;
  const doesNotFreeze = move === 'FREEZER' && care?.doesNotFreeze === true;
  const getDays = () => {
    if (move === 'THAW') {
      return Math.min(CONTAINER_THAWED_DAYS, recipeDays ?? usual.fridge);
    }
    if (doesNotFreeze)
      return Math.min(CONTAINER_POOR_FREEZE_DAYS, usual.freezer);
    return recipeDays ?? (move === 'FREEZER' ? usual.freezer : usual.fridge);
  };
  const days = getDays();
  const fresh = today + days * DAY_MS;
  const wasPast = currentEatBy !== null && currentEatBy < today;
  const getEatBy = () => {
    if (currentEatBy === null) return fresh;
    if (wasPast) return currentEatBy;
    return move === 'THAW' ? Math.min(currentEatBy, fresh) : fresh;
  };
  const eatBy = getEatBy();
  const isKept = eatBy !== fresh;
  const builtIn =
    move === 'FREEZER'
      ? BUILT_IN_USUAL_DAYS.freezer
      : BUILT_IN_USUAL_DAYS.fridge;

  const result = {
    eatBy,
    days: Math.round((eatBy - today) / DAY_MS),
    isFromRecipe:
      !isKept &&
      recipeDays !== null &&
      (move !== 'THAW' || recipeDays < CONTAINER_THAWED_DAYS),
    isFromSettings:
      !isKept &&
      move !== 'THAW' &&
      recipeDays === null &&
      !doesNotFreeze &&
      days !== builtIn,
    isKept,
    wasPast,
    doesNotFreeze,
  };

  return result;
};

export const getEatByHint = (move: EatByMove, preset: EatByDefault) => {
  if (preset.wasPast) return 'Your call. The date stays as it was.';
  if (preset.isKept) {
    return 'Your call. It already had an earlier date, so that stays.';
  }
  if (preset.isFromRecipe) {
    return `Your call. Taken from the ${move === 'FREEZER' ? 'freezer' : 'fridge'} time in your recipe.`;
  }
  if (preset.doesNotFreeze) {
    return `Your call. Your recipe says it doesn't freeze well, so this starts at just ${formatCareDays(preset.days)}.`;
  }
  if (move === 'THAW') {
    return `Your call. Once thawed, this starts at ${formatCareDays(preset.days)}.`;
  }
  if (preset.isFromSettings) {
    return `Your call. Starts at your usual ${formatCareDays(preset.days)} for the ${move === 'FREEZER' ? 'freezer' : 'fridge'}; change it to what you trust.`;
  }
  return `Your call. A starting point of ${formatCareDays(preset.days)}; change it to what you trust.`;
};

/** Quiet facts about a move, in plain words and with no claim about safety. */
export const getMoveNotes = (
  container: Pick<Container, 'history'>,
  move: EatByMove,
  preset: EatByDefault,
) => {
  const frozen = getFreezeCount(container.history);
  const frozenText =
    frozen === 1 ? 'once' : frozen === 2 ? 'twice' : `${frozen} times`;
  return [
    preset.wasPast && 'It was past its date before it was moved.',
    move === 'FREEZER' &&
      frozen > 0 &&
      `It's been frozen ${frozenText} before.`,
  ].filter((note) => note !== false);
};

export const getMoveForPlace = (
  place: ContainerPlace,
  from: ContainerPlace | null,
): EatByMove => {
  if (place === 'FREEZER') return 'FREEZER';
  return from === 'FREEZER' ? 'THAW' : 'FRIDGE';
};

export const isBulkMeal = (input: { servings: number; hasStock: boolean }) =>
  input.servings >= BULK_MEAL_SERVINGS || input.hasStock;

export const getPutAwayServings = (left: number) =>
  Math.min(MAX_CONTAINER_SERVINGS, Math.max(1, Math.floor(left)));

/** How the default is worked out, so it never looks like a guess: "6 left after the 2 you're eating tonight". */
export const getPutAwayBasis = (input: {
  made: number;
  eatenTonight: number | null;
  saved: number;
}) => {
  const left = Math.max(
    0,
    Math.floor(
      input.made -
        (input.eatenTonight ?? CONTAINER_SITTING_SERVINGS) -
        input.saved,
    ),
  );
  const parts = [
    input.eatenTonight === null
      ? `about ${CONTAINER_SITTING_SERVINGS} for tonight`
      : `the ${input.eatenTonight} you're eating tonight`,
    input.saved > 0 && `the ${input.saved} already put away`,
  ].filter((part) => part !== false);

  return `${left > 0 ? left : 'Nothing'} left after ${parts.join(' and ')}`;
};

const getDroppedIndex = (history: ContainerEvent[]) => {
  const firstPlace = Math.max(
    0,
    history.findIndex((event) => event.place !== null),
  );
  const oldestAfter = (
    start: number,
    matches: (event: ContainerEvent) => boolean,
  ) =>
    history.findIndex(
      (event, index) =>
        index > start && index < history.length - 1 && matches(event),
    );
  return (
    [
      oldestAfter(0, (event) => event.kind === 'EAT'),
      oldestAfter(0, (event) => event.kind === 'EDIT'),
      oldestAfter(firstPlace, (event) => event.kind !== 'FREEZE'),
    ].find((index) => index !== -1) ?? firstPlace + 1
  );
};

/** Past the cap the oldest EAT goes first, then the oldest EDIT, then the oldest move after the first place event that isn't a FREEZE: how many went in, the freeze count and where it is now stay readable. */
export const appendEvent = (
  history: ContainerEvent[],
  event: ContainerEvent,
): ContainerEvent[] => {
  const next = [...history, event];
  if (next.length <= MAX_CONTAINER_HISTORY) return next;

  const dropped = getDroppedIndex(next);
  return next.filter((_, index) => index !== dropped);
};

export const makeEvent = (
  kind: ContainerEventKind,
  at: number,
  details: {
    servings?: number | null;
    place?: ContainerPlace | null;
    note?: string | null;
  } = {},
): ContainerEvent => ({
  kind,
  at,
  servings: details.servings ?? null,
  place: details.place ?? null,
  note: details.note?.slice(0, MAX_CONTAINER_NOTE_LENGTH) ?? null,
});

const getPlaceEvent = (
  place: ContainerPlace,
  at: number,
  servings: number,
  isThaw = false,
) =>
  makeEvent(place === 'FREEZER' ? 'FREEZE' : isThaw ? 'THAW' : 'FRIDGE', at, {
    servings,
    place,
  });

export interface NewContainerInput {
  id: string;
  title: string;
  recipeId: string | null;
  mealId: string | null;
  cookId: string | null;
  /** What the cook made; null for a container added by hand, which starts with where it went. */
  madeServings: number | null;
  servings: number;
  place: ContainerPlace;
  eatBy: number;
}

export const buildContainer = (
  { madeServings, ...input }: NewContainerInput,
  now: number,
): Container => ({
  ...input,
  title: input.title.trim().slice(0, MAX_CONTAINER_TITLE_LENGTH),
  status: 'IN_STOCK',
  history: [
    ...(madeServings === null
      ? []
      : [
          makeEvent('MADE', now, {
            servings: Math.min(
              MAX_CONTAINER_SERVINGS,
              Math.max(1, Math.round(madeServings)),
            ),
          }),
        ]),
    getPlaceEvent(input.place, now, input.servings),
  ],
  createdAt: now,
  updatedAt: now,
});

/** `total` split into `count` containers, the extra servings going one each to the first. */
export const splitServings = (total: number, count: number) =>
  Array.from(
    { length: count },
    (_, index) => Math.floor(total / count) + (index < total % count ? 1 : 0),
  );

export const getContainerCountMax = (servings: number) =>
  Math.min(MAX_CONTAINERS_PER_PUT_AWAY, Math.max(1, Math.floor(servings)));

export const getSplitText = (total: number, count: number) => {
  if (count <= 1) return null;

  const parts = splitServings(total, count);
  const big = parts[0];
  const small = parts[parts.length - 1];
  if (big === small) return `${formatServings(big)} in each`;

  const bigCount = parts.filter((part) => part === big).length;
  const smallCount = count - bigCount;
  return `${formatServings(big)} in ${bigCount === 1 ? 'the first' : `each of the first ${bigCount}`}, ${small} in ${smallCount === 1 ? 'the other' : 'each of the others'}`;
};

export const getNewContainerProblem = (
  input: Omit<NewContainerInput, 'id'>,
  inStockCount: number,
  adding = 1,
) => {
  if (input.title.trim() === '') return 'Name what you are putting away.';
  if (input.recipeId !== null && input.mealId !== null) {
    return 'Pick a recipe or a meal, not both.';
  }
  if (!isValidContainerServings(input.servings)) {
    return `Pick a number of servings from 1 to ${MAX_CONTAINER_SERVINGS}.`;
  }
  if (!isValidEatBy(input.eatBy)) return 'Pick a day to eat it by.';
  if (isContainerListFull(inStockCount, adding)) {
    return inStockCount >= SOFT_MAX_CONTAINERS
      ? `You have ${SOFT_MAX_CONTAINERS} boxes in your fridge and freezer. Finish or delete one to add more.`
      : `That would pass the ${SOFT_MAX_CONTAINERS} boxes you can keep in your fridge and freezer. Finish or delete some first.`;
  }
  return null;
};

export const getNewContainersProblem = (
  inputs: Omit<NewContainerInput, 'id'>[],
  inStockCount: number,
) =>
  inputs
    .map((input) => getNewContainerProblem(input, inStockCount, inputs.length))
    .find((problem) => problem !== null) ?? null;

const FINISHED = 'This one is already finished.';

export const planEat = (
  container: Container,
  count: number | 'ALL',
  now: number,
): ContainerPlan => {
  if (container.status !== 'IN_STOCK') return { error: FINISHED };

  const eaten = count === 'ALL' ? container.servings : count;
  if (!isValidContainerServings(eaten)) {
    return { error: 'Pick how many you ate.' };
  }
  if (eaten > container.servings) {
    return {
      error: `Only ${formatServings(container.servings)} ${container.servings === 1 ? 'is' : 'are'} left, so nothing was changed.`,
    };
  }

  const history = appendEvent(
    container.history,
    makeEvent('EAT', now, { servings: eaten }),
  );
  const isLast = eaten === container.servings;

  return {
    fields: isLast
      ? { status: 'DONE', history, updatedAt: now }
      : { servings: container.servings - eaten, history, updatedAt: now },
  };
};

export const planToss = (container: Container, now: number): ContainerPlan =>
  container.status !== 'IN_STOCK'
    ? { error: FINISHED }
    : {
        fields: {
          status: 'DONE',
          history: appendEvent(
            container.history,
            makeEvent('TOSS', now, { servings: container.servings }),
          ),
          updatedAt: now,
        },
      };

export const planClear = (container: Container, now: number): ContainerPlan =>
  container.status !== 'IN_STOCK'
    ? { error: FINISHED }
    : {
        fields: {
          status: 'DONE',
          history: appendEvent(
            container.history,
            makeEvent('CLEAR', now, { servings: container.servings }),
          ),
          updatedAt: now,
        },
      };

export type BulkKind = 'CLEAR' | 'TOSS' | 'EAT' | 'MOVE';

export type SkipReason = 'GONE' | 'FINISHED' | 'MOVED' | 'REDATED';

export type SkipCounts = Record<SkipReason, number>;

export interface BulkAction {
  kind: BulkKind;
  /** The place the screen showed: a box in the other place by now is left as it is, and a move goes to the other one. */
  from: ContainerPlace;
  /** Leaves a box alone once its date is no longer in the past, for acting on what the screen called past its date. */
  isPastOnly?: boolean;
  /** A toss or an eat that acts on a ticked box in either place, so `from` is no check on where it is. */
  isEitherPlace?: boolean;
  /** A move's care by recipe id, so each box gets the date a single move would suggest. */
  cares?: Record<string, RecipeCare | null>;
}

export interface BulkWrite {
  id: string;
  fields: ContainerFields;
  /** Where a moved box was and its date then, which its Undo puts back; null for any other act. */
  before: { place: ContainerPlace; eatBy: number } | null;
}

export const NO_SKIPS: SkipCounts = {
  GONE: 0,
  FINISHED: 0,
  MOVED: 0,
  REDATED: 0,
};

export const getOtherPlace = (place: ContainerPlace): ContainerPlace =>
  place === 'FRIDGE' ? 'FREEZER' : 'FRIDGE';

const planBulkWrite = (
  container: Container,
  action: BulkAction,
  now: number,
): ContainerPlan => {
  if (action.kind === 'CLEAR') return planClear(container, now);
  if (action.kind === 'TOSS') return planToss(container, now);
  if (action.kind === 'EAT') return planEat(container, 'ALL', now);

  const to = getOtherPlace(action.from);
  const care =
    container.recipeId === null
      ? null
      : (action.cares?.[container.recipeId] ?? null);
  const { eatBy } = getEatByDefault(
    getMoveForPlace(to, action.from),
    care,
    now,
    container.eatBy,
  );
  return planMove(container, to, eatBy, now);
};

const planBulkOne = (
  container: Container | null,
  action: BulkAction,
  now: number,
): { write: BulkWrite } | { skip: SkipReason } => {
  if (container === null) return { skip: 'GONE' };
  if (container.status !== 'IN_STOCK') return { skip: 'FINISHED' };
  if (action.isEitherPlace !== true && container.place !== action.from) {
    return { skip: 'MOVED' };
  }
  if (
    action.isPastOnly === true &&
    getEatByState(container.eatBy, now) !== 'PAST'
  ) {
    return { skip: 'REDATED' };
  }

  const plan = planBulkWrite(container, action, now);
  if ('error' in plan) return { skip: 'FINISHED' };

  return {
    write: {
      id: container.id,
      fields: plan.fields,
      before:
        action.kind === 'MOVE'
          ? { place: container.place, eatBy: container.eatBy }
          : null,
    },
  };
};

/** What a bulk act still writes, one pass over what the transaction just read: a box that is gone, finished, in the other place or (for a past-its-date act) re-dated since the tap is left as it is and counted by why. */
export const planBulk = (
  containers: (Container | null)[],
  action: BulkAction,
  now: number,
) => {
  const plans = containers.map((container) =>
    planBulkOne(container, action, now),
  );
  return {
    writes: plans.flatMap((plan) => ('write' in plan ? [plan.write] : [])),
    skipped: plans.reduce<SkipCounts>(
      (counts, plan) =>
        'skip' in plan
          ? { ...counts, [plan.skip]: counts[plan.skip] + 1 }
          : counts,
      NO_SKIPS,
    ),
  };
};

/** What a clear-out of one place still writes. */
export const planClearOut = (
  containers: (Container | null)[],
  place: ContainerPlace,
  now: number,
) =>
  planBulk(containers, { kind: 'CLEAR', from: place }, now).writes.map(
    ({ id, fields }) => ({ id, fields }),
  );

const countContainers = (count: number) =>
  `${count} ${count === 1 ? 'box' : 'boxes'}`;

export const getClearOutMessage = (
  count: number,
  servings: number,
  place: ContainerPlace,
) =>
  `This takes ${countContainers(count)} (${formatServings(servings)}) out of the ${CONTAINER_PLACE_LABELS[place].toLowerCase()} and keeps ${count === 1 ? 'it' : 'them'} in What you finished as cleared out. You can undo it right after.`;

export type FinishedDoor = 'SHOW' | 'HOLD' | 'HIDE';

/** Where the read of what is finished stands: a failure is its own answer, never "nothing". */
export type FinishedRead = 'LOADING' | 'LOADED' | 'FAILED';

/** A read that errored is `FAILED` even when an earlier answer is still held; with neither an error nor an answer it is still landing. */
export const getFinishedRead = (
  isError: boolean,
  hasData: boolean,
): FinishedRead => {
  if (isError) return 'FAILED';
  return hasData ? 'LOADED' : 'LOADING';
};

interface FinishedDoorInput {
  isListShown: boolean;
  isScoped: boolean;
  hasStockInScope: boolean;
  finishedCount: number;
  read: FinishedRead;
  /** Something says boxes are finished (this device saw some last time), so the door's place is held while the read lands. */
  expectsDoor: boolean;
}

/** Whether the list's door to what is finished shows, holds its place while the read lands, or is not drawn: it shows once something is finished or the read failed (the view it opens says so), and a scope with boxes in stock shows it unread (its read can be large). */
export const getFinishedDoor = ({
  isListShown,
  isScoped,
  hasStockInScope,
  finishedCount,
  read,
  expectsDoor,
}: FinishedDoorInput): FinishedDoor => {
  if (!isListShown) return 'HIDE';
  if (finishedCount > 0 || (isScoped && hasStockInScope)) return 'SHOW';
  if (read === 'FAILED') return 'SHOW';
  if (read === 'LOADING') return expectsDoor ? 'HOLD' : 'HIDE';
  return 'HIDE';
};

export const getPutBackText = (restored: number, total: number) =>
  restored === total
    ? `Put ${countContainers(restored)} back`
    : `Put back ${restored} of ${total}; the rest changed since`;

/** The in-stock boxes whose date has passed, in the order they came. */
export const getPastDueBoxes = (containers: Container[], now = Date.now()) =>
  containers.filter(
    (container) =>
      container.status === 'IN_STOCK' &&
      getEatByState(container.eatBy, now) === 'PAST',
  );

export const getPastDueText = (count: number) =>
  `${count} ${count === 1 ? 'is' : 'are'} past ${count === 1 ? 'its' : 'their'} date`;

/** Where the past-date boxes are while one place is shown: "2 here, 1 in the freezer", or where they all are; null when they are all in the place shown. */
export const getPastDueSplitText = (
  boxes: Container[],
  shownPlace: ContainerPlace,
) => {
  const here = boxes.filter((box) => box.place === shownPlace).length;
  const there = boxes.length - here;
  if (there === 0) return null;

  const other = shownPlace === 'FRIDGE' ? 'freezer' : 'fridge';
  if (here > 0) return `${here} here, ${there} in the ${other}`;
  return there === 1 ? `In the ${other}` : `All in the ${other}`;
};

export const getTossAction = (count: number) =>
  count === 1 ? 'Toss it' : 'Toss them';

/** Which act is the filled one in the Select footer: tossing when every ticked box is past its date, since that is the answer a spoiled box has, else eating it, the usual one. */
export const getSelectionPrimary = (
  selected: Container[],
  now = Date.now(),
): 'TOSS' | 'EAT' =>
  selected.length > 0 &&
  selected.every((box) => getEatByState(box.eatBy, now) === 'PAST')
    ? 'TOSS'
    : 'EAT';

export const getSelectionTitle = (count: number) =>
  count === 0 ? 'Select boxes' : `${count} selected`;

/** Why the selection's actions are off, in the footer beside them; null while they are on. */
export const getSelectionNote = (
  count: number,
  places: { fridge: number; freezer: number } | null = null,
) => {
  if (count === 0) return 'Tap the boxes you want to act on.';
  if (places === null || places.fridge === 0 || places.freezer === 0) {
    return null;
  }
  return `${places.fridge} in the fridge, ${places.freezer} in the freezer. Moving needs one place.`;
};

/** The one place every box is in, or null when they are in both (or there are none). */
export const getSharedPlace = (containers: Pick<Container, 'place'>[]) => {
  const places = new Set(containers.map(({ place }) => place));
  return places.size === 1 ? [...places][0] : null;
};

/** The place to open on: the one holding more of the boxes that want a look (past their date or due soon), then the one with more past their date, then the fridge. */
export const getLandingPlace = (
  containers: Container[],
  now = Date.now(),
): ContainerPlace => {
  const empty = { look: 0, past: 0 };
  const counts = containers.reduce<
    Record<ContainerPlace, { look: number; past: number }>
  >(
    (acc, container) => {
      const state = getEatByState(container.eatBy, now);
      if (container.status !== 'IN_STOCK' || state === 'LATER') return acc;

      const { look, past } = acc[container.place];
      return {
        ...acc,
        [container.place]: {
          look: look + 1,
          past: past + (state === 'PAST' ? 1 : 0),
        },
      };
    },
    { FRIDGE: empty, FREEZER: empty },
  );
  const { FRIDGE: fridge, FREEZER: freezer } = counts;
  if (freezer.look !== fridge.look) {
    return freezer.look > fridge.look ? 'FREEZER' : 'FRIDGE';
  }
  return freezer.past > fridge.past ? 'FREEZER' : 'FRIDGE';
};

/** A row's name with its place, for a confirm over boxes in both places ("Chicken stock · freezer"). */
export const getPlacedTitle = (title: string, place: ContainerPlace) =>
  `${title} · ${CONTAINER_PLACE_LABELS[place].toLowerCase()}`;

const MAX_BULK_NAMES = 3;

export interface BulkNameLine {
  title: string;
  /** What tells it from a row like it: how many, and the day it was due. */
  details: string[];
}

export interface BulkNames {
  lines: BulkNameLine[];
  /** Boxes in the rows past the ones named. */
  more: number;
}

/** The rows a confirm names, soonest date first and three at most. */
export const getBulkNames = (
  batches: ContainerBatch[],
  getTitle: (container: Container) => string,
  now = Date.now(),
): BulkNames => {
  const sorted = [...batches].sort((a, b) => byEatBy(a.boxes[0], b.boxes[0]));
  const lines = sorted.slice(0, MAX_BULK_NAMES).map(({ boxes }) => ({
    title: getTitle(boxes[0]),
    details: [
      getBatchServingsText(boxes),
      `Eat by ${formatDayShort(getPlannedDayKey(boxes[0].eatBy), now)}`,
    ],
  }));
  const more = sorted
    .slice(MAX_BULK_NAMES)
    .reduce((sum, { boxes }) => sum + boxes.length, 0);
  return { lines, more };
};

/** Up to three distinct names, then "and N more". */
export const getNamesLine = (names: string[]) => {
  const unique = Array.from(new Set(names));
  if (unique.length === 0) return null;
  if (unique.length <= MAX_BULK_NAMES) return formatList(unique);

  return `${unique.slice(0, MAX_BULK_NAMES).join(', ')} and ${unique.length - MAX_BULK_NAMES} more`;
};

export const getTossConfirmTitle = (count: number) =>
  `Toss ${countContainers(count)}?`;

export const getTossConfirmNote = (count: number) =>
  `${count === 1 ? 'It stays' : 'They stay'} in What you finished as tossed. You can undo it right after.`;

const getCountWord = (count: number) => (count === 1 ? 'one' : `${count}`);

/** What a bulk act skipped and why, in a sentence; null when it skipped nothing. */
export const getSkippedText = (skipped: SkipCounts) => {
  const parts = [
    skipped.FINISHED > 0 &&
      `${getCountWord(skipped.FINISHED)} ${skipped.FINISHED === 1 ? 'was' : 'were'} already finished`,
    skipped.MOVED > 0 &&
      `${getCountWord(skipped.MOVED)} ${skipped.MOVED === 1 ? 'was' : 'were'} in the other place by then`,
    skipped.REDATED > 0 && `${getCountWord(skipped.REDATED)} got a new date`,
    skipped.GONE > 0 &&
      `${getCountWord(skipped.GONE)} ${skipped.GONE === 1 ? 'was' : 'were'} deleted`,
  ].filter((part) => part !== false);
  if (parts.length === 0) return null;

  const sentence = formatList(parts);
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`;
};

const BULK_VERBS: Record<Exclude<BulkKind, 'MOVE'>, string> = {
  EAT: 'Ate',
  TOSS: 'Tossed',
  CLEAR: 'Cleared out',
};

/** "Tossed 4 boxes", or "Tossed 4 of 5 boxes" when some were left alone. */
const getBulkResultText = (
  action: Pick<BulkAction, 'kind' | 'from'>,
  requested: number,
  changed: number,
) => {
  const amount =
    changed === requested
      ? countContainers(changed)
      : `${changed} of ${countContainers(requested)}`;
  if (action.kind !== 'MOVE') return `${BULK_VERBS[action.kind]} ${amount}`;

  return action.from === 'FRIDGE'
    ? `Put ${amount} in the freezer`
    : `Thawed ${amount} in the fridge`;
};

/** What a bulk move leaves on the boxes' dates, said once for all of them. */
const getMoveDatesText = (eatBys: number[], now: number) => {
  if (eatBys.length === 0) return null;

  const first = Math.min(...eatBys);
  const last = Math.max(...eatBys);
  return first === last
    ? `Eat by ${getEatByPhrase(first, now)}`
    : `Eat by dates run from ${getEatByPhrase(first, now)} to ${getEatByPhrase(last, now)}`;
};

interface BulkToastInput {
  action: Pick<BulkAction, 'kind' | 'from'>;
  requested: number;
  changed: number;
  skipped: SkipCounts;
  /** The dates a move gave its boxes. */
  eatBys: number[];
  /** Names of what went in the freezer though its recipe doesn't freeze well. */
  poorFreezers?: string | null;
  /** What the boxes were, for the line under the title. */
  names: string | null;
  now?: number;
}

/** The toast over a bulk act's Undo: what it did, in the count it really wrote, and one line of what else is worth knowing (what it left alone, the dates a move set, or the names). */
export const getBulkToast = ({
  action,
  requested,
  changed,
  skipped,
  eatBys,
  poorFreezers = null,
  names,
  now = Date.now(),
}: BulkToastInput) => {
  if (action.kind === 'CLEAR') {
    return {
      title: `Cleared out the ${CONTAINER_PLACE_LABELS[action.from].toLowerCase()}`,
      description: countContainers(changed),
    };
  }

  const lines = [
    action.kind === 'MOVE' ? getMoveDatesText(eatBys, now) : null,
    poorFreezers === null ? null : `Won't freeze well: ${poorFreezers}.`,
    getSkippedText(skipped),
  ].filter((line) => line !== null);
  return {
    title: getBulkResultText(action, requested, changed),
    description: lines.length > 0 ? lines.join(' ') : (names ?? undefined),
  };
};

export const planMove = (
  container: Container,
  to: ContainerPlace,
  eatBy: number,
  now: number,
): ContainerPlan => {
  if (container.status !== 'IN_STOCK') return { error: FINISHED };
  if (container.place === to) {
    return {
      error: `It is already in the ${CONTAINER_PLACE_LABELS[to].toLowerCase()}, so nothing was changed.`,
    };
  }
  if (!isValidEatBy(eatBy)) return { error: 'Pick a day to eat it by.' };

  return {
    fields: {
      place: to,
      eatBy,
      history: appendEvent(
        container.history,
        getPlaceEvent(
          to,
          now,
          container.servings,
          container.place === 'FREEZER',
        ),
      ),
      updatedAt: now,
    },
  };
};

export const planEatBy = (
  container: Container,
  eatBy: number,
  now: number,
): ContainerPlan => {
  if (container.status !== 'IN_STOCK') return { error: FINISHED };
  if (!isValidEatBy(eatBy)) return { error: 'Pick a day to eat it by.' };
  if (eatBy === container.eatBy) {
    return { error: 'That is already the eat-by date.' };
  }

  const getDay = (date: number) => formatDayShort(getPlannedDayKey(date), now);

  return {
    fields: {
      eatBy,
      history: appendEvent(
        container.history,
        makeEvent('EDIT', now, {
          note: `Eat by ${getDay(container.eatBy)} → ${getDay(eatBy)}`,
        }),
      ),
      updatedAt: now,
    },
  };
};

export const planCount = (
  container: Container,
  count: number,
  now: number,
): ContainerPlan => {
  if (container.status !== 'IN_STOCK') return { error: FINISHED };
  if (!isValidContainerServings(count)) {
    return { error: `Pick a count from 1 to ${MAX_CONTAINER_SERVINGS}.` };
  }
  if (count === container.servings) {
    return { error: 'That is already the count.' };
  }

  return {
    fields: {
      servings: count,
      history: appendEvent(
        container.history,
        makeEvent('EDIT', now, {
          note: `Count ${container.servings} → ${count}`,
        }),
      ),
      updatedAt: now,
    },
  };
};

export type CountChange =
  | { kind: 'SAME' }
  | { kind: 'EAT'; eaten: number }
  | { kind: 'ALL' }
  | { kind: 'COUNT'; count: number };

/** What answering "How many are left?" records: fewer is eaten, none eats the rest, more corrects the count. */
export const getCountChange = (current: number, next: number): CountChange => {
  if (next === current) return { kind: 'SAME' };
  if (next <= 0) return { kind: 'ALL' };
  const change: CountChange =
    next < current
      ? { kind: 'EAT', eaten: current - next }
      : { kind: 'COUNT', count: next };
  return change;
};

export const getCountChangeCopy = (current: number, next: number) => {
  const change = getCountChange(current, next);
  switch (change.kind) {
    case 'SAME':
      return {
        change,
        line: `It says ${formatServings(current)} now.`,
        action: 'Save',
      };
    case 'EAT':
      return {
        change,
        line: `Records that you ate ${change.eaten}.`,
        action: `Ate ${change.eaten}`,
      };
    case 'ALL':
      return {
        change,
        line: 'Records that you ate the rest. It moves to What you finished.',
        action: 'Ate the rest',
      };
    default:
      return {
        change,
        line: `Corrects the count from ${current} to ${change.count}.`,
        action: 'Save',
      };
  }
};

/** "How many boxes are left?" for a batch: only fewer, each box gone eaten whole. */
export const getBoxCountCopy = (current: number, next: number) => {
  const eaten = Math.max(0, current - next);
  if (eaten === 0) {
    return {
      eaten,
      line: `It says ${countContainers(current)} now.`,
      action: 'Save',
    };
  }
  if (next <= 0) {
    return {
      eaten,
      line: 'Records that you ate them all. They move to What you finished.',
      action: 'Ate them all',
    };
  }
  const copy = {
    eaten,
    line: `Records that you ate ${countContainers(eaten)}.`,
    action: `Ate ${countContainers(eaten)}`,
  };
  return copy;
};

const END_KINDS: ContainerEventKind[] = ['EAT', 'TOSS', 'CLEAR'];

/** A finished box can go back in as it was while the eat, toss or clear-out that ended it is still its last event, long after the toast's Undo is gone. */
export const canPutBack = (
  container: Pick<Container, 'status' | 'history'>,
) => {
  const last = container.history.at(-1);
  const result =
    container.status === 'DONE' &&
    last !== undefined &&
    END_KINDS.includes(last.kind) &&
    last.servings !== null;
  return result;
};

/** Only while the EAT, TOSS or CLEAR is still the last event, so a later change is never rewound. */
export const planUndoEnd = (
  container: Container,
  at: number,
  now: number,
): ContainerPlan => {
  const last = container.history.at(-1);
  if (
    !last ||
    last.at !== at ||
    !END_KINDS.includes(last.kind) ||
    last.servings === null
  ) {
    return { error: 'That has changed since, so it could not be undone.' };
  }

  const servings =
    container.status === 'DONE'
      ? last.servings
      : container.servings + last.servings;
  if (!isValidContainerServings(servings)) {
    return { error: 'That has changed since, so it could not be undone.' };
  }

  return {
    fields: {
      servings,
      status: 'IN_STOCK',
      history: container.history.slice(0, -1),
      updatedAt: now,
    },
  };
};

const PLACE_EVENT_KINDS: ContainerEventKind[] = ['FRIDGE', 'FREEZE', 'THAW'];

/** Puts a moved box back where it was with its date then, only while that move is still its last event, so a later eat, edit or move is never rewound. */
export const planUndoMove = (
  container: Container,
  at: number,
  before: { place: ContainerPlace; eatBy: number },
  now: number,
): ContainerPlan => {
  const last = container.history.at(-1);
  if (
    container.status !== 'IN_STOCK' ||
    container.place === before.place ||
    !last ||
    last.at !== at ||
    !PLACE_EVENT_KINDS.includes(last.kind)
  ) {
    return { error: 'That has changed since, so it could not be undone.' };
  }

  return {
    fields: {
      place: before.place,
      eatBy: before.eatBy,
      history: container.history.slice(0, -1),
      updatedAt: now,
    },
  };
};

export const getLastPlaceEvent = (history: ContainerEvent[]) =>
  history.filter((event) => event.place !== null).at(-1);

export const getFreezeCount = (history: ContainerEvent[]) =>
  history.filter((event) => event.kind === 'FREEZE').length;

export const getFreezeLine = (history: ContainerEvent[]) => {
  const count = getFreezeCount(history);
  if (count < 2) return null;
  return count === 2 ? 'Frozen twice' : `Frozen ${count} times`;
};

export const getEventText = (event: ContainerEvent) => {
  const amount = event.servings === null ? '' : formatServings(event.servings);
  switch (event.kind) {
    case 'MADE':
      return amount === '' ? 'Made' : `Made ${amount}`;
    case 'FRIDGE':
      return amount === ''
        ? 'Put in the fridge'
        : `Put in the fridge · ${amount}`;
    case 'FREEZE':
      return amount === ''
        ? 'Put in the freezer'
        : `Put in the freezer · ${amount}`;
    case 'THAW':
      return amount === ''
        ? 'Thawed in the fridge'
        : `Thawed in the fridge · ${amount}`;
    case 'EAT':
      return amount === '' ? 'Ate some' : `Ate ${amount}`;
    case 'TOSS':
      return amount === '' ? 'Tossed' : `Tossed ${amount}`;
    case 'CLEAR':
      return amount === '' ? 'Cleared out' : `Cleared out · ${amount}`;
    default:
      return event.note ?? 'Changed';
  }
};

/** The first place event says how many went in; a cook's MADE before it counts what the cook made. */
export const getStartServings = (container: Container) =>
  container.history.find((event) => event.place !== null)?.servings ?? null;

/** "2 servings" for a box as it went in, "1 of 2 servings left" for one that has been opened. */
export const getBoxLine = (container: Container) => {
  const started = getStartServings(container);
  return started !== null && started > container.servings
    ? `${container.servings} of ${started} servings left`
    : formatServings(container.servings);
};

/** Counts what was eaten from the history, so a corrected count reads true; a history that may have been trimmed past the cap names no number it can't vouch for. */
export const getFinishedKind = (container: Container) => {
  const last = container.history.at(-1)?.kind;
  const result = last === 'TOSS' || last === 'CLEAR' ? last : 'EAT';
  return result;
};

export const getFinishedText = (container: Container) => {
  const last = container.history.at(-1);
  const isWhole =
    getStartServings(container) !== null &&
    container.history.length < MAX_CONTAINER_HISTORY;
  const eaten = container.history
    .filter((event) => event.kind === 'EAT')
    .reduce((sum, event) => sum + (event.servings ?? 0), 0);
  if (last?.kind === 'TOSS' || last?.kind === 'CLEAR') {
    const verb = last.kind === 'TOSS' ? 'Tossed' : 'Cleared out';
    const ended = last.servings ?? container.servings;
    return isWhole && eaten > 0
      ? `${verb} ${ended} of ${ended + eaten}`
      : `${verb} ${formatServings(ended)}`;
  }
  return isWhole && eaten > 0 ? `Ate ${formatServings(eaten)}` : 'Ate it all';
};

export const byEatBy = (a: Container, b: Container) =>
  a.eatBy - b.eatBy || a.createdAt - b.createdAt || a.id.localeCompare(b.id);

/** Boxes put away together share a moment, a place, an eat-by date and a dish; a box moved or re-dated alone leaves its batch. */
export const getBatchKey = (
  container: Pick<
    Container,
    'createdAt' | 'place' | 'eatBy' | 'recipeId' | 'mealId' | 'title'
  >,
) =>
  [
    container.createdAt,
    container.place,
    container.eatBy,
    container.recipeId,
    container.mealId,
    container.title,
  ].join('|');

/** The box an action on a batch takes first: an opened one (fewer servings) before a full one. */
const byTakeOrder = (a: Container, b: Container) =>
  a.servings - b.servings || a.id.localeCompare(b.id);

export interface ContainerBatch {
  key: string;
  boxes: Container[];
}

/** One row per batch, in the order of each batch's first box, each batch's boxes in the order actions take them. */
export const groupBatches = (containers: Container[]): ContainerBatch[] => {
  const byKey = containers.reduce((groups, container) => {
    const key = getBatchKey(container);
    return groups.set(key, [...(groups.get(key) ?? []), container]);
  }, new Map<string, Container[]>());
  const batches = Array.from(byKey, ([key, boxes]) => ({
    key,
    boxes: boxes.length > 1 ? [...boxes].sort(byTakeOrder) : boxes,
  }));
  return batches;
};

/** "2 servings" for one box, "3 boxes of 2 servings" for a batch, "3 boxes · 7 servings" when they differ. */
export const getBatchServingsText = (boxes: Pick<Container, 'servings'>[]) => {
  const [first] = boxes;
  if (boxes.length === 1) return formatServings(first.servings);

  const total = boxes.reduce((sum, box) => sum + box.servings, 0);
  const isEven = boxes.every((box) => box.servings === first.servings);
  const text = isEven
    ? `${boxes.length} boxes of ${formatServings(first.servings)}`
    : `${boxes.length} boxes · ${formatServings(total)}`;
  return text;
};

export const getStockMaps = (containers: Container[]) =>
  containers.reduce(
    (maps, container) => {
      if (container.status !== 'IN_STOCK') return maps;

      const map =
        container.recipeId !== null
          ? maps.byRecipe
          : container.mealId !== null
            ? maps.byMeal
            : null;
      const key = container.recipeId ?? container.mealId;
      if (map === null || key === null) return maps;

      const known = map.get(key);
      const isFridge = container.place === 'FRIDGE';
      map.set(key, {
        fridge: (known?.fridge ?? 0) + (isFridge ? container.servings : 0),
        freezer: (known?.freezer ?? 0) + (isFridge ? 0 : container.servings),
        containers: (known?.containers ?? 0) + 1,
        nearestEatBy: Math.min(
          known?.nearestEatBy ?? Infinity,
          container.eatBy,
        ),
        fridgeEatBy: isFridge
          ? Math.min(known?.fridgeEatBy ?? Infinity, container.eatBy)
          : (known?.fridgeEatBy ?? null),
        freezerEatBy: isFridge
          ? (known?.freezerEatBy ?? null)
          : Math.min(known?.freezerEatBy ?? Infinity, container.eatBy),
      });
      return maps;
    },
    {
      byRecipe: new Map<string, StockSummary>(),
      byMeal: new Map<string, StockSummary>(),
    },
  );

export const hasStockIn = (
  summary: PlaceStock | undefined,
  place: ContainerPlace,
) =>
  summary !== undefined &&
  (place === 'FRIDGE' ? summary.fridge : summary.freezer) > 0;

export const getStockParts = (summary: PlaceStock, now = Date.now()) =>
  (['FRIDGE', 'FREEZER'] as const).flatMap((place) => {
    const servings = place === 'FRIDGE' ? summary.fridge : summary.freezer;
    if (servings <= 0) return [];

    const eatBy =
      place === 'FRIDGE' ? summary.fridgeEatBy : summary.freezerEatBy;
    const state = eatBy === null ? 'LATER' : getEatByState(eatBy, now);
    const due =
      eatBy === null || state === 'LATER'
        ? null
        : { state, label: getEatByLabel(eatBy, now) };
    return [{ place, servings, due }];
  });

export interface PreparedSummary {
  fridgeServings: number;
  freezerServings: number;
  containerCount: number;
  soonCount: number;
  pastCount: number;
}

export const getPreparedSummary = (
  containers: Container[],
  now = Date.now(),
): PreparedSummary =>
  containers.reduce<PreparedSummary>(
    (summary, container) => {
      if (container.status !== 'IN_STOCK') return summary;

      const state = getEatByState(container.eatBy, now);
      return {
        fridgeServings:
          summary.fridgeServings +
          (container.place === 'FRIDGE' ? container.servings : 0),
        freezerServings:
          summary.freezerServings +
          (container.place === 'FREEZER' ? container.servings : 0),
        containerCount: summary.containerCount + 1,
        soonCount: summary.soonCount + (state === 'SOON' ? 1 : 0),
        pastCount: summary.pastCount + (state === 'PAST' ? 1 : 0),
      };
    },
    {
      fridgeServings: 0,
      freezerServings: 0,
      containerCount: 0,
      soonCount: 0,
      pastCount: 0,
    },
  );

export const getPlacesText = (summary: {
  fridgeServings: number;
  freezerServings: number;
}) => {
  const parts = [
    summary.fridgeServings > 0 && {
      amount: summary.fridgeServings,
      where: 'the fridge',
    },
    summary.freezerServings > 0 && {
      amount: summary.freezerServings,
      where: 'the freezer',
    },
  ].filter((part) => part !== false);

  return parts
    .map((part, index) =>
      index === 0
        ? `${formatServings(part.amount)} in ${part.where}`
        : `${part.amount} in ${part.where}`,
    )
    .join(', ');
};

/** The count past its date leads, so a status cut to one line keeps the urgent part. */
export const getDueText = (soonCount: number, pastCount: number) =>
  [
    pastCount > 0 &&
      `${pastCount} past ${pastCount === 1 ? 'its' : 'their'} date`,
    soonCount > 0 && `${soonCount} to eat by tomorrow`,
  ]
    .filter((part) => part !== false)
    .join(', ');

export const getPutAwayText = (containers: Container[]) => {
  const total = containers.reduce(
    (sum, container) => sum + (getStartServings(container) ?? 0),
    0,
  );
  return total > 0 ? `Put away ${formatServings(total)}` : null;
};

/** What one put-away wrote and where, without its date. */
export const getSavedHeadline = (
  batch: Pick<Container, 'servings' | 'place'>[],
) => {
  const total = batch.reduce((sum, container) => sum + container.servings, 0);
  const what =
    batch.length === 1
      ? formatServings(total)
      : `${batch.length} boxes (${formatServings(total)})`;
  return `Saved ${what} in the ${CONTAINER_PLACE_LABELS[batch[0].place].toLowerCase()}`;
};

export const getSavedText = (
  batch: Pick<Container, 'servings' | 'place' | 'eatBy'>[],
  now = Date.now(),
) =>
  `${getSavedHeadline(batch)}, eat by ${getEatByPhrase(batch[0].eatBy, now)}`;

/** The containers one put-away wrote, which share a moment, a place and a date. */
export const groupSavedBatches = (containers: Container[]) =>
  Array.from(
    containers
      .reduce((groups, container) => {
        const key = `${container.createdAt}|${container.place}|${container.eatBy}`;
        return groups.set(key, [...(groups.get(key) ?? []), container]);
      }, new Map<string, Container[]>())
      .values(),
  );

export const getContainerTitle = (
  container: Container,
  recipesById: Map<string, Recipe>,
  mealsById: Map<string, Meal>,
) =>
  (container.recipeId === null
    ? undefined
    : recipesById.get(container.recipeId)?.title) ??
  (container.mealId === null
    ? undefined
    : mealsById.get(container.mealId)?.name) ??
  container.title;

const minOf = (a: number | null, b: number | null) =>
  a === null ? b : b === null ? a : Math.min(a, b);

const servingsIn = (
  summary: StockSummary | undefined,
  place: ContainerPlace,
) =>
  summary === undefined
    ? 0
    : place === 'FRIDGE'
      ? summary.fridge
      : summary.freezer;

const eatByIn = (summary: StockSummary | undefined, place: ContainerPlace) =>
  summary === undefined
    ? null
    : place === 'FRIDGE'
      ? summary.fridgeEatBy
      : summary.freezerEatBy;

/** A saved meal's stock in whole plates, per place: the boxes put away as that meal, plus as many more as its dishes make together, which is the dish with the least in that place. */
export const getMealStockMap = (
  meals: Pick<Meal, 'id' | 'items'>[],
  byRecipe: Map<string, StockSummary>,
  byMeal: Map<string, StockSummary>,
) =>
  meals.reduce((map, meal) => {
    const own = byMeal.get(meal.id);
    const dishes = Array.from(
      new Set(
        meal.items
          .filter((item) => item.kind === 'RECIPE')
          .map((item) => item.refId),
      ),
    ).map((id) => byRecipe.get(id));
    const getPlace = (place: ContainerPlace) => {
      const fromDishes =
        dishes.length === 0
          ? 0
          : Math.min(...dishes.map((dish) => servingsIn(dish, place)));
      const plates = servingsIn(own, place) + fromDishes;
      const counted = fromDishes > 0 ? [own, ...dishes] : [own];
      return {
        plates,
        eatBy: counted.reduce<number | null>(
          (nearest, summary) => minOf(nearest, eatByIn(summary, place)),
          null,
        ),
      };
    };
    const fridge = getPlace('FRIDGE');
    const freezer = getPlace('FREEZER');
    if (fridge.plates + freezer.plates === 0) return map;

    return map.set(meal.id, {
      fridge: fridge.plates,
      freezer: freezer.plates,
      fridgeEatBy: fridge.eatBy,
      freezerEatBy: freezer.eatBy,
    });
  }, new Map<string, PlaceStock>());

/** What a stock count counts: a recipe's servings, a saved meal's plates. */
export const getStockUnit = (count: number, kind: 'recipe' | 'meal') => {
  const unit = kind === 'meal' ? 'plate' : 'serving';
  return count === 1 ? unit : `${unit}s`;
};

export const formatStockAmount = (count: number, kind: 'recipe' | 'meal') =>
  `${count} ${getStockUnit(count, kind)}`;

export const getStockPlaceCounts = (
  ids: string[],
  stock: Map<string, PlaceStock>,
): Record<ContainerPlace, number> =>
  ids.reduce(
    (counts, id) => {
      const summary = stock.get(id);
      return {
        FRIDGE: counts.FRIDGE + (hasStockIn(summary, 'FRIDGE') ? 1 : 0),
        FREEZER: counts.FREEZER + (hasStockIn(summary, 'FREEZER') ? 1 : 0),
      };
    },
    { FRIDGE: 0, FREEZER: 0 },
  );

export const getStockTitle = (summary: StockSummary) =>
  summary.fridge > 0 && summary.freezer > 0
    ? 'In your fridge and freezer'
    : `In your ${summary.fridge > 0 ? 'fridge' : 'freezer'}`;

export const getStockDetail = (summary: StockSummary, now = Date.now()) => {
  const places =
    summary.fridge > 0 && summary.freezer > 0
      ? getPlacesText({
          fridgeServings: summary.fridge,
          freezerServings: summary.freezer,
        })
      : formatServings(summary.fridge + summary.freezer);
  const nearest =
    summary.nearestEatBy === null
      ? null
      : `eat by ${getEatByPhrase(summary.nearestEatBy, now)}`;

  return [places, nearest].filter((part) => part !== null).join(', ');
};

export const getServingsToEat = (
  container: Container,
  meal: { items: MealItem[] },
) => {
  const planned =
    container.recipeId === null
      ? 1
      : meal.items
          .filter(
            (item) =>
              item.kind === 'RECIPE' && item.refId === container.recipeId,
          )
          .reduce((sum, item) => sum + item.servings, 0);

  return Math.min(container.servings, Math.max(1, Math.round(planned)));
};

export interface StockedItem {
  name: string;
  summary: StockSummary;
}

const MAX_STOCK_NAMES = 3;

/** Informational only: the app never subtracts stock from the list. */
export const getShoppingStockLine = (
  stocked: StockedItem[],
  isNamed: boolean,
) => {
  if (stocked.length === 0) return null;
  if (stocked.length > 1) {
    const names = stocked.map((entry) => entry.name);
    const shown =
      names.length > MAX_STOCK_NAMES
        ? `${names.slice(0, MAX_STOCK_NAMES).join(', ')} and ${names.length - MAX_STOCK_NAMES} more`
        : formatList(names);
    return `You already have servings of ${shown} in your fridge or freezer.`;
  }

  const [{ name, summary }] = stocked;
  const places = getPlacesText({
    fridgeServings: summary.fridge,
    freezerServings: summary.freezer,
  });

  return isNamed
    ? `You already have ${name}: ${places}.`
    : `You already have ${places}.`;
};

export const groupContainersByCook = (containers: Container[]) =>
  containers.reduce((byCook, container) => {
    if (container.cookId !== null) {
      byCook.set(container.cookId, [
        ...(byCook.get(container.cookId) ?? []),
        container,
      ]);
    }
    return byCook;
  }, new Map<string, Container[]>());
