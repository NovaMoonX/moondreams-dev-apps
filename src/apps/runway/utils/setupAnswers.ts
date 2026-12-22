import { generateUuid } from '@/utils/idUtils';
import { SCHEDULE_KINDS } from '@apps/runway/engine/engineConstants';
import {
  START_DRAFT_DAYS,
  countDraft,
  parseStartDraft,
  type StartDraft,
  type DraftKind,
} from '@apps/runway/utils/startDraft';
import type {
  Cents,
  DateOnly,
  Level,
  MoneyRange,
  Priority,
  Schedule,
} from '@apps/runway/types';

/** Bumped when the stored shape changes; answers of a version this build can't read are dropped. */
export const SETUP_ANSWERS_VERSION = 2;

/** Every page of the setup, in order; which ones a person sees depends on their answers. */
export const SETUP_STEPS = [
  'welcome',
  'budget',
  'use',
  'bank',
  'payKind',
  'pay',
  'payday',
  'first',
  'amounts',
  'have',
  'paycheck',
  'track',
] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export type SetupWay = 'questions' | 'budget';
export type PayKind = 'steady' | 'varies' | 'monthly';

/** What the hours calculator was given, kept so it reopens as it was left. */
export interface SetupHours {
  rateCents: Cents;
  lowHours: number;
  highHours: number;
  /** The share of gross pay that reaches the bank, in whole percent. */
  keepPercent: number;
}

/** One thing the person put in a priority lane, before and after its amount is known. */
export interface SetupPick {
  id: string;
  name: string;
  emoji: string | null;
  kind: 'bill' | 'envelope' | 'goal';
  priority: Priority;
  /** Null until it is answered. */
  cents: Cents | null;
  /** A bill repeats monthly from its due day; an envelope or goal takes its amount each pay or each month. */
  per: 'pay' | 'month';
  /** A bill's next due day; null when not answered. */
  dueOn: DateOnly | null;
  /** Left for later: it is not added to the plan. */
  isSkipped: boolean;
  /** The entry of `carried` this pick stands for, when a budget or bank already gave its details. */
  carriedId: string | null;
}

/** Everything a person has answered in the setup. Sealed on the plan when signed in, in this browser only before that. */
export interface SetupAnswers {
  version: number;
  savedAt: number;
  step: SetupStep;
  way: SetupWay | null;
  level: Level | null;
  payKind: PayKind | null;
  /** Who pays them; empty until said. */
  payName: string;
  pay: MoneyRange | null;
  hours: SetupHours | null;
  schedule: Schedule | null;
  /** The account the pay lands in, known at Link only. */
  payAccountId: string | null;
  picks: SetupPick[];
  /** The money in their account today; null when not answered. */
  heldCents: Cents | null;
  /** Items read from a budget, found at the bank, or kept from an older draft. */
  carried: Pick<StartDraft, DraftKind>;
  /** Set once the answers became a plan, so a second save adds nothing twice. */
  committedAt: number | null;
}

export const SETUP_STORAGE_KEY = 'runway:signed-out-setup';
const DAY_MS = 86_400_000;

export const EMPTY_SETUP_ANSWERS: SetupAnswers = {
  version: SETUP_ANSWERS_VERSION,
  savedAt: 0,
  step: 'welcome',
  way: null,
  level: null,
  payKind: null,
  payName: '',
  pay: null,
  hours: null,
  schedule: null,
  payAccountId: null,
  picks: [],
  heldCents: null,
  carried: { incomes: [], bills: [], envelopes: [], goals: [] },
  committedAt: null,
};

export interface SetupSuggestion {
  name: string;
  emoji: string;
  kind: SetupPick['kind'];
}

export const SETUP_SUGGESTIONS: Record<Priority, readonly SetupSuggestion[]> = {
  must: [
    { name: 'Rent', emoji: '🏠', kind: 'bill' },
    { name: 'Phone', emoji: '📱', kind: 'bill' },
    { name: 'Groceries', emoji: '🛒', kind: 'envelope' },
    { name: 'Electricity', emoji: '💡', kind: 'bill' },
    { name: 'Internet', emoji: '🌐', kind: 'bill' },
    { name: 'Car insurance', emoji: '🚗', kind: 'bill' },
  ],
  should: [
    { name: 'Savings', emoji: '🐷', kind: 'goal' },
    { name: 'Emergency fund', emoji: '🛟', kind: 'goal' },
    { name: 'Debt', emoji: '💳', kind: 'bill' },
  ],
  want: [
    { name: 'Eating out', emoji: '🍔', kind: 'envelope' },
    { name: 'Gym', emoji: '🏋️', kind: 'bill' },
    { name: 'Streaming', emoji: '📺', kind: 'bill' },
    { name: 'Fun', emoji: '🎉', kind: 'envelope' },
  ],
};

const KNOWN_KINDS: [SetupPick['kind'], readonly string[]][] = [
  [
    'bill',
    [
      'rent',
      'mortgage',
      'phone',
      'internet',
      'wifi',
      'electricity',
      'power',
      'water',
      'car payment',
      'insurance',
      'gym',
      'streaming',
      'netflix',
      'spotify',
      'loan',
      'debt',
      'subscription',
      'daycare',
      'tuition',
    ],
  ],
  ['goal', ['savings', 'emergency', 'vacation', 'trip', 'down payment']],
  [
    'envelope',
    ['groceries', 'eating out', 'gas', 'fun', 'coffee', 'clothes', 'pet'],
  ],
];

const LANE_KINDS: Record<Priority, SetupPick['kind']> = {
  must: 'bill',
  should: 'goal',
  want: 'envelope',
};

/** What a typed name most likely is, from a short list of known words, else from the lane it was added to. */
export const inferPickKind = (
  name: string,
  priority: Priority,
): SetupPick['kind'] => {
  const text = ` ${name.trim().toLowerCase()} `;
  const found = KNOWN_KINDS.find(([, words]) =>
    words.some(
      (word) => text.includes(` ${word} `) || text.includes(` ${word}s `),
    ),
  );
  return found?.[0] ?? LANE_KINDS[priority];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isNullable = (value: unknown, test: (value: unknown) => boolean) =>
  value === null || test(value);

const isString = (value: unknown): value is string => typeof value === 'string';

const isOneOf = (value: unknown, list: readonly string[]) =>
  isString(value) && list.includes(value);

const isRange = (value: unknown) =>
  isRecord(value) && isNumber(value.lowCents) && isNumber(value.highCents);

const isHours = (value: unknown) =>
  isRecord(value) &&
  ['rateCents', 'lowHours', 'highHours', 'keepPercent'].every((key) =>
    isNumber(value[key]),
  );

const isSchedule = (value: unknown) =>
  isRecord(value) &&
  isOneOf(value.kind, SCHEDULE_KINDS) &&
  isNullable(value.anchor, isNumber) &&
  Array.isArray(value.monthDays) &&
  value.monthDays.every(isNumber);

const isPick = (value: unknown) =>
  isRecord(value) &&
  isString(value.id) &&
  isString(value.name) &&
  isNullable(value.emoji, isString) &&
  isOneOf(value.kind, ['bill', 'envelope', 'goal']) &&
  isOneOf(value.priority, ['must', 'should', 'want']) &&
  isNullable(value.cents, isNumber) &&
  isOneOf(value.per, ['pay', 'month']) &&
  isNullable(value.dueOn, isNumber) &&
  typeof value.isSkipped === 'boolean' &&
  isNullable(value.carriedId, isString);

const isEntryList = (value: unknown) =>
  Array.isArray(value) &&
  value.every(
    (entry) => isRecord(entry) && isString(entry.id) && isRecord(entry.value),
  );

const isCarried = (value: unknown) =>
  isRecord(value) &&
  ['incomes', 'bills', 'envelopes', 'goals'].every((key) =>
    isEntryList(value[key]),
  );

const isAnswers = (data: Record<string, unknown>) =>
  data.version === SETUP_ANSWERS_VERSION &&
  isNumber(data.savedAt) &&
  isString(data.step) &&
  isNullable(data.way, (way) => isOneOf(way, ['questions', 'budget'])) &&
  isNullable(data.level, (level) =>
    isOneOf(level, ['plan', 'track', 'link']),
  ) &&
  isNullable(data.payKind, (kind) =>
    isOneOf(kind, ['steady', 'varies', 'monthly']),
  ) &&
  isString(data.payName) &&
  isNullable(data.pay, isRange) &&
  isNullable(data.hours, isHours) &&
  isNullable(data.schedule, isSchedule) &&
  isNullable(data.payAccountId, isString) &&
  Array.isArray(data.picks) &&
  data.picks.every(isPick) &&
  isNullable(data.heldCents, isNumber) &&
  isCarried(data.carried) &&
  isNullable(data.committedAt, isNumber);

const parseJson = (raw: unknown): unknown => {
  if (!isString(raw)) return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

/** The answers a stored value holds, or null when missing or unreadable; with `now`, also when older than a week. */
export const parseSetupAnswers = (
  raw: unknown,
  now: number | null,
): SetupAnswers | null => {
  const data = parseJson(raw);
  if (!isRecord(data) || !isAnswers(data)) return null;
  const answers = data as unknown as SetupAnswers;
  if (now !== null && now - answers.savedAt > START_DRAFT_DAYS * DAY_MS)
    return null;
  const step = SETUP_STEPS.includes(answers.step) ? answers.step : 'welcome';
  return { ...answers, step };
};

export interface SetupContext {
  /** Linking a bank is open to this person. */
  canLink: boolean;
  isSignedIn: boolean;
}

/** A budget or an older draft gave a pay complete enough that the pay pages have nothing to ask. */
const hasCarriedPay = (answers: SetupAnswers) => {
  const first = answers.carried.incomes[0]?.value;
  return (
    first !== undefined &&
    first.amount.lowCents > 0 &&
    first.schedule.anchor !== null
  );
};

/** At Link with a bank linked, the money in the account comes from the bank. */
export const hasBankMoney = (answers: SetupAnswers) =>
  answers.level === 'link' && answers.payAccountId !== null;

export const getSetupSteps = (
  answers: SetupAnswers,
  { canLink, isSignedIn }: SetupContext,
): SetupStep[] => {
  const isPayKnown = hasCarriedPay(answers);
  const needsAmounts =
    answers.picks.length === 0 ||
    answers.picks.some(
      (pick) => pick.carriedId === null || pick.cents === null,
    );
  const isShown: Record<SetupStep, boolean> = {
    welcome: true,
    budget: answers.way === 'budget',
    use: true,
    bank: answers.level === 'link' && (canLink || !isSignedIn),
    payKind: !isPayKnown,
    pay: !isPayKnown,
    payday: !isPayKnown && answers.payKind !== 'monthly',
    first: true,
    amounts: needsAmounts,
    have: !hasBankMoney(answers),
    paycheck: true,
    track: answers.level === 'track',
  };
  return SETUP_STEPS.filter((step) => isShown[step]);
};

export const getNextStep = (
  answers: SetupAnswers,
  context: SetupContext,
  from: SetupStep = answers.step,
): SetupStep | null =>
  getSetupSteps(answers, context).find(
    (step) => SETUP_STEPS.indexOf(step) > SETUP_STEPS.indexOf(from),
  ) ?? null;

export const getPreviousStep = (
  answers: SetupAnswers,
  context: SetupContext,
  from: SetupStep = answers.step,
): SetupStep | null =>
  getSetupSteps(answers, context)
    .filter((step) => SETUP_STEPS.indexOf(step) < SETUP_STEPS.indexOf(from))
    .at(-1) ?? null;

export const isPickReady = (pick: SetupPick) =>
  pick.cents !== null &&
  (pick.kind !== 'bill' || pick.dueOn !== null || pick.carriedId !== null);

const hasSchedule = (answers: SetupAnswers) =>
  answers.schedule !== null &&
  answers.schedule.anchor !== null &&
  (answers.schedule.kind !== 'twiceMonthly' ||
    answers.schedule.monthDays.length === 2);

const hasPay = (answers: SetupAnswers) =>
  answers.pay !== null && answers.pay.lowCents > 0;

export const isStepAnswered = (
  step: SetupStep,
  answers: SetupAnswers,
): boolean => {
  const answered: Record<SetupStep, boolean> = {
    welcome: answers.way !== null,
    budget: Object.values(answers.carried).some((list) => list.length > 0),
    use: answers.level !== null,
    bank: answers.payAccountId !== null || answers.payKind !== null,
    payKind: answers.payKind !== null,
    pay:
      hasPay(answers) &&
      (answers.payKind !== 'monthly' || hasSchedule(answers)),
    payday: hasSchedule(answers),
    first: answers.picks.length > 0,
    amounts:
      answers.picks.length > 0 &&
      answers.picks.every((pick) => pick.isSkipped || isPickReady(pick)),
    have: answers.heldCents !== null,
    paycheck: answers.committedAt !== null,
    track: false,
  };
  return answered[step];
};

export const getFirstOpenStep = (
  answers: SetupAnswers,
  context: SetupContext,
): SetupStep =>
  getSetupSteps(answers, context).find(
    (step) => !isStepAnswered(step, answers),
  ) ?? 'paycheck';

/** Where to reopen: the page they left, else (a seeded or migrated set) the first one still open. */
export const getResumeStep = (
  answers: SetupAnswers,
  context: SetupContext,
): SetupStep =>
  answers.step !== 'welcome' &&
  getSetupSteps(answers, context).includes(answers.step)
    ? answers.step
    : getFirstOpenStep(answers, context);

const SECTIONS: Record<SetupStep, number> = {
  welcome: 0,
  budget: 0,
  use: 1,
  bank: 2,
  payKind: 2,
  pay: 2,
  payday: 2,
  first: 3,
  amounts: 4,
  have: 4,
  paycheck: 5,
  track: 5,
};

export const SETUP_SECTION_COUNT = 6;

export const getSection = (step: SetupStep) => SECTIONS[step];

const toWholeDollars = (cents: number) => Math.round(cents / 100) * 100;

/** What the hours calculator gives, in whole dollars. */
export const toRange = ({
  rateCents,
  lowHours,
  highHours,
  keepPercent,
}: SetupHours): MoneyRange => {
  const toPay = (hours: number) =>
    toWholeDollars((rateCents * hours * keepPercent) / 100);
  return { lowCents: toPay(lowHours), highCents: toPay(highHours) };
};

const nameKey = (name: string) => name.trim().toLowerCase();

const derivePayKind = (pay: MoneyRange, schedule: Schedule): PayKind => {
  if (pay.lowCents !== pay.highCents) return 'varies';
  return schedule.kind === 'monthly' ? 'monthly' : 'steady';
};

const getExactCents = (value: {
  funding: {
    amount: { kind: string; cents?: number };
    cadence: { kind: string };
  };
}) =>
  value.funding.amount.kind === 'exact' &&
  value.funding.cadence.kind !== 'none' &&
  (value.funding.amount.cents ?? 0) > 0
    ? (value.funding.amount.cents ?? null)
    : null;

const toCarriedPicks = (carried: SetupAnswers['carried']): SetupPick[] => [
  ...carried.bills.map(({ id, value, forEmoji }) => ({
    id,
    name: value.name,
    emoji: value.emoji ?? forEmoji ?? null,
    kind: 'bill' as const,
    priority: value.priority,
    cents: value.amount.highCents > 0 ? value.amount.highCents : null,
    per: 'month' as const,
    dueOn: value.timing.schedule.anchor,
    isSkipped: false,
    carriedId: id,
  })),
  ...(['envelopes', 'goals'] as const).flatMap((list) =>
    carried[list].map(({ id, value, forEmoji }) => ({
      id,
      name: value.name,
      emoji: value.emoji ?? forEmoji ?? null,
      kind: list === 'envelopes' ? ('envelope' as const) : ('goal' as const),
      priority: value.priority,
      cents: getExactCents(value),
      per:
        value.funding.cadence.kind === 'everyIncomeDay'
          ? ('pay' as const)
          : ('month' as const),
      dueOn: null,
      isSkipped: false,
      carriedId: id,
    })),
  ),
];

/** Lays what a budget, the bank or an older draft gave over the answers: one pick per item, and the pay from the first income. */
export const withCarried = (
  answers: SetupAnswers,
  carried: SetupAnswers['carried'],
): SetupAnswers => {
  const added = toCarriedPicks(carried);
  const names = new Set(added.map((pick) => nameKey(pick.name)));
  const kept = answers.picks.filter(
    (pick) => pick.carriedId === null && !names.has(nameKey(pick.name)),
  );
  const first = carried.incomes[0]?.value;
  const pay =
    first === undefined || first.amount.lowCents <= 0
      ? {}
      : {
          pay: first.amount,
          schedule: first.schedule,
          payName: first.sourceName,
          payKind: derivePayKind(first.amount, first.schedule),
          hours: null,
        };
  return { ...answers, ...pay, carried, picks: [...kept, ...added] };
};

/** A kept draft from the old Starting out, as answers. */
export const fromStartDraft = (draft: StartDraft): SetupAnswers => ({
  ...withCarried(
    { ...EMPTY_SETUP_ANSWERS, way: 'questions', level: 'plan' },
    {
      incomes: draft.incomes,
      bills: draft.bills,
      envelopes: draft.envelopes,
      goals: draft.goals,
    },
  ),
  savedAt: draft.savedAt,
});

/** The device's signed-out answers: the kept setup, else a kept draft from the old Starting out; null when neither is readable and fresh. */
export const readDeviceSetup = (
  setupRaw: string | null,
  draftRaw: string | null,
  now: number,
): SetupAnswers | null => {
  if (setupRaw !== null) return parseSetupAnswers(setupRaw, now);
  const draft = parseStartDraft(draftRaw, now);
  return draft !== null && countDraft(draft) > 0 ? fromStartDraft(draft) : null;
};

/** A plan that has an income and nothing else yet, as answers: the income is asked about no further. */
export const fromPlanIncomes = (
  incomes: SetupAnswers['carried']['incomes'],
  level: Level,
): SetupAnswers =>
  withCarried(
    {
      ...EMPTY_SETUP_ANSWERS,
      way: 'questions',
      level: level === 'plan' ? null : level,
    },
    { ...EMPTY_SETUP_ANSWERS.carried, incomes },
  );

/** Switching away from a budget drops everything that budget gave. */
export const setWay = (answers: SetupAnswers, way: SetupWay): SetupAnswers => {
  if (answers.way !== 'budget' || way === 'budget') return { ...answers, way };
  const hadPay = answers.carried.incomes.length > 0;
  return {
    ...answers,
    way,
    ...(hadPay
      ? { pay: null, schedule: null, payKind: null, payName: '' }
      : {}),
    picks: answers.picks.filter((pick) => pick.carriedId === null),
    carried: EMPTY_SETUP_ANSWERS.carried,
  };
};

export const setLevel = (
  answers: SetupAnswers,
  level: Level,
): SetupAnswers => ({ ...answers, level });

export const setStep = (
  answers: SetupAnswers,
  step: SetupStep,
): SetupAnswers => ({ ...answers, step });

/** A different kind of pay drops the amount and schedule that no longer fit, and any carried pay. */
export const setPayKind = (
  answers: SetupAnswers,
  payKind: PayKind,
): SetupAnswers => {
  if (answers.payKind === payKind) return answers;
  const { pay, schedule } = answers;
  const isRanged = pay !== null && pay.lowCents !== pay.highCents;
  const isExact = pay !== null && !isRanged;
  const isPayKept = payKind === 'varies' ? isRanged : isExact;
  const isScheduleKept = payKind !== 'monthly' || schedule?.kind === 'monthly';
  return {
    ...answers,
    payKind,
    pay: isPayKept ? pay : null,
    schedule: isScheduleKept ? schedule : null,
    hours: payKind === 'varies' ? answers.hours : null,
    carried: { ...answers.carried, incomes: [] },
  };
};

export const setPay = (
  answers: SetupAnswers,
  pay: MoneyRange | null,
): SetupAnswers => ({ ...answers, pay });

export const setHours = (
  answers: SetupAnswers,
  hours: SetupHours,
): SetupAnswers => ({ ...answers, hours, pay: toRange(hours) });

export const setSchedule = (
  answers: SetupAnswers,
  schedule: Schedule | null,
): SetupAnswers => ({ ...answers, schedule });

export const setPayName = (
  answers: SetupAnswers,
  payName: string,
): SetupAnswers => ({ ...answers, payName });

export const setHeld = (
  answers: SetupAnswers,
  heldCents: number | null,
): SetupAnswers => ({ ...answers, heldCents });

/** Adds a person's own item to a lane; a name already chosen is left as it is. */
export const addPick = (
  answers: SetupAnswers,
  input: {
    name: string;
    priority: Priority;
    kind?: SetupPick['kind'];
    emoji?: string | null;
  },
): SetupAnswers => {
  const name = input.name.trim();
  const isTaken = answers.picks.some(
    (pick) => nameKey(pick.name) === nameKey(name),
  );
  if (name === '' || isTaken) return answers;
  const pick: SetupPick = {
    id: generateUuid(),
    name,
    emoji: input.emoji ?? null,
    kind: input.kind ?? inferPickKind(name, input.priority),
    priority: input.priority,
    cents: null,
    per: 'pay',
    dueOn: null,
    isSkipped: false,
    carriedId: null,
  };
  return { ...answers, picks: [...answers.picks, pick] };
};

export const removePick = (answers: SetupAnswers, id: string): SetupAnswers => {
  const gone = answers.picks.find((pick) => pick.id === id)?.carriedId ?? null;
  const drop = <T extends { id: string }>(list: T[]) =>
    list.filter((entry) => entry.id !== gone);
  return {
    ...answers,
    picks: answers.picks.filter((pick) => pick.id !== id),
    carried: {
      incomes: answers.carried.incomes,
      bills: drop(answers.carried.bills),
      envelopes: drop(answers.carried.envelopes),
      goals: drop(answers.carried.goals),
    },
  };
};

/** A tap on a suggested chip: chosen if it wasn't, removed if it was. */
export const togglePick = (
  answers: SetupAnswers,
  suggestion: SetupSuggestion,
  priority: Priority,
): SetupAnswers => {
  const found = answers.picks.find(
    (pick) => nameKey(pick.name) === nameKey(suggestion.name),
  );
  return found
    ? removePick(answers, found.id)
    : addPick(answers, { ...suggestion, priority });
};

/** Changes one pick; giving it an amount brings a skipped one back. */
export const updatePick = (
  answers: SetupAnswers,
  id: string,
  patch: Partial<
    Pick<
      SetupPick,
      'priority' | 'kind' | 'cents' | 'per' | 'dueOn' | 'isSkipped'
    >
  >,
): SetupAnswers => ({
  ...answers,
  picks: answers.picks.map((pick) =>
    pick.id === id
      ? {
          ...pick,
          ...(patch.cents === undefined || patch.cents === null
            ? {}
            : { isSkipped: false }),
          ...patch,
        }
      : pick,
  ),
});
