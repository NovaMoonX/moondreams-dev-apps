import { declareSealedFormDrafts } from '@lib/app/formDrafts';
import { formatList } from '@/utils/formatUtils';
import type { RunwayTab } from '@apps/runway/types';

import {
  ACCOUNT_KINDS,
  CATEGORY_LABELS,
  CATEGORY_PRIMARIES,
  DONE_FOR_YOU_ENGINE_WORDS,
  HISTORY_ENGINE_WORDS,
  CASH_OR_DEBIT_NAME,
  DEPOSIT_ENGINE_WORDS,
  PAIR_ENGINE_WORDS,
  RULE_ENGINE_WORDS,
  SPILL_ENGINE_WORDS,
  STORE_ORDER_ENGINE_WORDS,
  DEFAULT_CURRENCY_CODE,
  AUTO_PAY_DAYS,
  AUTO_PAY_ENGINE_WORDS,
  PAID_HISTORY_ENGINE_WORDS,
  BILL_DRAFT_CADENCES,
  BILL_FREQUENCIES,
  BILL_FREQUENCY_LABELS,
  BILL_REPEAT_KINDS,
  CALENDAR_PERIODS,
  CHANGE_KINDS,
  CLOSING_LAG_MONTHS,
  CLOSING_REBUILD_ATTEMPTS,
  CLOSING_SETTLE_DAYS,
  CLOSING_VERSION,
  CLOSING_WRITE_CHUNK,
  CUSHION_DAYS,
  DAY_RECORD_KINDS,
  DAY_STATUSES,
  DRAFT_REASON_CODES,
  DRAFT_TIE_KEYS,
  EMAIL_MATCH_DAYS_AFTER,
  EMAIL_MATCH_DAYS_BEFORE,
  EMAIL_KEEP_WAITING_DAYS,
  EMAIL_ORDER_MATCH_DAYS_AFTER,
  EMAIL_WAIT_DAYS,
  ENVELOPE_ORDER_STEP,
  FUNDING_CADENCES,
  getCostLineName,
  GOAL_STATES,
  HOLD_CHOICES,
  HORIZON_DRAFT_CADENCES,
  INCOME_END_GAP_DAYS,
  ITEM_KINDS,
  LEVELS,
  LINK_STATUSES,
  GOAL_DATE_LIMIT_YEARS,
  LOOKAHEAD_MONTHS,
  MAX_OCCURRENCES,
  MAX_PURCHASE_LINES,
  MORE_ENTRIES,
  MOVE_KINDS,
  PACE_STATES,
  PAIRING_DRAFT_CADENCES,
  PAIRING_STATES,
  PLAN_SECTIONS,
  PRIORITIES,
  PURCHASE_LINE_VIAS,
  PURCHASE_SOURCES,
  RECENT_DAYS_WINDOW,
  SCHEDULE_KINDS,
  SCHEDULE_LABELS,
  SEALED_SCHEMA_VERSION,
  STANCES,
  START_DAY_KEY,
  START_HOLDINGS,
} from '@apps/runway/engine/engineConstants';

export {
  ACCOUNT_KINDS,
  DEFAULT_CURRENCY_CODE,
  AUTO_PAY_DAYS,
  BILL_DRAFT_CADENCES,
  BILL_FREQUENCIES,
  BILL_FREQUENCY_LABELS,
  BILL_REPEAT_KINDS,
  CALENDAR_PERIODS,
  CHANGE_KINDS,
  CLOSING_LAG_MONTHS,
  CLOSING_REBUILD_ATTEMPTS,
  CLOSING_SETTLE_DAYS,
  CLOSING_VERSION,
  CLOSING_WRITE_CHUNK,
  CUSHION_DAYS,
  DAY_RECORD_KINDS,
  DAY_STATUSES,
  DRAFT_REASON_CODES,
  DRAFT_TIE_KEYS,
  EMAIL_MATCH_DAYS_AFTER,
  EMAIL_MATCH_DAYS_BEFORE,
  EMAIL_KEEP_WAITING_DAYS,
  EMAIL_ORDER_MATCH_DAYS_AFTER,
  EMAIL_WAIT_DAYS,
  ENVELOPE_ORDER_STEP,
  FUNDING_CADENCES,
  GOAL_STATES,
  HOLD_CHOICES,
  HORIZON_DRAFT_CADENCES,
  INCOME_END_GAP_DAYS,
  ITEM_KINDS,
  LEVELS,
  LINK_STATUSES,
  LOOKAHEAD_MONTHS,
  MAX_OCCURRENCES,
  MAX_PURCHASE_LINES,
  MORE_ENTRIES,
  MOVE_KINDS,
  PACE_STATES,
  PAIRING_DRAFT_CADENCES,
  PAIRING_STATES,
  PLAN_SECTIONS,
  PRIORITIES,
  PURCHASE_LINE_VIAS,
  PURCHASE_SOURCES,
  RECENT_DAYS_WINDOW,
  SCHEDULE_KINDS,
  SCHEDULE_LABELS,
  SEALED_SCHEMA_VERSION,
  STANCES,
  START_DAY_KEY,
  START_HOLDINGS,
};

export const DEFAULT_PLAN_SECTION = 'priority' as const;

export const PLAN_SECTION_LABELS: Record<
  (typeof PLAN_SECTIONS)[number],
  string
> = {
  priority: 'By priority',
  horizon: 'Horizon',
  income: 'Income',
  bills: 'Bills',
  envelopes: 'Envelopes',
  goals: 'Goals',
  cards: 'Cards',
  more: 'More',
};

export const RUNWAY_TABS = [
  'home',
  'days',
  'spend',
  'plan',
] as const satisfies readonly RunwayTab[];

export const DEFAULT_RUNWAY_TAB: RunwayTab = 'home';

export const RUNWAY_TAB_LABELS: Record<RunwayTab, string> = {
  home: 'Home',
  days: 'Days',
  spend: 'Spend',
  plan: 'Plan',
};

export const DEFAULT_STANCE = 'conservative' as const;

export const STANCE_LABELS: Record<(typeof STANCES)[number], string> = {
  conservative: 'Conservative',
  middle: 'Middle',
  optimistic: 'Optimistic',
};

export const STANCE_HELP: Record<(typeof STANCES)[number], string> = {
  conservative: 'Plans pay at its low end and bills at their high end.',
  middle: 'Plans pay and bills halfway between their ends.',
  optimistic: 'Plans pay at its high end and bills at their low end.',
};

/** Who a stance applies to: the whole plan, or one pay line or bill that sets its own. */
export const STANCE_FOLLOW_PLAN = 'plan' as const;

/** The full screens Home opens, kept in the URL as `view`. */
export const RUNWAY_VIEWS = [
  'freeToSpend',
  'checkAmount',
  'checkBalance',
  'cashPosition',
  'freeToSpendAlerts',
  'heldBills',
  'heldGoals',
  'heldEnvelopes',
  'heldHorizon',
  'heldCards',
  'needsHome',
  'accountMoves',
  'rules',
  'findRoom',
] as const;

/** The screens Settings opens, kept in the URL as `settingsView`. */
export const SETTINGS_VIEWS = [
  'tracking',
  'notifications',
  'wallet',
  'delete',
] as const;

/** Days one window of the change log covers, as the span pills offer them; the URL keeps the value. */
export const CHANGE_LOG_SPANS = ['30', '90', '365'] as const;
export const DEFAULT_CHANGE_LOG_SPAN = '90';
export const CHANGE_LOG_SPAN_LABELS: Record<
  (typeof CHANGE_LOG_SPANS)[number],
  string
> = { '30': '30 days', '90': '3 months', '365': 'A year' };
/** The newest entries one window reads; a busier window says so and a shorter span shows the rest. */
export const MAX_WINDOW_CHANGES = 500;

/** How long Done for you keeps an item, and the most the listener reads or one tidy-up removes. */
export const DONE_FOR_YOU_DAYS = 30;
export const MAX_DONE_FOR_YOU = 200;
export const MAX_DONE_FOR_YOU_PRUNE = 100;
/** Entries drawn before "Show more". */
export const CHANGE_LOG_PAGE_SIZE = 30;
/** How many windows back the log goes. */
export const MAX_CHANGE_LOG_PAGE = 40;
export const CHANGE_KIND_LABELS: Record<(typeof CHANGE_KINDS)[number], string> =
  {
    planChange: 'Change',
    start: 'Starting point',
    levelMove: 'Level',
    whatIfApplied: 'What-if',
    ended: 'Ended',
    correction: 'Correction',
    purchaseChange: 'Purchase',
    cardChange: 'Card',
    moveChange: 'Move',
    paymentChange: 'Payment',
    accountChange: 'Account',
  };

export const RANGE_END_WORDS = {
  low: 'the low end',
  middle: 'the middle',
  high: 'the high end',
} as const;
/** Every Runway form draft's key starts with it; declared sealed here, where every form gets it from, so no draft is ever kept readable. */
export const FORM_DRAFT_PREFIX = 'runway:';
declareSealedFormDrafts(FORM_DRAFT_PREFIX);

/** The forms a kept draft can reopen from Home, keyed by the draft's full key; edit, pay-card and starting-amounts drafts are not offered. */
export const DRAFT_PICK_UP_KINDS = [
  'bill',
  'expense',
  'envelope',
  'goal',
  'income',
  'expectedIncome',
  'card',
  'purchase',
] as const;

/** The pick-up kinds whose form opens on another tab, carried there in the address; a purchase opens on Home itself. */
export const ADD_REQUEST_KINDS = DRAFT_PICK_UP_KINDS.filter(
  (kind): kind is Exclude<(typeof DRAFT_PICK_UP_KINDS)[number], 'purchase'> =>
    kind !== 'purchase',
);

export const DRAFT_PICK_UP_KEYS: Record<
  string,
  (typeof DRAFT_PICK_UP_KINDS)[number]
> = {
  [`${FORM_DRAFT_PREFIX}bill:new`]: 'bill',
  [`${FORM_DRAFT_PREFIX}expense:new`]: 'expense',
  [`${FORM_DRAFT_PREFIX}envelope:new`]: 'envelope',
  [`${FORM_DRAFT_PREFIX}goal:new`]: 'goal',
  [`${FORM_DRAFT_PREFIX}income:new:any`]: 'income',
  [`${FORM_DRAFT_PREFIX}income:new:once`]: 'expectedIncome',
  [`${FORM_DRAFT_PREFIX}card:new`]: 'card',
  [`${FORM_DRAFT_PREFIX}purchase:new`]: 'purchase',
};

export const DRAFT_PICK_UP_WORDS = {
  title: (noun: string) => `Continue your ${noun}`,
  nouns: {
    bill: 'bill',
    expense: 'expense',
    envelope: 'envelope',
    goal: 'goal',
    income: 'income',
    expectedIncome: 'income',
    card: 'card',
    purchase: 'purchase',
  },
} as const;

/** The ways a pay line can repeat that the income form offers. */
export const INCOME_FREQUENCIES = [
  'weekly',
  'everyOtherWeek',
  'twiceMonthly',
  'monthly',
  'once',
] as const satisfies readonly (typeof SCHEDULE_KINDS)[number][];

export const INCOME_ENDINGS = ['never', 'date', 'count'] as const;

export const INCOME_ENDING_LABELS: Record<
  (typeof INCOME_ENDINGS)[number],
  string
> = {
  never: 'Never',
  date: 'On a date',
  count: 'After some payments',
};

export const DEFAULT_PAY_LINE_NAME = 'Paycheck';
export const MAX_HORIZON_COSTS = 20;

/** What a Horizon item's costs fall back on once the money put toward it runs out. */
export const HORIZON_REST = ['pays', 'onePay', 'outside', 'later'] as const;

export const HORIZON_REST_OPTIONS: readonly {
  value: (typeof HORIZON_REST)[number];
  label: string;
  meaning: string;
}[] = [
  {
    value: 'pays',
    label: 'My pays before each cost is due',
    meaning: "Each pay before a cost sets aside a share of what's left.",
  },
  {
    value: 'onePay',
    label: 'One pay I pick',
    meaning: "One pay you pick sets aside all that's left.",
  },
  {
    value: 'outside',
    label: 'I pay it myself',
    meaning: "You'll cover the rest yourself. Runway won't ask for it.",
  },
  {
    value: 'later',
    label: "I'll decide later",
    meaning: 'Runway asks for nothing yet, and warns you if it runs short.',
  },
];

/** Cost names offered under "What is it?", keyed on simple words in the item's name. */
export const HORIZON_COST_SUGGESTIONS: readonly {
  words: readonly string[];
  suggestions: readonly string[];
}[] = [
  {
    words: ['moving', 'move'],
    suggestions: [
      'Movers',
      'Truck rental',
      'Storage unit',
      'Deposit',
      'Cleaning',
    ],
  },
  {
    words: ['surgery', 'vet'],
    suggestions: ['Surgery', 'Follow-up visit', 'Medication', 'Boarding'],
  },
  {
    words: ['wedding'],
    suggestions: ['Venue', 'Catering', 'Flowers', 'Attire', 'Photographer'],
  },
];

/** How many of the coming pays have room: "Only 2 of your 8 pays have room", "None of your 8 pays have room". */
const getPaysRoom = (roomCount: number, payCount: number) =>
  payCount === 1
    ? 'Your pay has no room'
    : roomCount === 0
      ? `None of your ${payCount} pays have room`
      : `Only ${roomCount} of your ${payCount} pays ${roomCount === 1 ? 'has' : 'have'} room`;

/** Headings that section a pick or search list by the kind of thing, in the order the kinds are shown. */
export const PICK_KIND_HEADINGS = {
  income: 'Income',
  bill: 'Bills',
  envelope: 'Envelopes',
  goal: 'Goals',
} as const;

export const HORIZON_WORDS = {
  setAsideWord: 'set aside',
  title: 'Horizon',
  addLabel: 'Add to your horizon',
  formTitle: 'Add to your horizon',
  discardNoun: 'item',
  discardCostNoun: 'cost',
  emptyTitle: "Plan what's coming",
  emptyBody:
    "A move, a wedding, a surgery: list what it will cost and how you'll pay for it.",
  loading: 'Getting your horizon.',
  searchPlaceholder: 'Search your horizon',
  noMatch: 'Nothing on your horizon matches that.',
  nothingDue: 'Nothing due yet',
  costLineName: getCostLineName,
  costLineDetail: (item: string, tail: string) => `${item}\u00A0· ${tail}`,
  costFallback: 'Cost',
  due: (name: string, date: string) => `${name}\u00A0·\u00A0due\u00A0${date}`,
  dueOnly: (date: string) => `Due ${date}`,
  totalCost: 'Total cost',
  costCount: (count: number) => `${count} costs`,
  costsCaption: 'Costs',
  nameTitle: "What's on your horizon?",
  name: 'Name',
  namePlaceholder: 'Moving',
  addEmoji: 'Add an emoji',
  whenTitle: 'When is it?',
  when: 'When',
  around: (date: string) => `Around\u00A0${date}`,
  aroundRange: (range: string) => `Around\u00A0${range}`,
  fewDays: "It's a few days",
  oneDay: 'Just one day',
  startLabel: 'From',
  endLabel: 'To',
  endBeforeStart: 'The end comes before the start.',
  costsTitle: 'What will it cost?',
  costs: 'Costs',
  noCosts: 'Nothing listed yet.',
  noCostsSummary: 'No costs, only changes',
  changesCaption: 'What changes',
  planChange: 'Plan a change',
  planChangeTitle: 'Which one changes?',
  planChangeSearch: 'Search your plan',
  planChangeNone: 'Nothing in your plan to change yet.',
  happened: 'Happened',
  pickPay: 'Pay',
  pickBill: 'Bill',
  pickEnvelope: 'Envelope',
  pickGoal: 'Goal',
  planChangeNoMatch: 'Nothing in your plan matches that.',
  changeFrom: (from: string) => `From\u00A0${from}`,
  changeHappened: (on: string) => `Happened\u00A0${on}`,
  changeNoLonger: 'No longer planned',
  linkEnds: 'Ends',
  linkStarts: 'Starts',
  changeLine: (item: string, what: string, when: string) =>
    [item, what, when].filter(Boolean).join('\u00A0\u00b7 '),
  unlinkTitle: 'Linked change',
  unlinkRow: (event: string) => `Unlink from ${event}`,
  unlinkNote: 'It stays in your plan.',
  unlinkFailed: 'This did not unlink. Nothing was changed.',
  changesCount: (count: number) =>
    `${count} planned ${count === 1 ? 'change' : 'changes'}`,
  noChangesYet: 'No changes planned yet',
  changesHappened: 'All its changes happened',
  addCost: 'Add a cost',
  changeCost: (name: string) => `Change ${name}`,
  payMoved: 'This pay has already moved.',
  removeThisCost: 'Remove this cost',
  saveCost: 'Save cost',
  maxCosts: (count: number) => `An item holds up to ${count} costs.`,
  maxCostsTitle: 'That is the most costs',
  needsName: 'Name it.',
  priority: 'Priority',
  add: (name: string) => `Add ${name}`,
  addFailed: 'This did not save. Nothing was changed.',
  costFormTitle: 'Add a cost',
  costAmountTitle: 'How much will it cost?',
  costAmount: 'Amount',
  costNameTitle: 'What is it?',
  costName: 'Name',
  costNamePlaceholder: 'Name it',
  costSuggestions: 'Common costs',
  costWhenTitle: 'When?',
  costWhen: 'When',
  costOnceSummary: (date: string) => `Once, ${date}`,
  costNoDate: 'No set date',
  costNoDateLower: 'no set date',
  costNoDateSub: 'For a cost paid bit by bit.',
  costRepeatSummary: (repeat: string, from: string) => `${repeat} from ${from}`,
  costFrom: (from: string) => `From ${from}`,
  costEndsOn: (date: string) => ` to ${date}`,
  costEndsAfter: (count: number) =>
    count === 1 ? ', once' : `, ${count}\u00A0times`,
  costLastPayment: 'Last payment on',
  costPaymentCount: 'How many payments?',
  costPaymentCountHint: 'How many payments, like 6',
  costPerWeek: 'a week',
  costPerOtherWeek: 'every 2 weeks',
  costPerMonth: 'a month',
  costPerYear: 'a year',
  needsCostEnding: 'Finish when it ends.',
  needsCostName: 'Name the cost.',
  needsCostDate: 'Pick a day within the next year that has not passed.',
  addCostNamed: (name: string) => `Add ${name}`,
  costOutside: 'I pay it myself',
  costPaidTitle: "How it's paid",
  costPaidLabel: "How it's paid",
  costPaidLike: (name: string) => `Like the rest of ${name}`,
  costOutsideHint:
    'Stays on your list. Nothing is set aside for it and it never warns you.',
  outsideTag: 'You pay it',
  putTitle: 'Put money toward it now?',
  putAmount: 'Amount',
  putFrom: 'Take it from',
  putFromFree: 'From Free to Spend',
  putFromPlace: 'From an envelope or goal',
  putPlaces: 'Envelopes and goals',
  putNotNow: 'Not now',
  putSummary: (amount: string, from: string) => `${amount} from ${from}`,
  putFreeName: 'Free to Spend',
  needsPutAmount: 'Enter how much to put toward it.',
  needsPutFrom: 'Pick where it comes from.',
  needsPutPlace: 'Pick the envelope or goal.',
  putTooMuch: (from: string) => `That is more than ${from} has.`,
  putAdded: (amount: string, from: string, name: string) =>
    `Put ${amount} toward ${name} from ${from}.`,
  putUndone: (amount: string, name: string, from: string) =>
    `Took ${amount} back out of ${name} to ${from}`,
  restTitle: 'Where does the rest come from?',
  rest: 'The rest',
  needsRest: 'Pick where the rest comes from.',
  onePayTitle: 'Which pay?',
  takeFromPaysShort: (
    carried: string,
    asked: string,
    left: string,
    roomCount: number,
    payCount: number,
  ) =>
    roomCount === payCount
      ? `${payCount === 1 ? 'Your pay carries' : 'These pays carry'} ${carried} of ${asked}. ${left} short.`
      : roomCount === 0
        ? `${getPaysRoom(roomCount, payCount)}. ${left} short.`
        : `${getPaysRoom(roomCount, payCount)}: ${roomCount === 1 ? 'it carries' : 'they carry'} ${carried} of ${asked}. ${left} short.`,
  onePayLabel: (date: string, name: string) => `${date} ·\u00A0${name}`,
  noPays: 'No pay is coming up to pick.',
  needsPay: 'Pick the pay that carries it.',
  restOnePaySummary: (date: string) => `The ${date} pay`,
  effectNone: 'No pay moves.',
  takeFromPaysNone: 'No pay moves: none comes before it’s due.',
  lineDue: (date: string) => `due\u00A0${date}`,
  lineBack: 'Back to Free to Spend',
  lineBackSheet: (cost: string, date: string) =>
    `${cost} came due on ${date} and was paid from Free to Spend. This pay puts it back.`,
  lineWhyPays: (cost: string, total: string, date: string, count: number) =>
    `${cost} is ${total}, due ${date}. ${count > 1 ? `Your ${count} pays before it each put in a share` : 'Your pay before it puts in its share'}; higher priorities are funded first.`,
  lineWhyOnePay: (cost: string, total: string, date: string) =>
    `${cost} is ${total}, due ${date}. You picked this pay to carry it.`,
  lineWhyLater: (cost: string, total: string, date: string) =>
    `${cost} is ${total}, due ${date}. After the pay you picked, your pays before ${date} each put in a share.`,
  openItem: (name: string) => `Open ${name}`,
  costShareTitle: (cost: string) =>
    `How much should this pay put toward ${cost}?`,
  costShareCapped: (max: string) => `The most this pay can put in is ${max}.`,
  costShareSummary: (cost: string, item: string, cents: string, date: string) =>
    `${item}, ${cost}: this pay puts in ${cents}, for ${date} only.`,
  costShareResetSummary: (cost: string, item: string, date: string) =>
    `${item}, ${cost}: this pay goes back to the plan's amount, for ${date} only.`,
  costShareToast: (cost: string) => `Changed what this pay puts toward ${cost}`,
  takeFromPays: 'Take from my pays',
  takeFromPaysTitle: 'Take the rest from your pays?',
  takeFromPaysMoved:
    'This changed while you had it open. Open it again to take it from your pays.',
  takeFromPaysUndoMoved: 'It was changed again since, so nothing was undone.',
  takeFromPaysSummary: (name: string) =>
    `${name}: the rest now comes from my pays before each cost is due.`,
  takeFromPaysBackSummary: (name: string) =>
    `${name}: the rest goes back to how it was.`,
  takeFromPaysDone: (name: string) => `${name} now comes from your pays`,
  takeFromPaysConfirm: 'Take from my pays',
  costsTotal: (amount: string, isUpTo: boolean, hasRepeats: boolean) =>
    `${isUpTo ? 'Up\u00A0to\u00A0' : ''}${amount}${hasRepeats ? ' over the next year' : ''}`,
  costSetAside: 'set\u00A0aside\u00A0in\u00A0full',
  costSetAsidePart: (amount: string) => `${amount}\u00A0set\u00A0aside`,
  costFromPays: 'from your pays',
  costFromOnePay: (date: string) => `from the ${date} pay`,
  setAside: 'Set aside',
  spent: 'Spent',
  left: 'Left',
  leftFact: (setAside: string, spent: string) =>
    `${setAside} set aside, ${spent} spent`,
  overFact: (over: string) => `${over} over\u00A0· came from Free to Spend`,
  shortTitle: (amount: string, date: string, more: string | null) =>
    `${amount} short on ${date}${more ? `, ${more} more after` : ''}`,
  shortBody: (
    cost: string,
    planned: string,
    available: string,
    isAfterEarlier: boolean,
    endWords: string | null,
  ) =>
    `${cost} is planned at ${endWords ? `${endWords}, ` : ''}${planned}, more than the ${available} ${isAfterEarlier ? 'left for it' : 'set aside'}.`,
  shortNothing: (name: string) => `Nothing is set aside for ${name} yet.`,
  shortPays: (name: string) =>
    `The pays before then don’t have enough to give ${name} all of it.`,
  shortAfter: (cost: string, earlier: string) =>
    `Nothing is left for ${cost} after ${earlier}.`,
  needsAShortLook: 'Needs a look',
  putHolds: (name: string, amount: string) => `${name} has ${amount}`,
  needsPutOrNotNow: 'Pick where it comes from, or Not now.',
  putMore: 'Put more toward it',
  putMoreTitle: 'Put more toward it',
  putMorePlaces: 'Places',
  putMoreEmpty: 'Add money',
  putShowToCheck: (from: string) => `Show amounts to check what ${from} has.`,
  putMoreAmount: 'Amount to put toward it',
  putMoreFrom: 'Where it comes from',
  putMoreOutside: 'Outside the plan',
  putOutsideName: 'outside the plan',
  putMoreAction: (amount: string) => `Put ${amount} toward it`,
  putMoreDone: (amount: string, name: string) => `Put ${amount} toward ${name}`,
  needsPutMoreFrom: 'Pick where it comes from.',
  putMoreFromPay: 'A coming pay',
  putPayTitle: (name: string) => `Put money from a pay toward ${name}`,
  putPayWhich: 'Which pay',
  putPayPicks: 'Coming pays',
  putPayChoice: (date: string, source: string | null, amount: string) =>
    [date, source, amount].filter((part) => part !== null).join(' · '),
  putPayNoRoomTag: 'No room',
  putPayShowAll: 'Show all pays',
  putPayEmpty: 'Put it in',
  putPayNone:
    'No pays are coming up yet, so there is nothing to put toward it.',
  putPayAmount: 'Amount from this pay',
  putPayNeedsDay: 'Pick which pay it comes from.',
  putPayNeedsAmount: 'Enter how much this pay puts toward it.',
  putPayUnchanged: 'This pay already puts that in.',
  putPayNoRoom: (name: string) => `That pay has no room for ${name}.`,
  putPayPartialNote: (room: string, asked: string) =>
    `That pay only has room for ${room} of the ${asked}.`,
  putPayAction: (amount: string) => `Put ${amount} in`,
  putPayRemove: 'Take it off',
  putPayTakeOff: 'Take it off this pay',
  putPayComingPart: (amount: string, date: string) =>
    `${amount} \u00B7 ${date}`,
  putPayFact: (parts: string) => `From pays: ${parts}`,
  putPaySummary: (item: string, cents: string, date: string) =>
    `${item}: the ${date} pay puts ${cents} toward it, on top of its costs.`,
  putPayRemovedSummary: (item: string, date: string) =>
    `${item}: the ${date} pay no longer puts extra toward it.`,
  putPayDone: (amount: string, item: string, date: string) =>
    `${date} pay: ${amount} toward ${item}`,
  putPayRemovedDone: (item: string, date: string) =>
    `${date} pay no longer puts extra toward ${item}`,
  changeItem: 'Change it',
  costDue: (date: string) => `Due\u00A0${date}`,
  costDueLower: (date: string) => `due\u00A0${date}`,
  costFact: (
    when: string,
    pricedOn: string | null,
    isOutside = false,
    priority: string | null = null,
    isLeftOut = false,
  ) =>
    [
      when,
      priority !== null && `counted as a ${priority}`,
      isLeftOut && PRIORITY_DIAL_WORDS.notCounted.toLowerCase(),
      isOutside &&
        HORIZON_WORDS.outsideTag.toLowerCase().replaceAll(' ', '\u00A0'),
      pricedOn !== null && `priced ${pricedOn}`,
    ]
      .filter(Boolean)
      .join('\u00A0· '),
  setPrice: 'Set the price',
  setPriceSubExact: (amount: string) => `Now ${amount}`,
  setPriceTitle: (name: string) => `What will ${name} cost?`,
  setPriceSave: 'Set the price',
  priceExactTitle: 'An exact amount',
  priceRangeTitle: 'Still a range',
  pickPriceWay: 'Pick an exact amount or still a range.',
  priceHint: (range: string) => `Planned at ${range} now`,
  pricePaidSoFar: (paid: string) => `${paid} paid so far`,
  lessThanPaidTitle: 'Less than what’s paid',
  lessThanPaidText: (paid: string, cost: string) =>
    `${paid} is already paid toward ${cost}.`,
  lessThanPaidConfirm: (paid: string) => `Mark it paid at ${paid}`,
  lessThanPaidCancel: 'Change the price',
  samePrice: "That's the price already.",
  effectBefore: 'Now',
  effectAfter: 'After this change',
  changeCostRow: 'Change',
  removeCostRow: 'Remove this cost',
  removeConfirmTitle: (name: string) => `Remove ${name}?`,
  removeConfirmText: (name: string, timing: string, item: string) =>
    `${name}, ${timing}, comes off ${item}. Its removal stays in History.`,
  removeConfirm: 'Remove cost',
  removeSummary: (item: string, cost: string, timing: string, from: string) =>
    `${item}: removed ${cost}, ${timing}, from ${from}.`,
  restoreSummary: (item: string, cost: string, timing: string, from: string) =>
    `${item}: restored ${cost}, ${timing}, from ${from}.`,
  restoreGone: "It's already back, so nothing was changed.",
  restoreFailed: 'This did not save. Nothing was changed.',
  removedToast: (name: string) => `Removed ${name}`,
  changeAdded: (name: string, amount: string, when: string) =>
    `added ${name} ${amount}, ${when}`,
  changeRemoved: (name: string) => `removed ${name}`,
  changeMoved: (name: string, from: string, to: string) =>
    `${name} from ${from} to ${to}`,
  changeFromTo: (name: string, from: string, to: string) =>
    `${name} ${from} to ${to}`,
  removeFailed: 'This did not save. Nothing was changed.',
  removeGone: 'This cost was already changed. Open it again.',
  changeItemTitle: 'Change it',
  covers: {
    allPaidOrBill: 'Everything is paid or a bill.',
    nothingSet: 'Nothing set aside yet.',
    setAsideUsed: 'What was set aside is spent.',
    none: 'Not enough set aside for a whole cost yet.',
    all: 'Covers every cost.',
    listed: (list: string) => `Covers ${list}.`,
    through: (name: string, date: string) => `${name} through ${date}`,
    on: (name: string, date: string) => `${name} on ${date}`,
    more: (count: number) => `${count} more`,
    helpTitle: 'What it covers',
    helpRange: (name: string, low: string, high: string, end: string) =>
      `${name} could be ${low} to ${high}. Runway plans it at ${end}.`,
  },
} as const;

/** Make it a bill: a repeating cost handed to a bill of its own, with the money it holds. */
export const MAKE_BILL_WORDS = {
  row: 'Make it a bill',
  rowSub: 'Funded from your pays',
  title: (cost: string) => `Make ${cost} a bill`,
  primary: 'Make it a bill',
  nowABill: 'Now a bill',
  nowABillFact: (date: string) => `Now a bill, from ${date}`,
  billArchived: (date: string) => `Bill archived ${date}`,
  billEnded: (date: string) => `Bill ended ${date}`,
  firstDueDetail: "The cost's next unpaid payment",
  lockedTitle: 'Make it a bill has to wait',
  openBill: (cost: string) => `Open ${cost} in Bills`,
  bringTitle: (item: string, money: string) =>
    `Bring ${item}'s ${money} with it?`,
  bringLabel: 'Money from the event',
  yesCovers: (dates: string) => `Yes, it covers ${dates}`,
  yesPart: (date: string) => `Yes, it goes toward ${date}`,
  madeFrom: (item: string, cost: string) => `Made from ${cost} in ${item}`,
  covers: (item: string, money: string, dates: string) =>
    `${item}'s ${money} covers ${dates}`,
  yesBody: (money: string, bill: string) => `${money} moves to ${bill}`,
  noLeave: (item: string) => `No, leave it with ${item}`,
  noLeaveBody: (item: string, money: string) => `${item} keeps ${money}`,
  noFree: 'No, make it Free to Spend',
  noFreeBody: (money: string) => `${money} goes to Free to Spend`,
  pickBring: 'Pick whether the money comes with it.',
  moreDates: (count: number) => `${count} more`,
  made: (bill: string, money: string | null) =>
    money === null
      ? `${bill} is a bill now`
      : `${bill} is a bill now, holding ${money}`,
  madeFree: (bill: string, item: string, money: string) =>
    `${bill} is a bill now, and ${item}'s ${money} is Free to Spend`,
  failed: 'This did not save. Nothing was changed.',
  alreadyDone: 'This cost is already a bill. Open it again.',
  changed: 'This cost changed. Open it again.',
  firstDue: 'First due date',
  lockedLaterPaid: (date: string) => `Take back the ${date} payment first`,
  lockedPastDue: (date: string) => `Pay or mark the ${date} payment first`,
  summary: (item: string, cost: string, amount: string, timing: string) =>
    `${item}: ${cost} became a bill, ${amount}. ${timing}.`,
  summaryBrought: (money: string, item: string) =>
    `Brought ${money} from ${item}.`,
  summaryFree: (money: string, item: string) =>
    `Gave ${item}'s ${money} to Free to Spend.`,
} as const;

const listNamesAndMore = (names: readonly string[], more: number) =>
  more > 0 ? `${names.join(', ')} and ${more} more` : names.join(' and ');

/** Planning a goal or an envelope on the Horizon: which event, linking a goal, moving an envelope in, and the nudge. */
export const HORIZON_PLAN_WORDS = {
  door: 'Plan it as an event',
  title: 'Which event?',
  newEvent: 'New event',
  newEventSubGoal: (goal: string) => `Starts with ${goal}`,
  newEventSubEnvelope: (envelope: string) =>
    `Starts with the money in ${envelope}`,
  search: 'Search',
  noMatch: 'No event matches',
  goalTaken: (goal: string, event: string) =>
    `${goal} already saves for ${event}.`,
  eventHasGoal: (event: string, goal: string) =>
    `${event} already draws from ${goal}.`,
  linkSummary: (goal: string, event: string, amount: string | null) =>
    `${goal} now saves for ${event}.${amount === null ? '' : ` Added ${goal}, ${amount}, as its first cost.`}`,
  unlinkSummary: (goal: string, event: string, isCostRemoved: boolean) =>
    `${goal} no longer saves for ${event}. ${isCostRemoved ? `The ${goal} cost is removed from the event.` : 'Its cost stays on the event.'}`,
  newFromGoalSummary: (event: string, goal: string) =>
    `Added ${event}, saving for it from ${goal}.`,
  linked: (goal: string, event: string) => `${goal} now saves for ${event}`,
  unlinked: (goal: string, event: string) =>
    `${goal} no longer saves for ${event}`,
  savingForCaption: 'Saving for it',
  savingForLine: (goal: string, saved: string, target: string) =>
    `${goal}, ${saved} of ${target}`,
  partOf: (event: string) => `Part of ${event}`,
  unlinkTitle: (goal: string, event: string) => `Unlink ${goal} from ${event}?`,
  unlinkBody:
    'The goal keeps saving at its own pace. What happens to its cost on the event?',
  unlinkBodyKept: (event: string) =>
    `${event} keeps the goal's cost and pays it from its own money.`,
  unlinkAction: 'Unlink the goal',
  unlinkRemoveRow: (goal: string) => `Remove the ${goal} cost`,
  unlinkRemoveSub: (event: string, amount: string) =>
    `${event} stops planning for its ${amount}`,
  unlinkKeepRow: (event: string) => `Keep it as a cost of ${event}`,
  envelopeConfirm: (envelope: string, amount: string, event: string) =>
    `${envelope} closes and its ${amount} moves to ${event}`,
  envelopeAction: (envelope: string) => `Close ${envelope}`,
  envelopeMoved: (envelope: string, amount: string, event: string) =>
    `${envelope} closed and its ${amount} moved to ${event}`,
  envelopeMoveUndo: (envelope: string, amount: string, event: string) =>
    `${envelope} reopened and its ${amount} came back from ${event}`,
  envelopeArchiveSummary: (amount: string, event: string) =>
    `Closed. Its ${amount} moved to ${event}.`,
  envelopeNewSummary: (event: string, envelope: string) =>
    `Added ${event}, with the money from ${envelope}.`,
  envelopeUndoShort: (event: string) =>
    `${event} has used some of it, so this can't be undone.`,
  envelopeUndoChanged: 'It was changed since, so nothing was undone.',
  envelopeAlreadyClosed: 'That envelope was already closed.',
  offline: 'You are offline, so nothing was changed.',
  failed: 'This did not save. Nothing was changed.',
  nudgeTitle: "Know what it'll cost?",
  nudgeSub: (goal: string, date: string) => `${goal} is on ${date}.`,
  nudgeDismiss: "Don't ask again",
  nudgeDismissFailed: 'That did not save. Try again.',
} as const;

/** Issue 88: finishing an event, calling it off and bringing it back. */
export const HORIZON_END_WORDS = {
  readyTitle: 'Ready to finish',
  finishLabel: (name: string) => `Finish ${name}`,
  finishLockedTitle: (name: string) => `${name} isn’t ready to finish`,
  finishTitle: (name: string) => `Finish ${name}?`,
  moneyQuestion: (amount: string) => `What happens to the ${amount} left?`,
  placeRow: 'Move it to an envelope or goal',
  placeSearch: 'Search',
  placeNoMatch: 'No envelope or goal matches',
  finishConfirm: 'Finish',
  finishWaits: (names: readonly string[], more: number) =>
    `Done once ${listNamesAndMore(names, more)} ${names.length + more === 1 ? 'is' : 'are'} paid or a bill`,
  placeCaption: 'Move it to',
  placePicked: (place: string) => `It moves to ${place}`,
  placeNone: 'There is no envelope or goal to move it to yet.',
  finished: (name: string) => `${name} is done`,
  callOffRow: 'Call it off',
  callOffRowSub: "Unpaid costs stop. What's paid stays.",
  callOffLabel: (name: string) => `Call off ${name}`,
  callOffTitle: (name: string) => `Call off ${name}?`,
  whatStops: 'What stops',
  staysBill: (cost: string) => `Stays a bill \u00b7 ${cost}`,
  stopsRow: (cost: string, when: string, figure: string | null) =>
    [cost, when, figure].filter(Boolean).join('\u00a0\u00b7 '),
  callOffConfirm: 'Call off',
  changesQuestion: (count: number) =>
    count === 1
      ? 'What happens to its planned change?'
      : 'What happens to its planned changes?',
  changesCancelTitle: (count: number) =>
    count === 1 ? 'Cancel it too' : `Cancel all ${count} too`,
  changesKeepTitle: (count: number) =>
    count === 1 ? 'Keep it on its own' : 'Keep them on their own',
  needsChangesChoice: 'Choose what happens to its planned changes.',
  billsQuestion: (count: number) =>
    count === 1
      ? 'What happens to the bill it made?'
      : 'What happens to the bills it made?',
  billsEndTitle: (count: number) =>
    count === 1
      ? 'End this bill after today'
      : `End these ${count} bills after today`,
  billsEndBody: (count: number) =>
    count === 1
      ? 'No more payments are planned. Anything already paid stays in its history.'
      : 'No more payments are planned. Anything already paid stays in their history.',
  billsKeepTitle: (count: number) =>
    count === 1 ? 'Keep it as a bill' : 'Keep them as bills',
  billsKeepBody: (count: number) =>
    count === 1
      ? 'It stays in your plan and keeps asking your pays.'
      : 'They stay in your plan and keep asking your pays.',
  billsHeldCaption: (amount: string) => `The ${amount} set aside for them`,
  needsBillsChoice: 'Choose what happens to the bills it made.',
  billsStayEnded: (count: number) =>
    count === 1 ? 'Its bill stays ended.' : 'Its bills stay ended.',
  billsRowLabel: (count: number) =>
    count === 1 ? 'The bill it made' : 'The bills it made',
  billsAnswer: (pick: 'end' | 'keep', count: number) => {
    if (pick === 'end')
      return count === 1 ? 'Ends after today' : `All ${count} end after today`;
    return count === 1 ? 'Stays a bill' : 'Stay bills';
  },
  endsBill: (cost: string) => `Bill ends after today \u00b7 ${cost}`,
  billEndSummary: (bill: string, event: string) =>
    `${bill}: ended after today, with ${event} called off.`,
  changesStayCancelled: 'Its changes stay cancelled.',
  changesRowLabel: (count: number) =>
    count === 1 ? 'Its planned change' : 'Its planned changes',
  changesAnswer: (pick: 'cancel' | 'keep', count: number) => {
    if (pick === 'cancel')
      return count === 1 ? 'Cancelled too' : `All ${count} cancelled too`;
    return count === 1
      ? 'Stays planned, on its own'
      : 'Stay planned, on their own';
  },
  moneyRowLabel: (amount: string) => `The ${amount} left`,
  moneyToFree: 'Goes to Free to Spend',
  moneyToPlace: (place: string) => `Moves to ${place}`,
  moneyStaysHeld: (event: string) => `Stays held for ${event}`,
  detailsTitle: 'What changes',
  detailsStops: (stops: number, bills: number, ended: number) =>
    [
      stops > 0 ? (stops === 1 ? '1 cost stops' : `${stops} costs stop`) : null,
      ended > 0 ? (ended === 1 ? '1 bill ends' : `${ended} bills end`) : null,
      bills > 0
        ? bills === 1
          ? '1 stays a bill'
          : `${bills} stay bills`
        : null,
    ]
      .filter(Boolean)
      .join(' \u00b7 '),
  detailsDays: 'See how your income days change',
  detailsMoves: 'What moves',
  calledOff: (name: string) => `${name} is called off`,
  undo: 'Undo',
  needsChoice: 'Choose what happens to the money it holds.',
  needsPlace: 'Pick the envelope or goal it moves to.',
  failed: 'This did not save. Nothing was changed.',
  gone: 'This event is gone. Open it again.',
  badMove: 'There is no money to move that way.',
  notEnough: 'That is more than it has left.',
  changedSince: 'It was changed since, so nothing was undone.',
  undoShort: (name: string) =>
    `${name} has used some of it, so this can't be undone.`,
  offline: 'You are offline, so nothing was changed.',
  alreadyDone: 'It was already changed on another device. Open it again.',
  endSummary: (
    name: string,
    state: 'finished' | 'calledOff',
    money: {
      kind: 'free' | 'place' | 'held';
      cents: string;
      place: string | null;
    } | null,
  ) => {
    const lead =
      state === 'finished' ? `Finished ${name}.` : `Called off ${name}.`;
    if (money === null) return lead;
    if (money.kind === 'held')
      return `${lead} ${money.cents} stays held for ${name}.`;
    return `${lead} ${money.cents} went to ${money.kind === 'free' ? 'Free to Spend' : (money.place ?? 'another place')}.`;
  },
  undoEndSummary: (name: string, state: 'finished' | 'calledOff') =>
    state === 'finished'
      ? `Took back finishing ${name}.`
      : `Took back calling off ${name}.`,
  bringBackSummary: (name: string, money: string | null) =>
    money === null
      ? `Brought ${name} back.`
      : `Brought ${name} back, with ${money}.`,
  undoBringBackSummary: (name: string, state: 'finished' | 'calledOff') =>
    state === 'finished'
      ? `Finished ${name} again.`
      : `Called ${name} off again.`,
  releaseSummary: (name: string, money: string) =>
    `${name}'s ${money} is Free to Spend.`,
  undoReleaseSummary: (name: string, money: string) =>
    `${money} is held for ${name} again.`,
  reopenSummary: (name: string, cost: string) =>
    `${name} is open again: ${cost} was taken back.`,
  doneCaption: (count: number) => `Done \u00b7 ${count}`,
  doneOn: (date: string) => `Done ${date}`,
  calledOffOn: (date: string) => `Called off ${date}`,
  spent: 'Spent',
  paid: 'Paid',
  anotherPlace: 'another place',
  freeTitle: 'Free to Spend',
  opensAgain: (name: string) => `${name} opens again.`,
  calledOffTakeBack: (name: string) =>
    `${name} is called off. Bring it back first to take a payment back.`,
  bringBackToChange: (name: string) => `Bring ${name} back to change this`,
  calledOffRemovePurchase: (name: string) =>
    `${name} is called off. Bring it back first to remove this purchase.`,
  changedJustNow: 'This changed just now. Look again, then try once more.',
  moneyChanged:
    'What it holds changed just now. Look again, then try once more.',
  endless: (cost: string) => `${cost} never ends. End it or make it a bill.`,
  freeUp: (amount: string) => `Free to Spend goes up by ${amount}.`,
  freeDown: (amount: string) => `Free to Spend goes down by ${amount}.`,
  nothingPaid: 'Nothing paid',
  nothingPaidFrom: (name: string) => `Nothing paid from ${name}`,
  paidBeforeCallOff: 'Paid before calling off',
  envelopesHeading: 'Envelopes',
  goalsHeading: 'Goals',
  andMore: (count: number) => `and ${count} more`,
  stopped: 'Stopped \u00b7 never paid',
  wentToFree: (money: string, isCalledOff: boolean) =>
    `${money} went to Free to Spend when it ${isCalledOff ? 'was called off' : 'finished'}`,
  wentToPlace: (money: string, place: string, isCalledOff: boolean) =>
    `${money} went to ${place} when it ${isCalledOff ? 'was called off' : 'finished'}`,
  stillHeld: (money: string) => `Still held \u00b7 ${money}`,
  release: (amount: string) => `Release ${amount} to Free to Spend`,
  releasedAmount: (amount: string, name: string) =>
    `${amount} from ${name} went to Free to Spend`,
  releaseUndone: (amount: string, name: string) =>
    `${amount} is back in ${name}`,
  movedFree: (amount: string) => `${amount} went to Free to Spend.`,
  movedPlace: (amount: string, place: string) => `${amount} went to ${place}.`,
  movedHeld: (amount: string) => `${amount} stays held.`,
  openAgain: (name: string) => `${name} is open again`,
  undoneBringBack: (name: string, state: 'finished' | 'calledOff') =>
    state === 'finished'
      ? `${name} is done again`
      : `${name} is called off again`,
  heldStays: (amount: string, name: string) =>
    `${amount} stays in ${name} until you release it.`,
  bringsFrom: (name: string, amount: string, place: string) =>
    `${name} gets ${amount} from ${place}.`,
  placeGets: (place: string, amount: string) => `${place} gets ${amount}.`,
  released: (name: string) => `What ${name} held is Free to Spend`,
  releaseFailed: (name: string) => `${name} was not changed`,
  bringBackRow: 'Bring it back',
  bringBackSub: 'Plans its costs again',
  bringBackTitle: (name: string) => `Bring ${name} back?`,
  whatComesBack: 'What comes back',
  dueNow: 'Due now',
  nothingToPlan: (held: string | null) =>
    held === null
      ? 'Nothing to plan again.'
      : `Nothing to plan again. The ${held} stays held.`,
  bringQuestion: (amount: string) => `What happens to the ${amount}?`,
  bringPartial: (sent: string, place: string, left: string) =>
    `${sent} went to ${place}. Only ${left} is still there.`,
  bringYes: (amount: string) => `Bring the ${amount} back`,
  bringYesFree: 'It comes back from Free to Spend.',
  bringYesPlace: (place: string) => `It comes back from ${place}.`,
  bringNo: (name: string) => `Start ${name} at $0`,
  bringNoFree: 'What went to Free to Spend stays there.',
  bringNoPlace: (place: string) => `What went to ${place} stays there.`,
  moneyGone: (amount: string, place: string, name: string) =>
    `${amount} is gone from ${place}. ${name} starts at $0.`,
  needsAnswer: 'Choose what happens to the money first.',
  effectNone: 'No pay changes.',
  backIn: (name: string) => `${name} is back`,
  backAtZero: (name: string) => `${name} is back at $0`,
  cameBackFree: (amount: string) => `${amount} came back from Free to Spend.`,
  cameBackPlace: (amount: string, place: string) =>
    `${amount} came back from ${place}.`,
  bringBackConfirm: 'Bring it back',
} as const;

export const MAX_NAME_LENGTH = 60;
export const MAX_ENDING_COUNT = 520;
export const MAX_CHANGE_ITEM_IDS = 20;
/** Coming income days shown before "Show more". */
export const COMING_DAYS_PREVIEW = 3;
/** Most coming income days the Days list can draw, however far the lookahead reaches. */
export const COMING_DAYS_CAP = 50;

export const PRIORITY_LABELS: Record<(typeof PRIORITIES)[number], string> = {
  must: 'Must',
  should: 'Should',
  want: 'Want',
};

export const PRIORITY_MEANINGS: Record<
  (typeof PRIORITIES)[number] | 'free',
  string
> = {
  must: 'The essentials',
  should: 'For future you',
  want: 'The fun stuff',
  free: 'All yours',
};

export const PRIORITY_DIAL_WORDS = {
  label: 'Which priorities the total counts',
  options: {
    must: { label: 'Must', ariaLabel: 'Musts only' },
    should: { label: 'Should', ariaLabel: 'Musts and Shoulds' },
    want: { label: 'Want', ariaLabel: 'Everything' },
  },
  monthRest: {
    must: 'a month, Musts only',
    should: 'a month without Wants',
    want: 'a month',
  },
  savedRest: {
    must: 'saved, Musts only',
    should: 'saved without Wants',
    want: 'saved',
  },
  trimmedNote: (counted: string) =>
    `Counting ${counted} only. Move the dial to Want to count everything; it goes back there the next time you open Runway.`,
  counted: { must: 'Musts', should: 'Musts and Shoulds', want: 'Everything' },
  notCounted: 'Not in this total',
  notCountedShort: 'not counted',
  sheetSuffix: { must: 'Musts only', should: 'without Wants' },
  /** After a goal's finish date counted at the dial: "reaches it May 2027 on Musts". */
  paceSuffix: { must: 'on Musts', should: 'without Wants' },
} as const;

export const PRIORITIES_NUDGE_WORDS = {
  title: 'Set your priorities',
} as const;

export const MAIN_NUDGE_WORDS = {
  title: 'Choose your main account',
  whyNone: 'So Runway knows where your pay comes in',
  whySplit: 'Your pay goes into more than one account',
} as const;

export const FUNDING_CADENCE_LABELS: Record<
  (typeof FUNDING_CADENCES)[number],
  string
> = {
  everyIncomeDay: 'Every pay',
  every2: 'Every other pay',
  every3: 'Every third pay',
  chosen: 'Pays I choose',
};

/** What "Add expected money" can add. */
export const EXPECTED_KINDS = ['income', 'expense', 'horizon'] as const;

export const BILL_EVERY_UNITS = ['months', 'years'] as const;

export const BILL_EVERY_UNIT_LABELS: Record<
  (typeof BILL_EVERY_UNITS)[number],
  string
> = {
  months: 'Months',
  years: 'Years',
};

/** The longest gap a bill's repeat can have, in months. */
export const MAX_EVERY_MONTHS = 120;

export const BILL_FUNDINGS = ['suggested', 'chosen'] as const;

export const BILL_FUNDING_LABELS: Record<
  (typeof BILL_FUNDINGS)[number],
  string
> = { suggested: 'Spread over income days', chosen: 'Days I choose' };
export const MAX_CHOSEN_DAYS = 60;
export const MAX_EMOJI_LENGTH = 8;
/** The domain a person's forwarding address lives on; the address is `${EMAIL_ADDRESS_PREFIX}-<token>@${EMAIL_DOMAIN}`. */
export const EMAIL_DOMAIN = 'moondreamsmail.com';
export const EMAIL_ADDRESS_PREFIX = 'runway';
/** How long an email's sender, subject, excerpt and (for a bank email Runway read) its text are kept. */
export const EMAIL_EVENT_KEEP_DAYS = 30;
/** The amount a purchase can be, in cents. */
export const MAX_PURCHASE_CENTS = 99_999_999;
/** Purchases the Spend tab draws before "Show more". */
export const SPEND_PAGE_SIZE = 30;
/** More envelope filters than this become a searchable list instead of pills. */
export const SPEND_PILL_LIMIT = 12;
/** Rows of goals or bills the starting amounts list shows before "Show all". */
export const START_ROWS_PREVIEW = 6;

export const MAX_NOTE_LENGTH = 300;
/** The most characters of items kept from a read receipt. */
export const MAX_RECEIPT_TEXT_LENGTH = 2000;
/** Lines of a read receipt's items a purchase's sheet shows before "Show all", which is offered only when it would hide at least `RECEIPT_TEXT_MIN_HIDDEN`. */
export const RECEIPT_TEXT_LINES_SHOWN = 6;
export const RECEIPT_TEXT_MIN_HIDDEN = 3;
export const MAX_LINK_LENGTH = 2000;
/** How long a pasted order link's page is waited for before the preview is skipped. */
export const LINK_LOOKUP_TIMEOUT_MS = 6000;
/** Confirmed and not-arrived days shown before "Show more". */
export const SETTLED_DAYS_PREVIEW = 3;

/** The tags a day wears on the Days list; a day that is coming wears none. */
export const DAY_STATUS_LABELS = {
  confirmed: 'Confirmed',
  notArrived: 'Did not arrive',
  overdue: 'Waiting to be confirmed',
} as const;

/** A confirmed day is a record of what happened, so a line that got less than planned reads as a past fact. */
export const RECORD_WORDS = {
  short: (amount: string) => `Was ${amount} short`,
  less: (amount: string) => `Got ${amount} less`,
  shortHidden: 'Got less than planned',
  shortHeading: 'Got less than planned',
  planNeededMore: 'Full pay, plan needed more',
} as const;

export const SET_AMOUNTS_WORDS = {
  lowerFirst: 'Lower another first to give this more.',
  title: (need: string, name: string | undefined) =>
    `Cover ${need}${name === undefined ? '' : ` for ${name}`}`,
  fromEachPay: 'Taken from each pay.',
  eachPayTakes: (amount: string) => `Takes ${amount} from each pay.`,
  aPay: (amount: string) => `${amount} a pay`,
  has: (amount: string) => amount,
  hasPerPay: (amount: string) => `${amount} each pay`,
  amountFor: (name: string) => `Amount from ${name}`,
  typeFor: (name: string) => `Type the amount from ${name}`,
  wasNow: (was: string, now: string) => `${was} → ${now}`,
  wasNowPerPay: (was: string, now: string) => `${was} → ${now} each pay`,
  covered: (found: string, need: string) => `Covered: ${found} of ${need}`,
  partly: (found: string, need: string, left: string) =>
    `${found} of ${need} found · ${left} stays short`,
  found: (found: string, need: string, toGo: string) =>
    `${found} of ${need} found · ${toGo} to go`,
  toGo: (toGo: string) => `${toGo} still to find.`,
  short: (found: string, left: string) =>
    `You can cover ${found} of it this way, so ${left} stays short.`,
  nothingToUse: 'Nothing here has money to give yet.',
  reset: 'Back to the suggested amounts',
  use: 'Use these amounts',
  coverShort: (found: string, left: string) =>
    `Cover ${found}, ${left} stays short`,
  essentials: (count: number) => `Musts and bills (${count})`,
  door: 'Set the amounts yourself',
  fromNow: 'Cover it from money you have now',
  change: 'Change the amounts',
  yours: 'Your amounts',
  hidden: 'Amounts are hidden. Show them to set how much each gives.',
  show: 'Show amounts',
  freeName: 'Free to Spend',
} as const;

export const LIGHT_PAY_WORDS = {
  sheetTitle: 'Came in light',
  heading: (short: string | null, isOneTime: boolean) =>
    [isOneTime ? 'This money' : 'This pay', 'came in', short, 'light']
      .filter(Boolean)
      .join(' '),
  placed: (amount: string | null) => `${amount ?? 'All of it'} has a place.`,
  spareCovers: (amount: string) =>
    `${amount} of it is money this pay would have left free.`,
  freeNeeds: (names: readonly string[], amount: string | null) =>
    `${nameList(names)} ${
      names.length === 1 ? 'is late and needs' : 'are late and need'
    } ${amount ?? 'money'} from Free to Spend.`,
  essentialsWhole: 'Your essentials stay whole.',
  takesEssential: 'It has to take from something essential.',
  usesEssential: 'This takes from your essentials.',
  freeAlso: (names: readonly string[], amount: string | null) =>
    `Free to Spend also puts ${amount ?? 'money'} into ${
      names.length === 1
        ? `${names[0]}, which is due soon.`
        : `${names.length} bills due soon.`
    }`,
  freeGives: (names: readonly string[], amount: string | null) =>
    `${
      names.length === 1
        ? `${names[0]} is due soon`
        : `${names.length} bills are due soon`
    }, so Free to Spend gives ${amount ?? 'some'} of ${
      names.length === 1 ? 'its' : 'their'
    } share.`,
  spare: 'What it had spare takes care of it. Nothing else changes.',
  suggested: 'We’d take it from',
  picked: 'Taking it from',
  others: 'Or pick others',
  pickFrom: 'Pick what covers it',
  musts: 'Musts',
  dueNow: 'Due now, so taking from it leaves it short',
  wasNow: (was: string, now: string) => `${was} → ${now}`,
  then: 'Then',
  has: (amount: string) => `Has ${amount}`,
  hasThisPay: (amount: string) => `Has ${amount} this pay`,
  showAll: (count: number) => `Show all ${count}`,
  use: 'Use this',
  failed: 'This did not confirm. Nothing was changed.',
  already: 'This pay is already confirmed.',
  gone: 'This pay is no longer on your plan.',
} as const;

export const COVER_FROM_WORDS = {
  pick: 'Cover it from · you pick',
  other: 'I’ll handle it another way',
  otherDetail: 'Nothing moves.',
  has: (amount: string) => `You have ${amount}`,
  holds: (amount: string) => `Holds ${amount}`,
  nothing: (kind: 'bill' | 'bills' | 'other') =>
    `Nothing is set aside to move. ${
      {
        bill: 'Pay it when money comes in, or move its due date.',
        bills: 'Pay them when money comes in, or move a due date.',
        other: 'Add money when it comes in.',
      }[kind]
    }`,
  drawn: (amount: string, names: readonly string[]) =>
    `${amount} of Free to Spend already goes to ${
      names.length > 3
        ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`
        : names.length > 1
          ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
          : names[0]
    }`,
  openBill: (name: string) => `Open ${name}`,
  openBillSub: 'Change its due date',
  set: 'Your amounts are set',
  toGo: (amount: string) => `${amount} still to find.`,
  cover: 'Cover it',
  leave: 'Done',
  title: (name: string) => `Cover ${name}`,
  heading: (need: string) => `${need} short`,
  asked: (need: string) => `${need} to cover`,
  undo: 'Undo',
  undone: 'Put back',
  failed: 'This did not save. Nothing was moved.',
  gone: 'What you have changed. Pick again.',
} as const;

export const MISSED_PAY_WORDS = {
  title: (day: string, isOneTime: boolean) =>
    `Without the ${day} ${isOneTime ? 'money' : 'pay'}`,
  skippedTitle: (day: string, isOneTime: boolean) =>
    `${day} ${isOneTime ? 'money' : 'pay'} skipped`,
  movedStays: 'Any money you moved to cover it stays where it is.',
  off: (day: string, isOneTime: boolean) =>
    `The ${day} ${isOneTime ? 'money' : 'pay'} is off your plan.`,
  lead: (until: string | null, isSkipped: boolean) => {
    const when = until === null ? '' : ` until your next pay on ${until}`;
    return isSkipped
      ? `A few things still need money${when}.`
      : `Okay. Let’s make sure the important things are still covered${when}.`;
  },
  allCovered: (until: string | null, isSkipped: boolean) =>
    `${isSkipped ? 'Your bills are' : 'You’re'} covered ${until === null ? 'for now' : `until ${until}`}.`,
  covered: 'Already covered',
  coveredBill: (
    due: string,
    by: 'paid' | 'free' | 'setAside',
    isLate: boolean,
    held: string | null = null,
    freeSoFar: string | null = null,
  ) => {
    const partFree =
      held === null
        ? `${freeSoFar} from Free to Spend so far`
        : `${held} set aside, ${freeSoFar} from Free to Spend so far`;
    const words = {
      paid: 'paid',
      free:
        freeSoFar !== null
          ? partFree
          : held === null
            ? 'Free to Spend covers it'
            : `${held} set aside, Free to Spend covers the rest`,
      setAside: held === null ? 'set aside' : `${held} set aside so far`,
    };
    return `${isLate ? 'Late, was due' : 'Due'} ${due} · ${words[by]}`;
  },
  needed: (until: string | null) =>
    until === null ? 'still needed' : `still needed before ${until}`,
  needs: 'What needs it',
  due: (day: string) => `Due ${day}`,
  perPay: 'Its share for this pay',
  stillShort: 'Still short',
  openPayment: 'Mark it paid',
  coverRow: 'Cover',
  next: (pausedUntil: string | null, bills: string[]) => {
    const pause =
      pausedUntil === null ? '' : `Wants take a break until ${pausedUntil}. `;
    if (bills.length === 0) return pause.trim();
    const named =
      bills.length > 2
        ? `${bills[0]}, ${bills[1]} and ${bills.length - 2} more`
        : bills.join(' and ');
    return `${pause}Later pays catch up on ${named}.`;
  },
  needsPick: 'Pick what covers it.',
  plan: 'Plan around it',
  done: 'Planned around it',
} as const;

export const CONFIRM_WORDS = {
  hiddenAmountDiffered:
    'The amount that arrived differed from what was expected.',
  hiddenLineDiffered: (name: string) => `${name} changed on this day.`,
  action: 'Confirm money arrived',
  sheetTitle: (amount: string | null, isOneTime: boolean) => {
    const what = isOneTime ? 'Money in' : 'Your pay';
    return amount === null ? what : `${what}: ${amount}`;
  },
  from: (name: string) => `From ${name}`,
  amount: 'How much came in?',
  allHere: (amount: string | null) =>
    amount === null ? 'It’s all here' : `All ${amount} is here`,
  different: 'A different amount came in',
  date: 'Arrived on',
  note: 'Add a note',
  notePlaceholder: 'Overtime, a bonus from the quarter',
  needsAmount: 'Enter how much came in.',
  needsDate: 'Pick the date it arrived.',
  holds: 'Choose for each item that is short first.',
  linesTakeTooMuch:
    'The items get more than arrived. Give one less, or raise the amount.',
  needsLineAmount: 'Enter an amount for each item you changed.',
  adjustLines: 'Change what each item gets',
  lowestFirst: 'Lowest priority first',
  resetLines: 'Back to plan',
  lineNotePlaceholder: 'Why it changed',
  adjustedDone: 'Done',
  confirm: 'Confirm',
  confirmed: 'Confirmed',
  failedTitle: 'This day did not confirm',
  undoNotArrived: 'Put this day back',
  offline: 'No connection. Nothing was saved.',
  planned: 'Planned',
  arrived: 'Arrived',
  recordTitle: 'Planned and confirmed',
  recordDoor: 'Planned and confirmed',
  unchanged: 'As planned',
  missingRecords: 'The record of this day could not be read.',
} as const;

export const CORRECT_WORDS = {
  untickedNote: 'Items you change are unticked on the checklist.',
  door: 'Correct this day',
  sheetTitle: 'Correct this day',
  review: 'See what changes',
  reviewTitle: 'What this changes',
  confirmed: 'Confirmed',
  corrected: 'Corrected',
  before: 'Before',
  save: 'Correct this day',
  givesBack: 'Gets back what the short pay took.',
  keepInFree: 'Keep it in Free to Spend instead',
  giveItBack: 'Give back what the short pay took',
  saved: 'Day corrected',
  undo: 'Undo',
  undoFailed: 'This did not undo',
  note: 'Add a note',
  notePlaceholder: 'Why it changed',
  neverCame: 'A pay that never came can’t be recorded on a confirmed day yet.',
  nothingChanged: 'Change an amount to continue.',
  offline: 'No connection. Nothing was saved.',
  elsewhere: 'Changed on another device. Reopen this day.',
  history: 'Corrections',
  current: 'Current split',
  original: 'As confirmed',
  currentTag: 'Current',
} as const;
export const MAX_PAIRINGS = 20;

/** Income days the effect of a change is worked out for, and how many show before "Show all". */
export const MAX_PREVIEW_DAYS = 26;

/** The rules refuse a change that starts more than ten years out; this stays inside that for a viewer ahead of UTC. */
export const MAX_CHANGE_DAYS_AHEAD = 3600;

export const CHANGE_WORDS = {
  offline: 'You’re offline.',
  addOffline:
    'You’re offline, so nothing was added. Add it once you’re back online.',
  keepOpen: 'Keep this open and save once you’re back online.',
  backOnline: 'You’re back online.',
  saveNow: 'Save when you’re ready.',
  savedButStale: 'Saved. Some per-pay changes are still on.',
  changedWhileReviewing: 'Changed somewhere else. Check it, then save again.',
  fromHeading: 'From',
  fromNow: 'From now on',
  whenHeading: 'When should it start?',
  fromDayMeaning: (day: string) => `${day} and every pay after it`,
  dayOnlyMeaning: (day: string) => `Only ${day}, then it goes back`,
  fromNowMeaning: (day: string) =>
    `Starting today, including any pays before ${day}`,
  whenBlocker: 'Pick when it starts.',
  fromDate: 'From a later date',
  dateLabel: 'Starts on',
  dateBlocker: 'Pick a day after today, within ten years.',
  previewHeading: 'What this changes',
  previewWorking: 'Working out your coming paydays…',
  previewNone: 'No pay changes.',
  previewFailed: 'Runway couldn’t work out what this changes.',
  previewRetry: 'Try again',
  freeNow: 'Left from this day now',
  freeAfter: 'After',
  added: 'Added',
  removed: 'Removed',
  review: 'See what changes',
  addNote: 'Add a note',
  changes: (name: string) => (name ? `${name} changes` : 'This changes'),
  goes: (name: string, isUp: boolean) => `${name} goes ${isUp ? 'up' : 'down'}`,
  gets: (name: string, isMore: boolean) =>
    `${name} gets ${isMore ? 'more' : 'less'}`,
  payMoves: (isUp: boolean) => (isUp ? 'A bigger pay' : 'A smaller pay'),
  payTitle: 'Pay is changing',
  payQuestion: 'What will it be?',
  forHowLong: 'For how long?',
  whyHeading: 'Why the change?',
  reasonPicks: 'Quick picks',
  whyPlaceholder: 'Reason',
  saveWithNote: 'Save',
  saveShort: (on: string) => `Save, and come up short ${on}`,
  unchanged: 'Make a change to continue.',
  change: 'Change',
  fromDay: 'From this paycheck on',
  dayOnly: 'Just this paycheck',
  fromOneTime: 'From this pay on',
  oneTimeOnly: 'Just this pay',
  payFrom: (on: string) => `From ${on} on`,
  payJust: (on: string) => `Just ${on}`,
  replacesOn: ([first, second, ...rest]: readonly string[]) =>
    second === undefined
      ? `Replaces the change on ${first}`
      : rest.length === 0
        ? `Replaces the changes on ${first} and ${second}`
        : `Replaces the change on ${first} and ${rest.length + 1} more`,
  stretch: 'For a while',
  dayPick: 'Which income day',
  stretchStartHeading: 'Starts',
  stretchStartLabel: 'Starts on',
  stretchHeading: 'How long',
  stretchCount: 'For a number of income days',
  stretchDate: 'Until a date',
  stretchCountLabel: 'How many income days',
  stretchDateLabel: 'Last day of the change',
  stretchCountBlocker: 'Enter how many income days, at least 1.',
  stretchTooFar: (planned: number) =>
    `Only ${planned} income days are planned ahead. Pick fewer.`,
  stretchDateBlocker: 'Pick the last day, from today to ten years ahead.',
  dayBlocker: 'Pick an income day.',
  dayOnlyFields:
    'For one income day only the amount, how often and how much it matters can change.',
} as const;

/** A change that belongs to an event on the Horizon, and the item's list of changes still ahead. */
export const PART_OF_WORDS = {
  label: 'Part of',
  none: 'Not part of an event',
  eventGone: 'That event is no longer open. Pick another, or save without one.',
  eventChanged:
    'That event changed on another device, so nothing was saved. Try again.',
  linkedLine: (name: string, what: string, from: string, event: string) =>
    `Linked ${name}: ${what}, from ${from}, to ${event}.`,
  unlinkedLine: (name: string, event: string) =>
    `Unlinked ${name} from ${event}.`,
  comingBackTo: (figure: string, lastDay: string) =>
    `Back to ${figure} after ${lastDay}`,
  comingBack: (lastDay: string, difference: string) =>
    `Back after ${lastDay} \u00b7 ${difference}`,
  comingStarts: 'Starts',
  starts: 'starts',
  ends: 'ends',
  stopsSaving: 'stops saving',
  alreadyStarted: 'That has already started, so it cannot be cancelled.',
  cancelledLine: (name: string, what: string, event: string) =>
    `Cancelled ${name}: ${what}, part of ${event}.`,
} as const;

export const LIFECYCLE_WORDS = {
  addReason: 'Add a reason',
  removeReason: 'Remove the reason',
  pause: 'Stop saving for now',
  pauseSub: 'Nothing new goes in. The balance and history stay.',
  resume: 'Start saving',
  resumeSub: 'It gets money again from the next income day.',
  end: 'End it',
  archive: 'Archive',
  archiveNote:
    'Leaves your lists and the days ahead. Can\u2019t be brought back from here.',
  endHeading: 'Last day',
  endDateLabel: 'Last day',
  endBlocker: 'Pick the last day, from today to ten years ahead.',
  archiveConfirm: 'Archive',
  pauseConfirm: 'Stop saving',
  endAfterConfirm: (date: string) => `End after ${date}`,
  pauseFromHeading: 'From',
  pauseFromLabel: 'Stop saving from',
  pauseBlocker: 'Pick the day it stops, from today to ten years ahead.',
  resumeConfirm: 'Start saving',
  whyEnd: 'Why is it ending?',
  endsAfter: 'Ends after',
  alreadyEnded: 'This was already ended, so nothing changed.',
  alreadyArchived: 'This was already archived, so nothing changed.',
  chipsEnd: ['Paid off', 'No longer needed', 'Changed my mind', 'Job ended'],
  chipsArchive: ['No longer needed', 'Replaced by another', 'Changed my mind'],
  chipsPause: ['Focusing on another goal', 'Money is tight', 'Changed my mind'],
  envelopePause: 'Pause',
  envelopeResume: 'Start again',
  envelopePauseTitle: 'Pause the envelope',
  envelopePauseFromLabel: 'Pause from',
  envelopePauseSub: 'Nothing goes in for now; what it holds stays',
  envelopeChipsPause: [
    'Money is tight',
    'Spending less here',
    'Changed my mind',
  ],
  envelopePausedLine: (name: string, date: string) =>
    `${name}: nothing goes in from ${date}.`,
  envelopePaused: (name: string) => `${name} is paused`,
  envelopePauseFailed: 'This did not save.',
  envelopePauseUndone: 'Back to how it was',
  envelopePauseUndoLine: (name: string, date: string) =>
    `${name}: pause taken back, from ${date}.`,
  envelopePauseUndoRefused:
    'It was changed again since, so nothing was taken back.',
} as const;

const MIND_CHIPS = ['Changed my mind', 'Fixing a mistake'] as const;

/** Starting points for "Why the change?", shaped like what changes for each kind of item. */
export const CHANGE_REASON_CHIPS: Record<
  (typeof ITEM_KINDS)[number],
  readonly string[]
> = {
  bill: ['Price went up', 'Price went down', ...MIND_CHIPS],
  envelope: ['Spending more', 'Spending less', ...MIND_CHIPS],
  goal: ['Saving more', 'Saving less', 'Goal changed', 'Fixing a mistake'],
  payLine: ['New job or raise', 'Hours changed', ...MIND_CHIPS],
  source: MIND_CHIPS,
  group: MIND_CHIPS,
  horizon: ['Plans changed', ...MIND_CHIPS],
};

/** Starting points for "Why the change?" when a Horizon cost is priced. */
export const HORIZON_PRICE_REASON_CHIPS = [
  'Got a quote',
  'Price went up',
  'Price went down',
] as const;

export const DRAFT_CADENCE_WORDS: Record<
  | (typeof FUNDING_CADENCES)[number]
  | (typeof CALENDAR_PERIODS)[number]
  | (typeof BILL_DRAFT_CADENCES)[number]
  | (typeof PAIRING_DRAFT_CADENCES)[number]
  | (typeof HORIZON_DRAFT_CADENCES)[number],
  string
> = {
  horizonPays: 'Spread over your pays before it is due',
  horizonOnePay: 'Comes from the pay you picked',
  horizonExtra: 'Put toward it from this pay',
  pairing: 'First from this pay',
  billSuggested: 'Spread over your income days',
  billChosen: 'A day you chose',
  billLastBefore: "Comes from the pay before it's due",
  billPay: 'Comes from the pay you picked',
  everyIncomeDay: 'Every income day',
  every2: 'Every other income day',
  every3: 'Every third income day',
  chosen: 'A day you chose',
  weekly: 'Part of the weekly amount',
  every2Weeks: 'Part of the amount for every 2 weeks',
  twiceMonthly: 'Part of the twice-a-month amount',
  monthly: 'Part of the monthly amount',
  yearly: 'Part of the yearly amount',
};

export const LINE_NOTE_WORDS = {
  completes: (due: string) => `This pay finishes it · due\u00a0${due}`,
  dueSoon: (days: number, isSetAside: boolean) => {
    const when =
      days < 0
        ? 'Past due'
        : days === 0
          ? 'Due today'
          : days === 1
            ? 'Due tomorrow'
            : `Due in ${days} days`;
    return isSetAside ? `${when} · all set aside` : when;
  },
  ofTotal: (cents: string, total: string) => `${cents} of ${total}`,
} as const;

export const DRAFT_WORDS = {
  fundedFrom: 'comes out of',
  outOfMoney: "This day's money ran out before it got to this item",
  restEmpty: "Nothing was left of this day's money for the rest",
  restAsk: 'The rest',
  dayOnly: 'Changed for this income day only.',
  returnsTo: 'returns to',
  returnsThisTime: 'this time',
  percentOf: 'of',
  nothingFunded: 'Nothing funded',
  fundedOf: 'Funded',
  of: 'of',
  notFunded: 'Not fully funded',
  dayLeft: 'Left from this day',
  partNeedsFix: 'Something here needs a fix',
  nothingLeft: 'Nothing left after the envelopes',
  tieCreatedAt:
    'Same priority and order as another envelope, so the one added first goes first',
  tieItemId:
    'Same priority, order and date added as another envelope, so a fixed order decides',
  unnamedSource: 'this income',
  dueOn: 'Due',
  setAsideOf: 'of',
  billFallback: 'Bill',
  and: 'and',
  topUp: 'Top up',
  leaveShort: 'Leave it short',
  leftShort: 'Left short',
  toppedUp: 'Topped up as far as the money allowed',
  holdsBlock:
    'This day cannot be confirmed until you choose for each item that is short.',
  useThePlan: 'Back to the plan',
  undoChoice: 'Undo my choice',
} as const;

export const PAY_MORE_WORDS = {
  funds: 'Choose what gets paid first',
  fundsSub: 'For this pay only',
  changesSub: 'What’s different in your plan this time',
  planSub: 'Edit it, plan a change or see its history',
  alreadySub: 'Say what came in and go through it',
  without: (isOneTime: boolean) =>
    `Plan without this ${isOneTime ? 'money' : 'pay'}`,
  withoutSub: 'It didn’t come in',
} as const;

/** Reviewing and undoing everything the person changed for one income day. */
export const DAY_CHANGES_WORDS = {
  action: (count: number) =>
    count === 1
      ? 'Undo the change to this pay'
      : `Undo ${count} changes to this pay`,
  actionSub: (names: readonly string[]) => {
    const fits = (count: number) =>
      count === 1 || names.slice(0, count).join(', ').length <= 34;
    const shown = [1, 2].filter(fits).length;
    return names.length <= shown
      ? joinNames(names)
      : `${names.slice(0, shown).join(', ')} and ${names.length - shown} more`;
  },
  title: 'Undo the changes to this pay?',
  intro: 'Each goes back to what the plan gives it.',
  amount: (now: string, plan: string) =>
    `Set to ${now} for this pay\u00a0→ back to ${plan}`,
  amountHidden: 'Set for this pay\u00a0→ back to the plan',
  hold: (choice: string) => `You chose ${choice}\u00a0→ asks you again`,
  pairingsName: 'Pay these first',
  pairings: (now: string, plan: string) => `${now}\u00a0→ ${plan}`,
  pairingsNone: 'Nothing',
  confirm: (count: number) => (count === 1 ? 'Undo it' : `Undo all ${count}`),
  cancel: 'Keep them',
  undone: (count: number) =>
    count === 1
      ? 'This pay is back to the plan'
      : `${count} changes undone. This pay is back to the plan`,
  undo: 'Undo',
  undoFailed: 'Your changes were not put back. Nothing was changed.',
  changedSince:
    'This pay changed while you were looking, so nothing was undone. Look over the list again.',
  undoChangedSince:
    'This pay changed again since, so your changes were not put back.',
  saveFailed: 'This did not save. Nothing was changed.',
} as const;

export const PACE_WORDS = {
  rest: 'Takes what is left',
  completed: 'Completed',
  notReached: 'not within a year',
} as const;

/** Names in a sentence: "A", "A and B", "A, B and C", then three and "N more". */
export const joinNames = (names: readonly string[]) =>
  names.length <= 3
    ? names.length <= 1
      ? (names[0] ?? '')
      : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
    : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;

export const GOAL_TRACK_WORDS = {
  allOnTrack: 'Every goal with a date is on track',
  behind: (names: readonly string[]) =>
    `${names.length} ${names.length === 1 ? 'goal is' : 'goals are'} behind: ${joinNames(names)}`,
  openBehind: 'Change what it gets each time',
} as const;

export const PACE_STATE_LABELS: Record<(typeof PACE_STATES)[number], string> = {
  ahead: 'Ahead',
  onPace: 'On pace',
  behind: 'Behind',
};

export const PAYDAY_WORDS = {
  freeCovers: (name: string, amount: string | null) =>
    amount === null
      ? `Free to Spend covers ${name}`
      : `Free to Spend covers ${name}, ${amount}`,
  stillShort: (names: readonly string[]) => `Still short: ${names.join(', ')}`,
  rowCovers: (amount: string | null) =>
    amount === null
      ? 'Free\u00a0to\u00a0Spend covers it'
      : `Free\u00a0to\u00a0Spend covers ${amount}`,
  notHereYet: 'Not here yet',
  payday: 'Payday',
  paidToday: (due: string) => `Paid today · due ${due}`,
  paidLate: (due: string) => `Paid today · was due ${due}`,
  steps: ['Your pay', 'Today', 'Coming up'],
  stepsLabel: 'The three steps',
  go: 'Go through it · 3 short steps',
  resume: 'Pick up where you left off',
  payTitle: (amount: string, from: string) =>
    `Your pay: ${amount} from ${from}`,
  payFrom: (from: string) => `Your pay from ${from}`,
  allHere: (amount: string | null) =>
    amount === null ? 'All of it is here' : `All ${amount} is here`,
  different: 'A different amount came in',
  howMuch: 'How much came in?',
  arrivedOn: 'Came in',
  usually: (range: string) => `Usually ${range}.`,
  fromBank: 'The amount your bank shows.',
  notThis: 'This isn’t it',
  notThisFailed: 'The deposit is still linked',
  lessNext: 'See what to change',
  confirm: (amount: string | null) =>
    amount === null ? 'Confirm' : `Confirm ${amount}`,
  placeIt: 'Place it myself',
  moreTitle: (amount: string) => `${amount} more than planned`,
  moreBody: 'The extra goes to Free to Spend unless you place it.',
  cameIn: (date: string) => `Came in ${date}`,
  confirmed: 'Confirmed',
  changeIt: 'Change it',
  next: (step: number) =>
    step === 1 ? 'Next: today' : step === 2 ? 'Next: coming up' : 'Done',
  finishLater: 'Finish later',
  todayTitle: (count: number) => {
    if (count === 0) return 'Nothing left to do today';
    if (count === 1) return 'One thing to do today';
    return `${count === 2 ? 'Two' : count} things to do today`;
  },
  todayNote: 'Anything you don’t tick stays on Home until it’s done.',
  comingTitle: 'Before your next pay',
  comingLead: (date: string | null) =>
    date === null ? 'What this money is for.' : `Your next pay is ${date}.`,
  nothingComing: 'Nothing else is due before your next pay.',
  stillToPay: 'Still to pay today',
  payNames: (names: readonly string[]) =>
    names.length > 3
      ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
      : names.length > 1
        ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
        : (names[0] ?? ''),
  notSaved: 'Your place did not save',
  stillToDo: 'Still to do',
  doneHeading: 'Done',
  whereItWent: 'Where it went',
  afterNextPay: 'After your next pay',
  cards: 'Card payments',
  outside: 'Not covered yet',
  sinceLast: 'Since your last pay',
  sinceLastSub: 'What you’ve spent, on Spend',
  more: 'More for this pay',
  changes: 'What changed since your last pay',
  planChange: 'Open this pay on Plan',
  already: 'It already came in',
  weekly: (amount: string) => `About ${amount} a week to spend`,
  gettingIt: 'Getting this pay.',
  workingOut: 'Working out this payday…',
} as const;

export const CHECKLIST_WORDS = {
  restFromFree: (setAside: string) =>
    `${setAside}, rest from Free\u00a0to\u00a0Spend`,
  restSplit: (setAside: string, free: string, short: string) =>
    `${setAside}, ${free} from Free\u00a0to\u00a0Spend, ${short} short`,
  restShort: (setAside: string, short: string) => `${setAside}, ${short} short`,
  title: 'Checklist',
  everything: 'Mark everything done',
  everythingShort: 'Mark all done',
  dueToday: 'due\u00a0today',
  wasDue: (when: string) => `was due\u00a0${when.replace(/ /g, '\u00a0')}`,
  billsGroup: 'Bills to pay',
  setAsideDue: (when: string) => `Set aside · due\u00a0${when}`,
  costsGroup: 'Costs to pay',
  shortFor: (amount: string, date: string) => `${amount} short for ${date}`,
  comingReady: (date: string) => `${date} set aside`,
  comingEmpty: (date: string) => `${date} waits for money`,
  comingPartly: (date: string, has: string, total: string) =>
    `${date}: ${has} of ${total}`,
  allBillsPaid: 'All bills paid',
  allBillsPaidAction: 'Mark all bills paid',
  markPaid: 'Mark paid',
  undoPaid: 'Undo',
  tickFailed: 'That tick did not save. Try again.',
} as const;

/** Money to move into the accounts that bills and cards pull from, after an income day. */
export const ACCOUNT_MOVE_WORDS = {
  group: 'Move money',
  markAll: 'Mark all moved',
  summary: (amount: string, to: string, from: string | null, by: string) =>
    from === null
      ? `Move ${amount} to ${to} by ${by}`
      : `Move ${amount} from ${from} to ${to} by ${by}`,
  freshBalance: (
    account: string,
    balance: string,
    date: string,
    left: string,
    pulls: string,
  ) =>
    `${account} held ${balance} on ${date}, so ${left} of the ${pulls} is left to move.`,
  staleBalance: (account: string, date: string) =>
    `${account}'s balance was last updated ${date}, before this pay, so none of it is counted. Enter what it holds today and the amount to move shrinks.`,
  noBalance: (account: string) =>
    `${account} has no balance yet, so nothing it holds is counted. Enter what it holds today and the amount to move shrinks.`,
  staleBankBalance: (account: string, date: string) =>
    `${account}'s balance from your bank is from ${date}, before this pay, so none of it is counted. It updates the next time the bank syncs.`,
  updateBalance: (account: string) => `Update ${account}'s balance`,
  updateBalanceSub: 'What it holds today',
  hint: "Put each code in the transfer's memo, so you can always tell what the money was for. Transfers between banks take none.",
  title: (amount: string, to: string, from: string | null) =>
    from === null
      ? `Move ${amount} to ${to}`
      : `Move ${amount} from ${from} to ${to}`,
  sheetTitle: (to: string) => `Move to ${to}`,
  partsHeading: 'What it is for',
  covered: (whole: readonly string[], part: string | null) => {
    if (part === null && whole.length <= 2)
      return `Covered ${joinNames(whole)}`;
    if (whole.length === 0) return `Covered part of ${part}`;
    if (whole.length === 1) return `Covered ${whole[0]}, some ${part}`;
    const [first, second, ...rest] = whole;
    const lead = `Covered ${first}, ${second}`;
    if (rest.length === 0) return `${lead} and part of 1 more`;
    const more = `${lead} and ${rest.length} more`;
    return part === null ? more : `${more}, and part of another`;
  },
  movedSoFar: (amount: string) => `${amount} already moved`,
  movedAndLeft: (moved: string, left: string, hasPaidBills: boolean) =>
    `${moved} already moved${hasPaidBills ? ' and has paid bills' : ''}. ${left} is left.`,
  endsIn: (account: string) => `Ends in ${account}`,
  copyCode: 'Copy code',
  tickLabel: 'Done',
  tickAria: (title: string) => `${title} done`,
  routesDoor: 'Tell Runway how you move money',
  landingDoor: 'Choose where your pay comes in',
  landingDoorSub: 'Where each move starts',
  routesDoorSub:
    'Then each transfer goes one step at a time, through the accounts in between.',
  staysHeading: (account: string) => `Stays in ${account}`,
  staysSetAside: 'Set aside',
  staysFree: 'Free to Spend',
  staysShowMore: (count: number) => `Show ${count} more set aside`,
  staysShowFewer: 'Show fewer',
  lookupTitle: (code: string, day: string) => `${code} · Payday ${day}`,
  lookupDetail: (amount: string, from: string | null, to: string) =>
    from === null ? `${amount} to ${to}` : `${amount} from ${from} to ${to}`,
  lookupNone: (code: string) =>
    `No payday in the last six months used ${code}. Older paydays are in Days.`,
} as const;

/** Under an amount that turns a range into a record: what it usually is. */
export const VARIES_HINT = (range: string) => `It varies, usually ${range}`;

/** A bill whose amount varies is marked paid with what it really came to, never the planned figure. */
export const PAID_AMOUNT_WORDS = {
  title: (name: string) => `What did ${name} come to?`,
  amount: 'Amount paid',
  markSub: 'It varies, so say what it came to',
  rowHint: 'Varies · tick to say what it came to',
  needsAmount: 'Enter what it came to.',
  allFromFree: 'All of it comes from Free to Spend',
  aboveRange: (range: string) => `Above its usual ${range}`,
  belowRange: (range: string) => `Below its usual ${range}`,
  fromFree: (amount: string) => `${amount} more comes from Free to Spend`,
  stays: (amount: string, name: string) => `${amount} stays with ${name}`,
  failed: 'It was not marked paid.',
  alreadyPaid: (name: string) => `${name} is already marked paid.`,
  leftForTick: (names: readonly string[]) =>
    names.length === 1
      ? `${names[0]} varies, so tick it to say what it came to`
      : `${names.length} bills vary, so tick each to say what it came to`,
  leftLate: (names: readonly string[]) =>
    names.length === 1
      ? `${names[0]} has an older payment to mark first, so tick it`
      : `${names.length} bills have older payments to mark first, so tick each`,
  leftShort: (names: readonly string[]) =>
    names.length === 1
      ? `${names[0]} is short, so open it to cover it or mark it paid`
      : `${names.length} bills are short, so open each to cover it or mark it paid`,
} as const;

export const BILL_WORDS = {
  startsOn: (date: string) => `Starts\u00a0${date}`,
  setAsideLead: (amount: string) => `${amount} set aside`,
  shortLead: (amount: string) => `${amount} short`,
  shortForLead: (amount: string, date: string) => `${amount} short for ${date}`,
  coveredLead: 'Covered by Free to Spend',
  payOnFact: (when: string) => `pay\u00a0${when}`,
  paid: 'Paid',
  paidAhead: 'Paid ahead',
  waiting: 'Waiting for the rest',
  readyToPay: 'Set aside in full',
  savingUpFor: 'Saving up for',
  aMonth: 'a month',
  once: 'once',
  needsDueDate: 'Needs a due date',
  allBills: 'All bills',
  undatedOne: (name: string) => `${name} needs a due date`,
  undatedMany: (count: number) => `${count} bills need a due date`,
  showAllBills: 'Show all bills',
  allDated: 'Every bill has a due date now',
  offPlanTitle: (names: readonly string[]) =>
    names.length === 1
      ? `${names[0]} has no due date`
      : names.length === 2
        ? `${names[0]} and ${names[1]} have no due date`
        : `${names.length} bills have no due date`,
  offPlanDetail: (count: number) =>
    `This pay sets nothing aside for ${count === 1 ? 'it' : 'them'}, so it has less to spare than it looks.`,
} as const;

/** Putting a bill's payment off the to-pay list after its Pay on day, until a later day or its due date. */
export const PUT_OFF_WORDS = {
  row: 'Remind me later',
  rowPutOff: (when: string) => `Reminding you ${when}`,
  rowWaiting: 'Reminding you when it’s due',
  title: 'Remind me later',
  tomorrow: 'Tomorrow',
  inDays: (days: number) => (days === 7 ? 'In a week' : `In ${days} days`),
  untilDue: 'Wait until it’s due',
  untilDueSub: (due: string) => `Back on ${due}`,
  now: 'Remind me now',
  chosen: 'Chosen',
  putOff: (when: string) => `Hidden until ${when}`,
  back: 'Back on your list',
  failed: 'Did not save.',
  undo: 'Undo',
} as const;

export const DUE_WORDS = {
  title: 'To pay today',
  titleLate: 'To pay now',
  today: 'Due today',
  dueLater: (when: string) => `Due\u00a0${when}`,
  upTo: (amount: string) => `up\u00A0to\u00A0${amount}`,
  wasDue: (when: string) => `Was due\u00a0${when}`,
  missed: (
    when: string,
    later: readonly string[],
    isDueAgainToday: boolean,
  ) => {
    const missed = later.length + 1;
    return `${missed === 1 ? `Missed ${when}` : `Missed ${missed} times`}${isDueAgainToday ? ' · due again today' : ''}`;
  },
  more: (count: number) => `Show ${count} more`,
  fewer: 'Show fewer',
  seeAll: 'See all',
  markPaid: 'Mark paid',
  alreadyPaid: (name: string) => `${name} was already marked paid`,
  stillDue: (count: number) => `${count} still due`,
  openBills: (name: string) => `Open ${name}`,
  cover: 'Cover',
  undoOffline: (name: string) => `Couldn't undo. ${name} is still paid`,
  undoFailed: "Couldn't undo. Open the bill",
} as const;

/** A repeating bill's "Comes out of": which of the plan's pays carries it. */
export const BILL_PAID_FROMS = ['spread', 'lastBefore', 'pay'] as const;

export const PAID_FROM_WORDS = {
  title: 'Which pay does it come out of?',
  title2: 'Comes out of',
  spreadRow: 'Spread across your pays',
  chosenRow: 'Days you chose',
  spreadMeaning: 'A share from each pay',
  lastBeforeMeaning: 'Last pay before it is due',
  payMeaning: 'The pay you pick',
  replacesPins: (dates: readonly string[]) =>
    dates.length === 1
      ? `This replaces your change for the ${dates[0]} pay.`
      : dates.length <= 3
        ? `This replaces your changes for the ${dates.slice(0, -1).join(', ')} and ${dates[dates.length - 1]} pays.`
        : `This replaces your changes for the ${dates.slice(0, 3).join(', ')} and ${dates.length - 3} more pays.`,
  summaryLabel: 'Comes out of',
  label: 'Comes out of',
  spread: 'Spread across my pays',
  lastBefore: "The pay right before it's due",
  lastBeforeLower: "the pay right before it's due",
  pay: 'A pay I pick',
  whichPay: 'Which pay',
  onlyRepeating: 'Only repeating pays can be picked.',
  seeChanges: 'See what this changes below',
  seePays: 'Pick a pay below.',
  pickPay: 'Pick a pay.',
  gone: 'A pay that is no longer in the plan',
  /** The change log's phrase for the choice. */
  logSpread: 'spread across your pays',
  logLastBefore: "the pay right before it's due",
  noticeNoPay: (pay: string, name: string, dueOn: string) =>
    `${pay} doesn't come before ${name} is due\u00a0${dueOn}`,
  noticeNoPayAtAll: (name: string, dueOn: string) =>
    `No pay comes before ${name} is due\u00a0${dueOn}`,
  noticeShort: (name: string, short: string, on: string) =>
    `${name} is ${short} short on ${on}`,
  keepSpread: 'Spread across my pays',
  pickAnother: 'Pick another pay',
  changed: (name: string) => `${name} is now spread across your pays`,
  paidFromBack: (name: string, was: string) => `${name}: back to ${was}.`,
  undoFailed: 'That could not be undone.',
  pinsLeft: 'Saved. Some per-pay changes are still on.',
  undoPartial: (name: string) =>
    `${name} is back on its old pays. Some per-pay changes could not be put back.`,
  undo: 'Undo',
  saveFailed: 'This did not save.',
} as const;

/** A bill's share of one paycheck: changing what this pay puts toward it, and keeping that for every pay. */
export const PAY_SHARE_WORDS = {
  withheld: 'Saved. Only this pay changed.',
  action: "Change this pay's share",
  savingToward: (cents: string, total: string, due: string) =>
    `Saving up · ${cents} of ${total} · due\u00a0${due}`,
  title: (name: string) => `${name}, this pay`,
  amount: 'Amount',
  carriesRest: (date: string, name: string, cents: string, isAlone: boolean) =>
    isAlone
      ? `The ${date} pay now puts in all of ${name}'s remaining ${cents}.`
      : `The ${date} pay now puts in the rest of ${name}, ${cents}.`,
  payRow: (name: string, date: string) => `${name}, ${date} pay`,
  short: (name: string, short: string, dueOn: string) =>
    `${name} would be ${short} short on ${dueOn}. Put in more to cover it.`,
  capped: (name: string, needs: string, set: string, max: string) =>
    set === ''
      ? `${name} needs ${needs}, so ${max} is the most this pay can put in.`
      : `${name} needs ${needs} and ${set} is already set aside, so ${max} is the most this pay can put in.`,
  needsAmount: 'Enter an amount.',
  unchanged: 'Change the amount to save it.',
  save: 'Save for this pay',
  saveCapped: (cents: string) => `Save ${cents}`,
  saveFailed: 'This did not save.',
  changedFor: 'Changed for this pay',
  backToPlan: "Back to the plan's amount",
  keepTitle: 'Keep it this way for every paycheck?',
  tryAgain: 'Try again',
  tryAgainBody: 'Clear the leftovers',
  undoBody: 'Undo it all',
  showMore: (count: number) => `Show ${count} more`,
  andMore: (count: number) => `and ${count} more`,
  keepYes: (pay: string) => `Yes, always from ${pay}`,
  keepYesBody: (name: string, pay: string, total: string, each: string) =>
    `From now on ${name} comes only from ${pay} (${total} ${each}).`,
  keepJustOnce: 'Just this paycheck',
  keepJustOnceBody: (date: string, later: string) =>
    `Only ${date} changes; ${later}.`,
  laterSpread: 'other months keep spreading it',
  laterSame: 'other months stay as they are',
  eachMonth: 'each month',
  eachTime: 'each time',
  leftOutDetail: (pay: string) => `Comes out of ${pay}`,
  restSetAside: (cents: string, due: string) =>
    `${cents} · already set aside · due\u00a0${due}`,
  completesIt: (cents: string, due: string) =>
    `${cents} · this pay completes it · due\u00a0${due}`,
  undoPins: 'Put them back',
  theDatePay: (date: string) => `the ${date} pay`,
  leftOutCarrier: (date: string) => `Out of the ${date} pay`,
  leftOutHeading: 'Comes out of another pay',
  summary: (name: string, cents: string, date: string) =>
    `${name}: this pay puts in ${cents}, for ${date} only.`,
  savedToast: (name: string) => `Changed what this pay puts toward ${name}`,
  ruleToast: (name: string, pay: string) => `${name} now comes from ${pay}`,
  undo: 'Undo',
  undoFailed: 'That could not be undone.',
  overPay: (money: string, over: string) =>
    `${over} short: this pay has only ${money} left for it.`,
  savedTitle: 'Saved for this pay',
  done: 'Done',
  setPaidFrom: 'Choose the pay',
  pinsClearedToast: (name: string, count: number) =>
    count === 1
      ? `${name}: 1 per-pay change was cleared`
      : `${name}: ${count} per-pay changes were cleared`,
  pinsCleared: (name: string, dates: string) =>
    `${name}: per-pay changes on ${dates} cleared.`,
  pinsNotBack: (name: string, count: number) =>
    `${name}: ${count} per-pay ${count === 1 ? 'change was' : 'changes were'} changed again since, so ${count === 1 ? 'it was' : 'they were'} left as is`,
  oneTimePay: (pay: string, name: string) =>
    `${pay} is one-time, so ${name} doesn't come out of it.`,
  whyNothing: 'Why this pay puts nothing in',
  leftOutTitle: (name: string, from: string) => `${name} comes from ${from}`,
  leftOutBody: 'This pay puts nothing toward it.',
  firstOnlyTitle: (name: string) => `${name} comes out of this pay first`,
  pairedSub: (name: string) => `What this pay puts toward ${name} first`,
  firstOnlyBody: (from: string) =>
    `It comes out of ${from}, so what this pay puts in is set by Pay these first, not here.`,
  hiddenEffects: 'Other pays and items may move',
  overCapHidden: (name: string) =>
    `That is more than ${name} still needs. Show amounts to see how much.`,
  keepEffect: 'If you keep it every paycheck',
  itemKeepEffect: 'If you keep it for every pay',
  pinsBack: (name: string, dates: string) =>
    `${name}: per-pay changes on ${dates} put back.`,
  pinnedRow: (name: string, date: string) => `${name}, ${date} pay, set by you`,
  resetSummary: (name: string, date: string) =>
    `${name}: this pay goes back to the plan's amount, for ${date} only.`,
  restoreSummary: (name: string, cents: string, date: string) =>
    `${name}: this pay puts in ${cents} again, for ${date} only.`,
  resetToast: (name: string) =>
    `${name} is back to the plan's amount for this pay`,
  paidFromBack: (name: string, was: string) => `${name}: back to ${was}.`,
  keepPartial: 'Saved, but some per-pay changes are still on.',
  undoPartial: (name: string) =>
    `${name} comes out of its old pays again, but this pay's figure could not be restored.`,
  itemTitle: (name: string) => `${name}, this pay`,
  itemSavedToast: (name: string) => `Changed what this pay puts in ${name}`,
  itemBackToPlan: (cents: string) => `Back to the plan's ${cents}`,
  itemSummary: (name: string, cents: string, date: string) =>
    `${name}: ${cents} from the ${date} pay only.`,
  itemCapped: (name: string, cents: string) =>
    `${name} can take at most ${cents} on this pay.`,
  itemOverCapHidden: (name: string) =>
    `That is more than ${name} can take. Show amounts to see how much.`,
  itemExtrasFolded: (name: string) =>
    `${name}'s extras are counted in this one figure.`,
  itemKeepTitle: (cents: string) => `Keep ${cents} for every pay?`,
  itemKeepYes: 'Yes, for every pay',
  itemKeepYesBody: (name: string, cents: string) =>
    `${name} gets ${cents} from every pay it comes out of.`,
  itemKeepJustOnceBody: (date: string) =>
    `Only ${date} changes; other pays keep the plan's amount.`,
  itemKeepSummary: (name: string, cents: string, date: string) =>
    `${name}: gets ${cents} from every pay, from ${date}.`,
  itemRuleToast: (name: string) =>
    `${name} now gets this amount from every pay`,
  itemKeepPartial: "Saved, but this pay's own figure is still on.",
  itemTryAgainBody: 'Clear the leftover',
  itemUndoPartial: (name: string) =>
    `${name} is back to its old amount for every pay, but this pay's figure could not be restored.`,
  itemRestoreSummary: (name: string, date: string) =>
    `${name}: this pay goes back to the change you made for it, for ${date} only.`,
  itemRuleBackSummary: (name: string, date: string) =>
    `${name}: back to its earlier amounts, from ${date}.`,
} as const;

export const LEVEL_LABELS: Record<(typeof LEVELS)[number], string> = {
  plan: 'Plan',
  track: 'Track',
  link: 'Link',
};

/** What an envelope's figure is called at each level. */
export const ENVELOPE_FIGURE_WORDS: Record<(typeof LEVELS)[number], string> = {
  plan: 'assigned',
  track: 'left',
  link: 'safe to spend',
};

export const TRACKING_WORDS = {
  title: 'Tracking',
  rowLabel: 'How you use Runway',
  levelHelp: {
    plan: 'Plan where each pay goes. Envelopes show what they’re assigned.',
    track: 'Add what you spend and envelopes show what’s left.',
    link: 'Your bank brings in balances and purchases for you.',
  },
  current: 'Current',
  history: 'Tracking history',
  lineUpTitle: 'Where is your money now?',
  lineUpHelp:
    'Say what you have and what each envelope, goal, Horizon item and bill holds on the day tracking begins. Money that arrives or is paid after that day is added to it.',
  startsOn: 'Tracking starts',
  moneyOnHand: 'Money on hand',
  moneyHint: 'One total for all of it. Named accounts come later.',
  envelopes: 'What each envelope holds',
  goals: 'What each goal holds',
  horizon: 'What each Horizon item holds',
  bills: 'Already put aside for bills',
  cards: 'What each card owes',
  start: 'Start tracking',
  stopTitle: 'Stop tracking',
  stopMessage:
    'Spending screens and "left" figures go away and envelopes show what they are assigned. Everything you entered stays in your history, and you can start again from any later day.',
  stopConfirm: 'Stop tracking',
  stopFromLinkMessage: (banks: string) =>
    `This also unlinks ${banks}, so new purchases stop coming in. Spending screens go away and envelopes show what they are assigned.`,
  stopFromLinkKept:
    'Everything already in Runway stays in your history, and you can start again from any later day.',
  stopFromLinkConfirm: 'Unlink and stop tracking',
  stopLinksLoading:
    'Your linked banks are still loading. Try again in a moment so they are unlinked too.',
  freshStart:
    'Starting again begins fresh from this day. Earlier tracking stays in your history.',
  lineUpTotal: 'Assigned',
} as const;

/** The one-time invitation Home shows a Plan person after their first confirmed income day. */
export const TRACK_INVITE_WORDS = {
  dismiss: "Don't show this again",
  sheetTitle: 'Plan or Track',
  planName: 'Plan',
  planLead: 'What you use now',
  planPoints: [
    'What you have today',
    "Each payday's share for bills, envelopes and goals",
    'Free to Spend',
  ],
  trackName: 'Track',
  trackLead: 'Everything in Plan, plus',
  trackPoints: [
    'Add purchases as you go',
    'Pay with cards and see what they owe',
    "Envelopes show what's left after you spend",
  ],
  switchBack: 'You can switch back any time. Nothing in your plan changes.',
  turnOn: 'Turn on tracking',
  notNow: 'Not now',
} as const;

export const HOME_ACCOUNTS_WORDS = {
  title: 'Accounts',
  manage: 'Manage accounts',
  offerTitle: 'Add your accounts so paydays can say where your money goes',
  offerLaterFailed: 'Couldn’t put this off',
  offerBody:
    'Tell Runway where your money sits and every dollar can say which account it is in.',
  offerAction: 'Add accounts',
  offerLater: 'Not now',
  offerRow: 'Add your accounts',
  offerRowSub: 'So paydays can say where your money goes',
  failed: 'That did not save. Nothing was changed.',
} as const;

export const HOME_SECTIONS_WORDS = {
  title: 'Customize Home',
  subtitle: 'Choose what Home shows, and in what order.',
  names: {
    accounts: 'Accounts',
    cards: 'Cards',
    envelopes: 'Envelopes',
    nextIncome: 'Next income day',
  },
  about: {
    accounts: 'What each account holds',
    cards: 'What you owe and when it is due',
    envelopes: 'What is left to spend in each',
    nextIncome: 'When it comes and what it brings',
  },
  envelopesAtPlan: 'What each one gets',
  dotNote: 'A dot on Customize Home means something new can show here.',
  done: 'Done',
  newItems: 'something new',
  dragHandle: 'Drag to rearrange',
  showOne: (name: string) => `Show ${name} on Home`,
  failed: 'That didn’t save. Try again.',
} as const;

export const HOME_WORDS = {
  freeToSpend: 'Free to Spend',
  notSet: 'Not set yet',
  overAssigned: 'Over-assigned',
  noBills: 'No bills added yet',
  nextIncome: 'Next income day',
  envelopes: 'Envelopes',
  noIncome: 'Add your pay to see your plan.',
  getStarted: 'Add your pay',
} as const;

const nameList = (names: readonly string[]) => {
  if (names.length < 2) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
};

export const MONEY_CARD_WORDS = {
  figure: 'Which figure',
  free: 'Free to Spend',
  thisPay: 'This pay',
  all: 'All your money',
  hidden: (date: string | null) =>
    date === null
      ? 'What’s yours to enjoy.'
      : `What’s yours to enjoy until ${date}.`,
  until: (date: string) => `Yours to enjoy until ${date}.`,
  untilCovered: (date: string) =>
    `Yours to enjoy until ${date}. Bills, savings and the fun stuff are already taken care of.`,
  zero: (date: string | null) =>
    date === null
      ? 'Everything has a job.'
      : `Everything has a job until ${date}.`,
  /** Zero free while something in the plan still needs a look, so it claims nothing is in order. */
  zeroOpen: (date: string | null) =>
    date === null
      ? 'Nothing is free to spend.'
      : `Nothing is free to spend until ${date}.`,
  over: (amount: string, date: string | null) =>
    date === null
      ? `You’re ${amount} past what’s free.`
      : `You’re ${amount} past what’s free. Your next pay is ${date}.`,
  noNextPay: 'Yours to enjoy. No pay is planned after today.',
  needed: (names: readonly string[], part: string | null) =>
    `${nameList(names)} ${names.length === 1 ? 'needs' : 'need'} ${
      part === null ? 'money from it' : `${part} of it`
    }.`,
  mayTake: (names: readonly string[], part: string | null) =>
    `${nameList(names)} may still take ${
      part === null ? 'money from it' : `${part} of it`
    }.`,
  unknown: 'Say what you have and this fills in.',
  addBalance: 'Add your balance',
  short: (amount: string) => `${amount} short`,
  ofFree: (amount: string) => `${amount} of it is free to spend`,
  allHelp:
    'What you started with, plus pay, less what you’ve paid and spent. Balances you type on accounts don’t change it.',
  missing: (names: readonly string[]) =>
    `No balance yet for ${nameList(names)}`,
  thisPayLine: (date: string) => `Where every dollar of your ${date} pay goes.`,
  firstPay: (date: string) => `Your first pay comes ${date}.`,
  firstPayBank: (date: string) =>
    `What your bank holds now, less what’s set aside. Your first pay comes ${date}.`,
  loadingPay: 'Getting your pay.',
  unfoundPay: 'No recent pay confirmed',
  failedPay: 'We couldn’t read your last pay.',
  offlinePay: 'Your last pay shows when you’re back online.',
  weekSpend: (amount: string) => `About ${amount} to spend each week.`,
  leftFromPay: 'Left from this pay',
  tryAgain: 'Try again',
  noPay: 'No pay is planned yet.',
} as const;

export const HOME_CARD_WORDS = {
  done: 'Done',
  paid: 'Paid',
  moveDone: 'Move marked done',
  payday: 'Payday',
  paydayTodayTitle: (amount: string | null, from: string | null) => {
    const source = from === null ? '' : ` from ${from}`;
    return `Today · ${amount ?? 'your pay'}${source}`;
  },
  goThroughIt: 'Go through it',
  halfEyebrow: (step: number) => `Payday · step ${step} of 3`,
  halfTitle: 'Pick up where you left off',
  halfLine: (step: number) =>
    step === 2 ? 'Next: what to do today' : 'Next: what’s coming up',
  comingEyebrow: 'Coming up',
  comingItem: (name: string, date: string) => `${name}, due ${date}`,
  comingShort: (amount: string) => `${amount} short`,
  comingPaysItself: (amount: string | null) =>
    amount === null ? 'Pays itself' : `${amount} set aside · pays itself`,
  comingOwed: (amount: string | null) =>
    amount === null ? 'Pay it by then' : `${amount} to pay by then`,
  comingToPay: (amount: string | null) =>
    amount === null ? 'Pay it by then' : `${amount} set aside · pay it by then`,
  payHere: 'Your pay is here. Go through it',
  paydayIn: (days: number) =>
    days === 1 ? 'Payday tomorrow' : `Payday in ${days} days`,
  comingTitle: (date: string, amount: string | null) =>
    amount === null ? date : `${date} · ${amount}`,
  comingLine: 'See what it’ll do',
  lateTitle: (date: string) => `No sign of your ${date} pay yet`,
  lateLine: 'Pay runs late sometimes. Tell us what happened.',
  confirmTitle: (date: string) => `Your ${date} pay is here`,
  reconnectEyebrow: 'Your bank',
  reconnectLine: 'Sign in again so your figures stay up to date',
  billsEyebrow: 'Bills',
  billToday: (name: string) => `${name} is due today`,
  billPast: (name: string) => `${name} is past due`,
  billsToday: (count: number) => `${count} bills due today`,
  billsPast: (count: number) => `${count} bills to pay now`,
  billWasDue: (date: string) => `Was due ${date}`,
  billDueToday: 'Paid it? Mark it here',
  billDueShort: (amount: string, rest: string) => `${amount} short · ${rest}`,
  billsDueShort: (short: number, due: number, amount: string) => {
    if (short === 1) return `1 of them is ${amount} short`;
    return short === due
      ? `Together they’re ${amount} short`
      : `${short} of them are ${amount} short in all`;
  },
  checkEyebrow: 'Autopay',
  checkTitle: (count: number, name: string) =>
    count === 1 ? `Check your ${name} payment` : `Check ${count} payments`,
  checkLine: (count: number) =>
    count === 1
      ? 'Make sure it went through as planned'
      : 'Make sure they went through as planned',
  cancelledTitle: (count: number, name: string) =>
    count === 1 ? `${name} was cancelled` : `${count} subscriptions cancelled`,
  cancelledLine: 'End it in your plan',
  cardEyebrow: 'Card payment',
  cardToday: (name: string) => `${name} is due today`,
  cardIn: (name: string, days: number) =>
    days === 1 ? `${name} is due tomorrow` : `${name} is due in ${days} days`,
  cardPast: (name: string) => `${name} is past due`,
  cardLine: (date: string, amount: string | null, minimum: string | null) => {
    if (amount === null) return `Due ${date}`;
    return minimum === null
      ? `${amount} waiting · due ${date}`
      : `${amount} · ${minimum} · due ${date}`;
  },
  todoEyebrow: (date: string) => `To do from your ${date} pay`,
  todoTitle: (count: number, amount: string | null, isSavings: boolean) => {
    const single = isSavings ? 'Move your savings' : 'Move your money';
    const moves = count === 1 ? single : `${count} moves to make`;
    return amount === null ? moves : `${moves} · ${amount}`;
  },
  todoLine: 'Tick each one once it’s done at your bank',
  todoOneLine: (names: readonly string[], to: string) =>
    `${nameList(names)}, to ${to}`,
  cardMoveEyebrow: 'To do',
  cardMoveTitle: (name: string, amount: string | null) =>
    amount === null ? `Move money for ${name}` : `Move ${amount} for ${name}`,
  cardMoveLine: 'So the payment has what it needs',
  cardMovesTitle: (count: number) => `Move money for ${count} cards`,
  emailEyebrow: 'Email',
  confirmEmailTitle: (provider: string | null) =>
    `Finish forwarding from ${provider ?? 'your email'}`,
  confirmEmailLine: 'One tap on your side and receipts start arriving',
  overdueTitle: (count: number) =>
    count === 1
      ? '1 emailed purchase is waiting'
      : `${count} emailed purchases are waiting`,
  overdueLine: 'Your bank hasn’t shown them yet',
  placeEyebrow: 'Needs a home',
  placeTitle: (count: number) =>
    count === 1 ? '1 purchase to place' : `${count} purchases to place`,
  sortTitle: (count: number) =>
    count === 1 ? '1 thing to place' : `${count} things to place`,
  placeLine: 'They already count. Placing just makes it exact',
  placeAlsoLine: (count: number) =>
    count === 1
      ? 'Plus 1 transfer or deposit to check'
      : `Plus ${count} transfers and deposits to check`,
  shortEyebrow: 'Coming up short',
  fixEyebrow: 'Things to fix',
  fixTitle: (count: number) =>
    count === 1 ? '1 thing to fix' : `${count} things to fix`,
  shortTitle: (name: string, amount: string) => `${name} is ${amount} short`,
  shortOn: (date: string) => `On ${date}`,
  around: (date: string, isBeforePay: boolean) =>
    isBeforePay ? `Around ${date}, before your next pay` : `Around ${date}`,
  shortTimesTitle: (name: string, count: number) =>
    `${name} is short on ${count} paydays`,
  shortTimesLine: (amount: string, date: string) =>
    `First ${amount} on ${date}`,
  overEyebrow: 'Free to Spend',
  overTitle: (amount: string) => `You’re ${amount} past what’s free`,
  overLine: 'See where it went',
  overBack: 'Take some back',
  overBackEnvelopes: 'From an envelope',
  overBackGoals: 'From a goal',
  overBackBills: 'From money set aside for a bill',
  overNothingSet: 'Nothing is set aside to take back',
  coverLine: 'Cover it from Free to Spend',
  coverMore: (line: string, count: number) => `${line} · ${count} more to fix`,
  andMore: (count: number) => `and ${count} more`,
  horizonEyebrow: 'Looking ahead',
  horizonTitle: (name: string, amount: string) =>
    `${name} will be ${amount} short`,
  dueOn: (date: string) => `Due ${date}`,
  soonCardLine: 'Nothing to do yet',
  purchasesEyebrow: 'Since yesterday',
  purchasesTitle: (count: number) =>
    count === 1 ? '1 new purchase' : `${count} new purchases`,
  purchasesLine: (names: readonly string[]) =>
    names.length === 0 ? 'See what came in' : nameList(names),
  doneEyebrow: 'Done for you',
  doneTitle: (count: number) =>
    count === 1 ? 'Did 1 thing for you' : `Did ${count} things for you`,
  doneLine: 'Have a look, or undo any of it',
  accountEyebrow: 'Your accounts',
  unkeptTitle: (count: number) =>
    count === 1
      ? '1 thing isn’t kept anywhere yet'
      : `${count} things aren’t kept anywhere yet`,
  unkeptLine: 'Say which account holds each one',
  nudgeEyebrow: 'Worth a look',
  trackEyebrow: 'Try tracking',
  trackTitle: 'See what each envelope has left',
  trackLine: 'Switch any time',
  rulesEyebrow: 'Shop rules',
  rulesTitle: (count: number) =>
    count === 1
      ? '1 shop rule needs an envelope'
      : `${count} shop rules need an envelope`,
  rulesLine: 'Pick where those purchases go',
  newEyebrow: 'New',
  bankLine: 'See what changed and why',
  settingsMovedTitle: 'Accounts and settings moved',
  settingsMovedLine: 'Find them under the gear',
  askTitle: 'Ask Runway about your money',
  askLine: 'Answers from your plan, on this device',
  draftEyebrow: 'Not finished',
  draftLine: 'Pick up where you left off',
  skippedEyebrow: 'Skipped in setup',
  skippedTitle: (names: readonly string[]) =>
    `${nameList(names)} still ${names.length === 1 ? 'needs an amount' : 'need amounts'}`,
  skippedLine: (count: number) =>
    count === 1
      ? 'Add it so your plan counts it'
      : 'Add them so your plan counts them',
  moreEyebrow: 'Also waiting',
  moreTitle: (count: number) => `${count} more to do`,
  moreLine: (first: string, others: number) =>
    others === 0 ? first : `${first}, and ${others} more`,
  failed: 'That didn’t save. Try again.',
  close: 'Close',
  closed: 'Card closed',
  undo: 'Undo',
  position: (index: number, total: number) => `${index} of ${total}`,
  group: (position: string) => `Card ${position}`,
  step: 'Next card. Arrow keys go either way.',
  rowLabel: 'Waiting on you',
  why: 'Why these cards',
  whyShown: 'Shown',
  whyHidden: 'Not shown',
  coverTitle: (name: string) => `${name} is coming up short`,
  coverAction: (amount: string | null) =>
    amount === null
      ? 'Cover it from Free to Spend'
      : `Cover ${amount} from Free to Spend`,
  coverOther: 'See everything to fix',
  covered: (name: string) => `${name} is covered`,
  lateSheetTitle: (date: string) => `Haven’t seen your ${date} pay`,
  lateSheetLine: 'Pay runs late sometimes. What happened?',
  lateCame: 'It came, I just didn’t say',
  lateCameSub: 'Go through it now',
  lateOtherAccount: 'It went to another account',
  lateOtherAccountSub: 'See the deposit and link it to this pay',
  lateRunning: 'It’s running late',
  lateRunningSub: 'We’ll check again tomorrow',
  lateAsked: 'We’ll check again tomorrow',
  lateNever: 'It’s not coming this time',
  paySkippedEyebrow: (date: string) => `${date} pay skipped`,
  paySkippedCovered: 'Your bills are covered',
  paySkippedShort: (amount: string | null) =>
    amount === null ? 'A bill is still short' : `Bills are ${amount} short`,
  paySkippedLine: 'See what it changed',
  lateNeverSub: 'See what’s already covered',
  customize: 'Customize Home',
  addPick: (name: string) => `Add ${name}`,
  offline: 'Connect to the internet to do this.',
  reconnected: (bank: string) => `${bank} is back`,
} as const;

/** Where a nudge put off before Home had cards is remembered on the device, so it stays put off. */
export const HOME_CARD_DISMISSED_KEYS = {
  priorities: 'runway.prioritiesNudgeDismissed.',
  trackInvite: 'runway.trackInviteDismissed.',
} as const;

/** The rule each kind of card shows on, for the debug list. */
export const HOME_CARD_RULES = {
  paydayToday: 'A pay is dated today and not confirmed',
  payToConfirm: 'A past pay the bank already shows is not confirmed',
  paydayHalf: 'A pay’s three steps were left before Done',
  comingUp:
    'A finished payday listed it as coming up, and it is not paid or past its day',
  payLate: 'A past pay is not confirmed, within the last two weeks',
  paySkipped: 'A pay was marked as not coming and the next one is not here yet',
  reconnect: 'A bank link needs attention',
  billDue: 'A bill or cost is due today or past due and not put off',
  autoCheck: 'Autopay marked a ranged or unpaid bill to check',
  cancelled: 'A cancelled subscription’s bill is still repeating',
  cardDue: 'A card payment with money waiting is due within 3 days or past',
  payMoves: 'The latest confirmed pay still has moves to tick',
  cardMoves: 'A card due soon still has moves to make',
  emailConfirm: 'A forwarding confirmation the server could not accept',
  emailOverdue: 'Emailed purchases the bank has not shown in time',
  over: 'More is set aside or spent than there is',
  planRoom: 'What repeats in a usual month asks more than the pay that repeats',
  roomFits: 'Find some room was used and the plan now fits its pay',
  fix: 'The plan runs short, or something else in Things to fix',
  horizonShort: 'A Horizon cost due soon is not covered',
  purchasesToPlace: 'Purchases in Needs a home (Track and Link)',
  more: 'More than seven cards wait on you',
  payComing: 'A pay lands tomorrow or in two days',
  skipped: 'Setup picks left without an amount and not in the plan',
  cardSoon: 'A card payment with money waiting is due in 4 to 7 days',
  purchasesSince: 'Purchases dated yesterday or today (Track and Link)',
  doneForYou: 'Something was done for you and not seen',
  mainAccount: 'Two or more accounts and no main account',
  unkept: 'Items are not kept in any account, and the main account is set',
  rules: 'A shop rule points at an envelope that is gone (Link)',
  draft: 'A new item’s unsaved form is kept on this device',
  priorities: 'Three or more items all have the default priority',
  horizonNudge: 'A goal with a far date could use Horizon',
  trackInvite: 'A Plan person has confirmed a pay and never tracked',
  bankBacked: 'Free to Spend started coming from the bank and was not read',
  settingsMoved: 'Set up before the new first-time setup',
  askRunway: 'Ask Runway has never been opened',
} as const;

export const SETUP_FLOW_WORDS = {
  back: 'Back',
  progress: (section: number, total: number) => `Step ${section} of ${total}`,
  more: 'More setup options',
  startOver: 'Start over',
  startOverTitle: 'Start over?',
  startOverMessage:
    'Your answers so far are cleared. Your plan is not changed.',
  next: 'Next',
  signIn: 'Sign in with Google',
  questionsInstead: 'Answer a few questions instead',
  welcomeTitle: 'Let\u2019s make payday feel a little lighter',
  welcomeBody:
    'Runway gives each pay a job: the essentials first, then future you, then the fun stuff.',
  welcomeWays: 'Here are two ways to start.',
  questions: 'Answer a few questions',
  questionsSub: 'One at a time, about two minutes',
  budget: 'Start from your budget',
  budgetSub: 'A spreadsheet, a PDF or pasted notes',
  pickUp: 'Pick up where you left off',
  haveAccount: 'Already use Runway? Sign in',
  stepNames: {
    welcome: 'Welcome',
    budget: 'Your budget',
    use: 'How you use Runway',
    bank: 'Your bank',
    payKind: 'How your pay arrives',
    pay: 'Your pay',
    payday: 'Your next payday',
    first: 'What comes first',
    amounts: 'The amounts',
    have: 'What you have today',
    paycheck: 'Your first paycheck',
    track: 'Tracking',
  },
  budgetSignInTitle: 'Sign in to read your budget',
  budgetSignInBody:
    'Reading a budget needs an account. Your answers come with you.',
  useTitle: 'How would you like to use Runway?',
  useNote: 'You can change this any time in Settings.',
  plan: 'Plan',
  planSub: 'Plan each paycheck. Nothing is tracked.',
  track: 'Track',
  trackSub: 'Plan, and add what you buy by hand.',
  link: 'Link',
  linkSub: 'Your bank fills in pay and purchases.',
  chosen: 'Chosen',
  bankTitle: 'Link the account your pay goes into',
  bankBody: 'Runway looks through it for your pay and your bills.',
  bankLink: 'Link your bank',
  bankSignInBody:
    'Linking a bank needs an account. Your answers come with you.',
  bankOffline: 'Linking a bank needs a connection.',
  bankFailed: 'This did not open. Try again.',
  bankLooking: 'Looking through your account',
  bankFoundTitle: 'Here\u2019s what we found',
  bankNothingTitle: 'Nothing found yet',
  bankNothingBody: 'We did not spot your pay or bills in that account.',
  bankFoundPay: (amount: string, how: string) => `Your pay: ${amount} ${how}`,
  bankFoundBill: (name: string, amount: string, due: string) =>
    `${name}: ${amount}, next due ${due}`,
  bankRight: 'That\u2019s right',
  bankSkip: 'Continue without linking',
  bankGoOn: 'Continue',
  bankOpening: 'Opening',
  payKindTitle: 'How does your pay usually arrive?',
  steady: 'About the same each time',
  steadySub: 'A salary or steady hours',
  varies: 'It changes',
  variesSub: 'Hours go up and down',
  monthly: 'Once a month',
  monthlySub: 'Like a school or city job',
  steadyTitle: 'How much is a usual paycheck?',
  variesTitle: 'What do a low paycheck and a high paycheck look like?',
  monthlyTitle: 'Paid once a month? We\u2019ll still help every week.',
  steadyLabel: 'A usual paycheck',
  lowLabel: 'low',
  highLabel: 'high',
  monthlyLabel: 'Monthly pay',
  variesLabel: 'Your paychecks',
  takeHome: 'What lands in your bank, after taxes.',
  variesNote:
    'We plan on the low one, so a slow week never breaks your plan. Anything extra goes to Free to Spend.',
  unsure: 'Not sure of your range?',
  unsureSub: 'Work it out from your rate and hours',
  whichDay: 'Which day is payday?',
  lastDay: 'Last day',
  firstDay: 'The 1st',
  fifteenth: 'The 15th',
  other: 'Other',
  dayOfMonth: 'Day of the month',
  needPay: 'Type your pay first',
  needHigh: 'The high one can\u2019t be under the low one',
  needDay: 'Pick your payday',
  hoursTitle: 'Work it out from your hours',
  hoursBody: 'Your rate times the hours you might work in a week.',
  howPaid: 'How often are you paid?',
  rate: 'Hourly rate',
  fewest: 'Fewest hours a week',
  most: 'Most hours a week',
  reaches: 'How much reaches your bank?',
  keepAll: 'All of it',
  keep85: 'About 85%',
  keep80: 'About 80%',
  hoursResult: (low: string, high: string) =>
    `About ${low} to ${high} a paycheck`,
  hoursResultOne: (amount: string) => `About ${amount} a paycheck`,
  hoursNote: 'Your pay stub shows what comes out for taxes and benefits.',
  useRange: 'Use this range',
  hoursMissing: 'Add how often, your rate and both hours first',
  paydayTitle: 'When is your next payday?',
  paydayLabel: 'Next payday',
  howOften: 'How often?',
  everyWeek: 'Every week',
  everyOther: 'Every other week',
  twiceMonth: 'Twice a month',
  onceMonth: 'Once a month',
  whoPays: 'Who pays you? (optional)',
  needDate: 'Pick your next payday',
  needOften: 'Choose how often',
  firstTitle: 'What has to be paid first?',
  lanes: {
    must: 'The essentials. Paid first.',
    should: 'For future you. Next in line.',
    want: 'The fun stuff. Gives a little when pay is light.',
  },
  addOwn: 'Add your own',
  nameLabel: 'Name',
  add: 'Add it',
  needPick: 'Choose at least one',
  alreadyThere: 'That one is already on your list.',
  moveTo: (lane: string) => `Move to ${lane}`,
  removeIt: 'Remove it',
  removeTitle: (name: string) => `Remove ${name}?`,
  removeMessage: 'What you entered for it goes too.',
  amountTitle: (name: string) => `How much is ${name}?`,
  monthlyBillTitle: (name: string) => `How much is ${name} a month?`,
  debtTitle: (name: string) => `What’s your monthly ${name} payment?`,
  envelopeTitle: (name: string) => `How much for ${name}?`,
  countOf: (at: number, total: number) => `${at} of ${total}`,
  amount: 'Amount',
  amountLabel: (name: string) => `Amount for ${name}`,
  dueOn: 'Due on',
  otherDay: 'Other day',
  each: 'How often?',
  eachPay: 'Each paycheck',
  eachMonth: 'Each month',
  eachRhythm: {
    weekly: 'Every week',
    every2Weeks: 'Every other week',
    twiceMonthly: 'Twice a month',
    yearly: 'Every year',
  },
  nextDue: (day: string) => `Next due ${day}`,
  skip: 'Skip for now',
  needAmount: 'Type an amount, or skip it',
  needDue: 'Pick the day it\u2019s due',
  haveTitle: 'How much is in your account today?',
  haveLabel: 'In your account today',
  haveNote: 'It sets where your plan starts.',
  needHave: 'Type an amount, or skip it',
  paycheckTitle: (day: string) => `Here\u2019s your ${day} paycheck, planned`,
  paycheckWaiting: 'Your first paycheck',
  rangeNote: 'Planned on your low pay. Anything extra goes to Free to Spend.',
  freeName: 'Free to Spend',
  freeSub: 'All yours',
  barLabel: 'How this paycheck is split',
  short: (amount: string, name: string) => `${amount} short for ${name}`,
  dueBefore: (name: string, day: string) =>
    `${name} is due ${day}, before this pay.`,
  shortAll: (amount: string) => `This pay is ${amount} short`,
  shortNames: (names: readonly string[]) =>
    names.length === 2
      ? `${names[0]} and ${names[1]}`
      : `${names[0]}, ${names[1]} and ${names.length - 2} more`,
  lesser: (names: readonly string[]) =>
    names.length === 1
      ? `${names[0]} gets less from this pay`
      : `${SETUP_FLOW_WORDS.shortNames(names)} get less from this pay`,
  alsoLesser: (names: readonly string[]) =>
    names.length === 1
      ? `${names[0]} also gets less.`
      : `${SETUP_FLOW_WORDS.shortNames(names)} also get less.`,
  alsoLesserNext: 'Change an amount now, or sort it out from Home.',
  lesserNext: 'You can change an amount now, or later in Plan.',
  lesserLater: 'You can change an amount later in Plan.',
  shortNext: 'Change an amount, or keep going and sort it out from Home.',
  shortLater: 'You can sort it out from Home.',
  shortCovered:
    'Your account has enough to cover it. You can do that from Home.',
  leftOutTitle: 'Not in your plan yet',
  leftOutNote:
    'These are left out until they have an amount. You can add them on Plan any time.',
  leftOutMore: (count: number) => `${count} more`,
  leftOutFewer: 'Show fewer',
  noPay: 'Add your pay and payday to see your paycheck.',
  addPay: 'Add your pay',
  looksGood: 'Looks good',
  signInKeep: 'Sign in to keep this',
  saving: 'Saving',
  goHome: 'Go to Home',
  previewDone: 'Preview: nothing was saved',
  saveOffline: 'Saving your plan needs a connection. Your answers are kept.',
  notReady: 'Your plan is still loading. Try again in a moment.',
  saveFailed: 'This did not save. Nothing was changed. Try again.',
  partlySaved: 'Part of your plan was saved. Try again to finish it.',
  waitingTitle: 'Use the answers from this browser?',
  waitingBody: (day: string) =>
    `Someone filled in this setup here on ${day}, before you signed in. If that was you, carry on with them.`,
  waitingOwn: 'They would replace what your account has so far.',
  waitingTake: 'Use these answers',
  waitingDrop: 'No, leave them out',
  leftOver:
    'You already have a plan here, so we opened it. The answers you just typed weren’t added.',
  trackInstead: 'No bank was linked, so your plan starts with Track.',
  linkNotOpen:
    'Bank linking isn’t open for your account yet, so you’ll add purchases yourself. The rest works the same.',
  unrecorded: (names: string) =>
    `What you have set aside for ${names} was not recorded. Set it from its row in Plan.`,
  trackTitle: 'One more thing: tracking',
  trackBody:
    'When you buy something, add it here. Each envelope then shows what\u2019s left, so you always know where you stand. Want to try one from today?',
  addToday: 'Add something from today',
  later: 'Maybe later',
  left: (name: string) => `Left in ${name}`,
  added: 'Added. Here\u2019s where you stand.',
  addedFree: 'It’s counted against your Free to Spend.',
  wasBefore: (amount: string) => `${amount} before this`,
  freeIsToday:
    'This is the money in your account today. Your next pay adds to it.',
  addAnother: 'Add another',
  debugCaption: 'For debugging',
  walkRow: 'Walk the new setup',
  walkSub: 'Every page, with nothing saved',
  answersRow: 'Setup answers so far',
  answersSub: 'What the setup has kept',
} as const;

export const MONEY_CHART_WORDS = {
  overTime: 'All your money over time',
  young: 'The line appears once there’s a little history.',
  all: 'All money',
  range: 'How far back',
  past: 'Past',
  hidden: 'Show amounts',
  today: 'Today',
  on: 'On',
  expected: 'Expected',
  since: 'since',
  sinceStart: 'since you started',
  up: 'Up',
  down: 'Down',
  same: 'No change',
  lowest: 'Lowest',
  aheadHelp:
    'The solid line is what happened. The dotted line is where your plan takes it over the next year: the pay you expect, the bills due, and what your envelopes get, counted as spent the day they get it.',
  allHelp:
    'Up to today, All money is everything you hold: Free to Spend plus what your envelopes, goals, bills and cards hold.',
  endsHelp: (on: string) =>
    `The dotted line stops at your last income day, ${on}, since your plan has no pay after it. Bills due after it aren't counted.`,
} as const;

/** Days of history before the money chart draws a line, so a near-flat start never shows. */
export const MONEY_CHART_MIN_DAYS = 14;

export const HISTORY_WORDS = {
  updating: 'Updating your history',
  updatingBody:
    'Runway is adding up your earlier months so your figures open quickly. Nothing is changed or lost.',
  failed:
    'Your history could not be updated right now. Nothing has been changed or lost.',
  tryAgain: 'Try again',
} as const;

export const START_AMOUNTS_WORDS = {
  cashLabel: 'Money not in a goal or envelope',
  cashHint:
    "What's in your account apart from what your goals and envelopes hold.",
  goals: 'What each goal holds',
  horizon: 'What each Horizon item holds',
  envelopes: 'What each envelope holds',
  bills: 'Already put aside for bills',
  total: 'Total in your account',
  offline:
    'Saving where things stand needs a connection. Nothing was saved. Try again when you are back online.',
} as const;

/** A receipt photo's size cap after it has been shrunk, the most on one purchase, and the longer edge it is shrunk to. */
export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;
export const MAX_RECEIPTS_PER_PURCHASE = 10;
export const RECEIPT_MAX_DIMENSION = 2400;

export const SPEND_WORDS = {
  savedTitle: 'Saved',
  saving: 'Saving…',
  notSaved: (amount: string) => `Your ${amount} purchase did not save.`,
  savedWorking: 'Working out what’s left…',
  savedLeft: (name: string, amount: string) => `${name} has ${amount} left.`,
  savedOver: (name: string, amount: string) => `${name} is ${amount} over.`,
  savedFree: (amount: string) => `Free to Spend is ${amount}.`,
  savedOnly: 'Your purchase is saved.',
  savedDone: 'Done',
  addAnother: 'Add another',
  title: 'Purchases',
  since: (day: string) => `Since ${day}`,
  span: (from: string, to: string) => `${from} to ${to}`,
  doors: (names: readonly string[]) => {
    const joined = joinNames(names);
    return joined.charAt(0).toUpperCase() + joined.slice(1);
  },
  moreLabel: 'More',
  moreSub: (hasRules: boolean) =>
    hasRules ? 'Change, rules and remove' : 'Change and remove',
  inEnvelope: (name: string) => `In ${name}`,
  splitAcross: (count: number) => `Split across ${count} envelopes`,
  changeEnvelope: 'Change the envelope',
  splitTile: 'Split',
  receiptTile: 'Receipt',
  groupTile: 'Group',
  bankName: (name: string) => `On your statement as ${name}`,
  newPurchase: 'Add a purchase',
  addShort: 'Add',
  andMore: (first: string, count: number) => `${first} · +${count} more`,
  envelopeAdd: 'Add a purchase',
  sheetTitle: 'Purchase',
  refundSheetTitle: 'Refund',
  empty: 'Nothing spent yet.',
  loading: 'Getting your purchases.',
  search: 'Search purchases',
  noMatch: 'No purchase matches that.',
  showMore: (count: number) => `Show ${count} more`,
  all: 'All',
  amount: 'Amount',
  refundAmount: 'Amount refunded',
  envelope: 'Envelope',
  day: 'Day',
  merchant: 'Merchant',
  merchantPlaceholder: 'Safeway',
  addMerchant: 'Add a merchant',
  label: 'Label',
  labelPlaceholder: "Mom's birthday dinner",
  addLabel: 'Add a label',
  note: 'Note',
  notePlaceholder: 'Split with Sam, paid back Friday',
  addNote: 'Add a note',
  link: 'Link',
  linkPlaceholder: 'Paste an order page or receipt link',
  addLink: 'Add a link',
  needsWebLink: 'Enter a web link, or remove it.',
  groupHint: 'Adds up a trip’s purchases.',
  group: 'Group',
  groupPlaceholder: 'Chicago trip',
  addGroup: 'Add to a group',
  newGroup: 'New group',
  groupLabel: 'Which group?',
  goneGroup: 'a removed group',
  groupHead: 'Group',
  groups: 'Groups',
  groupsCount: (count: number) =>
    `${count} ${count === 1 ? 'group' : 'groups'}`,
  groupsSearch: 'Search groups',
  groupsNoMatch: 'No group has that name.',
  groupsLoading: 'Getting your groups.',
  groupsFailed: 'Your groups could not be read.',
  groupsNoPurchases: 'No purchases yet',
  renameGroup: 'Rename the group',
  renameGroupTitle: 'Rename the group',
  renameSave: 'Save the name',
  removeGroup: 'Remove the group',
  removeGroupTitle: 'Remove this group?',
  removeGroupMessage:
    'The purchases stay where they are. Only the group goes, and its total with it.',
  removeGroupConfirm: 'Remove the group',
  groupRemoved: 'Group removed.',
  groupAdded: (name: string) => `Added to ${name}.`,
  groupTakenOut: (name: string) => `Taken out of ${name}.`,
  takeOutOfGroup: 'Take this purchase out',
  groupRenamed: 'Group renamed.',
  groupRemoveOffline:
    'You’re offline, so the group is still here. Remove it once you’re back online.',
  groupFailed: 'The group could not be saved. Nothing was changed.',
  groupOffline: 'You are offline, so nothing was changed.',
  groupGone: 'That group is no longer here.',
  groupLoading: 'Getting the group.',
  receipt: 'Receipt',
  receipts: 'Receipts',
  addReceipt: 'Add a receipt',
  addReceiptPhoto: 'Add a receipt photo',
  takeReceiptPhoto: 'Take a receipt photo',
  takePhoto: 'Take a photo',
  chooseFromGallery: 'Choose from gallery',
  readReceipt: 'Read a receipt',
  readReceiptSends:
    "Runway sends this photo to an AI service to read the total, the store, the day and the items. Nothing is saved until you add the purchase. The photo is kept as the purchase's receipt.",
  readReceiptChoose: 'Choose a photo',
  readReceiptChooseAnother: 'Choose another photo',
  readReceiptReading: 'Reading the receipt…',
  readReceiptEmpty:
    'Nothing could be read from that photo. Try a clearer one, or type it in.',
  items: 'Items',
  itemCount: (count: number) => (count === 1 ? '1 item' : `${count} items`),
  itemsHint: 'One item to a line, with its price after two spaces.',
  showAllItems: 'Show all',
  showFewerItems: 'Show fewer',
  purchaseActionsCaption: 'This purchase',
  receiptPhotos: (count: number) =>
    count === 1 ? '1 photo' : `${count} photos`,
  chooseReceipts: 'Choose photos',
  receiptLimit: (max: number) => `A purchase holds up to ${max} receipts.`,
  receiptNotImage: 'Only photos and screenshots can be added.',
  receiptTooBig: 'That one is too large to keep, even shrunk. Try another.',
  receiptOpenFailed: 'The receipt did not open.',
  receiptAdding: 'Adding the receipt.',
  receiptOpening: 'Opening the receipt.',
  receiptHidden: 'Show amounts to see it',
  receiptHiddenFullScreen: 'Hidden with your amounts',
  removeReceiptFile: 'Remove photo',
  removeAllReceiptFiles: 'Remove all',
  receiptsHeld: (count: number) =>
    `${count === 1 ? '1 receipt is' : `${count} receipts are`} kept on the purchase.`,
  receiptsLoadFailed:
    'Receipts did not load. Reopen the purchase to try again.',
  receiptFormat:
    "That photo's format can't be shown here. Try a screenshot or a JPEG.",
  receiptOffline: "You're offline. Nothing was added.",
  receiptOfflineAfterSave:
    "Saved. You're offline, so the receipts did not upload. Add them from the purchase.",
  receiptsLeftBehind: (failed: number, total: number) =>
    `Saved. ${failed} of ${total} receipt${total === 1 ? '' : 's'} did not upload. Add ${failed === 1 ? 'it' : 'them'} from the purchase.`,
  receiptsRemovedWithPurchase: (count: number) =>
    `Its ${count} receipt${count === 1 ? ' is' : 's are'} deleted too.`,
  receiptsLeftWithPurchase:
    'The purchase was removed, but its receipts could not be. They are deleted with the plan.',
  receiptAdded: (count: number) =>
    count === 1 ? 'Receipt added' : 'Receipts added',
  receiptAddFailed: 'The receipt did not upload. Nothing was changed.',
  viewReceipt: 'View this receipt',
  openReceiptFullScreen: 'Open the receipt full screen',
  previousReceipt: 'Previous receipt',
  nextReceipt: 'Next receipt',
  receiptPosition: (at: number, total: number) => `${at} of ${total}`,
  addAnotherReceipt: 'Add another',
  downloadReceipt: 'Download',
  removeReceipt: 'Remove this receipt',
  removeReceiptTitle: 'Remove this receipt?',
  removeReceiptMessage: 'The receipt is deleted for good. The purchase stays.',
  receiptRemoved: 'Receipt removed',
  receiptRemoveFailed: 'The receipt did not remove. Nothing was changed.',
  receiptDownloadName: 'receipt.webp',
  moreDetails: 'More',
  removeDetail: 'Remove',
  markRefund: 'This is a refund',
  unmarkRefund: 'Not a refund',
  split: 'Split between envelopes',
  unsplit: 'Not split',
  splitLabel: 'Split',
  splitEvenly: 'Split evenly',
  splitDone: 'Done',
  refundOf: 'Refund of',
  noOriginal: 'Not tied to a purchase',
  pickOriginal: 'Which purchase is it for?',
  returnsTo: 'Goes to',
  refundGoesTo: (where: string, purchase: string) =>
    `${where} · refund of ${purchase}`,
  freeToSpend: 'Free to Spend',
  add: 'Add',
  needsAmount: 'Enter the amount.',
  needsEnvelope: 'Pick the envelope.',
  needsReturnTo: 'Pick where the refund goes.',
  needsDay: 'Pick a day you were tracking, not one ahead.',
  needsShares: 'Say how much each envelope takes.',
  needsTwo: 'Pick at least two envelopes.',
  offline: 'This needs a connection. Nothing was saved.',
  detailTitle: 'Purchase',
  refundTitle: 'Refund',
  cashOrTyped: 'No card or account',
  notCounted: 'Not counted',
  edit: 'Change this purchase',
  save: 'Save',
  removeLabel: 'Remove purchase',
  removeTitle: 'Remove this purchase?',
  removeConfirm: 'Remove',
  notFound: 'That purchase is no longer here.',
  changedElsewhere:
    'This purchase changed on another device. Open it again to see the latest.',
  belowRefunds: 'Refunds already returned more than that.',
} as const;

export const ENVELOPE_SPEND_WORDS = {
  addSub: 'Something you bought with this envelope.',
  listSub: 'Everything spent from it.',
  checkSub: 'Nothing is spent.',
} as const;

export const CHECK_WORDS = {
  title: 'Check an amount',
  open: 'Check an amount',
  envelope: 'Envelope',
  chooseTitle: 'Which envelope?',
  amount: 'Amount',
  prompt: 'Nothing is spent or moved.',
  promptChosen: 'Nothing is spent or moved.',
  noEnvelopes: 'Add an envelope to check an amount against it.',
  hidden: 'Show amounts to see how it fits.',
} as const;

export const BALANCE_CHECK_WORDS = {
  title: 'Check balance',
  open: 'Check your balance',
  openSub: 'Compare your bank with Runway',
  question: 'What does your account hold now?',
  amount: 'Account balance',
  hint: 'Checking changes nothing.',
  counts: 'Runway counts',
  onHand: 'on hand',
  match: 'They match.',
  less: (amount: string) =>
    `Your account has ${amount} less than Runway counts.`,
  more: (amount: string) =>
    `Your account has ${amount} more than Runway counts.`,
  onCards: (amount: string) =>
    `This includes ${amount} waiting to be paid on cards, which is still in your account.`,
  causesCaption: 'What can cause it',
  lessCauses: [
    'A purchase or card payment not added yet',
    'A fee, or a transfer out',
  ],
  moreCauses: [
    "Money that arrived but isn't confirmed on its income day",
    'Interest, a refund or a transfer in',
  ],
  addPurchase: 'Add a purchase',
  openDays: 'See your income days',
  laterFix:
    'A balance from before this can be fixed by correcting the income day or bill payment it came from.',
  tooLarge: 'Enter what the account holds now.',
  showToCompare: 'Show amounts to see how they compare',
  notSet:
    'Runway does not know what you started with yet, so there is nothing to compare. Say where things stand first.',
  loading: 'Getting your plan.',
} as const;

/** What "Start from your budget" takes and keeps from the documents, told to the reader and enforced on its answer. */
export const BUDGET_LIMITS = {
  files: 5,
  bytes: 10 * 1024 * 1024,
  /** Characters kept from one text document or the pasted text. */
  textChars: 40_000,
  items: { incomes: 10, bills: 40, envelopes: 30, goals: 15 },
  notRead: 20,
  notReadChars: 140,
  fileNameChars: 80,
  /** The most one amount can hold, in cents. */
  maxCents: 999_999_999,
} as const;

export const BUDGET_TEXT_EXTENSIONS = ['csv', 'tsv', 'txt', 'md'] as const;
export const BUDGET_ACCEPT = '.csv,.tsv,.txt,.md,.pdf';
export const BUDGET_PASTED_NAME = 'Pasted text';

const BUDGET_SENT_LINE =
  "Your documents are sent to an AI to read and aren't kept. Nothing is added until you add it.";

export const BUDGET_WORDS = {
  ask: 'Bring your budget',
  help: `Pick up to 5 files, or paste text. ${BUDGET_SENT_LINE}`,
  tabsHint: 'Export each tab as a CSV and pick them together.',
  chooseFiles: 'Choose files',
  chooseMore: 'Choose more files',
  accepts: 'Spreadsheet, text or PDF',
  pasteLabel: 'Or paste text',
  pastePlaceholder: 'Paste rows from a spreadsheet, or notes about your budget',
  removeFile: (name: string) => `Remove ${name}`,
  read: 'Read my budget',
  needInput: 'Choose a file or paste some text first.',
  reading: (files: number, hasText: boolean) =>
    files === 0
      ? 'Reading your text'
      : `Reading ${files} ${files === 1 ? 'file' : 'files'}${hasText ? ' and your text' : ''}`,
  tooMany: `Only ${BUDGET_LIMITS.files} files can be read at once; the rest weren't added.`,
  tooBig: `Those files are over ${BUDGET_LIMITS.bytes / 1024 / 1024} MB together. Remove one, or export a smaller range.`,
  wrongType: (names: string[]) =>
    `${names.join(', ')} ${names.length === 1 ? 'is' : 'are'} not a CSV, TSV, text, Markdown or PDF file, so ${names.length === 1 ? 'it was' : 'they were'} skipped.`,
  failSubject: 'budget',
  failFallback: 'start fresh instead',
  unreadable: "We couldn't read that. Try again.",
  nothingFound:
    'We could not find any income, bills, envelopes or goals in that. Try another file or some pasted text, or start fresh.',
  reviewAsk: 'Here is what we found',
  income: 'Income',
  bills: 'Bills',
  envelopes: 'Envelopes',
  goals: 'Goals',
  needs: (parts: string[]) =>
    `Needs ${parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`}`,
  needsParts: {
    amount: 'an amount',
    target: 'a target amount',
    often: 'how often it arrives',
    schedule: 'a next date',
    repeats: 'how often it repeats',
    due: 'a due date',
  } as Record<string, string>,
  disagree: 'Two files disagree',
  disagreeAgain: 'A new file disagrees',
  needsLook: 'Needs a look',
  versionSays: (file: string, what: string) => `${file} says ${what}`,
  useThis: 'Use this',
  chooseVersion: 'The files give different answers. Which one is right?',
  chooseVersionAgain:
    'A file you added disagrees with your choice. Which one is right?',
  showToCompare: 'Show amounts to compare',
  goalMonthly: (amount: string) => `The document says ${amount} a month`,
  noIncome: 'No income found in your documents. Add it next.',
  documentSays: (cadence: string) => `The document says ${cadence}`,
  documentSaysAmount: (amount: string, cadence: string) =>
    `The document says ${amount} ${cadence}`,
  cadenceRow: (cadence: string, needs: string) =>
    `${cadence.charAt(0).toUpperCase()}${cadence.slice(1)} in the document · ${needs.charAt(0).toLowerCase()}${needs.slice(1)}`,
  needsMonthlyAmount: 'a monthly amount',
  yourChoice: 'Your choice',
  goalOf: (target: string) => `of ${target}`,
  amountPerCadence: (amount: string, cadence: string) =>
    `${amount} ${cadence === 'yearly' ? 'a year' : cadence}`,
  amountAMonth: (amount: string) => `${amount} a month`,
  monthlyOffer: (amount: string) => `Use ${amount} a month`,
  sheetKind: {
    income: 'Suggested income',
    bill: 'Suggested bill',
    envelope: 'Suggested envelope',
    goal: 'Suggested goal',
  } as const,
  removedRow: (count: number) => `Removed items (${count})`,
  removedTitle: 'Removed items',
  restore: 'Restore',
  restoreLabel: (name: string) => `Restore ${name}`,
  envelopeHolds: (amount: string) => `Holds ${amount}`,
  dueLaterNote: (count: number) =>
    count === 1
      ? 'One bill has no due date yet. Add it later from the plan.'
      : `${count} bills have no due date yet. Add them later from the plan.`,
  needDetailsShort: (count: number) =>
    `${count} ${count === 1 ? 'needs' : 'need'} a look`,
  openToChange: 'Check or change it',
  removeOne: 'Remove',
  changeFor: 'Change its group',
  forSomethingElse: 'It goes in a new group',
  changePayer: 'Change who pays it',
  forActions: (name: string) => `Change ${name}`,
  takeOut: 'Take these out',
  tookOut: (count: number, name: string) => `Took ${count} out of ${name}`,
  /** The rest of a line whose parts don't add up to its amount: "Other subscriptions". */
  restOf: (label: string) =>
    `Other ${/^\p{Lu}\p{Ll}/u.test(label) ? `${label.charAt(0).toLowerCase()}${label.slice(1)}` : label}`,
  moveTo: (kinds: string[]) => `Make it ${kinds.join(' or ')}`,
  moveAsk: 'Where does it belong?',
  moveKinds: {
    bill: {
      label: 'A bill',
      article: 'a bill',
      help: 'One set amount, charged on a day',
    },
    envelope: {
      label: 'An envelope',
      article: 'an envelope',
      help: 'Money you spend bit by bit over the month',
    },
    goal: {
      label: 'A goal',
      article: 'a goal',
      help: 'Money you save up toward something',
    },
  } as const,
  moved: (name: string, kind: string) => `${name} is ${kind} now`,
  movedDropped: (hadTarget: boolean, hadSaved: boolean) =>
    hadTarget && hadSaved
      ? "Its target and what's saved aren't kept."
      : hadTarget
        ? "Its target isn't kept."
        : hadSaved
          ? "What's saved isn't kept."
          : '',
  undo: 'Undo',
  renameDone: 'Done',
  leaveTitle: 'Go back?',
  leaveMessage: 'What was read is dropped.',
  freshInstead: 'Start fresh instead',
  stopTitle: 'Stop reading?',
  stopMessage:
    'Your budget is still being read. If you stop, nothing is added.',
  stopConfirm: 'Stop',
  stopCancel: 'Keep waiting',
  tabsTitle: 'A spreadsheet with several tabs?',
  notReadRow: (count: number) =>
    `${count} ${count === 1 ? 'thing' : 'things'} we could not read`,
  addAnother: 'Add another file',
  addAnotherBody: (left: number) =>
    `${left} more ${left === 1 ? 'file' : 'files'} can be added.`,
  notReadTitle: 'What we could not read',
  sourcePrefix: 'From',
  planAdd: 'Use these',
  planFailed: 'None of this was added. Nothing was changed.',
  notReady: 'Your plan is still opening. Try again in a moment.',
  cutText: (file: string, chars: number) =>
    `Only the first ${chars.toLocaleString()} characters of ${file} were read.`,
  partialAdded: (added: number, total: number) =>
    `Added ${added} of ${total}. Try again for the rest.`,
  nothingNew: (files: number) =>
    `Nothing new in ${files === 0 ? 'that text' : files === 1 ? 'that file' : 'those files'}.`,
  alreadyRead: (names: string[]) =>
    `${names.join(', ')} ${names.length === 1 ? 'was' : 'were'} already read, so ${names.length === 1 ? 'it was' : 'they were'} skipped.`,
  cutItems: (count: number, label: string, kept: number) =>
    `Kept the first ${kept} ${label}; ${count} left out.`,
  dateTooFar: (name: string) =>
    `${name}'s date is too far out, so it has none.`,
  empty: 'Nothing is left to add.',
} as const;

/** The daily push sends between these hours; the shared sender drops anything from 10 pm to 8 am. */
export const NOTIFY_FIRST_HOUR = 8;
export const NOTIFY_LAST_HOUR = 21;
export const DEFAULT_NOTIFY_HOUR = 19;

/** Longest a new bank or email charge waits for the server's sort before Needs a home lists it anyway. */
export const SORT_WAIT_MS = 10 * 60_000;
/** Opening or returning to the app asks the banks for their latest figures, unless this device asked this recently. */
export const FRESH_ASK_GAP_MS = 2 * 60_000;
/** While the app stays in front, the banks are asked again this often. */
export const FRESH_ASK_EVERY_MS = 5 * 60_000;
/** A bank figure this recent wears the "just updated" dot. */
export const FRESH_DOT_MS = 5 * 60_000;

export const NOTIFY_WORDS = {
  rowLabel: 'Notifications',
  rowOff: 'Off',
  rowOn: (hour: string) => `Purchases waiting, at ${hour}`,
  rowOnDeviceOff: (hour: string) => `On at ${hour}, not on this device`,
  sectionCaption: 'Reminders',
  group: 'Daily reminder',
  switchLabel: 'Purchases waiting for a home',
  switchHelp: 'Once a day, only when something is waiting.',
  hourLabel: 'Remind me at',
  zone: (abbreviation: string) => `Your time zone: ${abbreviation}`,
  zoneSaved: (abbreviation: string) => `Set in ${abbreviation} time`,
  switchZone: (abbreviation: string) => `Use ${abbreviation}`,
  dismissed:
    'Nothing changed. Allow notifications when your browser asks, then switch this on again.',
  saveFailed: 'That did not save. Nothing was changed.',
  deviceOff: 'Not on this device yet',
  deviceOffSub: 'Turn on for this device',
} as const;

export const WALLET_CARD_WORDS = {
  sectionCaption: 'Google Wallet',
  rowLabel: 'Wallet card',
  rowOff: 'Off',
  rowOn: 'On · updates in a minute or two',
  intro:
    'Your Free to Spend and envelopes on a card in Google Wallet on Android, so you can check before you buy.',
  introPlan:
    'Your Free to Spend and envelopes on a card in Google Wallet on Android.',
  frontCaption: 'On the front',
  frontFreeToSpend: 'Free to Spend',
  frontPins: 'Your pinned envelopes',
  frontNeeds: 'Bills to pay and cards due soon, or how many purchases are new',
  frontNeedsPlan: 'Bills to pay',
  changeFront: 'Pin or unpin an envelope from its sheet to change the front.',
  updateTiming: 'A change reaches the card in a minute or two.',
  backCaption: 'On the back',
  backCards: 'Your card total and what’s due',
  backAllMoney: 'All your money, as one total',
  backOtherEnvelopes: 'Your other envelopes',
  backNextMoney: 'When money next comes in',
  backLink: 'A link to open Runway',
  privacyLabel: 'What Google keeps',
  privacyTitle: 'What Google keeps',
  privacy:
    'Google keeps a copy of these amounts, your account balances included, and the names your envelopes, cards and accounts have in Runway, with the bank’s name and account numbers taken out. Never your stores. Anyone who opens your Wallet can see them.',
  add: 'Add to Google Wallet',
  open: 'Open in Google Wallet',
  turnOff: 'Turn off the card',
  turnOffSub: 'Runway stops updating it',
  confirmTitle: 'Turn off the Wallet card?',
  confirmMessage:
    'Runway stops updating it and Google blanks its figures. Google keeps it under Expired passes until you remove it there.',
  confirmText: 'Turn off the card',
  working: 'Working…',
  addFailed:
    'The card could not be added. Check your connection and try again.',
  removeFailed:
    'The card could not be turned off. Check your connection and try again.',
} as const;

/** A landing on Spend stamps the plan at most this often. */
export const SPEND_SEEN_MIN_GAP_MS = 60_000;

export const ALERT_WORDS = {
  row: 'Alerts',
  rowEmpty: 'No alerts yet',
  rowCount: (count: number) => `${count} ${count === 1 ? 'alert' : 'alerts'}`,
  rowNext: (count: string, next: string) => `${count} · next ${next}`,
  rowDeviceOff: (summary: string) => `${summary} · off on this device`,
  title: 'Alerts',
  freeTitle: 'Free to Spend alerts',
  freeHelp: 'A nudge when Free to Spend drops to an amount you pick.',
  freeNudge: 'A nudge at amounts you pick',
  envelopeTitle: (name: string) => `${name} alerts`,
  empty: 'No alerts yet',
  add: 'Add an alert',
  limit: 'A plan holds up to 50 alerts. Remove one to add another.',
  addTitle: 'New alert',
  editTitle: 'Change alert',
  now: 'Now',
  runsOut: 'Runs out',
  half: 'Half left',
  quarter: 'A quarter left',
  below: (amount: string) => `Below ${amount}`,
  shareLeft: (percent: number) => `${percent}% left`,
  nextHalf: 'at half left',
  nextQuarter: 'at a quarter left',
  nextRunsOut: 'when it runs out',
  nextAmount: (amount: string) => `at ${amount}`,
  nextShare: (percent: number) => `at ${percent}% left`,
  withAmount: (title: string, amount: string) => `${title} · ${amount}`,
  wentOff: (ago: string) => `Last went off ${ago}`,
  envelopeGone: 'That envelope is no longer in your plan',
  billGone: 'That bill is no longer in your plan',
  cardGone: 'That card is no longer in your plan',
  cardsFromTrack: 'Cards show once you\u2019re tracking your spending',
  paused: 'Paused while this envelope has no set amount',
  question: 'When should it go off?',
  anAmount: 'An amount',
  amountLabel: 'Alert amount',
  amountNeeded: 'Enter an amount.',
  amountMin: 'An amount must be at least $0.',
  pickOne: 'Pick when it should go off.',
  namedTitle: "Show the envelope's name",
  namedHelp: 'Shown on your lock screen. Amounts never show.',
  save: 'Save alert',
  saveAlert: 'Add alert',
  cancel: 'Cancel',
  remove: 'Remove alert',
  removed: 'Alert removed',
  saveFailed: 'That did not save. Nothing was changed.',
  turnOn: 'Turn on alerts for this device',
  turnOnSub: 'Alerts come as notifications, and this device is not set up yet',
} as const;

export const DELETE_PLAN_PHRASE = 'delete my plan';

export const DELETE_PLAN_WORDS = {
  rowLabel: 'Delete your plan',
  rowHelp: 'Remove everything and start over.',
  title: 'Delete your plan',
  goes: "This deletes your plan, every change, day and purchase. It can't be undone.",
  goesNoPurchases:
    "This deletes your plan, every change and every day. It can't be undone.",
  kept: 'Your account stays, and you can start a new plan afterwards.',
  phraseLabel: `Type "${DELETE_PLAN_PHRASE}" to confirm`,
  confirmTitle: 'Delete your plan for good?',
  confirmMessage:
    'This removes your plan, every change, every day and every purchase, and the key that opens them. There is no undo.',
  confirmMessageNoPurchases:
    'This removes your plan, every change and every day, and the key that opens them. There is no undo.',
  confirmText: 'Delete everything',
  offline:
    "You're offline. Connect to the internet to delete your plan; nothing has been removed.",
  partial: 'Your plan was not fully deleted. Run the delete again to finish.',
} as const;

// Lists and screens: an item's sheet, the one row anatomy and the counted problems row.
export const ITEM_SHEET_WORDS = {
  change: 'Change it',
  changeDaySub: 'From this income day, or for this day alone',
  funds: 'Pay these first',
  fundsTitle: (source: string) => `Paid first from ${source}`,
  fundsNotice:
    'Everything in your plan is paid from your income. Items here come out of this pay first.',
  fundsBillNote:
    'For a bill, this is what this pay puts in, whichever pays it comes out of.',
  allOfThisPay: 'All of this pay',
  restGoesToPlan: 'What these rows leave goes to your bills and envelopes.',
  keepFreeInstead: 'Change how the plan uses it',
  keepFreeAfterSave:
    'To keep the rest free, save these, then change How the plan uses it on the pay.',
  history: 'History',
  notPaid: 'Mark not paid',
  paidFromFree: 'not set aside yet comes out of Free to Spend',
  lineHeading: 'This income day',
  topUpSub: 'Takes what it is short from what this day has left',
  leaveShortSub: 'It waits for a later income day',
  undoChoiceSub: 'Back to holding it until you choose',
  heldFlag: 'Held until you choose',
  fromThisDay: 'From this day',
  draftStatus: 'Expected',
  notArrivedSub: 'Off your plan until you put it back',
} as const;

/** A pay's "Comes out of this pay" list: the bills, envelopes and goals tied to it, those paid first, and the way to add or release one. */
export const PAY_ITEMS_WORDS = {
  title: (pay: string) => `What comes out of ${pay}`,
  paidFirst: 'Paid first',
  alsoPay: 'Also from this pay',
  alsoSource: 'Also from this income',
  onDay: (day: string) => `On ${day}`,
  anyPay: 'Any of its pays',
  empty: 'Nothing yet.',
  search: 'Search this pay',
  paidFirstEach: (amount: string) => `${amount} each pay`,
  payFirst: 'Pay it first',
  stop: 'Stop taking it from this pay',
  add: 'Add to this pay',
  addTitle: (pay: string) => `What should come out of ${pay}?`,
  addNone: 'Nothing to add.',
  addSearch: 'Search what comes out of this pay',
  dayTitle: (name: string) => `Which pay should ${name} come out of?`,
  dayBodyMonthly: 'Only out of the pay on that day',
  dayBodyPay: 'Out of every pay it makes',
  addDay: (name: string) => `Add ${name}`,
  added: (name: string, pay: string) => `${name} now comes out of ${pay}`,
  stoppedBill: (name: string) => `${name} goes back to Spread across my pays`,
  stoppedOther: (name: string) => `${name} goes back to every pay`,
  bill: 'Bill',
  envelope: 'Envelope',
  goal: 'Goal',
  horizon: 'Horizon',
  horizonPuts: 'Horizon',
  horizonRowDetail: (amount: string, date: string) =>
    `${amount} \u00B7 ${date} pay`,
} as const;

export const PAID_HISTORY_WORDS = {
  summary: PAID_HISTORY_ENGINE_WORDS.summary,
  undoText: PAID_HISTORY_ENGINE_WORDS.undoText,
  confirm: (name: string, due: string, amount: string) =>
    `${name}'s ${due} payment of ${amount} goes back to unpaid.`,
  alreadyTakenBack: (name: string) => `${name} was already taken back`,
  title: 'Payment',
  openMove: 'Open this payment',
  undoThis: 'Take back this payment',
  undoTitle: 'Take back this payment?',
} as const;

/** Bills that pay themselves: the marks the app writes, the charges it matches to them, and the questions it asks when it cannot. */
export const AUTO_PAY_WORDS = {
  changeLabel: 'Autopay',
  formToggle: AUTO_PAY_ENGINE_WORDS.formToggle,
  formSummary: 'autopay',
  formLine: 'Counted as paid on its due day',
  paysItselfFromCard: (card: string) =>
    `Autopay · ${card}`.replaceAll(' ', '\u00a0'),
  paysItselfFromBank: 'Autopay\u00a0·\u00a0your\u00a0bank',
  dueLinePayer: (due: string, payer: string) => `${due} · ${payer}`,
  payerBank: 'autopay',
  paysItselfLine: 'Autopay',
  enterAmount: 'Enter what it charged',
  enterAmountSub: (due: string) =>
    `${due}\u2019s payment \u00b7 counted at the top of its range`,
  countedAt: (amount: string) => `Counted at ${amount}, the top of its range`,
  whichChargeSub: (due: string) =>
    `${due}\u2019s payment \u00b7 no charge matched yet`,
  save: 'Save',
  whichCharge: 'Which charge was this?',
  chargedOn: (date: string) => `Charged ${date} · enter the amount`,
  checksHeading: 'To check',
  forgetRow: (name: string) => `Forget what ${name} learned`,
  paidByCharge: (name: string, amount: string, date: string) =>
    `Paid by ${name} \u00b7 ${amount} \u00b7 ${date}`,
  rememberedSub: (names: readonly string[]) =>
    names.length === 0 ? undefined : `Remembers ${joinNames(names)}`,
  forgetTitle: (name: string) => `Forget what ${name} learned?`,
  forgetBody: (name: string, isAutopay: boolean) =>
    isAutopay
      ? `New charges are matched to ${name} by its name until it learns again. Charges already matched stay as they are.`
      : `New charges won\u2019t be matched to ${name} on their own. Charges already matched stay as they are.`,
  forgetConfirm: 'Forget',
  pickTitle: (due: string) => `Which charge was it on ${due}?`,
  pickEmpty: (due: string) => `No charge near ${due} yet`,
  pickElsewhere: (count: number, source: string) =>
    `${count === 1 ? '1 charge' : `${count} charges`} near then on ${source}`,
  pickSwitch: (source: string) => `Switch to ${source}`,
  sourceFailed: 'That did not save. It\u2019s still charged where it was.',
  sourceUnchanged:
    'This bill isn\u2019t planned from today on, so there\u2019s nothing to change.',
  pickNoSource: 'Pick where it\u2019s charged to see its charges',
  sourceCaption: 'Charges from',
  sourceNone: 'Not chosen yet',
  sourceChange: 'Change where it\u2019s charged',
  sourceLocked: 'Set on its card',
  sourceSub: 'Used for this payment and every one after',
  sourceSaved: (name: string, source: string) =>
    `${name} is charged to ${source} from now on`,
  pickSearch: 'Search charges',
  pickRow: (date: string, source: string | null) =>
    source === null ? date : `${date} · ${source}`,
  pickSameAmount: 'Same amount',
  pickInRange: 'In range',
  noMerchant: 'A charge',
  cardBills: 'Bills on this card',
  cardBillLine: (due: string) => `Due ${due}`,
  cardBillNoDue: 'No due date yet',
  cardBillsMore: (count: number) => `Show all ${count}`,
  cardBillsFewer: 'Show fewer',
  correctedSummary: (name: string, due: string, amount: string) =>
    `Changed ${name}'s ${due} payment to ${amount}.`,
  matchUndoneSummary: (name: string, due: string) =>
    `Undid the match of ${name}'s ${due} payment.`,
  matchedMany: (count: number) => `Matched ${count} charges to their bills`,
  matchedSub: 'It no longer counts as spending.',
  undo: 'Undo',
  undone: 'Match undone',
  undoFailed: 'The match was not undone',
  pickedOne: (merchant: string | null, name: string) =>
    `Matched ${merchant ?? 'the charge'} to ${name}`,
  pickedRemembers: 'Runway will match charges like it from now on.',
  amountSaved: (name: string) => `${name} updated`,
  amountFailed: (name: string) => `${name} was not updated`,
  forgot: (name: string) => `${name} forgot the charges it learned`,
  forgetFailed: (name: string) => `${name} was not changed`,
  matchFailed: 'The charge was not matched',
  alreadyMatching: 'That charge is already being matched',
  amountTask: (name: string) => `Enter what ${name} actually charged`,
  notHereYet: 'Not here yet',
  changedElsewhere: AUTO_PAY_ENGINE_WORDS.changedElsewhere,
  alreadyMatched: 'This payment already has a charge.',
  needsConnection: 'This needs a connection.',
  paidBill: (name: string, due: string) => `Paid ${name}'s ${due} bill`,
  notThisCharge: "Not this bill's charge",
  notThisChargeSub: 'It goes back to waiting for a home',
  matchedNoEnvelope: 'This charge paid a bill, so it has no envelope.',
  unmatched: 'Charge taken off the bill',
  unmatchFailed: 'The charge was not taken off the bill',
  fallbackBillName: 'A bill',
  itsABillCaption: 'Or a bill',
  itsABill: 'It\u2019s a bill',
  itsABillSub: 'Mark a bill paid with this charge',
  billPickTitle: 'Which bill did it pay?',
  billPickSub: 'Runway matches charges like this from now on',
  billPickCharge: (merchant: string, amount: string, date: string) =>
    `${merchant} \u00b7 ${amount} \u00b7 ${date}`,
  billPickSearch: 'Search bills',
  billPickRow: (due: string, amount: string) => `Due ${due} \u00b7 ${amount}`,
  billDoorSub: 'See the bill and its payments',
  paidByRow: (name: string, amount: string, date: string) =>
    `Paid by ${name} ${amount}, ${date}`,
} as const;

/** A Horizon cost's payment marked paid, or taken back. */
export const COST_PAID_WORDS = {
  summary: (cost: string, item: string, due: string, amount: string) =>
    `Marked ${cost} paid on ${item}: ${amount} due\u00a0${due}.`,
  outsideSummary: (cost: string, item: string, due: string, amount: string) =>
    `Marked ${cost} paid on ${item}, you paid it: ${amount} due\u00a0${due}.`,
  undoText: (cost: string, item: string, due: string, gives: string | null) =>
    `Took back the ${due} payment of ${cost} on ${item}${gives === null ? '' : `: ${gives}`}`,
  confirm: (cost: string, item: string, due: string, gives: string | null) =>
    `${cost}'s ${due} payment on ${item} goes back to unpaid${gives === null ? '' : `. ${gives}`}.`,
  givesBackItem: (item: string, amount: string) =>
    `${item} gets ${amount} back`,
  givesBackGoal: (goal: string, amount: string) =>
    `${goal} gets ${amount} back`,
  goalSummary: (cost: string, event: string, amount: string) =>
    `Paid ${cost} for ${event}: ${amount} came from this goal.`,
  goalUndoSummary: (cost: string, event: string, amount: string) =>
    `Took back ${cost} for ${event}: ${amount} went back to this goal.`,
  givesBackFree: (amount: string) => `${amount} goes back to Free to Spend`,
  purchaseRemoved: 'the purchase is removed from Spend',
  purchaseKept: 'the charge stays in Spend',
  purchaseHome: 'the charge goes back to Needs a home',
  confirmMark: (
    cost: string,
    totalCents: string,
    item: string,
    heldCents: string | null,
    freeCents: string,
    goal: string | null = null,
  ) =>
    heldCents === null
      ? `${cost} is ${totalCents}. ${item} has nothing left, so all ${freeCents} comes out of Free to Spend.`
      : `${cost} is ${totalCents}. ${goal === null ? `${item} has` : item === '' ? `${goal} has` : `${goal} and ${item} have`} ${heldCents} left; the other ${freeCents} comes out of Free to Spend.`,
  goalFallbackName: 'The goal',
  goalClosedTakeBack: (goal: string, amount: string) =>
    `${goal} is closed, so its ${amount} can't go back to it.`,
  confirmTitle: (cost: string) => `Mark ${cost} paid`,
  markRow: 'Mark paid',
  markOutsideRow: (cost: string) => `Mark ${cost} paid`,
  markSubFreePart: (free: string) => `${free} comes from Free to Spend`,
  markSubFree: (amount: string, item: string, free: string) =>
    `${amount} comes from ${item}; ${free} of it from Free to Spend`,
  markSubNothingLeft: (amount: string) => `All ${amount} from Free to Spend`,
  markSubRange: 'Say what it came to',
  markSubOutside: (item: string) => `Nothing comes from ${item}`,
  paidRow: (paidOn: string, amount: string) =>
    `Paid ${paidOn}\u00A0· ${amount}`,
  paidOutsideRow: (paidOn: string) =>
    `Paid ${paidOn}\u00A0· you\u00A0paid\u00A0it`,
  nothingFromItem: (item: string) => `Nothing came from ${item}`,
  paidHead: (paidOn: string, isOutside = false) =>
    isOutside
      ? `Paid ${paidOn}\u00A0· you\u00A0paid\u00A0it`
      : `Paid ${paidOn}`,
  closedParts: (cost: string, amount: string) => `${cost} is done at ${amount}`,
  closeRow: 'That’s everything',
  closeSub: (spent: string) => `Came to ${spent}`,
  closedRow: (on: string) => `That’s everything\u00A0· ${on}`,
  closedTakeBackSub: (cost: string) => `${cost} opens again for more charges`,
  partsHead: (spent: string, count: number) =>
    `${spent} spent so far\u00A0· ${count}\u00A0${count === 1 ? 'charge' : 'charges'}`,
  partsRow: (spent: string) => `${spent} so\u00A0far`,
  cameToHead: (paidOn: string) => `Done ${paidOn}`,
  paidSheetTitle: (cost: string) => `${cost} payment`,
  cameTo: 'What it came to',
  fromItem: (item: string, amount: string) => `${amount} from ${item}`,
  fromFree: (amount: string) => `${amount} from Free to Spend`,
  outsideNote: 'You paid it yourself',
  takeBack: 'Take it back',
  takeBackSubOutside: 'Goes back to unpaid',
  marked: (cost: string) => `Marked ${cost} paid`,
  markedFrom: (cost: string, amount: string, item: string) =>
    `Marked ${cost} paid · ${amount} from ${item}`,
  markedOutside: (cost: string) => `Marked ${cost} paid, you paid it`,
  unmarked: (cost: string) => `${cost} is not marked paid`,
  failed: (cost: string) => `${cost} was not marked paid`,
  notChanged: (cost: string) => `${cost} was not changed`,
  alreadyPaid: (cost: string) => `${cost} was already marked paid`,
  alreadyTakenBack: (cost: string) => `${cost} was already taken back`,
  rowHint: 'Varies · tick to say what it came to',
} as const;

/** Add what you paid: the purchase form pointed at a Horizon cost, and the purchase's own pick of the cost it pays (Track only). */
export const PURCHASE_COST_WORDS = {
  addRow: 'Add what you paid',
  addSub: 'Log it as a purchase',
  addSubLink: 'Pick the charge from your bank',
  moreWays: 'More ways',
  addAria: (name: string) => `Add what you paid: ${name}`,
  whichTitle: 'Which cost does it pay?',
  whichLabel: 'Pays',
  pick: (cost: string, due: string) => `${cost}\u00A0· ${due}`,
  none: 'None of these',
  added: (cost: string, amount: string, item: string) =>
    `Added ${cost}, ${amount} from ${item}`,
  addedFree: (amount: string) => `${amount} came out of Free to Spend`,
  alreadyPaid: (cost: string) =>
    `${cost} was already marked paid, so nothing was added.`,
  undoFailed: (cost: string) => `${cost} was not taken back`,
  staysOnItem: (item: string) =>
    `It pays a cost on ${item}. Take the payment back to move it.`,
  freeShort: (item: string, left: string, other: string) =>
    `${item} has ${left} left. The other ${other} comes out of Free to Spend.`,
  takeBackTitle: (cost: string) => `Take back ${cost}`,
  takeBackText: (amount: string, date: string, gives: string | null) =>
    `Removes the ${amount} purchase from ${date}.${gives === null ? '' : ` ${gives}.`}`,
  removeAlsoUnpays: (cost: string, item: string) =>
    cost === ''
      ? `It paid a cost on ${item}, which goes back to unpaid.`
      : `It paid ${cost} on ${item}, which goes back to unpaid.`,
  needsPaidBy: 'Pick how you paid to add this.',
  noPurchase: 'No purchase',
  paysSub: 'Paid by this purchase',
  partPaysSub: 'One of the charges that pay it',
  removeAlsoPart: (cost: string, item: string) =>
    `It comes off what’s counted toward ${cost} on ${item}.`,
  stays: (item: string) => `It stays on ${item}`,
  noneHint: (item: string) => `Lowers what ${item} has left; pays no cost`,
  pickHint: (cost: string) => `Marks ${cost} paid`,
  partHint: (cost: string) => `Adds to ${cost}`,
  paysFact: (cost: string, item: string) => `${cost}\u00A0on ${item}`,
  paysRow: (cost: string, item: string) => `${cost}\u00A0on ${item}`,
  lockedEnvelope: (cost: string, item: string) =>
    `Pays ${cost} on ${item}. Take the payment back to move it.`,
  chargeTaken:
    'That charge is already linked to something else. Nothing was changed.',
  chargeLinkedSummary: (cost: string, item: string) =>
    `Linked a charge to ${cost} on ${item}.`,
  chargeUnlinkedSummary: (cost: string, item: string) =>
    `Took the charge off ${cost} on ${item}; it is back in Needs a home.`,
  sentToCost: (item: string, cost: string) =>
    `Sent to ${item}\u00A0· ${cost} marked paid`,
  chargeUndone: 'Charge put back',
  chargeUndoFailed: 'That was not put back. Nothing was changed.',
  chargeFailed: 'That did not save. Nothing was changed.',
  whichCostTitle: 'Which cost did it pay?',
  noneSub: (item: string) => `Counts against ${item}`,
  newCost: 'Add it as a new cost',
  newCostSub: 'Already paid',
  newCostSummary: (cost: string, item: string) =>
    `Added ${cost} to ${item} from a charge, already paid.`,
  newCostUndoSummary: (cost: string, item: string) =>
    `Took ${cost} off ${item}; the charge that added it went back.`,
  newCostFull: (item: string) =>
    `${item} already has ${MAX_HORIZON_COSTS} costs, so a new one can’t be added from here.`,
  newCostLater: (item: string) => `Add the cost from ${item}’s sheet first.`,
  newCostSent: (cost: string, item: string) =>
    `Added ${cost} to ${item}\u00A0·\u00A0marked\u00A0paid`,
  chargeTitle: (cost: string) => `Pick the charge for ${cost}`,
  chargeSub: (due: string) => `The ${due} payment`,
  chargeEmpty: 'No matching charge yet',
  chargeSearch: 'Search charges',
  chargeInHome: 'In Needs a home',
  chargeIn: (place: string) => `In ${place}`,
  closestMatch: 'Closest match',
  notInYet: 'Not here yet? Add it',
  differentTitle: 'Different amount',
  differentText: (charge: string, cost: string, total: string) =>
    `This charge is ${charge}; ${cost} is ${total}.`,
  differentConfirm: (charge: string) => `Mark paid at ${charge}`,
  differentCancel: 'Pick another',
  partTitle: 'Is that all of it?',
  partText: (charge: string, cost: string, left: string, isUpTo: boolean) =>
    `This charge is ${charge}; ${cost} has ${isUpTo ? 'up to ' : ''}${left} left to pay.`,
  partOverTitle: 'More than it has left',
  partOverText: (over: string, left: string, cost: string, isUpTo: boolean) =>
    `${over} more than ${cost} has ${isUpTo ? 'up to ' : ''}${left} left.`,
  partOverAll: (total: string) => `It came to ${total}`,
  partOverOther: 'Pick another cost',
  partOverOtherSub: 'Back to the list of costs',
  fromFreeNote: (amount: string) => `${amount} came from Free to Spend`,
  upToFigure: (figure: string) => `up\u00A0to\u00A0${figure}`,
  atRangeEnd: (end: string) => `at ${end}`,
  partAll: 'That’s all of it',
  partAllSub: (total: string, hasEarlier: boolean) =>
    `Marks it paid at ${total}${hasEarlier ? ' in all' : ''}`,
  needsPart: 'Say whether that’s all of it',
  partMore: 'More charges to come',
  partMoreSub: 'Stays open for the rest',
  partLabel: 'All of it?',
  partSummaryAll: 'All of it',
  partSummaryMore: 'More to come',
  /** Under a cost's figure once some of it is paid: the figure is what is left. */
  leftWord: 'left',
  addToIt: (soFar: string, comesTo: string) =>
    `Add to it\u00A0· ${soFar} so far\u00A0· comes to ${comesTo}`,
  /** What a charge does to a cost it is picked for, after the cost's day or what it has so far. */
  chargeLeaves: (lead: string, left: string) =>
    `${lead}\u00A0· ${left} still to pay`,
  chargePaysOff: (lead: string) => `${lead}\u00A0· pays it off`,
  chargeOver: (lead: string, over: string) => `${lead}\u00A0· ${over} over`,
  soFarLead: (soFar: string) => `${soFar} so far`,
  addToItPick: (cost: string) => `${cost}\u00A0· add to it`,
  partSent: (item: string, cost: string) =>
    `Sent to ${item}\u00A0· added to ${cost}`,
  partAdded: (cost: string, amount: string, item: string) =>
    `Added ${amount} to ${cost} on ${item}`,
  waitingForBank: 'Waiting for your bank’s charge',
  addedWaiting: (cost: string, amount: string, item: string) =>
    `Added ${cost}, ${amount} from ${item}, waiting for your bank’s charge`,
  waitingShort: 'waiting for your bank',
  waitingMark: 'Waiting for bank',
  fromLabel: 'From',
  takeBackChargeText: (amount: string, date: string, gives: string | null) =>
    `The ${amount} charge on ${date} goes back to Needs a home.${gives === null ? '' : ` ${gives}.`} It stays in History.`,
  forPayment: (due: string) => `For the ${due} payment`,
  paidFor: (due: string) => `for ${due}`,
  boughtIn: (name: string) => `${name}\u00A0· in Spend`,
  paidWith: (name: string) => `Charged to ${name}`,
  aPurchase: 'A purchase in Spend',
} as const;

/** An envelope's next income day that gives it money, as a door under its sheet's figure. */
export const NEXT_FILL_WORDS = {
  row: (amount: string, when: string) => `Gets ${amount} ${when}`,
  onDate: (date: string) => `on ${date}`,
  sub: 'See that income day',
  thisDay: 'From this income day',
  overUntil: (date: string) => `Over until ${date}`,
  leaving: (amount: string, left: string) => `Gets ${amount}, leaving ${left}`,
  stillOver: (over: string) => `Still ${over} over after that`,
} as const;

/** An envelope that already holds its amount and has nothing that stops it: a quiet choice under its next fill to set where it stops filling. */
export const FULL_STRIP_WORDS = {
  action: (amount: string) => `Stop filling at ${amount}`,
  done: (name: string, amount: string) => `${name} stops filling at ${amount}`,
  line: (name: string, amount: string) =>
    `${name}: stops filling at ${amount}.`,
  undone: 'Back to how it was',
  undoLine: (name: string) => `${name}: stop-filling limit taken back.`,
  failed: 'This did not save. Nothing was changed.',
  changedSince: 'It was changed again since, so nothing was taken back.',
  undo: 'Undo',
} as const;

/** An envelope below zero: a quiet choice under its next fill to bring it to $0 now. */
export const OVER_FIX_WORDS = {
  lead: 'Or cover it from',
  leadAlone: 'Cover it from',
  source: 'Free\u00a0to\u00a0Spend',
  action: 'Bring it to $0',
  lockedTitle: "Free to Spend can't cover it",
  lockedLead: "can't cover it",
  lockedShort: (free: string, amount: string) =>
    `Free to Spend has ${free}; this needs ${amount}.`,
  lockedOver: (over: string) => `Free to Spend is already ${over} over.`,
  lockedUnknown:
    "Free to Spend isn't set up yet, so there's nothing to take from.",
  done: (name: string) => `${name} is back to $0`,
} as const;

/** Moving money out of an envelope or goal to another envelope or goal, or Free to Spend. */
export const MOVE_WORDS = {
  needsPlace: 'Pick where it goes.',
  shortBill: (name: string, amount: string | null, isMore: boolean) =>
    amount === null ? name : `${name} ${isMore ? 'another ' : ''}${amount}`,
  leavesShort: (bills: readonly string[]) =>
    `This leaves ${formatList([...bills])} short.`,
  open: "Move what's left",
  title: (name: string) => `Move money from ${name}`,
  amount: 'Amount to move',
  moveTo: 'Move it to',
  freeToSpend: 'Free to Spend',
  envelopes: 'Envelopes',
  goals: 'Goals',
  search: 'Search places',
  searchGoals: 'Search goals',
  noMatch: (query: string) => `Nothing matches “${query}”.`,
  tooMuch: 'More than is left in it.',
  tooMuchSaved: 'More than it holds.',
  action: (amount: string) => `Move ${amount}`,
  moved: (amount: string, to: string) => `Moved ${amount} to ${to}`,
  undone: (amount: string, from: string, to: string) =>
    `Put ${amount} back in ${from} from ${to}`,
  summary: (amount: string, from: string, to: string) =>
    `Moved ${amount} from ${from} to ${to}.`,
  moveAll: (amount: string) => `Move all ${amount}`,
  moveAllHidden: 'Move all of it',
  freeToSpendNow: 'Free to Spend',
  undo: 'Undo',
  moveTitle: 'Move',
  openMove: 'Open this move',
  undoThis: 'Undo this move',
  undoTitle: 'Undo this move?',
  undoneRow: 'Undone',
  failed: 'This did not save.',
  undoFailed: 'That was not undone.',
  offline: 'Needs a connection.',
} as const;

/** Turning an envelope, goal, bill or event into another kind: the money and the history stay, a new item of the other kind takes over. */
export const CONVERT_WORDS = {
  toEnvelope: 'Make it an envelope',
  toEnvelopeSub: 'Spend as you go',
  toGoal: 'Make it a goal',
  toGoalSub: 'Save to a target',
  toBill: 'Make it a bill',
  toBillSub: 'Pay on a due date',
  toEvent: 'Make it an event',
  toEventSub: 'The goal closes and an event takes its money',
  kinds: {
    envelope: 'an envelope',
    goal: 'a goal',
    bill: 'a bill',
    horizon: 'an event',
  },
  target: 'Target',
  byWhen: 'Reach it by (optional)',
  noDate: 'No date',
  whenDue: 'When is it due?',
  howOften: 'How often?',
  frequencies: [
    { value: 'monthly', label: 'Monthly' },
    { value: 'yearly', label: 'Every year' },
    { value: 'once', label: 'Once' },
  ],
  howMuch: 'How much is it?',
  monthly: 'How much goes in each month?',
  whenIs: 'When is it?',
  cost: 'What will it cost?',
  goalAmount: 'How much is the goal?',
  needsDate: 'Pick a date.',
  needsDueDate: 'Pick when it’s due.',
  farDay: (months: number) =>
    `Pick a date within the next ${months} months, or remove it.`,
  reachedAtOnce: (name: string) =>
    `${name} already holds the target, so the goal would be reached at once.`,
  changesHeading: 'What changes',
  moneyStays: (amount: string) => `Its ${amount} and its history move with it.`,
  historyStays: 'Its history moves with it.',
  wontCarry: (parts: string) =>
    `${parts.charAt(0).toUpperCase()}${parts.slice(1)} won't carry over.`,
  limit: 'its limit',
  overflow: 'its overflow',
  homePin: 'its Home pin',
  fundingRule: 'its funding rule',
  extras: 'its extras',
  group: 'its group',
  dueDatesAhead: 'its due dates and payments ahead',
  learned: 'what it learned to match',
  card: 'its card',
  separateCosts: 'its separate costs',
  dateRange: 'its date range',
  restFrom: 'where the rest comes from',
  targetAndDate: 'its target and date',
  targetOnly: 'its target',
  dateOnly: 'its date',
  stopAt: (amount: string) => `Stop at ${amount}`,
  paused: 'It is paused, so nothing goes in for now.',
  plannedAhead: (count: number) =>
    `${count} planned ${count === 1 ? 'change' : 'changes'} ahead won't carry over.`,
  rulesPause: (rules: readonly string[]) =>
    rules.length === 1
      ? `Rule “${rules[0]}” pauses. Pick another envelope next.`
      : `${rules.length} shop rules that send spending here pause. Pick another envelope next.`,
  lockedTitle: 'Not yet',
  lockedGoalLinked: (event: string) => `Linked to ${event}. Unlink it first.`,
  lockedPartOf: (event: string) => `Part of ${event}. Take it out there first.`,
  lockedOver: (name: string, amount: string) =>
    `${name} is ${amount} over. Set what it holds first.`,
  lockedFee: "A card's annual fee follows its card, so it stays a bill.",
  lockedBillOfEvent: (event: string) =>
    `Made from a cost of ${event}, so it stays a bill.`,
  lockedEventNotOpen: (name: string) =>
    `${name} is finished or called off, so it stays an event.`,
  lockedEventPaid: (name: string) =>
    `Something has been paid toward ${name}, so it stays an event.`,
  lockedEventBill: (name: string) =>
    `A cost of ${name} became a bill, so it stays an event.`,
  lockedEventLinks: (name: string) =>
    `Planned changes are linked to ${name}. Unlink them first.`,
  lockedEventGoal: (name: string, goal: string) =>
    `${name} draws from ${goal}. Unlink it first.`,
  showAmounts: 'Show amounts',
  blockedOver: 'It is over. Set what it holds first.',
  showToConvert: 'Show amounts to answer.',
  payWontCarry: (names: string) =>
    `${names} won't put money into it first anymore.`,
  daysWontCarry: (count: number) =>
    `${count} income ${count === 1 ? 'day' : 'days'} ahead with changes for it won't carry over.`,
  spillWontCarry: (names: string[]) =>
    names.length === 1
      ? `${names[0]}'s extra won't spill into it anymore.`
      : `The extra from ${formatList(names)} won't spill into it anymore.`,
  summary: (
    name: string,
    to: 'envelope' | 'goal' | 'bill' | 'horizon',
    amount: string | null,
  ): string =>
    `Made ${name} ${CONVERT_WORDS.kinds[to]}${amount === null ? '' : `, ${amount} moved across`}.`,
  undoSummary: (
    name: string,
    from: 'envelope' | 'goal' | 'bill' | 'horizon',
    to: 'envelope' | 'goal' | 'bill' | 'horizon',
  ): string =>
    `Undid making ${name} ${CONVERT_WORDS.kinds[to]}. It is ${CONVERT_WORDS.kinds[from]} again.`,
  now: (name: string, to: 'envelope' | 'goal' | 'bill' | 'horizon'): string =>
    `${name} is now ${CONVERT_WORDS.kinds[to]}`,
  undone: (
    name: string,
    from: 'envelope' | 'goal' | 'bill' | 'horizon',
  ): string => `${name} is ${CONVERT_WORDS.kinds[from]} again`,
  undo: 'Undo',
  undoFailed: 'That was not undone.',
  undoShort: (name: string) =>
    `${name} has used some of the money since, so this can't be undone.`,
  undoLater: (name: string) =>
    `${name} has its own history now, so this can't be undone.`,
  undoChanged: 'It was changed since, so nothing was undone.',
  alreadyDone: 'That was already changed.',
  offline: 'This needs a connection.',
  failed: 'This did not save.',
} as const;

export const AVAILABLE_WORDS = {
  hidden: 'Show amounts',
  available: (amount: string) => `${amount} available`,
  upTo: (amount: string) => `Up to ${amount}`,
  allOf: (amount: string) => `Use all ${amount}`,
} as const;

type MoveBank = { name: string; isFromBank: boolean };

const getBalanceWait = (from: MoveBank, to: MoveBank) => {
  if (from.isFromBank === to.isFromBank) {
    return `Both balances change once ${from.isFromBank ? 'your bank shows the move' : 'you update them'}.`;
  }
  const [linked, typed] = from.isFromBank ? [from, to] : [to, from];
  return `${linked.name}’s balance changes once your bank shows the move, ${typed.name}’s once you update it.`;
};

export const SET_HELD_WORDS = {
  toZero: 'Set it to $0',
  belowZero: (from: string) => `${from} goes below $0.`,
  title: (name: string) => `What ${name} holds now`,
  amount: 'Holds now',
  needsAmount: 'Enter what it holds.',
  sourceIn: 'Where did it come from?',
  sourceOut: 'Where did it go?',
  unchanged: 'That is what it holds already.',
  action: 'Set what it holds',
  moved: (name: string) => `Updated what ${name} holds`,
  moneyOnHand: 'Money on hand',
  needsSourceRaise: 'Choose where the money came from.',
  needsSourceLower: 'Choose where the money went.',
  outsideIn: {
    title: 'Money from outside the plan',
    body: 'Another account, a gift or a correction. Free to Spend stays the same.',
  },
  freeOut: {
    title: 'From Free to Spend',
    body: '',
  },
  outsideOut: {
    title: 'It left the plan',
    body: 'Spent elsewhere or moved out. Free to Spend stays the same.',
  },
  freeIn: {
    title: 'Back to Free to Spend',
    body: '',
  },
  accountIn: {
    title: (account: string) => account,
    body: (amount: string, spare: string, isCounted: boolean) =>
      `Takes ${amount} of the ${spare} free in it.${isCounted ? '' : ' Free to Spend stays the same.'}`,
    short: (spare: string) => `Only ${spare} in it is free.`,
    none: 'None of it is free.',
    unknown: 'Its balance is not known yet.',
  },
  accountOut: {
    title: (account: string) => account,
    body: (isCounted: boolean) =>
      `It stays in the account, not set aside.${isCounted ? '' : ' Free to Spend stays the same.'}`,
  },
  summaryOutsideIn: (amount: string, name: string) =>
    `Added ${amount} to ${name} from outside the plan.`,
  summaryOutsideOut: (amount: string, name: string) =>
    `Took ${amount} out of ${name}. It left the plan.`,
  undoneOutsideIn: (amount: string, name: string) =>
    `Took ${amount} back out of ${name}`,
  undoneOutsideOut: (amount: string, name: string) =>
    `Put ${amount} back in ${name}`,
  freeInAccount: (account: string) => `Free to Spend in ${account}`,
  keptIn: (account: string) => `Kept in ${account}`,
  otherFree: {
    from: (amount: string, free: string) =>
      `Takes ${amount} of the ${free} free in it.`,
    to: (amount: string) => `Adds ${amount} to its Free to Spend.`,
    short: (free: string) => `Only ${free} of Free to Spend in it.`,
    none: 'It has no Free to Spend now.',
    unknown: 'Its balance is not known yet.',
  },
  otherItem: {
    from: (amount: string, held: string) =>
      `Takes ${amount} of the ${held} it holds.`,
    to: (amount: string) => `Adds ${amount} to it.`,
    short: (held: string) => `It holds only ${held}.`,
    unknown: 'What it holds is not known yet.',
    none: 'It holds nothing now.',
  },
  savedTitle: 'Now move it at your bank',
  savedBody: (
    amount: string,
    from: MoveBank,
    to: MoveBank,
    items: readonly string[],
  ) =>
    `${items.length === 0 ? 'Runway saved the move.' : `${items.join(' and ')} ${items.length === 1 ? 'has' : 'have'} changed in Runway.`} Move ${amount} from ${from.name} to ${to.name}. ${getBalanceWait(from, to)}`,
  savedMemo: (code: string) => `Put ${code} in your bank transfer's memo`,
  copyCode: 'Copy code',
  seeToMove: 'See what’s left to move in your bank',
  done: 'Done',
  figureFree: (amount: string) => `${amount} free`,
  figureHeld: (amount: string) => `${amount} held`,
  cantCover: (count: number) => `${count} can’t cover this`,
  searchSources: 'Search places',
  noMatch: 'Nothing matches that.',
  showToCheck: (name: string) => `Show amounts to check what ${name} has.`,
} as const;

/** A bill's "Already put aside": the person sets what is set aside for its next payment, raising or lowering it. */
export const BILL_SET_ASIDE_WORDS = {
  dueNote: (total: string, dueOn: string) =>
    `Its next payment is ${total}, due ${dueOn}.`,
  coverNote: (covered: string, dueOn: string) =>
    `${covered} is covered from Free to Spend until ${dueOn}, since your pays won't reach it in time. Set some aside yourself to hold it here instead.`,
  title: (name: string) => `What is set aside for ${name}`,
  amount: 'Set aside',
  needsAmount: 'Enter how much is set aside.',
  unchanged: 'That is what is set aside already.',
  overPayment: (amount: string) =>
    `That is ${amount} more than its next payment.`,
  action: 'Save',
  moved: (amount: string, name: string) => `Put ${amount} aside for ${name}`,
  movedBack: (amount: string, name: string) =>
    `Took ${amount} back from ${name}`,
  outsideIn: {
    title: 'Already saved elsewhere',
    body: 'In another account or in cash. Free to Spend stays the same.',
  },
  sourceBack: 'Where does it go?',
  setAside: (name: string) => `${name}, set aside`,
  sourceQuestion: 'Where does it come from?',
  addTitle: 'Already put aside for it?',
  addLabel: 'Already put aside',
  addAmount: 'Amount',
  addNone: 'None yet',
  notRecorded: (name: string) =>
    `${name} was added, but what is set aside for it did not record. Open the bill and choose Set aside amount.`,
} as const;

const SHORT = ' short';

export const LATE_BILL_WORDS = {
  late: (count: number, date: string, short: string | null) => {
    const what =
      count === 1 ? `${date} is late` : `${count} late payments from ${date}`;
    return short === null
      ? `${what}, but the money is ready`
      : `${what}: ${short}${SHORT}`;
  },
  /** A row's own line; no figure while amounts are hidden. */
  rowShort: (count: number, date: string, short: string | null) => {
    const what = count === 1 ? `${date} late` : `${count} late from ${date}`;
    if (short !== null) return `${what}: ${short} short`;
    return count === 1 ? `${date} is late` : what;
  },
  /** The late line when more of the bill is short than the late payments; its figure is the whole shortfall. */
  rowInAll: (count: number, date: string, total: string | null) => {
    const what = count === 1 ? `${date} late` : `${count} late`;
    if (total !== null) return `${what}: ${total} short in all`;
    return `${count === 1 ? `${date} is late` : what}, more is short`;
  },
  label: (first: string, last: string, count: number) => {
    if (count === 1) return `For ${first}`;
    return `For ${first} ${count === 2 ? 'and' : 'to'} ${last} together`;
  },
  after: 'After this',
  rowName: (count: number, date: string) =>
    count === 1 ? date : `${count} late from ${date}`,
  rowLate: (short: string | null) =>
    short === null ? 'Covered' : `${short}${SHORT}`,
  rowHeld: (amount: string) => `${amount} set aside`,
  toast: (
    isRaising: boolean,
    amount: string,
    count: number,
    date: string,
    short: string | null,
  ) => {
    const who = count === 1 ? `${date} is` : 'Your late payments are';
    const state = short === null ? 'covered' : `${short}${SHORT}`;
    return `${isRaising ? 'Set aside' : 'Took back'} ${amount}. ${who} ${state}.`;
  },
  group: (date: string, isLate: boolean, held: string, total: string) =>
    `${date}${isLate ? ', late' : ''} · ${held} of ${total}`,
  movedIn: (date: string) => `Set aside ${date}`,
  payIn: (date: string) => `From your ${date} pay`,
  startIn: 'Held when you started',
  markPaid: (date: string) => `Mark ${date} paid`,
  markPaidTitle: (date: string) => `Mark ${date} paid?`,
  notPaid: (date: string) => `Mark ${date} not paid`,
} as const;

export const PROBLEM_WORDS = {
  title: 'Things to fix',
  one: '1 thing to fix',
  many: (count: number) => `${count} things to fix`,
  stanceTitle: 'Planning at the safe end',
} as const;

/** Envelope tiles Home shows at Track, two to a row. */
export const HOME_TILE_COUNT = 4;

export const HOME_PIN_WORDS = {
  pin: 'Pin to Home',
  unpin: 'Unpin from Home',
  fullSub: `Home is full (${HOME_TILE_COUNT})`,
  full: `Home shows ${HOME_TILE_COUNT}. Unpin one to add this.`,
  title: 'Pinned on Home',
  arrange: 'Arrange pinned',
  pinned: 'Pinned',
  pinThis: (name: string) => `Pin ${name}`,
  dragHandle: 'Drag to rearrange',
  unpinOne: (name: string) => `Unpin ${name}`,
  pinnedToast: (name: string) => `${name} is pinned to Home`,
  unpinnedToast: (name: string) => `${name} is no longer pinned`,
  failed: "Your pins weren't saved. Check your connection and try again.",
} as const;
export {
  CARD_DUE_SOON_DAYS,
  CARD_DUE_WARN_DAYS,
} from '@apps/runway/engine/engineConstants';
/** How many days ahead Home's warning row counts a Horizon shortfall. */
export const HORIZON_WARN_DAYS = 30;

/** The words of the one-question-at-a-time forms and their hero amounts. */
export const FORM_FLOW_WORDS = {
  needsName: 'Give it a name.',
  needsAmount: 'Type an amount.',
  useTitle: 'How should the plan use it?',
  useLabel: 'How the plan uses it',
  usePlan: 'Plan with it',
  usePlanDetail: 'Bills and envelopes can count on it',
  useFree: 'Keep it free',
  useFreeDetail: 'The rest stays yours to spend',
  next: 'Next',
  done: 'Done',
  nameTitle: 'What is it called?',
  name: 'Name',
  priorityTitle: 'How much does it matter?',
  priority: 'How much it matters',
  groupTitle: 'Which group?',
  groupHelp: 'To see what Pets or Home costs a month. Changes no funding.',
  group: 'Group',
  noGroup: 'Not in a group',
  newGroup: 'New group',
  newGroupPlaceholder: 'Like Pets or Home',
  clearGroup: 'Not in a group',
  nameGroup: 'Name the group, or choose Not in a group.',
  emojiTitle: 'Pick an emoji, if you like',
  emoji: 'Emoji',
  noEmoji: 'None',
  maxTitle: 'Stop filling at',
  max: 'Stop filling at',
  extrasTitle: "Should it get more when there's room?",
  extras: "Extra when there's room",
  noExtras: 'None',
  extraAsShould: 'Extra as a Should',
  extraAsWant: 'Extra as a Want',
  /** Said where the extras question was when a change leaves an extra with nowhere to go. */
  extrasDropped: (extras: string, why: string) =>
    `${why}, so ${extras} comes off when you save.`,
  extrasDroppedWant: 'A Want has no lower level for an extra',
  extrasDroppedLevel: "An extra sits below its item's own level",
  extrasDroppedAmount: 'Only an exact amount on a schedule can get an extra',
  extrasHint:
    'Paid after everything above it, so a short income day trims it first.',
  noMax: 'No limit',
  clearMax: 'Remove the limit',
  refillTitle: 'Start filling again below',
  refill: 'Start filling again below',
  refillHint:
    'Once it reaches its limit, pays skip it until it falls under this.',
  refillHintAmount: (amount: string) =>
    `That is ${amount}. Once it reaches its limit, pays skip it until it falls under this.`,
  refillRightAway: 'Right away',
  refillPercentLink: 'A % of the limit',
  refillPercentOf: 'of the limit',
  refillPercentSummary: (percent: number) => `${percent}% of the limit`,
  refillPercentAmount: (percent: number, amount: string) =>
    `${percent}% of the limit, ${amount}`,
  clearRefill: 'Start again right away',
  badRefillPercent: 'Use a whole percent from 1 to 99.',
  refillTooHigh: 'Make it lower than where it stops filling.',
  billAmountTitle: 'How much is it?',
  expenseAmountTitle: 'How much will it be?',
  amount: 'Amount',
  dueTitle: 'When is it due?',
  nextDueTitle: 'When is it next due?',
  due: 'Due',
  dueLater: "I'll add it later",
  dueLaterSummary: 'Later',
  repeatsTitle: 'Does it repeat?',
  repeats: 'Repeats',
  payOnTitle: 'When do you pay it?',
  payOn: 'You pay it',
  payOnDue: 'On the due date',
  payOnSetDay: 'On a set day',
  payOnDayLabel: 'Day of the month you pay it',
  payOnLastDay: 'On the last day of the month',
  payOnDaySummary: (ordinal: string) => `On the ${ordinal}`,
  endsTitle: 'Does it end?',
  ends: 'Ends',
  fundingTitle: 'Which income days pay for it?',
  funding: 'Comes out of',
  envelopeAmountTitle: 'How much does it get each time?',
  eachTime: 'Each time',
  balance: 'Balance',
  percentLink: 'A % of each pay',
  restLink: 'Whatever is left of each pay',
  exactLink: 'An amount',
  itVaries: 'It varies',
  oneAmount: 'The same each time',
  chooseEnd: 'Choose which end to plan for',
  endQuestion: 'Which end should the plan count on?',
  endHelpTitle: 'Planning at one end',
  endHelp: (end: string) =>
    `Planning at ${end} means the plan counts on that amount only. If the real amount is better, the difference shows up as extra when it comes in.`,
  endSameAsPlan: 'like your plan',
  commonBills: 'Common bills',
  commonEnvelopes: 'Common envelopes',
  commonGoals: 'Common goals',
  quickPicksHelp:
    'Leaves out what you already have, anything close to it, and anything that rarely goes with it, such as Mortgage beside Rent. The next suggestion takes its place.',
  quickPicksEmpty: 'Nothing left to suggest.',
  cadenceTitle: 'Which pays does it get money from?',
  cadence: 'Pays',
  targetTitle: 'How much do you want to save?',
  target: 'Target',
  byWhenTitle: 'By when?',
  byWhen: 'Reach it by',
  noDate: 'No date',
  goalEachTitle: 'How much goes in each time?',
  suggestion: (amount: string, date: string) =>
    `${amount} a pay reaches it by ${date}.`,
  lastPay: (date: string) => `The last pay in your plan is ${date}.`,
  sourceTitle: 'Where does it come from?',
  source: 'From',
  takeHomeTitle: 'How much do you take home?',
  takeHome: 'Take-home pay',
  expectedIncomeTitle: 'How much is coming?',
  scheduleTitle: 'When is the next one?',
  scheduleTwiceTitle: 'Which two days of the month?',
  oftenTitle: 'How often does it arrive?',
  often: 'How often',
  schedule: 'When',
  payNameTitle: 'What is this pay called?',
  payName: 'Called',
  sourceNameTitle: 'What is the source called?',
  expectedTitle: 'What is coming?',
  expectedIncome: 'Money coming in',
  expectedExpense: 'A bill or one-time cost',
  expectedHorizon: 'Something with several costs',
  expectedHorizonSub: 'A move, a wedding, a surgery: list what it will cost.',
  purchaseAmountTitle: 'How much was it?',
  refundAmountTitle: 'How much came back?',
  purchaseForTitle: 'What was it for?',
  refundForTitle: 'Where should the refund go?',
  dayTitle: 'Which day?',
  more: 'More',
  moreTitle: 'Which envelope?',
  findEnvelope: 'Find an envelope',
  noEnvelopeMatch: 'No envelope matches that.',
  refundLink: 'This is a refund',
  notRefundLink: 'Not a refund',
  arrivedOn: 'Arrived',
  moreThanPlanned: (amount: string) =>
    `${amount} more than planned, left from this day.`,
  lessThanPlanned: (amount: string) =>
    `${amount} less than planned, taken from what is left.`,
  lessThanLeft: (amount: string) =>
    `${amount} less than planned. An item has to get less.`,
  moreShort: (amount: string) => `${amount} more than planned.`,
  lessShort: (amount: string) => `${amount} less than planned.`,
  differenceWithLines: (lead: string, left: string) =>
    `${lead} Left from this day: ${left}.`,
  linesAsPlanned: 'As planned',
  linesChanged: (count: number) => `${count} changed`,
  pastDay: 'Pick today or a day to come.',
  dayPassed: 'That day has passed.',
  pickRepeat: 'Pick how often it repeats.',
  pickEvery: (unit: 'months' | 'years') =>
    unit === 'years'
      ? 'Pick 1 to 10 years apart.'
      : 'Pick 2 to 120 months apart.',
  savedUpSummary: 'saved up each pay',
  every: 'Every',
  everyCount: 'How many',
  everyUnit: 'Months or years',
  badAmount: 'Enter an amount above $0, like 45.00.',
  overLimit: 'That is more than an amount can be here.',
  badRange: 'Make the top of the range higher than the low end.',
  badPercent: 'Enter a whole or half percent, up to 100.',
  finishEnding: 'Finish when it ends.',
  pickDays: 'Pick at least one income day.',
  otherPayday: 'Pick two different days of the month.',
  discardNew: (noun: string) => `Discard this ${noun}?`,
  discardChange: 'Discard this change?',
  asOf: 'As of',
  moneyOnHand: 'Money on hand',
} as const;

// Lists and screens, round 2: one fact per sheet head, short action rows, the payday tick and the problems row.
/** How far the plan covers the bills, always counted from today so a date never needs its year to read. */
export const COVERAGE_WORDS = {
  clear: `Every bill is covered for ${LOOKAHEAD_MONTHS} months`,
  clearTail: `covers every bill for the next ${LOOKAHEAD_MONTHS} months`,
  untilIncomeEnds: (on: string) =>
    `Your plan covers every bill until your last income day, ${on}`,
  untilIncomeEndsTail: (on: string) =>
    `covers every bill until your last income day, ${on}`,
  shortLead: 'Short',
  billShort: (name: string, amount: string) => `${name} is ${amount} short`,
  billsShort: (count: number, amount: string) =>
    `${count} bills are ${amount} short`,
  stillShort: (on: string) => `Your plan still comes up short on ${on}.`,
  stillShortOf: (name: string, on: string) =>
    `Your plan already comes up short for ${name} on ${on}, before this change.`,
};

/** The short labels of a sheet's action tiles, and its More door. */
export const ITEM_TILE_WORDS = {
  edit: 'Edit',
  setAmount: 'Set amount',
  setAside: 'Set aside amount',
  move: 'Move',
  payItems: 'What it pays for',
  planChange: 'Plan a change',
  more: 'More',
  moreSub: (names: readonly string[], stop: string | null) => {
    const shown = [...names.slice(0, stop === null ? 3 : 2)];
    const text =
      stop === null ? formatList(shown) : [...shown, stop].join(', ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  },
  moreHorizon: 'Horizon',
  moreAlerts: 'alerts',
  moreCheck: 'checks',
  moreFor: 'what it is for',
  moreToGoal: 'making it a goal',
  moreToEnvelope: 'making it an envelope',
  moreToBill: 'making it a bill',
  moreToEvent: 'making it an event',
  morePin: 'pin',
  moreForget: 'what it learned',
  moreStop: 'end it',
  moreArchive: 'archive it',
  moreSetAmount: 'set amount',
  moreMove: 'move money',
  moreSetAside: 'set aside',
  morePlan: 'plan a change',
} as const;

export const ITEM_QUICK_WORDS = {
  heading: 'Quick changes',
  howMuch: 'How much it gets',
  theAmount: 'The amount',
  eachPay: 'Each pay',
  moveSub: 'To another envelope, a goal or Free to Spend',
  putIn: 'Put money in now',
  putInSub: 'From Free to Spend or elsewhere',
  horizonSub: 'When you know what it will cost',
  pause: 'Pause it',
  pauseBillSub: 'For a month or more',
  howPaid: 'How you’re paid',
} as const;

export const FROM_SPEND_WORDS = {
  chooserTitle: (name: string) => `Add to ${name}`,
  newPurchase: 'New purchase',
  fromSpend: 'From Spend',
  title: 'From Spend',
  search: 'Search purchases',
  empty: 'Nothing in Spend is waiting for an envelope.',
  noMatch: 'No purchase matches that.',
  sendTitle: (name: string) => `Put it in ${name}`,
} as const;

export const SEE_ITEM_WORDS = {
  label: (name: string) => `See ${name}`,
  sub: 'Everything about it, not just this pay',
} as const;

export const BILL_FILL_WORDS = {
  setAsideNow: (amount: string) => `${amount} set aside`,
  ofTotal: (amount: string) => `of ${amount}`,
  onTrack: (date: string) => `On track for ${date}`,
  shortBy: (amount: string, date: string) => `${amount} short by ${date}`,
  covered: 'Covered by Free to Spend',
  onTrackSoFar: 'On track so far',
  behindSoFar: (amount: string) => `${amount} behind so far`,
  paysSoFar: (count: number) =>
    count === 1 ? '1 pay planned so far' : `${count} pays planned so far`,
  gapPays: (count: number) =>
    count === 1 ? '1 pay comes up short' : `${count} pays come up short`,
  morePays: (count: number, each: string | null) =>
    `${count} more pays fill it${each === null ? '' : ` · ${each} each`}`,
  onePay: (date: string) => `Fills up ${date}`,
  waiting: (count: number) =>
    count === 1
      ? '1 pay waiting for you to confirm'
      : `${count} pays waiting for you to confirm`,
  allIn: 'All of it is set aside',
  freeFills: 'Free to Spend fills the rest',
  noPay: 'No pay comes before it is due',
  rowLabel: 'How it fills up',
  title: 'How it fills up',
  subtitle: (total: string, date: string) => `${total} by ${date}`,
  payTitle: (date: string) => `${date} pay`,
  movedTitle: 'You set aside',
  startTitle: 'Already put aside',
  coverTitle: 'From Free to Spend',
  dueTitle: (date: string) => `Due ${date}`,
  inLine: 'Set aside',
  movedLine: 'A move you made',
  gapLine: (amount: string) => `${amount} short that day`,
  waitingLine: 'Counts once you confirm it',
  plannedLine: 'Planned',
  coverLine: 'Counts until your pays catch up',
  dueLine: "Paid from what's set aside by then",
  dueShortLine: (amount: string) => `${amount} short`,
  shortOnce: (amount: string, once: string) => `${amount} short ${once}`,
  dueCoveredLine: 'Free to Spend covers the rest',
  duePartialLine: 'Later pays not worked out yet',
  putAside: 'Change what is set aside',
  amount: (amount: string) => `+${amount}`,
  runningIn: (amount: string) => `${amount} in`,
  fullEarly: (date: string, days: number) =>
    `Covered in full ${date}, ${days} ${days === 1 ? 'day' : 'days'} before it's due`,
  fullOnDue: (date: string) => `Covered in full ${date}, on its due day`,
  partialNote:
    "Pays that come before it is due aren't all worked out yet. They show here as the plan reaches them.",
  behindNote: (amount: string) =>
    `The pays worked out so far leave it ${amount} behind. Later pays may make it up.`,
  coveredNote: 'Free to Spend covers the rest until your pays catch up',
  shortNote: (amount: string, date: string) =>
    `${amount} short by ${date}. Set more aside or move the pay to fix it.`,
  shortCover: (amount: string, date: string) =>
    `${amount} short by ${date}. Cover it from money you have.`,
  shortNoPay: (amount: string, date: string) =>
    `${amount} short by ${date}. Pay it when money comes in, or move its due date.`,
  shortOutOfReach: (amount: string, date: string) =>
    `${amount} short for ${date}. Money added now won’t count toward it.`,
  fromFree: (amount: string) => `${amount} from Free to Spend`,
  showAmounts: 'Show amounts to see how it fills up',
  openPay: (date: string) => `Open the ${date} pay`,
} as const;

export const GOAL_DATE_WORDS = {
  reaches: (date: string) => `Reaches it ${date}`,
  none: (funding: string) =>
    `No date. ${funding.charAt(0).toUpperCase()}${funding.slice(1)} goes in.`,
  noneIdle: 'No date, and nothing goes in yet.',
  notReached: 'The coming pays don’t fill it yet.',
  tooFar: `Pick a date within ${GOAL_DATE_LIMIT_YEARS} years, or remove it.`,
};

export const EDIT_PAGE_WORDS = {
  done: 'Done',
  howOften: 'How often',
  title: (name: string) => `Edit ${name}`,
  change: 'Change',
  changeEmoji: 'Change the emoji',
  emojiTitle: 'Choose an emoji',
  stopLimit: 'Stop at a limit',
  limitOn: (name: string) =>
    `Once ${name} holds this much, its share stays in Free to Spend until you spend some.`,
  limitOff: 'It keeps filling every pay.',
  hidden: 'Hidden',
  notSet: 'Not set',
  save: 'Save changes',
  eachPay: 'Each pay',
  priority: 'Priority',
  whatFor: "What it's for",
  deleteNamed: (name: string) => `Delete ${name}`,
  saveFirst: 'Save your changes first.',
};

export const DELETE_WORDS = {
  title: (name: string) => `Delete ${name}`,
  holds: (name: string, amount: string) => `${name} holds ${amount}.`,
  where: 'Where should it go?',
  toFree: 'Deleting it moves that money to Free\u00a0to\u00a0Spend.',
  goes: (funding: string, to: readonly string[]) =>
    `Its ${funding} goes to ${joinNames(to)}.`,
  moves: 'Moves',
  from: 'From',
  to: 'To',
  freeDetail: 'Yours to use right away',
  keepDetail: 'It stays set aside, not free to spend',
  showAll: (count: number) => `Show all ${count}`,
  otherHolds: (amount: string) => `Holds ${amount}`,
  nothing: (name: string) => `${name} holds no money.`,
  purchases: (name: string) =>
    `Its purchases stay in Spend, still marked ${name}.`,
  history: 'Its history is kept.',
  elsewhere: 'Move it somewhere else',
  free: 'Free to Spend',
  keep: 'Leave it set aside',
  pause: 'Pause it instead',
  pick: (amount: string) => `Pick where the ${amount} goes`,
  addNote: 'Add a note',
  note: 'Note',
  cancel: 'Keep it',
  deleted: (name: string) => `Deleted ${name}`,
  undo: 'Undo',
  restored: (name: string) => `${name} is back`,
  restoredNotMoved: (name: string, to: string) =>
    `${name} is back, but its money is still in ${to}.`,
  moveBack: 'Move it back',
  restoredLine: (name: string) => `${name}: brought back.`,
  summary: (name: string) => `${name}: deleted.`,
  changed: 'It was changed on another device. Nothing was changed here.',
  failed: 'This did not save. Nothing was changed.',
};

export const ITEM_SHEET_R2_WORDS = {
  editAll: {
    bill: 'Edit name, due date and more',
    envelope: 'Edit name, emoji, limit and more',
    goal: 'Edit target, date and more',
  } as Partial<Record<string, string>>,
  moreDetails: 'More details',
  showToChange: 'Show amounts to change it',
  change: 'Change',
  firstDateNote: 'Nothing is set aside for it until it has a date.',
  resumeSub: 'From the next income day',
  paidFromFreeText: (amount: string) => `${amount} from Free to Spend`,
  latePayment: 'Late payment',
  latePaymentPaid: 'Payment',
  dueFact: (date: string) => `due\u00a0${date}`,
  freeUpText: (amount: string) =>
    `Free to Spend goes up ${amount}. The payment comes off when your bank shows it`,
  freeDownText: (amount: string) => `Free to Spend goes down ${amount}`,
  unheldText: (dates: string, isOne: boolean) =>
    `${dates} ${isOne ? 'stays' : 'stay'} unpaid`,
  fromDate: (amount: string, date: string) => `${amount} from ${date}`,
  datesShare: (date: string, amount: string) => `${date}’s ${amount}`,
  comesFromFree: (amount: string) => `${amount} comes from Free to Spend`,
  takes: (sources: string) => `Takes ${sources}`,
  leavingOver: (text: string, amount: string, endsOnName: boolean) =>
    `${text}, ${endsOnName ? 'which' : 'so Free to Spend'} would be ${amount} over`,
  ifPaidToday: (sources: string) => `If paid today, ${sources}`,
  otherPayments: (amount: string) => `${amount} from other payments`,
  otherPlaces: (amount: string) => `${amount} from other places`,
  nothingElse: 'Nothing else changes.',
  freeDownInAllText: (amount: string) =>
    `Free to Spend goes down ${amount} in all`,
  paymentName: (bill: string, date: string) => `${bill}’s ${date} payment`,
  paymentPaid: (bill: string, date: string) => `${bill}’s ${date} is paid`,
  paymentPaidWith: (bill: string, date: string, card: string) =>
    `${bill}’s ${date} is paid with ${card}`,
  stopsAt: (amount: string) => `Stops filling at ${amount}`,
  limitHolds: (held: string) => `Holds ${held} now`,
  limitFull: 'Full',
  fullStopsAt: (amount: string) => `Full · stops at ${amount}`,
  fullAt: (amount: string) => `Full\u00a0at\u00a0${amount}`,
  waitingBelow: (amount: string) => `Waiting\u00a0· fills below\u00a0${amount}`,
  stopsAtRefill: (limit: string, refill: string) =>
    `Stops filling at ${limit}, starts again below ${refill}`,
  waitingHelp: (held: string, refill: string) =>
    `Waiting: it holds ${held}, so nothing goes in until spending brings it under ${refill}.`,
  fullRefillHelp: (held: string, limit: string, refill: string) =>
    `Full: it holds ${held} and stops at ${limit}, so nothing goes in until spending brings it under ${refill}.`,
  fullHelp: (held: string, limit: string) =>
    `Full: it holds ${held} and stops at ${limit}, so nothing goes in until spending brings it under.`,
  removeLimit: 'Remove limit',
  removeLimitSub: 'Money starts going in again',
  removeLimitTitle: (amount: string) => `Remove the ${amount} limit?`,
  removeLimitMessage: 'Money starts going in again from the next income day.',
  removeLimitSummary: (name: string, amount: string) =>
    `Removed the ${amount} limit on ${name}`,
  limitRemoved: (name: string) => `Removed the limit on ${name}`,
  limitBackSummary: (name: string, amount: string) =>
    `Put back the ${amount} limit on ${name}`,
  limitBackFailed: 'Could not put the limit back. Set it again in Edit.',
  removeLimitFailed: 'Could not remove the limit. Try again.',
  setDueDate: 'Set the due date',
  eachTime: 'Each time',
  oncePay: 'One-time pay',
  balance: 'Balance',
  changeName: 'Change name',
  heldDetail: (amount: string) => `${amount} held · choose`,
  toppedUp: 'Topped up',
  setAsideHeading: 'Comes out of this pay',
  everythingPaid: 'Mark all paid',
  markedPaid: (name: string) => `Marked ${name} paid`,
  unmarkedPaid: (name: string) => `${name} is not marked paid`,
  undo: 'Undo',
} as const;

// Round 3: paying a whole payday at once, a tick that needs a connection, and one word for a shortfall.
export const CHECKLIST_R3_WORDS = {
  allPaid: 'All paid',
  markedAllPaid: (count: number) =>
    count === 1 ? 'Marked 1 bill paid' : `Marked ${count} bills paid`,
  nothingToMark: 'Those were already paid',
  undoneAll: (count: number) =>
    count === 1
      ? '1 bill is not marked paid'
      : `${count} bills are not marked paid`,
  markAllFailed: 'Those bills were not marked paid',
  needsConnection: 'No connection. Nothing was changed.',
  short: (amount: string) => `${amount} short`,
  /** A bill's line is one pay's part of a payment, so it says which figure is short. */
  shortOfShare: (amount: string) => `${amount} short of this pay’s share`,
  shortChoose: (short: string) => `${short} · choose`,
  shortNote: (name: string, amount: string) =>
    `${name} ${amount} short · choose first`,
  heldNote: (name: string, amount: string) =>
    `${name} ${amount} held · choose first`,
  notStarted: 'Not started',
  partlyMarked: (marked: number, of: number) =>
    `Marked ${marked} of ${of} bills paid`,
  restNeedsConnection: 'The rest need a connection.',
  restNotSaved: 'The rest did not save. Try them again.',
} as const;

export const CALENDAR_PERIOD_LABELS: Record<
  (typeof CALENDAR_PERIODS)[number],
  string
> = {
  weekly: 'Weekly',
  every2Weeks: 'Every 2 weeks',
  twiceMonthly: 'Twice a month',
  monthly: 'Monthly',
  yearly: 'Yearly',
};

/** What follows the amount for one period: "$600 a month". */
export const CALENDAR_PERIOD_UNITS: Record<
  (typeof CALENDAR_PERIODS)[number],
  string
> = {
  weekly: 'a week',
  every2Weeks: 'every 2 weeks',
  twiceMonthly: 'twice a month',
  monthly: 'a month',
  yearly: 'a year',
};

/** The answers to "How often?": a calendar period, or a share of each pay. */
export const HOW_OFTEN_PAYCHECK = 'paycheck';
export const HOW_OFTEN_WORDS = {
  title: 'How often does it get money?',
  goalTitle: 'How often does money go in?',
  caption: 'How often',
  paycheck: 'From a paycheck',
  /** The folded "How often" row once it was skipped. */
  skippedSummary: {
    envelope: 'Not set yet',
    goal: 'Not saving for it yet',
  },
  skippedNote: 'Pick one above when you are ready',
  /** The line under "Skip for now". */
  skipNote: {
    envelope: 'Nothing goes in until you set it',
    goal: 'Nothing goes in until you start saving for it',
  },
  /** An envelope nothing goes into, as its row and history say it. */
  envelopeIdle: 'Nothing goes in for now',
  /** The same state inside a change line ("Funding nothing for now to $150.00 a month"). */
  idleInChange: 'nothing for now',
  perPeriodLabel: 'Amount',
  paycheckAmountTitle: 'How much from each pay?',
  fromWhich: 'Which pay',
  allSources: 'Each pay, all sources',
  eachSource: (name: string) => `Each ${name} pay`,
  unnamedSource: 'that source',
  percentOf: 'of each pay',
  percentOfSource: (name: string) => `of each ${name} pay`,
  restTitle: 'Whatever is left of each pay',
  restHelp: 'What is left after the items above it.',
  needsIncome: 'Add income first',
  badAmount: 'Enter an amount above $0, like 600.00.',
  currentTitle: 'How much is in it now?',
  current: 'In it now',
  holdingNotRecorded: (name: string) =>
    `${name} was added. What it holds did not save.`,
  notBeingAdded: 'Not saving for it yet',
} as const;

/** The "Comes out of" question an envelope's or goal's funding asks when there is more than one pay. */
export const FUNDING_PAY_WORDS = {
  title: 'Which pay does it come out of?',
  label: 'Comes out of',
  everyPay: 'Every pay',
  percentOfPay: (pay: string) => `of ${pay}`,
  suffix: (pay: string) => `from ${pay}`,
  /** The change log's phrase when no one pay is picked. */
  logEveryPay: 'every pay',
  gone: 'Its pay is no longer in the plan, so nothing goes in',
} as const;

/** Round 4, package C: Home, Days, Plan and Spend screens. */
export const FIX_WORDS = {
  noIncome: (name: string) => `${name} has no income before it is due`,
  noIncomeMany: (names: readonly string[]) =>
    names.length <= 3
      ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} have no income before they are due`
      : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more have no income before they are due`,
  firstDueOn: (date: string) => `The first is due\u00a0${date}`,
  noPick: (name: string) =>
    `${name} comes from a pay that is not before it is due`,
  short: (name: string, amount: string) => `${name} ${amount} short`,
  dueOn: (date: string) => `Due\u00a0${date}`,
  runsShortOn: (date: string) => `On ${date}`,
  frontedShort: (name: string) => `Free to Spend can't cover ${name}`,
  frontedOn: (date: string, pay: string) => `On ${date}, before the ${pay} pay`,
  frontedSummary: (name: string, date: string, pay: string) =>
    `Free to Spend can't cover ${name} on ${date} before the ${pay} pay`,
  openDay: 'Open this income day',
  openUndated: 'See the bills with no due date',
  openPaidFrom: 'Change which pay it comes from',
  openIncomeEnd: 'Change when your pay ends',
  addIncome: 'Add expected money',
  needsDate: (names: readonly string[]) =>
    names.length === 1
      ? `${names[0]} needs a due date`
      : names.length <= 3
        ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} need a due date`
        : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more need a due date`,
  nothingSetAside: (count: number) =>
    count === 1
      ? 'Nothing is set aside for it until then'
      : 'Nothing is set aside for them until then',
  openDueBill: 'Set its due date',
  incomeEnds: (date: string) =>
    `Your last income day is ${date}. Nothing is planned after it.`,
} as const;

export const DAYS_VIEWS = ['list', 'calendar'] as const;

export const DAYS_CALENDAR_WORDS = {
  viewLabel: 'Days view',
  list: 'List',
  calendar: 'Calendar',
  previousMonth: 'Show the previous month',
  nextMonth: 'Show the next month',
  today: 'Today',
  legend: {
    income: 'Income',
    bill: 'Bill',
    card: 'Card due',
    goal: 'Goal date',
    goalBehind: 'Goal behind',
    planChange: 'Plan change',
  },
  monthTotals: (income: string, bills: string) => `+${income} · -${bills}`,
  monthIncomeOnly: (income: string) => `+${income}`,
  monthBillsOnly: (bills: string) => `-${bills}`,
  nothingOnDay: 'Nothing on this day',
  goalDate: 'Goal date',
  more: (count: number) => `+${count}`,
  dayLabel: (date: string, count: number) =>
    count === 0
      ? date
      : `${date}, ${count} ${count === 1 ? 'thing' : 'things'}`,
} as const;

export const PLAN_CHANGE_WORDS = {
  stops: (name: string) => `${name} stops`,
  starts: (name: string) => `${name} starts`,
  returns: (name: string) => `${name} returns`,
  changes: (name: string) => `${name} changes`,
  viewTitle: 'Different this time',
} as const;

/** The coming-changes row, a change's own sheet and the "What will change?" question. */
export const COMING_WORDS = {
  changesOn: (date: string, figures: string) => `${figures} from ${date}`,
  changesOnPlain: (date: string) => `Changes ${date}`,
  startsOn: (date: string) => `Starts ${date}`,
  withEvent: (text: string, event: string) => `${text} \u00b7 ${event}`,
  many: (count: number, first: string) =>
    `${count} coming changes \u00b7 first on ${first}`,
  backAfter: (lastDay: string) => `Back after ${lastDay}`,
  goesTo: (name: string, figure: string) => `${name} goes to ${figure}`,
  goesBackTo: (name: string, figure: string) =>
    `${name} goes back to ${figure}`,
  lineChanges: (name: string, figures: string, date: string) =>
    `${name}: ${figures} from ${date}`,
  lineChangesPlain: (name: string, date: string) =>
    `${name} changes from ${date}`,
  lineStopsSaving: (name: string, date: string) =>
    `${name} stops saving from ${date}`,
  lineEnds: (name: string, lastDay: string) => `${name} ends after ${lastDay}`,
  lineStarts: (name: string, date: string) => `${name} starts ${date}`,
  lineReturns: (name: string, figure: string, lastDay: string) =>
    `${name} goes back to ${figure} after ${lastDay}`,
  lineReturnsPlain: (name: string, lastDay: string) =>
    `${name} goes back after ${lastDay}`,
  untilOnly: (lastDay: string) => `Until ${lastDay}`,
  listTitle: 'Coming changes',
  thingsChange: (count: number) => `${count} things change`,
  dayListTitle: (day: string) => `Changing ${day}`,
  whatChanges: 'What changes',
  whenCaption: 'When',
  from: (date: string) => `From ${date}`,
  until: (lastDay: string) => `Until ${lastDay}, then it goes back`,
  stopsAfter: (lastDay: string) => `Stops after ${lastDay}`,
  partOfCaption: 'Part of',
  openEventSub: 'Open the event',
  tie: 'Add to an event',
  changeEvent: 'Change event',
  untie: (event: string) => `Take out of ${event}`,
  untieSub: 'The change stays',
  tieTitle: 'Which event is it part of?',
  tieNone: 'No open events to add it to.',
  tieOn: (event: string) => `Added to ${event}`,
  untied: (event: string) => `Taken out of ${event}`,
  tieFailed: 'This did not save.',
  cancel: 'Cancel this change',
  cancelConfirm: 'Cancel the change',
  cancelKeep: 'Keep it',
  cancelTitleChange: (name: string, figures: string, date: string) =>
    `Cancel ${name} ${figures} from ${date}?`,
  cancelTitlePlain: (name: string, date: string) =>
    `Cancel the change to ${name} from ${date}?`,
  cancelTitleStop: (name: string, lastDay: string) =>
    `Cancel ${name} ending after ${lastDay}?`,
  cancelTitleStart: (name: string, date: string) =>
    `Cancel ${name} starting ${date}?`,
  cancelBody: 'You can plan it again.',
  cancelEntry: (name: string, what: string, date: string) =>
    `Cancelled: ${name} ${what} from ${date}`,
  cancelEntryStop: (name: string) => `${name} won't end after all`,
  cancelled: (name: string) => `Cancelled the change to ${name}`,
  cancelFailed: 'This did not cancel.',
  gone: 'That change is no longer there.',
  planChange: 'Plan a change',
  planTitle: 'What will change?',
  planAmount: 'A new amount from a date',
  planAmountSub: 'It stays that way until you change it again',
  planStretch: 'A different amount for a while',
  planStretchSub: 'Then it goes back to what it is now',
  planPause: 'Pause it',
  planPauseSub: 'Stop it for a while, then it comes back',
  planNone: 'Nothing can be planned for this one.',
  somethingNew: 'Something new',
  newTitle: 'What is new?',
  newStartsTitle: 'When does it start?',
  newStartsLabel: 'Starts on',
  newStartsBlocker: 'Pick a day after today, within ten years.',
  newNext: 'Next',
} as const;

export const PAUSE_BILL_WORDS = {
  title: (name: string) => `Pause ${name}`,
  heading: 'For how long?',
  next: 'Next payment',
  few: 'A few payments',
  until: 'Until a date',
  countLabel: 'How many payments',
  dateLabel: 'Pause until',
  badCount: 'Enter how many payments, at least 1.',
  through: (date: string) =>
    `Nothing is due through ${date}. Then it comes back.`,
} as const;

export const PAUSE_PAY_WORDS = {
  label: 'Pause it',
  subtitle: 'Stop it for a while, then it comes back',
  zeroOnlyPause: 'Zero pay is only for a while. Pick when it comes back.',
} as const;

export const DAYS_WORDS = {
  billsCovered: 'Every bill covered',
  asPlanned: 'Set aside as planned',
  billsLate: (name: string, count: number) =>
    count === 1 ? `${name} is late` : `${count} bills late`,
  coming: 'Coming up',
  earlier: 'Earlier',
  seeAll: (count: number) => `See all ${count}`,
  addExpected: 'Add expected money',
  addExpectedShort: 'Add money',
  earlierMonths: 'Earlier months',
  backToRecent: 'Recent days',
  loadingMonth: 'Getting these income days.',
  loadingDay: 'Getting this day.',
  failedMonth: 'These income days did not load.',
  emptyMonth: 'No income confirmed this month.',
  noMatch: 'No income day matches that.',
  readOnlyNote: (boundary: string) => `Before ${boundary}: view only`,
  readOnlyHelp: (boundary: string) =>
    `To fix a balance, correct a pay from ${boundary} on.`,
  nextAllSet: 'All set',
  changed: 'Changed for this pay',
  oneTime: 'One-time money',
  skippedWas: (amount: string) => `Skipped · was ${amount}`,
  allSet: 'All set',
  allBills: 'All set · every bill covered',
  short: (amount: string | null) =>
    amount === null ? 'Something came up short' : `${amount} short`,
  light: (amount: string | null, fact: string) =>
    `${amount === null ? 'Came in light' : `${amount} light`} · ${fact}`,
  nothingElse: 'nothing else changed',
  coveredBy: (name: string) => `${name} covered it`,
} as const;

export const PLAN_VIEW_EMOJI = {
  priority: '🥇',
  income: '💵',
  bills: '🧾',
  envelopes: '✉️',
  goals: '🎯',
  horizon: '🗓️',
  cards: '💳',
} as const;

export const BY_PRIORITY_WORDS = {
  lightPay: 'When a pay is light, the fun stuff gives first.',
  change: 'Change what comes first',
  idle: 'Not getting money now',
  addBill: 'Add a bill',
} as const;

export const SHORT_WORDS = {
  tabAria: (label: string) => `${label}, something is short`,
  rowShort: (amount: string, date: string) => `${amount} short · ${date}`,
  count: (count: number) => `${count} short`,
  why: 'Why these count as short',
  whyRule:
    'Envelopes and goals a coming pay gives less than they need, and bills and Horizon costs that won’t be whole by their due day.',
  whyNone: 'Nothing is short.',
  whySource: {
    pay: 'A coming pay gives less than it needs',
    bill: 'Not whole by its due day',
    horizon: 'A Horizon cost that won’t be covered by its due day',
  },
} as const;

/** The Plan tab's overview: the tiles that open each view, their Monthly | Total switch and the pull that reveals them. */
export const PLAN_OVERVIEW_WORDS = {
  tilesLabel: 'Plan overview',
  modeLabel: 'What the tiles show',
  modes: [
    { value: 'monthly', label: 'Monthly' },
    { value: 'total', label: 'Total' },
  ],
  viewAll: 'View all',
  viewLess: 'View less',
  pullHint: 'Keep pulling to refresh Runway',
  releaseHint: 'Let go to refresh Runway',
  refreshing: 'Refreshing Runway',
  nothingYet: 'Nothing yet',
  monthly: 'a month',
  dueBeforePay: (payDay: string) => `due by ${payDay}`,
  nothingBeforePay: 'Nothing due',
  savedOf: ' of ',
  nothingShort: 'Nothing short',
  shortInTotal: 'short',
  tileAria: (name: string, figure: string) => `${name} · ${figure}. Open`,
  priorityTotal: (counted: string) => `${counted}: `,
  priorityRest: ' a month',
  priorityHelpTitle: 'What the dial counts',
  priorityHelp:
    'Bills, envelopes, goals and Horizon items at the priorities the dial counts.',
} as const;

/** Quick periods on Spend, as the URL keeps them; any other value is a month as `yyyy-mm`. */
export const SPEND_PERIODS = ['month', 'lastMonth', '30', '90'] as const;
export const DEFAULT_SPEND_PERIOD = 'month' as const;

/** What Spend's Kind filter narrows to, as the URL keeps it; none shows every purchase and refund that counts. */
export const SPEND_KINDS = [
  'purchases',
  'moneyIn',
  'refunds',
  'notCounted',
] as const;

/** The headings over a list of the person's cards and accounts when it holds both. */
export const BANK_CHOICE_WORDS = {
  cards: 'Cards',
  accounts: 'Accounts',
} as const;

export const SPEND_FILTER_WORDS = {
  label: 'Filter purchases',
  kind: 'Kind',
  kinds: {
    purchases: 'Purchases',
    moneyIn: 'Money in',
    refunds: 'Refunds',
    notCounted: 'Not counted',
  },
  cards: 'Cards',
  accounts: 'Accounts',
  where: 'Envelope',
  needsHome: 'Not placed yet',
  freeToSpend: 'Free to Spend',
  amount: 'Amount',
  amountLabel: 'Amount range',
  amountChip: (from: string, to: string) => `${from} to ${to}`,
  minLabel: 'Lowest amount',
  maxLabel: 'Highest amount',
  paidBill: (name: string) => `Paid ${name}`,
  cameBack: 'Came back',
  inFree: 'In Free to Spend',
  toPay: 'Your pay',
  cameIn: 'Came in',
  onItsWay: 'On its way',
  onItsWayIntro:
    'The bank has not settled these yet, so they don’t count as money in until they clear.',
  onItsWayPending: 'Pending',
  waitingFor: (account: string) => `Pending · ${account}`,
  otherAccount: 'the other account',
  show: (count: number) =>
    `Show ${count} ${count === 1 ? 'purchase' : 'purchases'}`,
  showShort: (count: number) => `Show ${count}`,
} as const;

export const SPEND_PERIOD_LABELS = {
  month: 'This month',
  lastMonth: 'Last month',
  '30': 'Past 30 days',
  '90': 'Past 90 days',
} as const;

export const SPEND_PERIOD_WORDS = {
  total: 'Spent',
  period: 'Period',
  months: 'Older months',
  failed: 'These purchases did not load. Nothing was changed.',
  emptyPeriod: 'Nothing spent.',
  loading: 'Getting these purchases.',
} as const;

export const QUICK_PICK_COUNT = { bill: 11, goal: 5, envelope: 5 } as const;

export const BILL_QUICK_PICKS = [
  {
    name: 'Rent',
    emoji: '🏠',
    priority: 'must',
    aliases: ['Apartment'],
    ruledOutBy: ['Mortgage'],
  },
  {
    name: 'Mortgage',
    emoji: '🏡',
    priority: 'must',
    aliases: ['Home loan', 'House payment'],
    ruledOutBy: ['Rent'],
  },
  { name: 'Electricity', emoji: '💡', aliases: ['Electric', 'Power'] },
  { name: 'Water', emoji: '🚰', aliases: ['Sewer'] },
  { name: 'Internet', emoji: '🌐', aliases: ['Wifi', 'Wi-Fi', 'Broadband'] },
  { name: 'Phone', emoji: '📱', aliases: ['Cell', 'Mobile'] },
  {
    name: 'Car payment',
    emoji: '🚗',
    aliases: ['Car loan', 'Auto loan', 'Car note', 'Auto payment'],
  },
  {
    name: 'Car insurance',
    emoji: '🛡️',
    priority: 'must',
    aliases: ['Auto insurance'],
  },
  {
    name: 'Health insurance',
    emoji: '🩺',
    priority: 'must',
    aliases: ['Medical insurance'],
  },
  {
    name: 'Streaming',
    emoji: '📺',
    aliases: ['Netflix', 'Hulu', 'Disney+', 'HBO', 'Peacock', 'Paramount+'],
  },
  { name: 'Gym', emoji: '🏋️', aliases: ['Fitness', 'Health club'] },
  { name: 'Trash', emoji: '🗑️', aliases: ['Garbage', 'Waste'] },
  {
    name: 'Student loan',
    emoji: '🎓',
    priority: 'must',
    aliases: ['Student loans'],
  },
  {
    name: "Renter's insurance",
    emoji: '🔑',
    priority: 'must',
    aliases: ['Renters insurance'],
    ruledOutBy: ['Home insurance'],
  },
  {
    name: 'Home insurance',
    emoji: '🏘️',
    priority: 'must',
    aliases: ['Homeowners insurance', 'House insurance'],
    ruledOutBy: ["Renter's insurance"],
  },
  { name: 'Childcare', emoji: '🧸', aliases: ['Daycare', 'Child care'] },
  { name: 'Life insurance', emoji: '📜', aliases: [] },
  { name: 'Music', emoji: '🎵', aliases: ['Spotify', 'Apple Music'] },
  {
    name: 'Cloud storage',
    emoji: '☁️',
    aliases: ['iCloud', 'Google One', 'Dropbox'],
  },
  { name: 'Pet insurance', emoji: '🐾', aliases: [] },
] as const;

export const GOAL_QUICK_PICKS = [
  {
    name: 'Emergency fund',
    emoji: '🛟',
    aliases: ['Emergency', 'Emergency cushion', 'Rainy day'],
  },
  { name: 'Vacation', emoji: '🏖️', aliases: ['Travel', 'Trip', 'Getaway'] },
  { name: 'New car', emoji: '🚗', aliases: ['Car', 'Next car'] },
  {
    name: 'Home repairs',
    emoji: '🛠️',
    aliases: ['House repairs', 'Home maintenance'],
  },
  {
    name: 'Holiday gifts',
    emoji: '🎁',
    aliases: ['Christmas', 'Holidays'],
  },
  {
    name: 'Down payment',
    emoji: '🔑',
    aliases: ['New home', 'New house'],
  },
  {
    name: 'Pay off debt',
    emoji: '💳',
    aliases: ['Debt', 'Debt payoff'],
  },
  { name: 'Wedding', emoji: '💍', aliases: [] },
  {
    name: 'New laptop',
    emoji: '💻',
    aliases: ['Laptop', 'Computer', 'New computer'],
  },
  { name: 'Moving', emoji: '📦', aliases: ['Move'] },
  { name: 'Education', emoji: '📚', aliases: ['School', 'Tuition', 'College'] },
  { name: 'New phone', emoji: '📱', aliases: ['Phone'] },
  { name: 'Furniture', emoji: '🛋️', aliases: ['New furniture', 'Couch'] },
  { name: 'Medical', emoji: '🩹', aliases: ['Medical bills', 'Health'] },
  { name: 'Baby', emoji: '👶', aliases: ['New baby'] },
  { name: 'Retirement', emoji: '🌅', aliases: ['IRA', '401k'] },
] as const;

export const ENVELOPE_QUICK_PICKS = [
  { name: 'Groceries', emoji: '🛒', aliases: ['Supermarket'] },
  {
    name: 'Dining out',
    emoji: '🍽️',
    aliases: ['Eating out', 'Restaurants', 'Takeout', 'Dining'],
  },
  { name: 'Gas', emoji: '⛽', aliases: ['Fuel', 'Gasoline', 'Gas station'] },
  { name: 'Household', emoji: '🧺', aliases: ['Home supplies'] },
  { name: 'Fun money', emoji: '🎟️', aliases: ['Entertainment'] },
  {
    name: 'Personal care',
    emoji: '🧴',
    aliases: ['Self care', 'Toiletries', 'Haircuts'],
  },
  { name: 'Clothes', emoji: '👕', aliases: ['Clothing'] },
  {
    name: 'Pets',
    emoji: '🐾',
    aliases: ['Pet care', 'Pet supplies', 'Pet food', 'Dog', 'Cat'],
  },
  { name: 'Coffee', emoji: '☕', aliases: ['Cafe', 'Coffee shop'] },
  { name: 'Gifts', emoji: '🎁', aliases: ['Presents'] },
  {
    name: 'Health',
    emoji: '💊',
    aliases: ['Medical', 'Pharmacy', 'Medicine'],
  },
  {
    name: 'Transit',
    emoji: '🚌',
    aliases: ['Transportation', 'Rideshare'],
  },
  { name: 'Kids', emoji: '🧒', aliases: ['Children'] },
  { name: 'Hobbies', emoji: '🎨', aliases: [] },
] as const;

/** Words a person adds to a name that don't change which common item it is ("Electric bill", "Vacation fund", "Grocery budget"). */
export const QUICK_PICK_FILLER_WORDS = {
  bill: ['bill', 'bills', 'monthly'],
  goal: ['fund', 'savings', 'saving', 'for'],
  envelope: ['budget', 'spending', 'money'],
} as const;

// Round 4, package F: views an item sheet swaps in, and one wording for the action views.
export const ITEM_VIEW_WORDS = {
  historyTitle: 'History',
  historyEmpty: 'No changes yet',
  historyLoading: 'Getting the changes.',
  historyOlder: 'Older changes are in History.',
  historyFailed: 'The history did not load.',
  purchasesTitle: 'Purchases this month',
  purchasesEmpty: 'Nothing spent from it this month.',
  moneyStart: 'Starting amount',
  moneyPay: 'Income day',
  moneyFrom: (name: string) => `From ${name}`,
  moneyTo: (name: string) => `To ${name}`,
  moneyOutsideIn: 'Added by you',
  moneyOutsideOut: 'Taken out by you',
  moneyPaid: 'Marked paid',
  moneyWentTo: (name: string) => `Went to ${name}`,
  moneyEdited: 'Edited',
  moneyByRule: 'By your rule',
  moneyEarlier: 'Brought forward',
  purchaseRefund: 'Refund',
  purchasesTotalsNote:
    'Each total also counts moves and pay days, which History shows.',
  moneyEarlierDetail: (date: string) => `Before ${date}`,
  moneyEarlierRestDetail: (date: string) => `Everything else before ${date}`,
  moneyLoading: 'Getting what moved in and out.',
  goalFigure: 'saved',
  billFigure: 'set aside',
  horizonFigure: 'held',
} as const;

const skippedText = (skipped: readonly string[]) =>
  skipped.length === 0
    ? ''
    : `${formatList([...skipped])} ${skipped.length === 1 ? 'has' : 'have'} nothing left, so `;

export const SPILL_WORDS = {
  ranOut: SPILL_ENGINE_WORDS.ranOut,
  part: SPILL_ENGINE_WORDS.part,
  runsOut: (name: string, skipped: readonly string[], parts: string) =>
    `${name} runs out: ${skippedText(skipped)}${parts}.`,
  sheetCaption: (name: string) => `${name} ran out, so the rest came from`,
  sheetCaptionHidden: 'Split across envelopes',
  row: 'If it runs out',
  rowEmpty: 'Ask me',
  title: (name: string) => `When ${name} runs out`,
  hint: 'In this order, then Free to Spend',
  add: 'Add an envelope',
  pickTitle: 'Which envelope pays next?',
  moveUp: 'Move up',
  moveDown: 'Move down',
  remove: 'Remove',
  exampleCents: 3_000,
  example: (amount: string, skipped: readonly string[], parts: string) =>
    `A ${amount} overspend: ${skippedText(skipped)}${parts}.`,
  exampleHidden: 'Show amounts to see an example',
  free: 'Free\u00a0to\u00a0Spend',
  toast: (name: string) => `Saved what pays when ${name} runs out`,
  toastCleared: (name: string) => `${name} no longer spills over`,
  summary: (name: string, chain: string) =>
    `${name}: when it runs out, ${chain}.`,
  summaryCleared: (name: string) =>
    `${name}: nothing set for when it runs out.`,
  saveFailed: 'Could not save.',
} as const;

export const CHECK_RESULT_WORDS = {
  fits: 'It fits',
  left: 'left',
  over: (name: string) => `${name} would be over`,
  overBy: 'over',
  free: 'Free to Spend',
  fromFree: 'It could come from Free to Spend, then the lowest priority first',
  fromOthers: 'It could come from, lowest priority first',
  fromChain: 'It would come from, in the order you set',
  uncovered: (amount: string) =>
    `${amount} is more than Free to Spend and the other envelopes hold. Free to Spend would go over-assigned.`,
} as const;

export const ITEM_KIND_NOUNS = {
  bill: 'bill',
  envelope: 'envelope',
  goal: 'goal',
  payLine: 'pay',
  source: 'income source',
  group: 'item',
  horizon: 'event',
} as const;

/** Rows of "Things to fix" drawn before "Show N more". */
export const FIX_ROWS_SHOWN = 12;

/** Rows any Runway list holds before it offers a search. */
export const RUNWAY_SEARCH_THRESHOLD = 5;

export const GROUP_WORDS = {
  setDue: 'Set one due date',
  setDueSub: (count: number, isAll: boolean) =>
    isAll
      ? `For all ${count} bills in this group`
      : `For the ${count} bills it can change`,
  duePickDay: 'Pick a day to continue',
  dueUndone: 'Due dates put back',
  dueUndoPartial: (done: number, total: number, failed: string[]) =>
    `Put back ${done} of ${total} due dates. ${failed.join(', ').replace(/, ([^,]*)$/, ' and $1')} did not change back.`,
  dueUndoStale: (names: string[]) =>
    `${names.join(', ').replace(/, ([^,]*)$/, ' and $1')} changed since, so ${names.length === 1 ? 'it was' : 'they were'} left as is.`,
  dueUndoFailed: 'The due dates did not change back. Nothing was undone.',
  dueQuestion: 'When are they all due?',
  dueCaption: 'Due',
  dueAction: 'Set the due date',
  dueNothingToChange: 'Every bill here already has this due date.',
  dueSkipped: (count: number) =>
    count === 1
      ? '1 bill keeps its own date: it is paid, ends first or repeats its own way.'
      : `${count} bills keep their own dates: paid, ending first or repeating their own way.`,
  dueReplaceTitle: 'Replace their due dates?',
  dueReplaceBody: (bills: string[], date: string, repeats: string | null) =>
    `${
      bills.length <= 3
        ? bills.join(', ').replace(/, ([^,]*)$/, ' and $1')
        : `${bills.slice(0, 2).join(', ')} and ${bills.length - 2} more`
    } already ${bills.length === 1 ? 'has a due date' : 'have due dates'}. Replace ${bills.length === 1 ? 'it' : 'them'} with ${date}?${repeats ? ` ${repeats}` : ''}`,
  dueDone: (count: number, date: string) =>
    `Due\u00a0${date} on ${count} ${count === 1 ? 'bill' : 'bills'}`,
  dueReplace: 'Replace',
  dueToast: (count: number) =>
    `Set the due date on ${count} ${count === 1 ? 'bill' : 'bills'}`,
  duePartial: (done: number, total: number, failed: string[]) =>
    `Set the due date on ${done} of ${total} bills. ${failed.join(', ').replace(/, ([^,]*)$/, ' and $1')} did not save; the others did.`,
  dueFailed: 'The due date did not save.',
  dueSummary: (name: string, change: string, from: string) =>
    `${name}: ${change}, from ${from}.`,
  ungrouped: 'Other bills',
  startingLater: 'Starting later',
  ungroupedEnvelopes: 'Other envelopes',
  ungroupedGoals: 'Other goals',
  goalsIdle: 'Not saving yet',
  goalsCompleted: 'Completed',
  envelopesIdle: 'Nothing going in',
  perMonth: (amount: string) => `${amount} a month`,
  saved: 'saved',
  goalsHelpTitle: 'What your goals add up to',
  savingToward: (amount: string) => `Saving toward ${amount} in all.`,
  monthLabel: 'Together, each month',
  openLabel: (name: string) => `${name}, open`,
  rename: (name: string) => `Rename ${name}`,
  nameLabel: 'Name',
  startingPriority: 'Priority',
  startingPriorityHelp:
    'Sets every item here to this priority, and new ones start the same. You review before saving. None changes nothing now.',
  priorityRowLabel: {
    all: 'Everything',
    bill: 'Bills',
    envelope: 'Envelopes',
    goal: 'Goals',
  } as Record<'all' | 'bill' | 'envelope' | 'goal', string>,
  priorityMixed: 'Mixed',
  priorityScope: (row: 'all' | 'bill' | 'envelope' | 'goal', group: string) =>
    row === 'all'
      ? `everything in ${group}`
      : row === 'bill'
        ? `${group}'s bills`
        : row === 'envelope'
          ? `${group}'s envelopes`
          : `${group}'s goals`,
  priorityConfirmTitle: (scope: string, priority: string) =>
    `Set ${scope} to ${priority}?`,
  priorityConfirmLead: (priority: string) =>
    `New ones you add start at ${priority} too. This replaces the priority set on each of these:`,
  priorityNoneSet: (
    row: 'all' | 'bill' | 'envelope' | 'goal',
    group: string,
    kinds: readonly ('bill' | 'envelope' | 'goal')[],
  ) =>
    `New ${joinNames(
      (row === 'all' ? kinds : [row]).map((kind) => `${kind}s`),
    )} in ${group} start at Should, as they do anywhere. Nothing already there changed.`,
  priorityMoves: (name: string, from: string, to: string) =>
    `${name} goes from ${from} to ${to}`,
  priorityFolds: (
    name: string,
    priority: string,
    total: string | null,
    parts: string[],
  ) =>
    `${name} becomes ${priority} for ${total === null ? 'its full amount' : `the full ${total}`} (was ${parts.join(' + ')})`,
  priorityAlsoMoves: (fold: string, from: string, to: string) =>
    `${fold}; where it was ${from}, it becomes ${to} too`,
  priorityConfirmMore: (count: number) => `and ${count} more`,
  priorityConfirm: (priority: string) => `Set to ${priority}`,
  prioritySummary: (
    priority: string,
    group: string,
    lines: string[],
    date: string,
  ) =>
    `Set to ${priority} with the ${group} group, from ${date}: ${lines.join('; ')}.`,
  priorityDone: (count: number, priority: string) =>
    `${count === 1 ? '1 item is' : `${count} items are`} now ${priority}.`,
  priorityAlready: (scope: string, priority: string) =>
    `${scope.charAt(0).toUpperCase()}${scope.slice(1)} ${scope.startsWith('everything') ? 'is' : 'are'} already ${priority}.`,
  priorityStale: (names: string[], priority: string) =>
    `${joinNames(names)} ${names.length === 1 ? 'is' : 'are'} not fully ${priority}.`,
  priorityMakeAll: (priority: string) => `Make all ${priority}`,
  priorityFailed: 'The priority did not save.',
  priorityMoved: 'This group changed. Pick again.',
  priorityTooMany: 'Too many at once. Change one section at a time.',
  priorityApplying: 'Changing priorities…',
  noPriority: 'None',
  archive: (name: string) => `Stop using ${name}`,
  archiveSub: 'They stay, with no group.',
  archiveTitle: (name: string) => `Stop using ${name}?`,
  archiveBody: (bills: number, envelopes: number, goals: number) =>
    bills + envelopes + goals === 0
      ? 'Nothing is for it right now.'
      : `Its ${countMembers(bills, envelopes, goals)} stay in your plan, with no group.`,
  archived: (name: string, bills: number, envelopes: number, goals: number) =>
    bills + envelopes + goals === 0
      ? `Stopped using ${name}.`
      : `Stopped using ${name}. Its ${countMembers(bills, envelopes, goals)} stay, with no group.`,
  archivedToast: (name: string) => `Stopped using ${name}`,
  addBill: (name: string) => `Add a bill for ${name}`,
  addEnvelope: (name: string) => `Add an envelope for ${name}`,
  addGoal: (name: string) => `Add a goal for ${name}`,
  billsHeading: 'Bills',
  envelopesHeading: 'Envelopes',
  goalsHeading: 'Goals',
  changeLabel: 'Group',
  inGroup: 'Group',
  none: 'Not in a group',
  unset: 'Not in a group',
  noBills: 'Nothing here yet',
  noSetMonthly: 'No set amount a month',
  savedWord: 'saved',
  nameTaken: (name: string) => `You already have ${name}.`,
  oneTimeDue: (date: string) => `due\u00a0${date}`,
  oneTimeCount: (count: number) => `in ${count} one-time bills`,
  oneTimeLabel: 'Together, one-time',
  moved: (item: string, name: string) => `${item} is now in ${name}`,
  movedOut: (item: string, name: string) => `${item} is out of ${name}`,
  movedClear: (item: string) => `${item} is not in a group`,
  willBe: (name: string) => `A new group, ${name}, will be made.`,
  plusOneTime: (amount: string, count: number, due: string | null) =>
    count === 1 && due !== null
      ? `Plus ${amount} due\u00a0${due}`
      : `Plus ${amount} in ${count} one-time bills`,
  members: (names: readonly string[]) =>
    names.length <= 4
      ? names.join(', ')
      : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`,
  archiveFailed: 'This did not stop.',
  saveFailed: 'This did not save.',
  ofWord: 'of',
  basisTitle: 'What this counts',
  basis: 'A usual month. One-time bills aren’t in it.',
  rangePicked: (pay: boolean, end: string, hasOwn: boolean) =>
    `${pay ? `Pay that varies counts at ${end}` : `Bills that vary count at ${end}`}${hasOwn ? ', unless one has its own setting' : ''}.`,
  rangeShown: (pay: boolean, end: string, hasOwn: boolean) =>
    `${pay ? `Pay that varies counts at ${end}` : `Bills that vary count at ${end}`}${hasOwn ? ', unless one has its own setting' : ''}.`,
  shareKind: { bills: 'Bills', envelopes: 'Envelopes', goals: 'Goals' },
  shareWhole: (name: string) => `All of ${name}`,
  chooseEmoji: (name: string) => `Choose an emoji for ${name}`,
  changeEmoji: (name: string) => `Change the emoji for ${name}`,
  emojiLabel: 'Emoji',
  removeEmoji: 'Remove emoji',
  uncounted: (count: number) =>
    count === 1
      ? 'One item here has no set amount or schedule, so it’s left out.'
      : `${count} of these have no set amount or schedule, so they’re left out.`,
} as const;

const countMembers = (bills: number, envelopes: number, goals: number) =>
  joinNames(
    [
      bills > 0 ? `${bills} ${bills === 1 ? 'bill' : 'bills'}` : null,
      envelopes > 0
        ? `${envelopes} ${envelopes === 1 ? 'envelope' : 'envelopes'}`
        : null,
      goals > 0 ? `${goals} ${goals === 1 ? 'goal' : 'goals'}` : null,
    ].filter((part): part is string => part !== null),
  );

// Round 4, package G4.
export const FREE_SUM_WORDS = {
  howWeGotHere: 'How we got here',
  moneyIn: 'Money in this month',
  moneyInSub: (straight: string | null, plan: string | null) =>
    [
      straight === null ? null : `${straight} straight in`,
      plan === null ? null : `${plan} via pay`,
    ]
      .filter(Boolean)
      .join(' · '),
  onItsWay: 'Pending',
  onItsWaySub: (total: string) => total,
  total: 'Everything you have',
  cards: 'Set aside for cards',
  bills: 'Held for bills',
  goals: 'Held for goals',
  horizon: 'Held for Horizon',
  envelopesTrack: 'Left in envelopes',
  envelopesPlan: 'Set aside in envelopes',
  envelopesLink: 'Safe to spend in envelopes',
  result: 'Free to Spend',
} as const;

export const HELD_BREAKDOWN_WORDS = {
  empty: {
    bills: 'Nothing here',
    goals: 'Nothing here',
    envelopes: 'Nothing here',
    horizon: 'Nothing here',
    cards: 'Nothing here',
  },
  coverRule: (days: number) =>
    `Bills due in ${days} days, or before your next pay, come from Free to Spend when no pay reaches them in time.`,
  covered: 'Covered from Free to Spend',
  putAsideAndCovered: (putAside: string, covered: string) =>
    `${putAside} put aside · ${covered} covered from Free to Spend`,
  partly: 'Partly from Free to Spend, still short',
  putAsideAndPartly: (putAside: string, fromFree: string) =>
    `${putAside} put aside · ${fromFree} from Free to Spend, still short`,
  due: (date: string) => `Due ${date}`,
  short: (date: string) => `Short · due ${date}`,
  shortSetStart: 'Set what you have to cover it',
  notCovered: 'Not covered',
  partlyOnce: (short: string, once: string) =>
    `From Free to Spend, ${short} short ${once}`,
  putAsideAndPartlyOnce: (
    putAside: string,
    fromFree: string,
    short: string,
    once: string,
  ) =>
    `${putAside} put aside · ${fromFree} from Free to Spend, ${short} short ${once}`,
  shortOnce: (once: string, date: string) => `Short ${once} · due ${date}`,
} as const;

export const PAID_FIRST_WORDS = {
  one: (name: string) => `once ${name} is paid`,
  own: 'once the late payment is paid',
  several: 'once the bills due before it are paid',
} as const;

export const CASH_POSITION_WORDS = {
  title: 'Where your cash is',
  open: 'Where your cash is',
  cash: 'Cash in your accounts',
  cashHelp: (names: string) =>
    names === ''
      ? 'The accounts that count toward your total.'
      : `Counts ${names}.`,
  fromBank: 'From your bank',
  typedOn: (date: string) => `You typed it on ${date}`,
  typed: 'You typed it',
  noBalance: 'No balance yet',
  unknown: 'Not known yet',
  unknownSub: 'Add balances to see it',
  leftOut: (names: string) => `Not counted: ${names}`,
  bills: FREE_SUM_WORDS.bills,
  goals: FREE_SUM_WORDS.goals,
  horizon: FREE_SUM_WORDS.horizon,
  cards: FREE_SUM_WORDS.cards,
  pending: 'Charges still pending',
  pendingHelp: 'These have not left your bank balance yet.',
  startedOut: 'Card payments on their way',
  startedOutHelp: 'These have not left your account yet.',
  envelopes: 'Safe to spend in envelopes',
  free: 'Left over',
  freeHelp:
    'What your accounts hold beyond everything above. It can differ from Free to Spend until your balances catch up.',
  over: (amount: string) => `${amount} over`,
  overTitle: 'Envelopes need more than you hold',
  overHelp:
    'Your accounts hold less than your envelopes. Their figures stay as planned until you move money or spend less.',
  noAccounts: 'No account counts toward your total yet.',
} as const;

export const GOAL_CHART_WORDS = {
  door: 'Balance over time',
  title: 'Balance over time',
  hidden: 'Show amounts to see the chart',
  key: 'Solid is what it has held. Dotted is where the plan takes it.',
  reaches: 'Reaches target',
} as const;

// Round 4, package G5.
/** Changes an item's History shows before "Show all". */
export const ITEM_HISTORY_PREVIEW = 20;

// Round 7, package B1.
/** What a moved payday does to the income days the person changed for themselves. */
export const MOVED_DAY_WORDS = {
  stranded: (count: number, from: string) =>
    count === 1
      ? `Your change for ${from} won\u2019t carry over.`
      : `Your change for ${count} income days won\u2019t carry over.`,
} as const;

/** Pay these first's All of it view: the pay's figure in place of a field. */
export const PAIRING_ALL_WORDS = {
  rangeTo: 'to',
  caption: (from: string, kind: 'whole' | 'eachPay' | 'afterRows') =>
    kind === 'afterRows'
      ? `Whatever ${from} has left after the rows above`
      : kind === 'eachPay'
        ? `Each pay from ${from}`
        : `All of ${from}`,
  upTo: (item: string | null) =>
    item === null
      ? 'Up to what it still needs.'
      : `Up to what ${item} still needs.`,
} as const;

/** "Pay these first" taking a share of the bill it pays. */
export const PAIRING_BILL_WORDS = {
  mode: 'Of the bill',
  full: 'Full',
  half: 'Half',
  other: 'Other share',
  shareLabel: 'Share of the bill',
  shareWords: { full: 'All', half: 'Half' },
  describe: (bps: number) =>
    bps === 10_000
      ? 'the full bill'
      : bps === 5_000
        ? 'half the bill'
        : `${bps / 100}% of the bill`,
  worked: (
    share: string,
    name: string,
    bill: string | null,
    cents: string,
    isOneDay: boolean,
  ) =>
    `${share} of ${name}${bill === null ? '' : ` (${bill})`} · up to ${cents} from ${isOneDay ? 'this pay' : 'each pay'}`,
  ranged:
    'Uses the high end of its range. Follows the bill when it changes, and stops once its payment is covered.',
  follows:
    'Follows the bill when it changes, and stops once its payment is covered.',
  undated: (name: string) =>
    `${name} has no due date yet, so this sends nothing until it has one.`,
  nothingAhead: (name: string) =>
    `${name} has no payment coming, so this sends nothing.`,
  badShare: 'Type a share above 0% and up to 100%.',
} as const;

/** What happens to "Pay these first" when the item it pays has stopped. */
export const PAIRING_STOP_WORDS = {
  archived: 'Archived, so it gets nothing from this pay',
  ended: (date: string) => `Ended ${date}, so it gets nothing from this pay`,
  notSaving: 'Not saving for it yet, so it gets nothing from this pay',
  paused: 'Nothing goes in for now, so it gets nothing from this pay',
  stops: (names: readonly string[]) =>
    names.length === 1
      ? `${names[0]} stops paying it first, so that money stays with the pay.`
      : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} stop paying it first, so that money stays with each pay.`,
  payStops: (names: readonly string[]) =>
    names.length <= 3
      ? names.length === 1
        ? `${names[0]} stops getting money from it first.`
        : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} stop getting money from it first.`
      : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more stop getting money from it first.`,
} as const;

// Round 7, package G8: money that arrives different from the plan.
export const CONFIRM_FLOW_WORDS = {
  lessTitle: (amount: string) => `${amount} less than planned`,
  lessFromLeft: 'It comes out of what is left.',
  lessGap: (gap: string, canCover: boolean) =>
    `Items are under plan by ${gap}.${canCover ? ' Cover it below, or they get less this time.' : ''}`,
  lessNothingLeft: 'Nothing was left from this day to take it.',
  moreTitle: (amount: string) => `${amount} more than planned`,
  moreBody: 'Added to Free\u00a0to\u00a0Spend.',
  coverCaption: 'Cover the difference',
  coverLead: 'Free\u00a0to\u00a0Spend is',
  canCover: 'Can cover this:',
  canCoverPart: 'Can cover part:',
  coverNone: (gap: string) =>
    `Free\u00a0to\u00a0Spend has nothing to cover the ${gap} difference, so some items get less this time.`,
  coverAction: 'Cover it from Free\u00a0to\u00a0Spend',
  coverPartAction: 'Use Free\u00a0to\u00a0Spend for part',
  coveredAfter: 'Free\u00a0to\u00a0Spend will be',
  coveredStays: 'Free\u00a0to\u00a0Spend stays at',
  notInBankFor: (date: string) =>
    `No deposit is matched to your pay on ${date}, so the plan’s share comes out of what’s in your accounts.`,
  notInBank:
    'No deposit is matched to this pay, so the plan’s share comes out of what’s in your accounts.',
  payToPlan: (amount: string, isOneTime: boolean) =>
    `${amount} of this ${isOneTime ? 'money' : 'pay'} goes to your plan`,
  awayLine: (amount: string | null) =>
    amount === null
      ? 'Plan’s share: from your accounts'
      : `${amount} to your plan, from your accounts`,
  awayTitle: 'Why it comes from your accounts',
  undo: 'Undo',
  suggestCaption: 'What gets less',
  suggestDetail: (planned: string) => `Planned ${planned}`,
  suggestMore: (count: number) =>
    `and ${count} more ${count === 1 ? 'item' : 'items'}`,
  useThese: 'Use these',
  changeEach: 'Change what each item gets',
  used: (count: number) =>
    `${count} ${count === 1 ? 'item gets' : 'items get'} less this time.`,
  eachItem: 'Split',
  needsCover: (gap: string) => `Cover ${gap} or give items less`,
  needsCuts: (rest: string) => `Give items ${rest} less`,
  correctTooMuch: (amount: string) =>
    `Items get ${amount} more than arrived. Give some less, or raise the amount.`,
  findItem: 'Find an item',
  noItemMatch: 'No item matches that.',
  whyChanged: 'Why it changed',
  amountOf: (name: string) => `What ${name} gets`,
  coveredDay: 'Covered from Free to Spend',
} as const;

/** Confirm money arrived, round 7 review: the gap said once, and nothing that gives Free to Spend away while amounts are hidden. */
export const CONFIRM_COVER_WORDS = {
  coverAll: ', enough to cover it.',
  coverPart: ', which covers part of it.',
  coverHidden: 'Show amounts to choose how to cover the difference.',
  show: 'Show amounts',
  coveredLead: 'Covered',
  coveredTail: 'from Free\u00a0to\u00a0Spend.',
  needsCover: 'Cover it or give items less',
  needsCuts: 'Give items less',
  coverGone:
    'Free\u00a0to\u00a0Spend is now less than you chose to cover. Choose again before you confirm.',
} as const;

/** A moved payday whose own choices could not follow it, round 7 review. */
export const CARRY_WORDS = {
  failedTitle: (count: number) =>
    count === 1
      ? '1 income day kept its old choices'
      : `${count} income days kept their old choices`,
  failedBody: (dates: string) =>
    `What you chose for ${dates} did not move to the new date. The change is saved; open the day to choose again.`,
} as const;

// Round 7, package G9: a correction that leaves its day short offers the same cover and cuts as Confirm.
export const CORRECT_COVER_WORDS = {
  shortTitle: (amount: string) => `${amount} short`,
  shortBody:
    'The items on this day would get more than arrived. Choose what covers it below.',
  shortBeyondCover: (covered: string) =>
    `That is beyond the ${covered} this day already covers from Free\u00a0to\u00a0Spend.`,
  needsCuts: 'Give items less',
  freeRow: 'Free\u00a0to\u00a0Spend',
  coversDay: (amount: string) => `Covers ${amount} of this day.`,
  freeCoversDay: (amount: string) =>
    `Free\u00a0to\u00a0Spend covers ${amount} of this day.`,
  lessHeld: (less: string, held: string | null) =>
    `${less} less set aside. Free\u00a0to\u00a0Spend covers ${held === null ? 'it' : `${held} of it`}.`,
  now: 'Now',
  coverGone:
    'Free\u00a0to\u00a0Spend is now less than you chose to cover. Choose again before you correct the day.',
} as const;

/** Runway's Settings, round 7 package G9: its rows grouped under captions. */
export const SETTINGS_WORDS = {
  subtitle:
    'Runway’s own settings. Your Moondreams account stays in the top bar.',
  accounts: 'Accounts',
  accountCount: (count: number) =>
    count === 0 ? 'None yet' : count === 1 ? '1 account' : `${count} accounts`,
  priorities: 'What comes first',
  prioritiesSub: 'Must, Should, Want',
  history: 'History',
  historySub: 'Every change to your plan',
  doneForYou: 'Done for you',
  doneForYouSub: 'What Runway did on its own',
  hideOnOpen: 'Hide amounts when Runway opens',
  hideOnOpenSub: 'On this device',
};

export const SETTINGS_GROUP_WORDS = {
  planning: 'How the plan works',
  plan: 'Your plan',
  rangeNote:
    'A pay or bill with a range can plan at its own end instead. You choose that where you add it.',
} as const;

export const TRUSTED_BROWSER_WORDS = {
  caption: 'Trusted browsers',
  offlineUntrusted:
    'Your plan unlocks with a connection, so it can’t open while you’re offline. Nothing has been changed or lost. Once you’re back online, turn on Trust this browser in Settings so it opens offline next time.',
  offlineNotSaved:
    'This browser is trusted, but your plan isn’t saved in it yet. Open Runway once with a connection, and it opens offline after that. Nothing has been changed or lost.',
} as const;

export const MADE_UP_WORDS = {
  caption: 'Showing the app',
  label: 'Made-up amounts',
  help: 'Show Runway off with believable figures. Names and dates stay real.',
  receiptHidden: 'Receipts stay hidden while amounts are made up',
  cannotSave:
    'Made-up amounts are on, so changes with an amount are not saved. Turn it off in Settings first.',
  leftOver:
    'Part of this was written while amounts were made up. Retype the amounts in it and save again.',
} as const;

/** Round 7 package G9: archiving or ending an item that holds money asks what happens to it. */
export const HELD_WORDS = {
  caption: (amount: string) => `The ${amount} it holds`,
  freeTitle: 'Make it Free\u00a0to\u00a0Spend',
  freeArchive: 'From today.',
  freeEnd: (date: string) => `From ${date}.`,
  keepTitle: 'Keep it held',
  keepBody: 'Until you release it.',
  blocker: 'Choose what happens to the money it holds.',
  release: 'Release what it holds',
  releaseNow: 'It becomes Free\u00a0to\u00a0Spend.',
  releaseOn: (date: string) =>
    `It becomes Free\u00a0to\u00a0Spend from ${date}.`,
  released: (name: string) => `What ${name} held is Free to Spend`,
  releaseFailed: (name: string) => `${name} was not changed`,
  undo: 'Undo',
  stoppedDivider: 'Stopped, holds money',
  archived: 'Archived',
  ended: (date: string) => `Ended ${date}`,
  holds: 'Holds',
} as const;

/** Round 7 package G9: while amounts are hidden, one neutral door stands in for the plan's warnings. */
export const NEEDS_LOOK_WORDS = {
  title: 'Something needs a look',
  door: 'Show amounts to see it',
  short: 'Needs a look',
} as const;

/** Round 7b package F2: a cover already taken, when the difference has since grown. */
export const COVER_GROWN_WORDS = {
  grown: (gap: string) => `The difference is now ${gap}.`,
  coverMore: (amount: string) => `Cover ${amount} instead`,
} as const;

/** Round 7b package F2: a release Undo that finds the item changed since. */
export const RELEASE_UNDO_WORDS = {
  notUndone: (name: string) => `${name} was not changed back`,
  changedSince:
    'It was changed after the release, maybe on another device, so nothing was undone. Open it again to see where it stands.',
} as const;

/** Round 7b package F2: a correction's short notice while amounts are hidden. */
export const CORRECT_HIDDEN_WORDS = {
  shortTitle: 'Short',
} as const;

/** Priorities: the order bills, envelopes and goals are funded in when money runs short. */
export const PRIORITIES_WORDS = {
  title: 'What comes first',
  intro:
    'Drag to change what gets paid first. When a pay is light, the bottom gives first.',
  handle: 'Move',
  moveTo: (tier: string) => `Move to ${tier}`,
  emptyLane: 'Drop one here',
  extrasKeepOrder: 'An item’s extras stay in the order of their levels.',
  allCovered: 'Every coming pay covers everything',
  noIncome: 'No income is coming, so nothing is being funded yet',
  shortOn: (day: string) =>
    `Some items come up short on ${day}. Move what matters most up to pay it first.`,
  cutLine: (day: string) => `${day} pay ends here`,
  shortWord: (short: string) => `${short} short`,
  shortWordTitle: 'What short means here',
  shortTip: 'Items below this line are short.',
  dueFirstLabel: 'Due first',
  restLastLabel: 'Goes last',
  restLast: 'Last',
  fixedHidden: 'Fixed',
  dueFirstWhy:
    'This is due before your next pay, so it gets its money first and stays here.',
  restLastWhy: 'This takes whatever is left, so it stays last.',
  searchPlaceholder: 'Search priorities',
  noMatch: 'Nothing matches that.',
  empty:
    'Bills, envelopes and goals you add show up here in the order they are funded.',
  gainsMore: (name: string, figure: string | null, when: string) =>
    figure === null
      ? `${name} gets more on ${when}`
      : `${name} gets ${figure} more on ${when}`,
  getsFigure: (name: string, figure: string | null, when: string) =>
    figure === null
      ? `${name} gets less on ${when}`
      : `${name} gets ${figure} on ${when}`,
  nextPays: (count: number) =>
    count === 1 ? 'the next pay' : `the next ${count} pays`,
  somePays: (count: number) => `${count} of the coming pays`,
  soonestSame: (day: string) => `The ${day} pay does not change.`,
  nothingChanges: 'Nothing changes on the coming pays.',
  nothingChangesNote:
    'The new order still applies whenever money runs short, so Save new order keeps it.',
  placed: (name: string) => `Moved ${name}`,
  othersGetLess: (count: number) =>
    count === 1 ? 'One more item gets less.' : `${count} more items get less.`,
  nowBefore: (name: string, other: string) =>
    `${name} now comes before ${other}`,
  nowAfter: (name: string, other: string) => `${name} now comes after ${other}`,
  nowIn: (name: string, tier: string) => `${name} is now in ${tier}`,
  savedMany: 'Saved the new order',
  cancel: 'Cancel',
  save: 'Review new order',
  confirmTitle: 'Save this order?',
  confirmSave: 'Save new order',
  savedBar: 'New order saved',
  undo: 'Undo',
  restored: 'Order restored',
  undid: (summary: string) => `Undid: ${summary}`,
  undoFailed: 'Could not undo.',
  undoStale: 'Moved again since.',
  saveFailed: 'That did not save.',
  discardTitle: 'Discard the new order?',
} as const;

/** Banks offered as a quick pick when adding a card; any other is typed. */
export const CARD_ISSUERS = [
  'Chase',
  'Capital One',
  'Citi',
  'American Express',
  'Discover',
  'Bank of America',
  'Wells Fargo',
  'Apple Card',
] as const;

export const ACCOUNT_KIND_LABELS: Record<
  (typeof ACCOUNT_KINDS)[number],
  string
> = {
  checking: 'Checking',
  savings: 'Savings',
  cashManagement: 'Cash account',
  investment: 'Investing',
  other: 'Other',
};

/** Kinds whose money is not for spending, so a new one starts left out of the total. */
export const ACCOUNT_KINDS_LEFT_OUT: readonly (typeof ACCOUNT_KINDS)[number][] =
  ['investment'];

/** The kinds of account that can earn interest. */
export const INTEREST_ACCOUNT_KINDS: readonly (typeof ACCOUNT_KINDS)[number][] =
  ['checking', 'savings', 'cashManagement'];

/** A bill's one "how is it paid" question: a credit card, an account it comes out of, or neither yet. */
export const BILL_PAY_WORDS = {
  title: 'What is it charged to?',
  label: 'Charged to',
  cardDetail: 'Credit card',
  linkNote:
    'Pick an account and its money waits there too. Skip it and it stays marked.',
  linkNoteNoKeep: 'Skip it and the bill stays marked until you choose.',
  fromBank: 'Your bank account',
} as const;

export const ACCOUNT_WORDS = {
  sectionTitle: 'Accounts',
  add: 'Add an account',
  emptyTitle:
    'Name the accounts your money sits in, or link your bank and they fill in.',
  linkBank: 'Link a bank',
  inAccounts: 'In your accounts',
  onItsWay: (amount: string) => `${amount} on its way to a card`,
  notCounted: (amount: string) => `${amount} not counted`,
  isAllMoney: (amount: string, after: string) =>
    after === ''
      ? `All your money: ${amount}`
      : `All your money: ${amount} after ${after}`,
  allMoneyBar: 'Your money by account',
  count: (count: number) => (count === 1 ? '1 account' : `${count} accounts`),
  pullsFrom: 'Cards and bills pull from it',
  pullsFromAtPlan: 'Bills come out of it',
  noBalance: 'No balance yet',
  unknown: 'Not known yet',
  unknownSub: 'Add a balance to every account above to see it',
  leftOut: (names: string) => `Not counted: ${names}`,
  balanceOn: (day: string) => `As of ${day}`,
  bankBalanceOn: (day: string) => `From your bank, ${day}`,
  updated: (ago: string) => `Updated ${ago}`,
  autoCheckChip: 'Checks every 5\u00a0min',
  autoCheckTitle: 'Kept up to date',
  autoCheck: (bank: string) =>
    `Runway asks ${bank} every 5 minutes while it is open.`,
  pendingAmount: (amount: string) => `${amount}\u00a0pending`,
  holdsTitle: "What's in here",
  holdsEmpty: 'Nothing is held here yet.',
  countedHere: 'Counted here',
  countedCaption: 'Plan items no account was chosen for are counted here.',
  countedHereHelp:
    'Nothing chose another account for these, so they are counted in your main account.',
  freeToSpendLine: 'Free to Spend',
  waitingTo: (name: string) => `Waiting to move to ${name}`,
  comingFrom: (name: string) => `Coming from ${name}`,
  passingThrough: 'Passing through',
  passingOnTo: (to: string) => `On to ${to}`,
  whyPassing:
    'Money for something kept in another account that is on its way through here. It is not in the balance yet, so it takes nothing from what is free.',
  chipToMove: (name: string) => `To ${name}`,
  chipComing: (name: string) => `From ${name}`,
  chipPassing: (to: string) => `On to ${to}`,
  chipCardFrom: (card: string, from: string) => `${card}, from ${from}`,
  frontPassing: (amount: string) => `${amount} passing through`,
  frontToMove: (amount: string) => `${amount} to move`,
  paydayAsks: (amount: string) => `The payday asks ${amount}`,
  waitingMovesTo: (name: string) => `Moves to ${name}`,
  cardDue: (day: string) => `Due ${day}`,
  firstAndMore: (first: string, more: number) => `${first} and ${more} more`,
  whyWaiting:
    'Money here that is for something kept in another account, until you make the transfer.',
  whyComing:
    'Money for something kept here that has not arrived yet. It is not in the balance, so it takes nothing from what is free.',
  notExplained: 'Not explained by your plan',
  unplaced: (amount: string, names: string) =>
    `${amount} for ${names} isn't kept in any account until you choose a main account.`,
  morePlannedThanBalance: (amount: string) =>
    `${amount} more is set aside here than it holds.`,
  onWay: (amount: string) => `A move of ${amount} is on its way.`,
  belowZeroOnWay: (amount: string) =>
    `Below zero. A move of ${amount} is on its way.`,
  gapTitle: 'Why it’s short',
  gapResult: 'Short',
  sumComingIn: 'On its way in',
  sumComingFor: (name: string) => `For ${name}`,
  gapFixes: 'Ways to close it',
  gapHoldsSub: 'If something here is kept elsewhere',
  gapMoveSub: 'Keep some of it in another account',
  gapMoves: 'Finish your moves',
  gapMovesSub: 'From your last pay',
  gapBalanceFrom: (day: string) => `The balance is from ${day}`,
  gapBalanceNone: 'No balance typed yet',
  gapUse: 'Use this balance for now',
  gapUseNote: 'Hides this notice until the balance changes. Your plan stays.',
  gapUsed: 'Using this balance for now',
  mainRow: (name: string | null) =>
    name === null ? 'Main account' : `Main account · ${name}`,
  mainRowSub:
    'Where your pay comes in. Anything not given its own account is counted here.',
  mainChip: 'Main',
  mainTitle: 'Which account does your pay come in to?',
  mainLabel: 'Main account',
  mainNone: 'Let Runway work it out',
  mainSave: 'Save',
  mainSaved: (name: string) => `${name} is now your main account`,
  mainCleared: 'Runway will work out your main account',
  mainFailed: 'The main account was not saved',
  mainEmpty: 'Add an account to choose a main one.',
  makeMain: 'Make this your main account',
  makeMainSub: 'Where your pay comes in',
  makeMainSubNow: (name: string) => `Now ${name}`,
  changeMainSet: (name: string) => `Your main account is now ${name}`,
  changeMainCleared: 'Cleared the main account choice',
  keptIn: (name: string) => `Kept in · ${name}`,
  keptInLabel: 'Kept in',
  keptInChooseNote: 'Choose',
  keptInSetAside: (amount: string) => `${amount} set aside`,
  keptInMain: 'Your main account',
  keptInForNow: (name: string) => `Counted in ${name} for now · Choose`,
  keptInNoneSub: 'Choose the account its money sits in',
  keptInChoiceTitle: (item: string) => `Where is ${item} kept?`,
  keptInSee: (name: string) => `See ${name}`,
  keptInSeeSub: "Everything that's in it",
  keptInChoose: 'Choose another account',
  keptInChooseSub: 'Where this money sits',
  shortOfWhatItHolds: (amount: string) => `${amount} short of what it holds`,
  rowShort: (bankLine: string, amount: string) =>
    `${bankLine} ·\u00a0${amount}\u00a0short`,
  rowPulledFrom: (bankLine: string) => `${bankLine} ·\u00a0Pays\u00a0bills`,
  contentsBar: "What's in this account, by size",
  history: 'History',
  refresh: 'Refresh',
  update: 'Update',
  more: 'More',
  moveIt: 'Move it',
  actNames: (names: readonly string[]) =>
    names.length <= 2
      ? joinNames(names)
      : `${names[0]}, ${names[1]} and ${names.length - 2} more`,
  move: 'Move',
  moveIn: (amount: string) => `Move ${amount} in`,
  moveInSub: 'From another account',
  moveInSubOnWay: (amount: string) => `On top of the ${amount} on its way`,
  seeWhyShort: 'See why it’s short',
  belowZeroBand: 'Below zero',
  moreSub: 'Change, payday route, archive',
  actTo: (name: string) => `to ${name}`,
  fromBank: (when: string) => `From your bank · ${when}`,
  stillPending: (amount: string) => `${amount}\u00a0still pending`,
  contentsSearch: 'Search what is in here',
  contentsNoMatch: 'Nothing in here matches that.',
  notExplainedShort: 'Not explained',
  smaller: (count: number) => `${count} smaller`,
  belowZero: (count: number) => `${count} below zero`,
  whyHeld: 'Kept here because you chose this account for it.',
  whyCounted: 'No account holds it, so it counts in your main account.',
  whyFree: "What's left with no job yet.",
  whyRest: 'What is left once every other row is counted.',
  whyNotExplained: "Money your plan doesn't account for.",
  whySmaller: 'The smaller amounts in here.',
  whyBelowZero:
    'Spent past what they had, so the parts above zero add up to more than the balance.',
  chooseHolds: 'Choose what it holds',
  chooseHoldsSub: 'Goals, envelopes and bills kept here',
  chooseHoldsHeldElsewhere: (account: string) => `Now in ${account}`,
  chooseHoldsTitle: 'What is kept in it?',
  chooseHoldsTotal: 'Picked',
  chooseHoldsOfBalance: 'of its',
  chooseHoldsSearch: 'Search goals, envelopes and bills',
  chooseHoldsNoMatch: 'Nothing by that name.',
  updateBalance: 'Update the balance',
  balanceTitle: 'What does it hold today?',
  balanceLabel: 'Balance',
  change: 'Change the account',
  changeSub: 'Name, bank, last 4 digits and more',
  archive: 'Archive',
  archiveSub: 'Goals and envelopes in it become unassigned.',
  archiveConfirmTitle: (name: string) => `Archive ${name}`,
  archiveConfirmText: 'Archive',
  archived: (name: string) => `${name} archived`,
  archiveFailed: 'The account was not archived',
  institutionTitle: 'Which bank holds it?',
  institutionLabel: 'Bank',
  institutionPlaceholder: 'Capital One',
  nameTitle: 'What do you call it?',
  nameLabel: 'Name',
  namePlaceholder: 'Checking A',
  kindTitle: 'What kind of account is it?',
  kindLabel: 'Kind',
  lastFourTitle: 'What are its last 4 digits?',
  lastFourLabel: 'Last 4 digits',
  lastFourSkip: 'Skip',
  lastFourNone: 'Not given',
  needsFourDigits: 'Type 4 digits, or skip.',
  pullTitle: 'Do your cards and bills pull from it?',
  pullLabel: 'Cards and bills',
  pullYes: 'Yes, they pull from it',
  pullNo: 'No',
  pullTitleAtPlan: 'Do your bills come out of it?',
  pullLabelAtPlan: 'Bills',
  pullYesAtPlan: 'Yes, they come out of it',
  needsName: 'Give it a name.',
  needsInstitution: 'Say which bank holds it.',
  saveAdd: 'Add account',
  save: 'Save',
  added: (name: string) => `${name} added`,
  saved: (name: string) => `${name} saved`,
  saveFailed: 'The account was not saved',
  payFromTitle: 'Which account does it come out of?',
  payFromLabel: 'Comes out of',
  payFromNone: 'Not chosen yet',
  landsInTitle: 'Which account does it go into?',
  landsInLabel: 'Goes into',
  landsInNone: 'Not chosen yet',
  changeAdded: (name: string) => `Added the account ${name}`,
  changeChanged: (name: string, what: string) =>
    `Changed the account ${name}: ${what}`,
  changeName: (from: string, to: string) => `name ${from} to ${to}`,
  changeBank: (from: string, to: string) => `bank ${from} to ${to}`,
  changeKind: (from: string, to: string) => `kind ${from} to ${to}`,
  changeLastFour: (from: string, to: string) =>
    `last 4 digits ${from} to ${to}`,
  changeNoLastFour: 'none',
  changePull: (from: string, to: string) =>
    `cards and bills pulling from it ${from} to ${to}`,
  changePullAtPlan: (from: string, to: string) =>
    `bills coming out of it ${from} to ${to}`,
  changeYes: 'yes',
  changeNo: 'no',
  changeApy: (from: string, to: string) => `APY ${from} to ${to}`,
  changeNoApy: 'none',
  changeInterestDay: (from: string, to: string) =>
    `interest day ${from} to ${to}`,
  apyTitle: 'Does it earn interest?',
  apyLabel: 'APY',
  apyPlaceholder: '4.10',
  apyNone: 'No interest',
  apyNeeded: 'Type a rate like 4.10, up to 25%, or leave it empty.',
  interestDayTitle: 'Which day does the interest arrive?',
  interestDayLabel: 'Interest day',
  interestDayPlaceholder: 'Last day',
  interestLastDay: 'Last day of the month',
  changeInterestLastDay: 'the last day of the month',
  interestDayNeeded: 'Type a day from 1 to 31, or leave it empty.',
  interestDayValue: (day: number) => `Day ${day}`,
  apyFact: (percent: string) => `${percent}% APY`,
  apyValue: (percent: string) => `${percent}%`,
  interestEstimate: (amount: string, day: string) =>
    `About ${amount} interest on ${day} (estimate)`,
  interestActual: (amount: string, day: string) =>
    `${amount} interest on ${day}`,
  goalInterestActual: (amount: string, day: string) =>
    `Earned ${amount} on ${day}, its share of the interest`,
  interestTitle: (account: string) => `Interest in ${account}`,
  interestUncountedChip: (amount: string) =>
    `Interest ~${amount} · update the balance`,
  interestUncountedBankChip: (amount: string) =>
    `Interest ~${amount} · next bank update`,
  interestChip: (amount: string, day: string, isActual: boolean) =>
    `Interest ${isActual ? '' : '~'}${amount} · ${day}`,
  interestUncounted: (amount: string, day: string) =>
    `About ${amount} interest came in by ${day} (estimate). Update the balance to count it.`,
  interestUncountedBank: (amount: string, day: string) =>
    `About ${amount} interest came in by ${day} (estimate). It counts once your bank sends its next balance.`,
  goalInterest: (amount: string, day: string) =>
    `Earns about ${amount} on ${day}, its share of the interest (estimate)`,
  changeArchived: (name: string) => `Archived the account ${name}`,
  changeHolds: (
    name: string,
    added: string[],
    removed: string[],
    movedFrom: string[],
  ) =>
    [
      `Changed what ${name} holds`,
      [
        added.length === 0 ? null : `now holds ${added.join(', ')}`,
        removed.length === 0 ? null : `no longer holds ${removed.join(', ')}`,
      ]
        .filter((part) => part !== null)
        .join('; '),
    ]
      .filter((part) => part !== '')
      .join(': ') +
    (movedFrom.length === 0
      ? ''
      : `, moving some from ${movedFrom.join(' and ')}`),
  changeBalance: (name: string, amount: string, day: string) =>
    `${name} balance ${amount} on ${day}`,
  withLastFour: (name: string, lastFour: string) => `${name} ••${lastFour}`,
  sheetTitle: 'Account',
  searchPlaceholder: 'Search accounts',
  searchEmpty: 'No account matches that.',
  loading: 'Getting your accounts.',
  sheetTitleNew: 'New account',
  discardNew: 'account',
  offline: 'This needs a connection. Nothing was changed.',
  failed: 'This did not save. Nothing was changed.',
  goalsHeading: 'Goals',
  envelopesHeading: 'Envelopes',
  billsHeading: 'Bills',
  eventsHeading: 'Events',
  cardMoney: (card: string) => `For ${card}`,
  cardMoneyOther: 'Charges with no envelope',
  pendingCharges: 'Pending',
  whyCardMoney: 'Set aside here to pay what this card owes.',
  whyPending: "Charges the bank hasn't settled yet.",
  pendingNone: 'No pending charges here right now.',
  inThisAccount: 'In this account',
  partsMoved: 'Moved for this card',
  partsCharges: 'Charges on this card',
  partsKept: 'Charges from envelopes kept here',
  partsCounted: 'Charges counted in your main account',
  partsRest: 'The rest',
  partsSearch: 'Search what makes this up',
  partsSeeCard: (card: string) => `See ${card}`,
  partsAlsoFrom: (amount: string, from: string) =>
    `Also ${amount} from ${from}`,
  partShareOf: (amount: string) => `part of ${amount}`,
  partAlreadyMoved: 'Already moved',
  partAlreadyHere: 'Already here',
  partMovedFrom: (account: string) => `From ${account}`,
  partMovedTo: (account: string) => `To ${account}`,
  partNoEnvelope: 'No envelope',
  partCharge: 'A charge',
  startedOut: (card: string) => `Payment to ${card}`,
  startedOutSub: 'Not out of this account yet',
  startedOutHelp: 'A payment you started that hasn’t left this account.',
  startedCovered: 'Already held for this card',
  toMove: 'To move',
  doorPayday: 'Open your payday checklist',
  doorTodo: 'See transfers to make',
  doorCardNotDue: 'No payment is due yet',
  partUnexplained: 'Bills and earlier balance',
  partUnexplainedSub: 'See this card’s history',
  stillComing: (amount: string) => `${amount} more still coming`,
  notInBalanceYet: 'Not in this balance yet',
  movedFrom: (name: string) => `Moved from ${name}`,
  movedTo: (name: string) => `Moved to ${name}`,
  movedShort: 'Not shown yet',
  sentOnWaiting: (from: string) => `Waiting on ${from}`,
  sentOnAlready: (to: string) => `Already sent to ${to}`,
  whySentOn: 'Sent ahead of money that is still on its way here.',
  movedOn: (day: string) => `Moved ${day}`,
  movedRoute: (from: string, to: string) => `From ${from} to ${to}`,
  movedUntil: {
    shown: 'Counted until your bank shows it, for up to 3 days.',
    balance: 'Counted until this balance catches up.',
    typed: 'Counted until you enter a balance on a later day.',
  },
  whyMoved:
    'Money you have already moved that this balance does not show yet. There is nothing left to do.',
  sumBalance: 'Balance',
  sumTakeOut: 'What the plan counts here',
  sumOther: 'Everything else',
  sumResult: 'Free to Spend here',
  holdsNothingToPick:
    'Add a bill, goal or envelope first, then say where it sits.',
  holdsSave: 'Save',
  holdsSaved: (name: string) => `Changed what ${name} holds`,
  holdsFailed: 'What it holds was not saved',
  undo: 'Undo',
  changeHoldsUndone: (names: string[]) =>
    `Took back the change to what ${names.join(' and ')} ${names.length === 1 ? 'holds' : 'hold'}`,
  holdsNotUndone: 'The change was not taken back',
  holdsChangedSince: (names: string[]) =>
    `What ${names.join(' and ')} ${names.length === 1 ? 'holds' : 'hold'} changed since, so nothing was undone.`,
  whichAccountTitle: 'Which account is it kept in?',
  whichAccountLabel: 'Account',
  notInAccount: 'Not in an account',
  balanceSave: 'Save',
  balanceSaved: (name: string) => `Balance of ${name} updated`,
  balanceFailed: 'The balance was not saved',
  balanceNotNow: 'Not now',
  balanceNeeded: 'Type an amount.',
  balanceSame: 'That is already the balance for today.',
  needsPull: 'Say whether cards and bills pull from it.',
  needsPullAtPlan: 'Say whether your bills come out of it.',
  institutionsUsed: 'Banks you already use',
} as const;

export const ROUTE_WORDS = {
  title: 'Payday route',
  yourPay: 'Your pay',
  keeps: 'Keeps',
  changeRoute: 'Change the route',
  noneTitle: 'No route yet',
  noneSub: 'Say how your pay travels and payday lists the transfers to make.',
  setRoute: 'Set the route',
  otherRoutes: (count: number) =>
    count === 1 ? '1 more route' : `${count} more routes`,
  lead: 'How do you move money between your accounts?',
  subtitle:
    'Runway uses this to write your payday transfer list. It never moves money itself.',
  doorRow: 'Payday route',
  doorRowSub: 'Routes between your accounts',
  doorNotSet: 'Not set yet',
  doorSheetSub: 'Change how money moves between accounts',
  doorComesIn: (from: string) => `Money comes in from ${from}`,
  doorGoesOn: (to: string) => `Money goes on to ${to}`,
  mapLabel: 'Map of how money moves between your accounts',
  tapFirst: 'Tap the account money leaves.',
  tapNext: (from: string) => `Now tap where the money goes from ${from}`,
  rowsCaption: 'Your routes',
  rowsEmpty: 'No routes yet. Tap an account, then where its money goes.',
  routeName: (from: string, to: string) => `${from} → ${to}`,
  chain: (names: readonly string[], leftOut: number) =>
    `${names.join(' → ')}${leftOut > 0 ? ` · ${leftOut} more` : ''}`,
  addRoute: 'Add a route',
  addTitle: 'Add a route',
  from: 'From',
  to: 'To',
  fromTitle: 'Where does the money start?',
  toTitle: 'Where does it go?',
  needFrom: 'Pick where the money starts.',
  needTo: 'Pick where it goes.',
  add: 'Add route',
  cancel: 'Cancel',
  needBoth: 'Pick both accounts.',
  discardTitle: 'Leave without adding the route?',
  discardMessage: 'Your picks will not be kept.',
  removeRow: 'Remove this route',
  removeSub: 'Money no longer moves this way in your payday list',
  removeTitle: 'Remove route',
  removed: (from: string, to: string) => `Removed ${from} → ${to}`,
  added: (from: string, to: string) => `Added ${from} → ${to}`,
  undo: 'Undo',
  undone: 'Put back',
  undoneAdd: 'Route removed',
  failed: 'The route was not saved',
  needTwoTitle: 'You need two accounts to draw a route.',
  needTwoSub: 'Add another account, then say how money moves between them.',
  addAccount: 'Add an account',
  loadFailed: 'The map did not load. Your routes are listed below.',
  refusals: {
    same: 'A route needs two different accounts.',
    duplicate: 'That route is already there.',
  },
} as const;

export const CARD_MOVE_WORDS = {
  label: (card: string, envelopes: string) => `${card}: ${envelopes}`,
  andMore: (shown: string, count: number) => `${shown} and ${count} more`,
  andLast: (shown: string, last: string) => `${shown} and ${last}`,
  otherCharges: 'other charges',
  doorTitle: 'Move money for this card',
  doorLabel: 'Move money',
  viewIntro:
    'Runway moves nothing. Move it in your bank, then record what you moved. You can do it in more than one go.',
  toMove: (amount: string) => `${amount} to move`,
  forEnvelopes: (envelopes: string) => `For ${envelopes}`,
  forCard: 'For charges with no envelope',
  nothingLeft: 'Nothing left to move for this due day.',
  movedLine: (amount: string, day: string) => `${amount} on ${day}`,
  movedTitle: (amount: string) => `Moved ${amount}`,
  movedDetail: (day: string, reached: string) => `${day} · ${reached}`,
  showMore: (count: number) => `Show ${count} more`,
  showFewer: 'Show fewer',
  recordTitle: 'How much did you move?',
  amountLabel: 'Amount',
  dayLabel: 'Day moved',
  quickMinimum: (amount: string) => `The minimum, ${amount}`,
  quickStatement: (amount: string) => `Statement balance, ${amount}`,
  reached: (account: string) => `Reached ${account}`,
  recordAction: 'Record this move',
  amountNeeded: 'Enter how much you moved.',
  dayNeeded: 'Pick the day you moved it.',
  recordedToast: (amount: string) => `Recorded ${amount} as moved`,
  takeBackTitle: 'Take back this move',
  takeBackBody: 'Its amount goes back to what is left to move.',
  takeBackAction: 'Take back this move',
  takenBackToast: (amount: string) => `Took back ${amount}`,
  allForNow: "That's all for now",
  allForNowHelp: 'Home waits until its next due day',
  allForNowOn: 'Home stays quiet till its due day',
  allForNowToast: 'Home will not ask about this card until its next due day',
  askAgain: 'Ask me about it again',
  undo: 'Undo',
  cancel: 'Cancel',
  failed: "Runway couldn't save that. Try again.",
  unkeptSub: (count: number) =>
    count === 1
      ? '1 thing kept nowhere yet'
      : `${count} things kept nowhere yet`,
  unkeptDoor: (count: number) =>
    count === 1 ? "Choose where it's kept" : "Choose where they're kept",
  homeRow: (card: string) => `Move money for ${card}`,
  listTitle: 'Move money for your cards',
  moreRoutes: (count: number) =>
    count === 1 ? '+1 more move' : `+${count} more moves`,
  openRoute: (card: string, from: string, to: string, more: number) =>
    `Open ${card}, from ${from} to ${to}${more > 0 ? `, and ${more} more` : ''}`,
} as const;

export const CARD_WORDS = {
  sectionTitle: 'Cards',
  add: 'Add a card',
  sheetTitle: 'Card',
  emptyTitle: 'No cards yet',
  emptyBody: 'Add a card to keep what you owe waiting until you pay it.',
  count: (count: number) => (count === 1 ? '1 card' : `${count} cards`),
  creditLabel: 'Credit on this card',
  creditFact: 'You paid ahead. Nothing is due',
  nothingDue: 'Nothing due',
  noDueDate: 'No due date',
  addedByYou: 'Added by you \u00b7 no due date',
  allPaidUp: 'All paid up',
  archivedOwing: 'Archived \u00b7 still to pay',
  archivedOn: (date: string) => `Archived ${date}`,
  reconnectPill: 'Reconnect',
  reconnectBand: (bank: string) => `${bank} needs you to sign in again`,
  moveTo: (amount: string, account: string) => `Move ${amount} to ${account}`,
  moveMany: (amount: string) => `Move ${amount} for this card`,
  payIt: 'Pay it off',
  payRecord: 'Record a payment',
  payRecordSub: 'Money you already sent',
  statement: 'Statement',
  statementPaid: (amount: string, date: string) =>
    `You paid ${amount} on ${date}.`,
  statementPaidAll: 'That covers this statement.',
  statementPaidMinimum: 'That covers the minimum.',
  statementDue: (amount: string, date: string) =>
    `At least ${amount} is due ${date}.`,
  statementNothing: 'Nothing to pay on this statement.',
  nextDue: 'Next due',
  more: 'More',
  moreLinked: 'Change, refresh, archive',
  moreUnlinked: 'Change, link to your bank, archive',
  moreManual: 'Change, archive',
  moreArchived: 'Change the card',
  changeSub: 'Name, bank, due day',
  historyPayment: 'Payment',
  waiting: 'Waiting to be paid',
  nothingToPay: 'Nothing to pay',
  pendingAmount: (amount: string) => `${amount}\u00a0pending`,
  autoCheckChip: 'Checks every 5\u00a0min',
  autoCheckTitle: 'Kept up to date',
  autoCheck: (bank: string) =>
    `While Runway is open, it asks ${bank} for this card's balance every 5 minutes, and again when you open it or pull down. Cards without this chip update whenever their bank shares a new balance, usually a few times a day.`,
  reserveLabel: 'Waiting to be paid',
  payOff: (name: string) => `Pay off ${name.replace(/ (\S+)$/, '\u00a0$1')}`,
  paidAhead: (amount: string) => `Paid ${amount} ahead`,
  historyTitle: 'History',
  historyEmpty: 'Nothing has been charged or paid on this card yet.',
  historyCharged: (day: string) => `${day} · Charged`,
  historyRefunded: (day: string) => `${day} · Refunded to the card`,
  historyBill: (day: string) => `${day} · Bill charged`,
  historyPaid: 'Paid off',
  historyPaidFull: 'Paid in full',
  historyPaidMinimum: 'Paid the minimum',
  historyPaidPart: 'Paid part',
  historyOwes: (amount: string) => `Owes ${amount}`,
  historyTakenBack: 'Taken back',
  historyOlder: 'Earlier charges are counted but not listed.',
  historyUnknownBill: 'A bill',
  paymentTitle: 'Payment',
  takeBackAction: 'Take back this payment',
  takeBackTitle: 'Take back this payment?',
  takeBackText: (amount: string, day: string) =>
    `The ${amount} paid on ${day} goes back to waiting on the card, and your cash goes back up by the same.`,
  takeBackConfirm: 'Take it back',
  change: 'Change the card',
  archive: 'Archive',
  archiveSub: 'It stays in your history and leaves the list.',
  archiveWaitingText: (amount: string, pending: string | null) =>
    `${amount}${pending === null ? '' : ` (${pending} pending)`} keeps waiting until you pay this card.`,
  archiveConfirmTitle: (name: string) => `Archive ${name}`,
  archiveConfirmText: 'Archive',
  archived: (name: string) => `${name} archived`,
  archiveFailed: 'The card was not archived',
  issuerTitle: 'Who issues it?',
  issuerLabel: 'Issuer',
  anotherBank: 'Another bank',
  otherBankPlaceholder: 'Bank name',
  nameTitle: 'What is the card called?',
  nameLabel: 'Name',
  namePlaceholder: 'Venture X',
  noName: 'It has no name',
  noNameValue: 'No name',
  nameSecond: (issuer: string) =>
    `You have another ${issuer} card; give this one a name.`,
  owesTitle: 'What does it owe right now?',
  owesLabel: 'Owes now',
  nothingYet: 'Nothing yet',
  needsIssuer: 'Say who issues it.',
  needsName: 'Give it a name, or say it has none.',
  saveAdd: 'Add card',
  save: 'Save',
  added: (name: string) => `${name} added`,
  saved: (name: string) => `${name} saved`,
  offline: 'This needs a connection. Nothing was changed.',
  failed: 'This did not save. Nothing was changed.',
  discardNew: 'card',
  payAmount: 'Amount paid',
  payDay: 'Paid',
  payAction: 'Pay off',
  payMore: (amount: string) =>
    `${amount} over what it waits for. The extra comes from Free to Spend.`,
  paidToast: (amount: string, name: string) => `Paid ${amount} to ${name}`,
  paidMinimumToast: (name: string) => `Paid the minimum on ${name}`,
  paidFullToast: (name: string) => `Paid ${name} in full`,
  minimumChip: 'This is the minimum payment',
  undo: 'Undo',
  undone: (name: string) => `Payment to ${name} taken back`,
  payFailed: 'The payment was not saved',
  undoFailed: 'The payment was not taken back',
  needsAmount: 'Enter how much you paid.',
  needsDay: 'Pick today or an earlier day.',
  paidBy: 'Paid by',
  paidByTitle: 'What did you pay with?',
  cashOrDebit: CASH_OR_DEBIT_NAME,
  addsOwed: (name: string, amount: string) =>
    `Adds ${amount} to what you owe on ${name}.`,
  addsOwedMore: (name: string, amount: string) =>
    `Adds ${amount} more to what you owe on ${name}.`,
  addsOwedLess: (name: string, amount: string) =>
    `Takes ${amount} off what you owe on ${name}.`,
  usualCard: (envelope: string) => `What you usually use for ${envelope}`,
  loading: 'Getting what each card waits for.',
  lastFourTitle: 'What are its last 4 digits?',
  lastFourLabel: 'Last 4 digits',
  lastFourSkip: 'Skip',
  lastFourNone: 'Not given',
  needsFourDigits: 'Type 4 digits, or skip.',
  payFromTitle: 'Which account does it come out of?',
  payFromLabel: 'Comes out of',
  payFromNone: 'Not chosen yet',
  chargedTo: (card: string) => `Charged to ${card}`,
  historyStart: 'Owed when tracking started',
  beforeTracking: (day: string) => `Pick ${day} or a later day.`,
  markedPaidWith: (bill: string, card: string) =>
    `Marked ${bill} paid, charged to ${card}`,
  freeWaitingHelp:
    "Charged to your cards, not paid yet. It's already set aside.",
  freeOnHandHelp:
    'Your cash. A card purchase lowers it only when you pay the card.',
  dueTitle: 'What day is it due each month?',
  dueLabel: 'Due',
  dueSummaryDay: (day: number, ordinal: string) =>
    day === 31 ? 'the last day' : `the ${ordinal}`,
  noDueDay: 'No due day',
  needsDue: 'Pick a day, or say it has none.',
  dueOn: (date: string) => `Due\u00a0${date}`,
  dueInDays: (days: number) =>
    days === 1 ? 'Due tomorrow' : `Due in ${days} days`,
  dueToday: 'Due today',
  dueFromBankTitle: 'Due date',
  dueFromBankSummary: (date: string, bank: string) => `${date}, from ${bank}`,
  dueFromBankBody: (bank: string) => `${bank} sets this date.`,
  statementCaption: (bank: string) => `From your ${bank} statement`,
  minimumDue: 'Minimum due',
  statementBalance: 'Statement balance',
  statementIssued: (date: string) => `Issued\u00a0${date}`,
  minimumShort: (amount: string) => `${amount}\u00a0minimum`,
  minimumQuick: (amount: string) => `Minimum ${amount}`,
  everythingQuick: (amount: string) => `Everything waiting ${amount}`,
  quickAmounts: 'Or pay',
  morePending: (amount: string) => `${amount} more is still pending`,
  minimumDueOn: (when: string) => `Due ${when}`,
  minimumWasDue: (when: string) => `Was due ${when}`,
  minimumPaid: 'Paid',
  minimumPaidDetail: (amount: string, date: string) =>
    `You paid ${amount} on\u00a0${date}`,
  minimumNone: 'Nothing to pay on this statement',
  minimumNotShared: (bank: string) =>
    `${bank} doesn\u2019t share this card\u2019s minimum`,
  minimumNotSharedLink: (bank: string, hasStatement: boolean) =>
    hasStatement
      ? `${bank} doesn\u2019t share the minimum, so Runway warns until the statement is paid`
      : `${bank} doesn\u2019t share the minimum, so Runway warns by the due day you set`,
  minimumAskShort: 'Minimum not shared',
  offerBadge: 'New',
  offerTitle: 'See your minimum payment',
  offerBody: (bank: string) =>
    `${bank} shares it once you agree. Not every card has one.`,
  offerBodyLink: (bank: string) =>
    `With it, Runway can tell once the least you owe is paid. ${bank} shares it once you agree. Not every card has one.`,
  offerCovers: (names: string) => `Covers ${names} too`,
  offerSeparate: (bank: string) =>
    `This card is on its own ${bank} sign-in, so it asks separately`,
  offerAction: (bank: string) => `Agree at ${bank}`,
  offerLater: 'Not now',
  offerRow: (bank: string) => `Get the minimum from ${bank}`,
  offerRowHelp: 'Agree once and it shows here',
  offerDone: (bank: string) =>
    `Done. The minimum shows here as soon as ${bank} sends it`,
  offerFailed: (bank: string) => `Couldn\u2019t reach ${bank}. Try again`,
  offerUnsupported: (bank: string) =>
    `${bank} doesn\u2019t share card minimums with Runway, so this card shows none`,
  homeTitle: 'Cards',
  homeSeeAll: 'See all',
  totalOwed: (amount: string) => `${amount} on your cards`,
  nothingOwed: 'Nothing waiting on your cards',
  dueWarning: (name: string, when: string, amount: string) =>
    `${name} · due ${when} · ${amount}`,
  dueWarningMinimum: (
    name: string,
    when: string,
    minimum: string,
    amount: string,
  ) => `${name} · due ${when} · ${minimum} minimum of ${amount}`,
  dueWarningPastMinimum: (
    name: string,
    when: string,
    minimum: string,
    amount: string,
  ) => `${name} · was due ${when} · ${minimum} minimum of ${amount}`,
  dueWarningOpen: 'Pay it off',
  dueWarningPast: (name: string, when: string, amount: string) =>
    `${name} · was due ${when} · ${amount}`,
  notPaidBy: (date: string) => `Not paid by ${date}`,
  pastDueSince: (when: string) => `Past due since ${when}`,
  pastDueNear: (when: string) => `Was due ${when}`,
  overdue: 'Overdue',
  dueRolled: (due: string, since: string) =>
    `Due\u00a0${due} · not paid by ${since}`,
  changeAdded: (name: string, owed: string | null) =>
    owed === null ? `Added ${name}` : `Added ${name}, owing ${owed}`,
  changeChanged: (name: string, what: string) => `Changed ${name}: ${what}`,
  changeIssuer: (from: string, to: string) => `issuer ${from} to ${to}`,
  changeName: (from: string, to: string) => `name ${from} to ${to}`,
  changeNoName: 'no name',
  changeDueDay: (from: string, to: string) => `due day ${from} to ${to}`,
  changeNoDueDay: 'no due day',
  changeLastFour: (from: string, to: string) =>
    `last 4 digits ${from} to ${to}`,
  changeNoLastFour: 'none',
  withLastFour: (name: string, lastFour: string) => `${name} ••${lastFour}`,
  changePayFrom: (from: string, to: string) =>
    `the account it comes out of ${from} to ${to}`,
  changeArchived: (name: string) => `Archived ${name}`,
  changePaid: (
    covers: 'full' | 'minimum' | 'part',
    name: string,
    amount: string,
    day: string,
  ) =>
    covers === 'minimum'
      ? `Paid the minimum on ${name}, ${amount}, on ${day}`
      : covers === 'full'
        ? `Paid ${name} in full, ${amount}, on ${day}`
        : `Paid ${amount} to ${name} on ${day}`,
  changeTakenBack: (name: string, amount: string, day: string) =>
    `Took back the ${amount} payment to ${name} from ${day}`,
} as const;

/** The feature switch for linking a bank (`FEATURE_GATES`). */
export const LINK_BANKS_GATE_ID = 'link-banks';
export const EMAIL_PURCHASES_GATE_ID = 'email-purchases';

/** Days "Ask me later" hides Home's "where are they kept" row. */
export const HOLDS_ASK_LATER_DAYS = 3;

export const HOLDS_PROMPT_WORDS = {
  subtitle: (main: string | null) =>
    main === null
      ? 'Choose where each is kept so every dollar has a home.'
      : `Until you choose, they count in ${main}.`,
  next: 'Choose where they are kept',
  intro: 'Choose the account each one waits in.',
  whyLabel: 'Why it matters',
  whyTitle: 'Why choose an account',
  why: "Some money builds up over more than one paycheck: a yearly bill, a card's annual fee, or a car payment split across two pays. Choosing where it waits tells each payday which account to move it to, and explains what every account holds.",
  sections: {
    bill: {
      title: 'Bills',
      note: 'Set aside from your pays, waiting until each is due',
    },
    goal: {
      title: 'Goals',
      note: 'What you save toward each waits until you use it',
    },
    envelope: {
      title: 'Envelopes',
      note: 'What goes in each waits until you spend it',
    },
  },
  builds: {
    savedUp: 'saved up over several pays',
    spread: 'spread across your pays',
    payBefore: 'from the pay right before it is due',
    pickedPay: 'from the pay you picked',
    goal: 'Saved up each pay',
    goalIdle: 'Not saving for it yet',
    envelopeIdle: 'Nothing goes in for now',
  },
  unchosenMark: 'An account to choose',
  sheetSub: {
    bill: 'Where it waits until due',
    goal: 'Where its savings wait',
    envelope: 'Where it waits until spent',
  },
  pickerNote: {
    bill: 'What your pays set aside for it waits here until it is due, so each payday knows where to move it.',
    goal: 'What you save toward it waits here, so each payday knows where to move it.',
    envelope:
      'What goes in it waits here until you spend it, so each payday knows where to move it.',
  },
  accountLabel: (name: string) => `Account for ${name}`,
  formTitle: 'Where will its money wait?',
  formNotSaved: (name: string) =>
    `${name} was added, but where it is kept did not save. Open it and choose Kept in.`,
  keptWithCharge: (name: string, account: string) =>
    `${name} is now kept in ${account}, the account it is charged to`,
  keptWithChargeFailed: (name: string) =>
    `${name} is saved, but it couldn't be kept in its account. Choose Kept in on its sheet.`,
  keptUndoFailed: "That couldn't be undone. Choose Kept in on its sheet.",
  undo: 'Undo',
  pickerTitle: 'Where is it kept?',
  notSure: 'Not chosen yet',
  screenTitle: 'Where things are kept',
  save: 'Save',
  saved: (count: number) =>
    count === 1 ? 'Saved where 1 is kept' : `Saved where ${count} are kept`,
  failed: 'Some were not saved',
  askLater: 'Ask me later',
  dontAsk: "Don't ask again",
  dontAskNote: 'You can still set it from each bill, goal or envelope.',
  skipFailed: 'That did not save. Nothing was changed.',
  discardTitle: 'Discard your picks?',
  discardMessage: 'Nothing is saved until you tap Save.',
  select: 'Select',
  selectRow: (name: string) => `Select ${name}`,
  selectedCount: (count: number) => `${count} selected`,
  done: 'Done',
  selectAll: 'Select all',
  clearAll: 'Clear all',
  groupTick: (label: string) => `Select every one in ${label}`,
  groupUntick: (label: string) => `Clear every one in ${label}`,
  onlyNotChosen: (count: number) => `Not chosen yet · ${count}`,
  allChosen: 'Every one has an account chosen. Tap Save to keep them.',
  allChosenSelecting: 'Every one has an account chosen.',
  nothingTicked: 'Tick the ones that wait in the same account.',
  bulkChoose: 'Choose an account',
  bulkPickTitle: 'Where are they kept?',
  bulkPickFor: (names: readonly string[]) =>
    names.length <= 2
      ? `For ${joinNames(names)}`
      : `For ${names[0]} and ${names.length - 1} more`,
  bulkPickNote: 'Each payday moves their money here.',
  bulkResult: (count: number, accountName: string | null) =>
    accountName === null
      ? `${count} set back to not chosen`
      : `${count} set to ${accountName}`,
  bulkUndo: 'Undo',
  allInMain: (accountName: string, count: number, isRest: boolean) =>
    isRest
      ? `Keep the other ${count} in ${accountName}`
      : `Keep them all in ${accountName}`,
} as const;

export const BANK_BACKED_WORDS = {
  title: 'Free to Spend now comes from your bank',
  subtitle: 'See what changed and why.',
  intro:
    'Runway now starts from what your accounts hold, then sets aside your bills, goals, cards, pending charges and envelopes. What is left is Free to Spend.',
  typedNote: "Accounts you haven't linked count with the balance you typed.",
  before: 'From what you entered',
  after: 'From your accounts',
  more: (amount: string) =>
    `${amount} more from your accounts, now in Free to Spend.`,
  less: (amount: string) =>
    `${amount} less from your accounts, often spending not added yet.`,
  same: 'Your accounts match what Runway had counted, so nothing moved.',
  hidden: 'Show amounts to see how they differ.',
  gotIt: 'Got it',
  failed: 'That did not save. Try again in a moment.',
} as const;

/** Words for a card payment the person started at their bank, at Link. */
export const STARTED_PAYMENT_WORDS = {
  action: 'I started a payment',
  amount: (name: string) => `Sent to ${name}`,
  day: 'Started',
  statementQuick: (amount: string) => `Statement balance ${amount}`,
  balanceQuick: (amount: string) => `Balance now ${amount}`,
  save: 'Save the payment',
  needsAmount: 'Enter how much you sent.',
  needsDay: 'Pick today or a day in the last 2 weeks.',
  savedToast: (amount: string, name: string) =>
    `${amount} on its way to ${name}`,
  savedDetail: (bank: string) => `It comes off once ${bank} shows it.`,
  failed: 'The payment was not saved',
  undone: 'Payment removed',
  undoFailed: 'The payment was not removed',
  onItsWay: (amount: string) => `${amount}\u00a0on its way`,
  rowTitle: (amount: string) => `${amount}\u00a0on its way`,
  rowInSum: 'On its way',
  rowStarted: (day: string) => `Started ${day}`,
  rowLeft: (day: string) => `Started ${day} · left your account`,
  rowLate: (day: string) => `Started ${day} · not at your bank yet`,
  rowLanded: (day: string) => `Started ${day} · your card shows it`,
  letGoTitle: 'Stop holding this money?',
  letGoText: (amount: string) =>
    `Your card already shows the ${amount}. If it was paid from another account, or has already left this one, stop holding it.`,
  letGoConfirm: 'Stop holding it',
  letGone: 'No longer held',
  removeTitle: 'Remove this payment?',
  removeText: (amount: string) =>
    `If you didn\u2019t send the ${amount}, remove it.`,
  removeConfirm: 'Remove it',
  removed: 'Payment removed',
  removeFailed: 'The payment was not removed',
} as const;

/** Words for a card's annual fee and the bill and group Runway keeps in step with it. */
export const CARD_FEE_WORDS = {
  groupName: 'Card annual fees',
  billName: (card: string) => `${card} annual fee`,
  feeTitle: 'Does it have an annual fee?',
  feeLabel: 'Annual fee',
  noFee: 'No annual fee',
  feeNone: 'None',
  needsFee: 'Enter the fee',
  dateTitle: 'When is the fee charged next?',
  dateLabel: 'Next fee',
  needsDate: 'Pick the day the fee is charged next.',
  pastDate: 'Pick today or a later day.',
  heldTitle: 'Money set aside for the fee',
  heldCaption: (amount: string) => `${amount} is set aside for the fee`,
  needsHeld: 'Choose where the money set aside for the fee goes.',
  heldFreeBody: 'It goes back to Free to Spend from today.',
  loading: 'Your plan is still loading. Try again in a moment.',
  changeFee: (from: string, to: string) => `annual fee ${from} to ${to}`,
  changeFeeDate: (from: string, to: string) => `next fee ${from} to ${to}`,
  changeNoFee: 'none',
  groupStarted: 'Started using Card annual fees.',
  billAdded: (bill: string, amount: string, date: string) =>
    `Added ${bill}, ${amount} yearly, next on ${date}.`,
  billChanged: (bill: string, what: string, from: string) =>
    `${bill}: ${what}, from ${from}.`,
  billRenamed: (from: string, to: string) => `Renamed ${from} to ${to}.`,
  billAmount: (from: string, to: string) => `${from} to ${to}`,
  billDate: (from: string, to: string) => `next on ${to} (was ${from})`,
  billEnded: (bill: string) => `${bill}: ended with its card's fee.`,
  groupNote: "Kept in step with your cards' annual fees.",
  groupNotePlan: 'Kept in step for you.',
  billChangeSub: 'Priority, and from when',
  billCardRow: 'Fee and date',
  billCardRowSub: (card: string) => `Change it on ${card}`,
  archiveTitle: (card: string) => `Archive ${card}?`,
  archiveDo: 'Archive the card',
} as const;

export const SORTING_WORDS = {
  caption: 'Needs a home',
  label: 'Place new charges later',
  help: 'Bank charges skip Needs a home. Money in and moves still ask.',
  saveFailed: 'That did not save. Nothing was changed.',
} as const;

const getBulkCount = (written: number, total: number) => {
  const noun = (count: number) => (count === 1 ? 'purchase' : 'purchases');
  return written === total
    ? `${written} ${noun(written)}`
    : `${written} of ${total} ${noun(total)}`;
};

/** The pick an envelope can't cover: what each envelope will drop to, and the question asked before it goes below zero. */
export const COVER_WORDS = {
  leftToAfter: (left: string, after: string) => `${left} → ${after}`,
  runsOutTo: (names: string) => `Rest from ${names}`,
  allFrom: (names: string) => `Comes from ${names}`,
  asksHow: 'It asks how to cover the rest',
  alreadyOver: (name: string, over: string, short: string) =>
    `${name} is already ${over} over, so this would add ${short} more.`,
  furtherOver: (name: string, short: string) =>
    `Let ${name} go ${short} further over`,
  title: (name: string) => `${name} can’t cover all of it`,
  body: (name: string, left: string, short: string) =>
    `${name} has ${left} left, so this would take it ${short} over. How should the rest be covered?`,
  bodyMany: (name: string, left: string, short: string) =>
    `${name} has ${left} left, so these would take it ${short} over. How should the rest be covered?`,
  spendRest: (left: string, name: string) => `Use the ${left} in ${name}`,
  spendRestSub: (short: string) =>
    `The other ${short} comes out of Free to Spend`,
  allFree: 'Take it all from Free to Spend',
  allFreeSub: (name: string) => `${name} stays as it is`,
  moveIn: (short: string, name: string) => `Move ${short} into ${name} first`,
  moveInSub: 'From Free to Spend, then all of it comes out of the envelope',
  moveInSubItem: (name: string) =>
    `From Free to Spend, then all of it comes out of ${name}`,
  moveInSubOver: (name: string, over: string) =>
    `Covers this purchase; ${name} stays ${over} over`,
  goOver: (name: string, short: string) => `Let ${name} go ${short} over`,
  goOverSub: 'It shows as over until you top it up',
  moveFailed: 'Not moved. Nothing was sent.',
  moveStays: 'The money you moved in stays there.',
  movedAndSent: (short: string, name: string) =>
    `Moved ${short} into ${name} and sent it there`,
  bodyPlaced: (name: string, short: string) =>
    `Your rule sent this to ${name}, and ${short} of it is more than ${name} has. How should that part be covered?`,
  placedFree: (short: string) => `Take ${short} of it from Free to Spend`,
  placedFreeSub: (name: string, short: string) => `${name} gets ${short} back`,
  keepOver: (name: string, short: string) => `Leave ${name} ${short} over`,
  overDoor: (name: string) => `${name} went over`,
  overDoorSub: 'Choose how to cover the rest',
  usedRest: (short: string) =>
    `The other ${short} now comes out of Free to Spend`,
  movedIn: (short: string, name: string) => `Moved ${short} into ${name}`,
  changedSince: 'This purchase changed since, so nothing was moved.',
};

export const NEEDS_HOME_WORDS = {
  title: 'Needs a home',
  countedChip: 'Counted in Free to Spend',
  intro:
    'Each one already counts against Free to Spend. An envelope just makes its number exact.',
  empty: 'All placed',
  loading: 'Getting your purchases.',
  newArrivals: (count: number) =>
    `Show ${count} new ${count === 1 ? 'purchase' : 'purchases'}`,
  awaitingSort: (count: number) =>
    `Checking ${count} ${count === 1 ? 'purchase' : 'purchases'} against your rules. ${count === 1 ? 'It shows' : 'They show'} here within a few minutes.`,
  pending: 'Pending',
  fromBank: 'from your bank',
  untitled: 'Purchase',
  moneyIn: 'Money in',
  refundLabel: 'Refund',
  moneyInHelp:
    'Deposits that may be a pay or a move between your accounts. Runway links one to your pay when it is clearly that day’s. Any other money in is already in Free to Spend.',
  maybeTwice: 'Might be in twice',
  inEnvelope: (name: string) => `In ${name}`,
  maybeTwiceHelp:
    'You put these in an envelope, so they count there. Each looks like one you added before linking your bank, so it may be in twice. Open one to say if it’s the same.',
  notPay: 'Not a pay',
  notPaySub: 'It’s already in Free to Spend',
  savedIn: 'Saved as money in',
  unseenOut: 'To an account Runway doesn’t see',
  unseenOutSub: 'Not spending. Your balance already shows it',
  unseenIn: 'From an account Runway doesn’t see',
  savedMove: 'Saved as a move to another account',
  thisWasPay: 'This was a pay',
  unlistedPay: 'A pay that isn’t listed',
  thisWasPaySub: 'Plan it as a one-time pay so it can fill envelopes',
  alreadyIn: 'It’s already in Free to Spend through your balance.',
  onItsWaySheet:
    'If it’s a move between your accounts, it pairs once it clears. If not, it counts then.',
  linkedTo: (day: string) => `Linked to your pay on ${day}.`,
  keepFree: 'Keep in Free to Spend',
  keepFreeSub: 'Still counts, with no envelope',
  keptFree: 'Kept in Free to Spend',
  keepRefundFree: 'Leave it in Free to Spend',
  keepRefundFreeSub: 'It’s already counted there. No envelope gets it back',
  keptRefundFree: 'Left in Free to Spend',
  historyOne: HISTORY_ENGINE_WORDS.one,
  historyMany: HISTORY_ENGINE_WORDS.many,
  historySub: HISTORY_ENGINE_WORDS.sub,
  whichTitle: 'Which envelope?',
  sendHere: 'Send it here',
  otherEnvelope: 'Another envelope',
  otherEnvelopeHorizon: 'Another envelope or Horizon item',
  chooseEnvelope: 'Choose an envelope',
  pickFor: (title: string) => `For ${title}`,
  moreOptions: 'Split or edit',
  undo: 'Undo',
  undoFailed: 'That was not put back.',
  sentTo: (name: string) => `Sent to ${name}`,
  alreadySent: (name: string) => `Your rule already sent this to ${name}`,
  failed: 'That did not save.',
  sameTitle: 'Did you already add this?',
  sameRow: (difference: string | null) =>
    difference === null ? 'Same amount' : `Bank’s is ${difference}`,
  sameVerb: 'Kept once at the bank’s amount',
  notSame: 'None of these',
  notSameSub: 'They’re separate and both still count',
  notSameDone: 'Kept separate',
  matchedOne: DONE_FOR_YOU_ENGINE_WORDS.matchedOne,
  matchedMany: (count: number) =>
    `${count} purchases from your bank matched ones you added`,
  matchedOneSub: DONE_FOR_YOU_ENGINE_WORDS.matchedOneSub,
  matchUndone: 'Match undone',
  movesHeading: 'Account moves',
  movesHelp: 'Open one to say if it was a move or a card payment.',
  chargesHeading: 'Charges',
  moveKind: 'Move',
  cardPaymentKind: 'Card payment',
  refundRow: 'This is a refund',
  refundRowSub: 'It goes back where the purchase came from',
  refundOfRow: (name: string, day: string) => `Refund of ${name}, ${day}`,
  refundOfRowSub: (where: string) => `Goes to ${where}`,
  refundOtherRow: 'A refund of something else',
  refundOtherRowSub: 'Pick the purchase, or where it goes',
  refundAlreadyIn: 'A refund, already counted in Free to Spend.',
  putBackRow: 'Put it back in an envelope',
  putBackRowSub: 'Only if it came out of one',
  notRefundRow: 'It wasn’t a refund',
  notRefundRowSub: 'A payment from an account Runway doesn’t see',
  unseenRow: 'A payment from an account Runway doesn’t see',
  unseenRowSub: 'It will not count as income',
  select: 'Select',
  selectRow: (name: string) => `Select ${name}`,
  selectedCount: (count: number) => `${count} selected`,
  selectAll: 'Select all',
  clearAll: 'Clear all',
  cancelSelect: 'Cancel',
  nothingTicked: 'Tick the charges you want to place together.',
  bulkKeepFree: 'Keep in Free to Spend',
  bulkKeepFreeShort: 'Keep free',
  bulkPut: 'Put in an envelope',
  bulkPutShort: 'Envelope',
  bulkPickTitle: 'Which envelope?',
  bulkPickSub: (count: number) =>
    count === 1
      ? 'For the 1 charge you ticked'
      : `For the ${count} charges you ticked`,
  bulkSearch: 'Search your envelopes',
  bulkSearchAll: 'Envelopes or events',
  bulkEnvelopes: 'Envelopes',
  bulkNoMatch: 'Nothing matches that.',
  bulkNoEnvelopes: 'You have no envelopes yet.',
  bulkKept: (written: number, total: number) =>
    `Kept ${getBulkCount(written, total)} in Free to Spend`,
  bulkPlaced: (written: number, total: number, envelope: string) =>
    `Put ${getBulkCount(written, total)} in ${envelope}`,
  bulkPartlyFailed: 'The rest did not save. Nothing else was changed.',
  bulkUndone: (count: number) =>
    count === 1
      ? '1 purchase is back in Needs a home'
      : `${count} purchases are back in Needs a home`,
  bulkUndoPartly: (count: number, total: number) =>
    `${count} of ${total} purchases were put back. The rest changed elsewhere and were left alone.`,
} as const;

export const PLACE_WORDS = {
  title: (at: number, total: number) => `${at} of ${total} to place`,
  doneTitle: 'Placing purchases',
  fact: (source: string, day: string) => `${source} · ${day}`,
  fromBank: 'From your bank',
  lastTime: (merchant: string) => `You put ${merchant} here before.`,
  yourRule: (merchant: string) => `Your rule sends ${merchant} here.`,
  always: (merchant: string) => `Always put ${merchant} here`,
  alwaysSub: 'You can change it later',
  put: (envelope: string) => `Put it in ${envelope}`,
  nothingLeft: (envelope: string, from: string | null) =>
    from === null
      ? `${envelope} has nothing left. You’ll choose how to cover this.`
      : `${envelope} has nothing left. This comes from ${from}.`,
  pick: 'Pick an envelope',
  another: 'Another envelope',
  skip: 'Skip for now',
  skipShort: 'Skip',
  skipRest: ' for now',
  seeAll: 'See them all',
  seeAllSub: 'Pick them from a list instead',
  more: 'More',
  moreSub: 'Keep it in Free to Spend, split it',
  moreBillSub: 'It’s a bill, keep it in Free to Spend, split it',
  splitSub: 'Across envelopes, or change its details',
  ruleFailed: 'Placed, but the rule did not save.',
  allPlaced: 'All placed',
  allPlacedSub: (count: number) =>
    count === 1
      ? 'It’s placed.'
      : count === 2
        ? 'Both purchases are placed.'
        : `All ${count} purchases are placed.`,
  stillWaiting: (count: number) => `${count} still waiting`,
  stillWaitingSub: 'Each one stays in Free to Spend until you place it.',
  stillWaitingAnySub: 'They’ll be here when you want to place them.',
  otherLeft: (count: number) =>
    `${count} ${count === 1 ? 'transfer or deposit' : 'transfers and deposits'} left to check.`,
  seeRest: 'See the rest',
  gone: 'This one is already placed.',
  nextOne: 'Next one',
  done: 'Done',
  cardPlace: (count: number) =>
    `${count} ${count === 1 ? 'purchase' : 'purchases'} to place`,
  cardTwice: (count: number) => `${count} may be in twice`,
  cardOther: (count: number) =>
    `${count} ${count === 1 ? 'transfer or deposit' : 'transfers and deposits'} to check`,
  whyTitle: 'Why this envelope is first',
  whyRule: 'Your rules are checked first, then past purchases from the store.',
  whyHeld: 'Your rule sends it here',
  whyUsed: (rank: number) => `Used before for this store, number ${rank}`,
  whyNoUse: 'Not used for this store',
} as const;

export const DEPOSIT_WORDS = {
  whichTitle: 'Which pay is this?',
  dayRow: (differs: string | null) =>
    differs === null ? 'Same as expected' : differs,
  linkedOne: DEPOSIT_ENGINE_WORDS.linkedOne,
  linkedMany: (count: number) => `Linked ${count} deposits to your pay`,
  linkedSub: 'Not counted as spending.',
  linkedManySub: 'Not counted as spending.',
  linkedByYou: (day: string) => `Linked to ${day}`,
  undone: 'Link undone',
  found: (amount: string, account: string, date: string) =>
    `Deposit found: ${amount} from ${account} on ${date}`,
  foundDifferent: (difference: string) =>
    `That is ${difference} than what you confirmed.`,
  foundFromPlan: (difference: string) => `That is ${difference} than planned.`,
  foundStatus: 'Arrived. Confirm it to use what came in.',
  inRange: 'In your range',
  unlink: 'Not this deposit',
  unlinkSub: 'Send the deposit back to Needs a home',
  unlinked: 'The deposit is back in Needs a home',
  unlinkFailed: 'That did not save. Nothing was changed.',
  moreThan: (amount: string) => `${amount} more`,
  lessThan: (amount: string) => `${amount} less`,
  gone: 'This deposit was already removed on another device.',
  notWaiting: 'This deposit is not waiting in Needs a home anymore.',
  notLinked: 'This deposit is not linked to a pay anymore.',
  dayNotArrived: 'That pay was marked as not arrived. Pick another one.',
  lost: 'Pick the pay this is, or say it is not a pay.',
} as const;

export const PAIR_WORDS = {
  whichTitle: 'Is this a move between your accounts?',
  moveDoor: 'It’s between my accounts',
  moveTitle: 'A move between your accounts',
  moveWaits:
    'Into your own account? Leave it waiting. Runway offers to match it on arrival.',
  moveWaitsSkip:
    'Into your own account? Tap Skip for now. Runway offers to match it on arrival.',
  heldIn: (amount: string, into: string, day: string, from: string) =>
    `${amount} already arrived in ${into} on ${day}. They pair once ${from} clears this one.`,
  cardWhichTitle: (card: string | null, from: string | null) =>
    `Did you pay ${card ?? 'a card'} from ${from ?? 'one of your accounts'}?`,
  notCardPayment: 'Not a card payment',
  pairVerb: 'Pair them',
  leftOn: (day: string) => `Left ${day}`,
  arrivedOn: (day: string) => `Arrived ${day}`,
  cardPaymentTo: (card: string) => `Card payment to ${card}`,
  cardPaymentFrom: (account: string) => `Payment from ${account}`,
  transferred: PAIR_ENGINE_WORDS.transferred,
  paidCard: PAIR_ENGINE_WORDS.paidCard,
  pairedMany: (count: number) => `Paired ${count} moves between your accounts`,
  transferredSub: 'Not counted as spending or income.',
  paidCardSub: 'The card shows it as paid. Undo if that is wrong.',
  pairedManySub: 'Not counted as spending or income.',
  undone: 'Pairing undone',
  unpair: 'Not a move between my accounts',
  unpairSub: 'Sends both back to Needs a home',
  unpaired: 'Both are back in Needs a home',
  unpairFailed: 'That did not save. Nothing was changed.',
  gone: 'One of these was already removed on another device.',
  notWaiting: 'These are not both waiting in Needs a home anymore.',
  notPaired: 'These are not paired with each other anymore.',
  tooManyPayments: 'Too many payments were saved to this card that day.',
  lost: 'Its other side changed or is gone, so it is waiting again. Pair it again or say what it is.',
  doorTitle: 'Account moves',
  waitingCount: (count: number) =>
    `${count} ${count === 1 ? 'move' : 'moves'} between your accounts`,
  screenTitle: 'Account moves',
  empty: 'Nothing paired.',
  paymentMissing:
    'The card payment this was paired with is gone, so nothing was changed.',
  loading: 'Getting your moves.',
  rowName: (from: string, to: string) => `${from} to ${to}`,
  cardPaymentRow: (card: string) => `Payment to ${card}`,
  moveLabel: 'Move',
  leftFrom: (name: string) => `Left ${name}`,
  arrivedIn: (name: string) => `Arrived in ${name}`,
  moneyOut: 'Money out',
  moneyIn: 'Money in',
  cardPayment: 'Card payment',
  longWaitingTitle: 'Waiting over 3 days',
  waitingTitle: 'Waiting to pair',
  pairedTitle: 'Paired',
  waitingCardPayment: 'Your bank calls this a card payment',
  waitingTransfer: 'Your bank calls this a move between accounts',
  isSpending: 'This is spending',
  isSpendingSub: 'Back on Purchases, from Free to Spend',
  markedTitle: 'Marked as moves',
  markedRow: 'Marked as a move',
  countAgain: 'Count it again',
  countedAgain: 'Counted again',
  notMatched: (count: number) =>
    `${count} ${count === 1 ? 'move' : 'moves'} waiting over 3 days`,
} as const;

export const MEMORY_WORDS = {
  movesRow: 'Remembered moves',
  movesRowSub: 'Moves you paired by hand',
  payersRow: 'Remembered payers',
  payersRowSub: 'Deposits you linked to this pay by hand',
  movesTitle: 'Remembered moves',
  payersTitle: 'Remembered payers',
  moveTo: (account: string) => `To ${account}`,
  paymentTo: (card: string) => `Payment to ${card}`,
  payerRow: (name: string) => `Deposits from ${name}`,
  forgetTitle: 'Forget this?',
  forgetMessage: 'Runway will ask again next time.',
  forgetConfirm: 'Forget it',
  forgotten: 'Forgotten',
  failed: 'That was not forgotten.',
} as const;

// A phone this short has no room for the floating add pill at rest, so an icon button in the flow stands in.
export const SHORT_PHONE_CLASS = {
  onlyShort: 'hidden [@media(max-height:700px)]:block',
  onlyTall: '[@media(max-height:700px)]:hidden',
  tighter: '[@media(max-height:700px)]:space-y-3',
} as const;

/** The day the bank debug log began keeping what each sync sent; nothing before it was recorded. */
export const BANK_LOG_STARTED_AT = Date.UTC(2026, 11, 10);

/** What a debug viewer reads about the bank's data; everyone else never sees these. */
export const BANK_DEBUG_WORDS = {
  rowLabel: 'Behind the scenes',
  bankDataLabel: 'Bank data',
  bankDataSub: 'What the bank sent and when',
  matchSub: 'Which bank charges it was weighed against',
  sheetTitle: 'Behind the scenes',
  bankDataTitle: 'Bank data',
  linkLine: (bank: string, linked: string) =>
    `From ${bank} sign-in, linked ${linked}`,
  latestRaw: 'Latest raw data',
  latestRawSub: 'Exactly what the bank last sent',
  rawTitle: 'What the bank sent',
  noRaw: 'No raw data kept for this one.',
  trailCaption: 'What the bank did with it',
  trailEmpty: (since: string) =>
    `Nothing recorded for this one. Only what the bank sent from ${since} on is kept here, for 120 days.`,
  historyCaption: 'Bank history',
  historyEmpty: (since: string) =>
    `Nothing new from the bank since ${since}, when this log began. Charges from before then aren\u2019t in it.`,
  viewAllJson: 'View all as JSON',
  viewAllJsonSub: 'Every charge, with when it came and whether it was pending',
  allJsonTitle: 'Bank history as JSON',
  runsCaption: 'Sync runs',
  runsEmpty: 'No syncs recorded yet. They are kept for 30 days.',
  sharingCaption: 'Sharing',
  loading: 'Reading what the bank sent\u2026',
  failed: 'The bank data could not be read.',
  addedPending: 'Added as pending',
  addedPosted: 'Added as posted',
  changedPosted: 'Changed by the bank (now posted)',
  changedPending: 'Changed by the bank (still pending)',
  removed: 'Removed by the bank',
  pending: 'Pending',
  posted: 'Posted',
  unnamed: 'Unnamed charge',
  runOk: (parts: string[]) =>
    parts.length === 0
      ? 'Sync ok \u00b7 nothing new'
      : `Sync ok \u00b7 ${parts.join(', ')}`,
  runNew: (count: number) => `${count} new`,
  runChanged: (count: number) => `${count} changed`,
  runRemoved: (count: number) => `${count} removed`,
  runDropped: (count: number) => `${count} left out`,
  runNeedsSignIn: 'Needs sign-in',
  runFailed: (code: string | null, reading: string | null) =>
    `Failed \u00b7 ${code ?? 'unknown error'}${reading === null ? '' : ` (${reading})`}`,
  seenAt: 'Last seen',
  stoppedAt: 'Stopped sharing',
  stillShared: 'Still shared',
  never: 'Never',
  linkId: 'Link id',
  targetId: 'Record id',
  linked: 'Linked',
  signedInAgain: 'Signed in again',
  status: 'Status',
  wasPending: 'Was pending',
  purchaseId: 'Purchase id',
  rule: (kind: 'card' | 'account' | 'store', from: string, to: string) =>
    `Same amount, same ${kind}, ${from}\u2013${to}`,
  fits: 'Fits',
  amountOff: (amount: string) => `The amount is ${amount} different`,
  daysOutside: (days: number) =>
    `Dated ${days} ${days === 1 ? 'day' : 'days'} outside the window`,
  anotherCard: 'It is on another card',
  anotherAccount: 'It is on another account',
  notThisOne: 'You said it isn\u2019t this one',
  pairedMove: 'Paired as a move',
  beforeLink: 'Dated before the link',
  stillPending: 'Still pending',
  cantTakeMark: 'Already settled elsewhere',
  notSharedHeadline: (bank: string, name: string) =>
    `${bank} isn\u2019t sharing ${name}`,
  sharedHeadline: (bank: string, name: string) => `${bank} is sharing ${name}`,
  sharingSince: (date: string) => `Stopped sharing ${date}`,
  sharingSeen: (date: string | null) =>
    date === null ? 'Not seen yet' : `Last seen ${date}`,
  lastSyncLine: (when: string, summary: string) =>
    `Last sync ${when} \u00b7 ${summary}`,
  inLastSync: (name: string, wasIn: boolean) =>
    wasIn ? `${name} was in it.` : `${name} was not in it.`,
  noSyncYet: 'No sync recorded yet.',
  sideUnknown: 'this card or account',
  whyEmpty: 'No bank charge near it on this card or for this amount.',
  reasons: {
    matched: 'Matched',
    several: 'Several could be it',
    onlyHistory: 'Only a charge from before the link',
    close: 'A charge is close, but the amount differs',
    noCharge: 'No charge yet',
  },
} as const;

export const LINK_WORDS = {
  reconnectTitle: (bank: string) => `Reconnect ${bank}`,
  reconnectDone: (bank: string) => `${bank} is syncing again`,
  reconnectNewAccounts: (bank: string, count: number) =>
    count === 1
      ? `Synced ${bank}. 1 account you picked is new. Pick where it goes in Settings, under ${bank}.`
      : `Synced ${bank}. ${count} accounts you picked are new. Pick where they go in Settings, under ${bank}.`,
  reconnectStillStuck: (bank: string) =>
    `${bank} still needs you to reconnect. Try again in a moment.`,
  reconnectFailed: (bank: string) =>
    `${bank} could not be reconnected. Try again in a few minutes.`,
  yourBank: 'Your bank',
  settingsRow: 'Link a bank',
  settingsRowHelp: 'Bring in your accounts, balances and purchases',
  unfinishedRow: (bank: string) => `Finish linking ${bank}`,
  unfinishedStarted: (date: string, count: number) =>
    `Started ${date} \u00b7 ${count === 1 ? '1 account' : `${count} accounts`}`,
  discard: 'Discard this link',
  discardTitle: (bank: string) => `Discard this ${bank} link?`,
  discardMessage:
    'Nothing from it has been added. You can sign in at the bank again whenever you like.',
  discardConfirm: 'Discard link',
  discardFailed: 'That link was not discarded. Nothing was changed.',
  title: 'Link a bank',
  introFor: (name: string) => `Link ${name} to your bank`,
  signIn: 'Sign in at your bank',
  signInAgain: 'Sign in at your bank again',
  addToIntro: (bank: string) =>
    `Sign in at ${bank} again, tick the new accounts and keep the ones you have ticked.`,
  stoppedAccounts: (bank: string, count: number) =>
    `${count === 1 ? '1 account' : `${count} accounts`} at ${bank} ${count === 1 ? 'wasn\u2019t' : 'weren\u2019t'} shared and will stop updating. Add ${count === 1 ? 'it' : 'them'} again and keep ${count === 1 ? 'it' : 'them'} ticked.`,
  notNow: 'Not now',
  pickEveryAccount:
    'Pick every account you have at this bank. Linking it twice can disconnect the first link.',
  addToLinkedRow: (bank: string) => `Add accounts to ${bank}`,
  addToLinkedHelp: 'Already linked',
  alreadyLinked: (bank: string) =>
    `Nothing was added: ${bank} is already linked. Add accounts to it below and pick the new ones there.`,
  twinRowValue: 'Shows up twice · open to fix',
  combineRow: (bank: string) => `Combine your two ${bank} links`,
  combineHelp: 'Same accounts, signed in twice',
  combineTitle: (bank: string) => `Combine your ${bank} links?`,
  combineMessage: (bank: string) =>
    `Runway keeps one ${bank} link and disconnects the other. Accounts and purchases stay. You may need to sign in again. This can't be undone.`,
  combineConfirm: 'Combine',
  twinNote: (bank: string) =>
    `${bank} shows up twice, each with its own copy of your accounts. Unlink the one you don't use.`,
  combineFailed: 'Those links were not combined.',
  combineNeedsSignIn: (bank: string) =>
    `One of your ${bank} links needs a new sign-in first, so nothing waiting at the bank is missed. Sign in again, then combine.`,
  combineBankDown: (bank: string) =>
    `${bank} isn't answering right now. Try again in a little while.`,
  combineBusy: (bank: string) =>
    `${bank} was sending new purchases just then. Try again in a moment.`,
  combineNoLonger: 'These two links can no longer be combined.',
  combinedToast: (bank: string) => `Combined your ${bank} links`,
  combinedSignInToast: (bank: string) =>
    `Combined your ${bank} links. ${bank} signed you out when the other one was removed, so sign in once more to keep it syncing.`,
  addMoreRow: (bank: string) => `Add more accounts from ${bank}`,
  addMoreHelp: 'Sign in again and pick the new ones',
  pickNewRow: (count: number) =>
    count === 1
      ? 'Pick where 1 new account goes'
      : `Pick where ${count} new accounts go`,
  noNewAccounts: (bank: string) => `No new accounts from ${bank}`,
  cardStartsOwing: (amount: string) => `Owes ${amount}, from Free to Spend`,
  cardsStartedOwing: (amount: string) =>
    `The new cards owe ${amount} in all, from Free to Spend.`,
  notLinked: 'Nothing was linked.',
  sessionFailed: 'Your bank\u2019s window did not open. Nothing was linked.',
  exchangeFailed: 'Runway could not read your accounts. Nothing was linked.',
  matchTitle: 'Is this one of yours?',
  pickTitle: (name: string) => `Which one is ${name}?`,
  pickedNew: 'Added as new',
  pickedSkip: 'Left out',
  pickedExisting: (name: string) => `Your ${name}`,
  addAsNew: 'Add as new',
  skip: 'Leave it out',
  linkThese: 'Link these',
  confirmTitle: (bank: string) => `Link these to ${bank}?`,
  confirmJoins: (bankName: string, ours: string) =>
    `${bankName} joins your ${ours}`,
  confirmNew: (bankName: string, isCard: boolean) =>
    `${bankName} is added as a new ${isCard ? 'card' : 'account'}`,
  confirmSkip: (bankName: string) => `${bankName} is left out`,
  confirmText: (count: number) =>
    count === 1 ? 'Link 1 account' : `Link ${count} accounts`,
  nothingPicked: 'Pick at least one to bring in.',
  attachFailed: 'Did not link. Try again.',
  linkReplaced: 'A newer sign-in replaced this one. Close it.',
  levelNotMoved:
    'Linked. Your plan is still at Track; you can move it to Link in Settings, under Tracking.',
  kindDepository: 'Account',
  kindCredit: 'Card',
  kindOther: 'Other',
  done: 'Linked',
  doneCount: (count: number) =>
    count === 1 ? '1 account is linked.' : `${count} accounts are linked.`,
  finish: 'Done',
  rowLabel: 'Link to your bank',
  fallbackBank: 'Your bank',
  methodCardTitle: 'How do you want to add the card?',
  methodAccountTitle: 'How do you want to add the account?',
  refresh: 'Refresh from your bank',
  refreshing: 'Asking your bank\u2026',
  refreshHelp: 'Bring in new purchases and the latest balance',
  refreshed: 'Up to date with your bank.',
  newInNeedsHome: (count: number) =>
    count === 1
      ? '1 new purchase is in Needs a home'
      : `${count} new purchases are in Needs a home`,
  refreshNothing: 'Nothing new from your bank yet.',
  refreshFailed: 'Your bank did not answer. Try again in a few minutes.',
  needsAttention: 'Your bank needs you to sign in again.',
  syncing: 'Bringing in purchases from the last 30 days.',
  methodLink: 'Link it from your bank',
  methodLinkHelp: 'Sign in at your bank and pick it from your accounts',
  methodManual: 'Add it myself',
  methodManualHelp: 'Type its details',
  newCardSummary: (name: string) => `Added the card ${name} from your bank`,
  needsSignInRowValue: (when: string) =>
    `Needs you to sign in again \u00b7 last updated ${when}`,
  linkedRowValue: (count: number, when: string) =>
    `${count === 1 ? '1 account' : `${count} accounts`} \u00b7 updated ${when}`,
  unlinkedFact: 'Unlinked',
  linkedOn: (date: string, signedInAgain: string | null) =>
    signedInAgain === null
      ? `Linked ${date}`
      : `Linked ${date} \u00b7 signed in again ${signedInAgain}`,
  notSharedTitle: (bank: string, name: string) =>
    `${name}: ${bank} stopped sharing`,
  notSharedBody: (date: string | null) =>
    `${date === null ? '' : `Since ${date}. `}Balance and charges are not updating.`,
  shareAgain: 'Share it again',
  closedCard: 'I closed this card',
  closedAccount: 'I closed this account',
  notSharedShort: 'Bank stopped sharing',
  lastUpdated: (date: string) => `Last updated ${date}`,
  sheetAccounts: 'From this bank',
  sheetBroughtIn: 'Brought in',
  sheetCount: (count: number) =>
    count === 1 ? '1 account' : `${count} accounts`,
  sheetUpdated: (ago: string) => `Updated ${ago}`,
  sheetNeedsSignIn: (bank: string) => `${bank} needs you to sign in again`,
  sheetCard: 'Card',
  intro:
    'Sign in at your bank and your accounts, balances and purchases come in. Runway never sees your password.',
  sheetLeftOut: 'Left out',
  unlink: 'Unlink this bank',
  unlinkedNote: 'This bank is unlinked. What came in is still in your history.',
  relink: 'Link it again',
  relinkHelp: 'Purchases start coming in again.',
  unlinkTitle: (bank: string) => `Unlink ${bank}?`,
  unlinkMessage: (bank: string) =>
    `New purchases from ${bank} stop. What came in stays, and you can link it again.`,
  unlinkLevelMessage:
    'Last linked bank. Runway goes back to Track: you add purchases yourself.',
  unlinkConfirm: 'Unlink',
  unlinkFailed: 'That bank was not unlinked. Nothing was changed.',
  unlinkLevelFailed:
    'Unlinked, but your plan still reads Link. Tap Unlink once more, here or from this bank in Settings, to finish moving it to Track.',
  unlinkLogFailed: 'Unlinked. History did not get a line for it this time.',
  unlinkBankPending:
    'Nothing new comes in from here on. Your bank has not confirmed yet, so Runway asks it again the next time it refreshes.',
  unlinkedToast: (bank: string) => `Unlinked ${bank}`,
} as const;

export { CATEGORY_LABELS, CATEGORY_PRIMARIES };

const ruleCount = (count: number) =>
  count === 1 ? '1 rule' : `${count} rules`;

export const RULE_WORDS = {
  title: 'Rules',
  add: 'New rule',
  pickTitle: 'New rule',
  pickCard: 'Everything on a card',
  pickCardSub: 'One envelope for all of a card',
  pickKind: 'A kind of purchase',
  pickKindSub: 'Like groceries or restaurants',
  stores: 'Stores you’ve bought from',
  searchStores: 'Search stores',
  noStores: 'No stores yet',
  noStoreMatch: 'No store matches that.',
  allStoresHaveRules:
    'Every store you’ve bought from lately already has a rule.',
  storeTimes: (count: number) => (count === 1 ? 'Once' : `${count} times`),
  hasRule: (sentence: string) => `Your rule: ${sentence}`,
  cardTitle: 'Which card?',
  kindTitle: 'Which kind of purchase?',
  noCards: 'No cards to pick from yet.',
  noKinds: 'No kinds of purchase to pick from yet.',
  doorLabel: 'Rules',
  doorCount: (count: number) => `${count} ${count === 1 ? 'rule' : 'rules'}`,
  doorNeedsHome: (count: number) =>
    `${ruleCount(count)} ${count === 1 ? 'needs' : 'need'} a new envelope`,
  toFix: (count: number) => `${ruleCount(count)} to fix`,
  empty: 'No rules yet. Make one from a purchase with “Always do this”.',
  emptyAdd: 'No rules yet. A rule sends a store’s purchases to an envelope.',
  loading: 'Getting your rules.',
  search: 'Search rules',
  noMatch: 'No rule matches that.',
  alwaysDo: 'Always do this',
  alwaysDoSub: 'Send purchases like this one here, from now on',
  alwaysSendTo: (merchant: string, envelope: string) =>
    `Always send ${merchant} to ${envelope}`,
  alwaysSendSub: 'By this store, card or kind of purchase',
  sheetTitle: 'Always do this',
  editTitle: 'Rule',
  question: 'What should it catch?',
  thisMerchantSub: 'Only this one place',
  thisKindSub: 'Any place like it',
  thisCard: (card: string) => `Everything on ${card}`,
  alreadyOn: (envelope: string) => `Already on in your ${envelope} rule`,
  allCovered: 'Your rules already catch this. Tap one to change it.',
  merchantAloneTitle: 'Why are the others unavailable?',
  merchantAlone: 'Untick the store to choose a kind or a card.',
  envelope: 'Which envelope?',
  askEvery: RULE_ENGINE_WORDS.askEvery,
  save: 'Save',
  anEnvelope: 'an envelope',
  saveAndSend: 'Save and send',
  saveFailed: 'That did not save. Nothing was changed.',
  madeNotSent:
    'The rule is saved, but this purchase was not sent. It is still waiting in Needs a home.',
  goToNeedsHome: 'Go to Needs a home',
  changesFuture: (envelope: string) =>
    `Applies from now on. This one stays in ${envelope}.`,
  yourRule: RULE_ENGINE_WORDS.yourRule,
  heldSub: 'Waits for your answer above',
  notNow: 'Not now',
  pickOne: 'Tick at least one thing for the rule to catch.',
  pickEnvelope: 'Pick an envelope',
  remove: 'Remove the rule',
  kindOf: (kind: string, cards: string | null) =>
    `${kind}${cards === null ? '' : ` on ${cards}`}`,
  onAnyCard: 'On any card',
  everythingElseOn: (card: string) => `everything else on ${card}`,
  removeLead: 'From now on, your new purchases go to:',
  removeLeadFrom: (stores: string) =>
    `From now on, your new ${stores} purchases go to:`,
  removeNoChange: 'New purchases keep going where they go now.',
  removeMore: (count: number) =>
    `${count} more ${count === 1 ? 'place' : 'places'}`,
  needsHomeTitle: 'Needs a home',
  asksEachTime: 'Asks which envelope each time',
  onOtherCards: 'on other cards',
  otherCards: 'other cards',
  aCard: 'a card',
  removed: 'Rule removed',
  removeFailed: 'That did not remove. Nothing was changed.',
  saved: 'Rule saved',
  made: 'Rule made',
  gone: 'This rule was changed or removed on another device.',
  endedEnvelope: (name: string | null) =>
    name === null
      ? 'Its envelope has ended, so this rule is paused'
      : `${name} has ended, so this rule is paused`,
  noEnvelope: 'an envelope that has ended',
  placedBy: (envelope: string) => `Went to ${envelope}`,
  placedBySub: (sentence: string) => `Your rule: ${sentence}`,
  suggest: (merchant: string) => `Always send ${merchant} here?`,
  suggestSub: (envelope: string) =>
    `You sent it to ${envelope} the last three times`,
  placedOne: (name: string) => `Sent to ${name} by your rule`,
  placedMany: (count: number) =>
    `Your rules sent ${count} purchases to their envelopes`,
  placedSub: 'Undo puts them back in Needs a home.',
  undo: 'Undo',
  undone: 'Put back in Needs a home',
  undoFailed: 'That was not put back. Nothing was changed.',
  undoPartial: (back: number, total: number, stayed: number) =>
    `Put ${back} of ${total} back. ${stayed} stayed where your rules sent them.`,
  madeSent: (name: string, envelope: string) => `${name} sent to ${envelope}`,
  changeMade: (sentence: string) => `Rule made: ${sentence}.`,
  changeChanged: (sentence: string) => `Rule changed: ${sentence}.`,
  changeRemoved: (sentence: string) => `Rule removed: ${sentence}.`,
  homeHeading: 'Needs a new envelope',
  asksHeading: 'Asks each time',
  goalNow: (name: string) => `${name} is a goal now, so this rule is paused`,
  billNow: (name: string) => `${name} is a bill now, so this rule is paused`,
  eventNow: (name: string) => `${name} is an event now, so this rule is paused`,
  pausedRestart: 'Pick an envelope and save to start it again.',
  landingTitle: (count: number) =>
    count === 1
      ? 'This rule needs a new envelope'
      : `These ${count} rules need a new envelope`,
  landing: (name: string, count: number) =>
    count === 1
      ? `${name} became a goal, and a goal can't be spent from, so it's paused. Pick where it should send purchases.`
      : `${name} became a goal, and a goal can't be spent from, so they're paused. Pick where they should send purchases.`,
  landingUndo: 'Undo making it a goal',
  groupTick: (label: string) => `Select every rule in ${label}`,
  groupUntick: (label: string) => `Unpick every rule in ${label}`,
  groupPicked: (picked: number, total: number) =>
    `${picked} of ${total} picked`,
  pickRule: (sentence: string) => `Pick ${sentence}`,
  nothingPicked: 'Select the rules to change',
  pickedCount: (count: number) => `${ruleCount(count)} selected`,
  selectAll: 'Select all',
  clearAll: 'Clear',
  done: 'Done',
  bulkSend: 'Send to another envelope',
  bulkAsk: 'Ask me which envelope',
  pick: 'Select',
  bulkDelete: 'Remove',
  bulkPickTitle: (count: number) =>
    count === 1
      ? 'Where should this rule send purchases?'
      : `Where should these ${count} rules send purchases?`,
  bulkPickSub: (names: readonly string[]) =>
    names.length === 1
      ? `“${names[0]}” will send its purchases there from now on.`
      : 'Their purchases will go there from now on.',
  bulkNoEnvelopes: 'You have no envelope to send them to yet.',
  bulkSearch: 'Search your envelopes',
  bulkNoMatch: 'No envelope matches that.',
  askSkipNote: (stay: number, total: number) =>
    `${stay} of ${total} are card or kind rules and stay.`,
  askConfirmTitle: (count: number) =>
    `Have ${ruleCount(count)} ask which envelope each time?`,
  askConfirmButton: 'Ask each time',
  askNone: 'Only one-store rules can ask each time.',
  deleteConfirmTitle: (count: number) =>
    count === 1 ? 'Remove this rule?' : `Remove ${ruleCount(count)}?`,
  deleteConfirmButton: (count: number) =>
    count === 1 ? 'Remove this rule' : `Remove ${ruleCount(count)}`,
  movedMany: (count: number, envelope: string) =>
    `Moved ${ruleCount(count)} to ${envelope}`,
  askedMany: (count: number) =>
    `${ruleCount(count)} will ask which envelope each time`,
  removedMany: (count: number) => `Removed ${ruleCount(count)}`,
  bulkNothing: 'Nothing was changed.',
  bulkFailed: 'That did not save. Nothing was changed.',
  leftAlone: (names: readonly string[]) =>
    `${listNames(names)} changed on another device, so ${names.length === 1 ? 'it' : 'they'} stayed as ${names.length === 1 ? 'it is' : 'they are'}.`,
  notSaved: (count: number) => `${ruleCount(count)} did not save.`,
  undoneMany: (count: number) => `Put ${ruleCount(count)} back`,
  undoLeft: (names: readonly string[]) =>
    `${listNames(names)} changed since, so ${names.length === 1 ? 'it' : 'they'} stayed as ${names.length === 1 ? 'it is' : 'they are'}.`,
  changeMovedMany: (count: number, envelope: string) =>
    `Moved ${ruleCount(count)} to ${envelope}.`,
  changeAskMany: (count: number) =>
    `Set ${ruleCount(count)} to ask which envelope each time.`,
  changeRemovedMany: (count: number) => `Removed ${ruleCount(count)}.`,
  changeUndoMoved: (count: number) =>
    `Put ${ruleCount(count)} back as ${count === 1 ? 'it was' : 'they were'}.`,
  changeUndoRemoved: (count: number) => `Made ${ruleCount(count)} again.`,
} as const;

const listNames = (names: readonly string[]) =>
  names.length <= 3
    ? names.join(', ').replace(/, ([^,]*)$/, ' and $1')
    : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;

export const GROUP_MEMBERS_WORDS = {
  addExisting: 'Add ones you already have',
  addExistingSub: 'Bills, envelopes and goals in your plan',
  pickTitle: (name: string) => `What goes in ${name}?`,
  search: 'Search your plan',
  noMatch: 'Nothing matches that.',
  headings: {
    bill: 'Bills',
    envelope: 'Envelopes',
    goal: 'Goals',
  } as const,
  inGroup: (name: string) => `Now in ${name}`,
  nothingToAdd: 'Everything in your plan is already in this group.',
  pickToContinue: 'Pick what goes in.',
  add: (count: number, name: string) => `Add ${count} to ${name}`,
  added: (count: number, name: string) =>
    `Added ${count} ${count === 1 ? 'item' : 'items'} to ${name}`,
  startRow: {
    bills: {
      label: 'New group',
      sub: 'Put bills under one name',
    },
    envelopes: {
      label: 'New group',
      sub: 'Put envelopes under one name',
    },
    goals: {
      label: 'New group',
      sub: 'Put goals under one name',
    },
  } as const,
  startTitle: 'New group',
  nameLabel: 'What is the group called?',
  namePlaceholder: 'Like Pets or Home',
  nameNeeded: 'Name the group to continue.',
  discardTitle: 'Discard your changes?',
  make: (name: string) =>
    name === '' || name.length > 16 ? 'Make the group' : `Make ${name}`,
  addTo: (name: string) => `Add to ${name}`,
  leftEmpty: (name: string) =>
    `${name} was left in your plan with nothing in it. You can archive it from its sheet.`,
  failed: 'That did not save. Nothing was changed.',
} as const;

/** Picking several bills, envelopes or goals in one Plan view and changing them together. */
export const PLAN_SELECT_WORDS = {
  nothing: (noun: readonly [string, string]) => `Tap the ${noun[1]} to change`,
  noun: {
    bills: ['bill', 'bills'],
    envelopes: ['envelope', 'envelopes'],
    goals: ['goal', 'goals'],
    mixed: ['item', 'items'],
  } as const,
  tick: (name: string) => `Select ${name}`,
  count: (count: number, noun: readonly [string, string]) =>
    `${count} ${count === 1 ? noun[0] : noun[1]} selected`,
  selectedMonthly: (
    count: number,
    noun: readonly [string, string],
    figure: string,
    notCounted: number,
  ) =>
    `${count} ${count === 1 ? noun[0] : noun[1]} · ${figure} a month${notCounted > 0 ? ` · ${notCounted} not in the total` : ''}`,
  selectAll: 'Select all',
  clearAll: 'Clear',
  done: 'Done',
  groupTicked: (ticked: number, total: number) =>
    `${ticked} of ${total} selected`,
  groupTick: (name: string) => `Select everything in ${name}`,
  groupUntick: (name: string) => `Clear everything in ${name}`,
  leaveTitle: 'Leave selecting?',
  leaveBody: (count: number, noun: readonly [string, string]) =>
    `The ${count} ${count === 1 ? noun[0] : noun[1]} you selected will be cleared.`,
  leave: 'Leave',
  change: 'Change',
  changeTitle: (count: number, noun: readonly [string, string]) =>
    `Change ${count} ${count === 1 ? noun[0] : noun[1]}`,
  archive: 'Archive',
  payOn: 'Pay on',
  paidFrom: 'Comes out of',
  paidWith: 'Charged to',
  priority: 'Priority',
  group: 'Group',
  payOnTitle: 'When do you pay them?',
  payOnSkipped: (names: readonly string[]) =>
    `${listNames(names)} ${names.length === 1 ? 'keeps its' : 'keep their'} own pay day.`,
  feeSkipped: (names: readonly string[]) =>
    `${listNames(names)} ${names.length === 1 ? 'stays with its card' : 'stay with their cards'}, so ${names.length === 1 ? "it isn't" : "they aren't"} changed.`,
  feeOnly: 'Annual fee bills are archived with their card.',
  paidFromTitle: 'Which pay covers them?',
  paidFromSkipped: (names: readonly string[]) =>
    `${listNames(names)} ${names.length === 1 ? 'is paid once and keeps its' : 'are paid once and keep their'} own days.`,
  paidFromPinsNote: (count: number) =>
    count === 1
      ? 'Replaces 1 per-pay change.'
      : `Replaces ${count} per-pay changes.`,
  paidWithTitle: 'What are they charged to?',
  leaveEach: 'Leave each as it is',
  paysItselfOn: "They're on autopay",
  paysItselfOff: 'I mark them paid',
  priorityTitle: 'How much do they matter?',
  priorityFolds: (names: readonly string[]) =>
    `${listNames(names)} ${names.length === 1 ? 'has' : 'have'} an extra at another level. ${names.length === 1 ? 'It becomes' : 'Each becomes'} one amount at this level.`,
  groupTitle: 'Which group?',
  groupAllHere: 'All here',
  groupNew: 'New group',
  groupNewSub: 'Name it and move them in',
  groupNewTitle: 'What is the group called?',
  groupNameLabel: 'Group name',
  groupNamePlaceholder: 'Like Pets or Home',
  groupNameTaken: (name: string) =>
    `You already have ${name}. Pick it from the list instead.`,
  groupNameNeeded: 'Name the group to continue.',
  groupMove: (count: number, noun: readonly [string, string], name: string) =>
    `Move ${count} ${count === 1 ? noun[0] : noun[1]} to ${name}`,
  groupMoved: (count: number, noun: readonly [string, string], name: string) =>
    `Moved ${count} ${count === 1 ? noun[0] : noun[1]} to ${name}`,
  groupMoveOnly: (count: number, noun: readonly [string, string]) =>
    `Move ${count} ${count === 1 ? noun[0] : noun[1]}`,
  groupTakeOut: 'Take them out of their group',
  groupTakenOut: (count: number, noun: readonly [string, string]) =>
    `Took ${count} ${count === 1 ? noun[0] : noun[1]} out of their group`,
  save: 'Save',
  nothingChanges: 'They already read that way.',
  summary: (name: string, change: string, from: string) =>
    `${name}: ${change}, from ${from}.`,
  summaryMoneyless: (name: string, change: string) => `${name}: ${change}.`,
  updated: (count: number, noun: readonly [string, string]) =>
    `Updated ${count} ${count === 1 ? noun[0] : noun[1]}`,
  updatedPartly: (done: number, total: number, failed: readonly string[]) =>
    `Updated ${done} of ${total}. ${failed.length} did not save.`,
  pinsKept: (names: readonly string[]) =>
    `${listNames(names)} still ${names.length === 1 ? 'has' : 'have'} amounts set per pay. Open ${names.length === 1 ? 'it' : 'each'} to clear them.`,
  pickToContinue: 'Pick one to continue.',
  failed: 'That did not save.',
  undo: 'Undo',
  undone: 'Put back as they were',
  undoPartly: (done: number, total: number, skipped: readonly string[]) =>
    `Put back ${done} of ${total}. ${skipped.length} changed since or did not save.`,
  undoFailed: 'That could not be put back.',
  archiveTitle: (count: number, noun: readonly [string, string]) =>
    `Archive ${count} ${count === 1 ? noun[0] : noun[1]}?`,
  archiveBody: (names: readonly string[]) =>
    `${listNames(names)} ${names.length === 1 ? 'leaves' : 'leave'} your plan from today.`,
  archiveHeld: (amount: string, holding: readonly string[], total: number) =>
    total === 1
      ? `It holds ${amount}`
      : holding.length === 1
        ? `${holding[0]} holds ${amount}`
        : `${listNames(holding)} hold ${amount} together`,
  archiveConfirm: (count: number, noun: readonly [string, string]) =>
    `Archive ${count} ${count === 1 ? noun[0] : noun[1]}`,
  archived: (count: number, noun: readonly [string, string]) =>
    `Archived ${count} ${count === 1 ? noun[0] : noun[1]}`,
  archivedPartly: (done: number, total: number, failed: readonly string[]) =>
    `Archived ${done} of ${total}. ${failed.length} did not archive.`,
  hint: 'Press and hold to select several',
} as const;

/** Words for Done for you, the list of what Runway did on its own. */
export const DONE_FOR_YOU_WORDS = {
  title: 'Done for you',
  summary: (count: number) =>
    count === 1 ? 'Did 1 thing for you' : `Did ${count} things for you`,
  view: 'View',
  empty: 'Nothing done for you yet',
  emptyBody:
    'When Runway places or matches something on its own, it shows here for 30 days.',
  undo: 'Undo',
  undone: 'Undone',
  today: 'Today',
  yesterday: 'Yesterday',
  cannotUndo: "Can't undo: it changed since.",
  undoFailed: 'That was not undone. Nothing was changed.',
  ruleSent: DONE_FOR_YOU_ENGINE_WORDS.ruleSent,
  autoMarked: DONE_FOR_YOU_ENGINE_WORDS.autoMarked,
  autoMarkedNote: 'To take it back, open the bill and tap Mark not paid.',
  nothingToUndo: 'Nothing to undo: it never counted.',
  depositLinked: DEPOSIT_ENGINE_WORDS.depositLinked,
  chargeMatched: DONE_FOR_YOU_ENGINE_WORDS.chargeMatched,
  moved: PAIR_ENGINE_WORDS.moved,
  cardPaid: PAIR_ENGINE_WORDS.cardPaid,
  cannotUndoRow: "Can't be undone now",
  undoMerge: 'Undo and keep them apart',
  joinUndone: 'Kept the two emails apart',
  undoDeposit: 'Undo and unlink it',
  undoPair: 'Undo and send both to Needs a home',
  undoRule: 'Undo and send it to Needs a home',
  undoCharge: 'Undo and unmatch it',
  undoQuiet: 'Undo and leave it in Free to Spend',
  undoneQuiet: 'Left in Free to Spend',
  undoneAgo: (ago: string) => `Undone ${ago}`,
  undoneNotice: (ago: string) => `You undid this ${ago}.`,
  seeRule: 'See the rule',
  openPurchase: 'Open the purchase',
  openBill: 'Open the bill',
  openEnvelope: 'Open the envelope',
  openGoal: 'Open the goal',
  openMoves: 'See your account moves',
  noUndo: "Can't be undone here.",
  ruleGone: 'Removed',
  purchaseGone: 'Removed',
  itemGone: 'Removed',
  kindRule: 'Rule',
  kindMerge: 'Matched',
  kindCharge: 'Matched to a bill',
  kindDeposit: 'Linked to a pay',
  kindPair: 'Moved between accounts',
  kindAutoMark: 'Marked paid',
  kindEmailPaid: 'Paid, from your bank’s email',
  undoEmailPaid: 'Undo and mark it not paid',
  undoneEmailPaid: 'Marked not paid',
  emailPaidGone: 'It is no longer marked paid, so there is nothing to undo.',
  kindEnded: 'Ended',
  kindHistory: 'History',
  kindReleased: 'Dropped charge',
} as const;

/** What the app says when it applies a store's refund or cancellation to an order on its own. */
export const STORE_ORDER_WORDS = {
  refundApplied: STORE_ORDER_ENGINE_WORDS.refundApplied,
  refundTied: STORE_ORDER_ENGINE_WORDS.refundTied,
  refundTiedWhy: STORE_ORDER_ENGINE_WORDS.refundTiedWhy,
  refundWhyNumber: STORE_ORDER_ENGINE_WORDS.refundWhyNumber,
  refundWhyStore: STORE_ORDER_ENGINE_WORDS.refundWhyStore,
  cancelTakenOff: STORE_ORDER_ENGINE_WORDS.cancelTakenOff,
  cancelWhole: STORE_ORDER_ENGINE_WORDS.cancelWhole,
  cancelWhy: STORE_ORDER_ENGINE_WORDS.cancelWhy,
  cancelAfterCharge: STORE_ORDER_ENGINE_WORDS.cancelAfterCharge,
  undoRefund: 'Undo and send it to Needs a home',
  undoCancel: 'Undo and count the order again',
  refundSummary: STORE_ORDER_ENGINE_WORDS.refundSummary,
  refundUndoneSummary: (store: string) =>
    `A refund from ${store} went back to Needs a home.`,
  cancelSummary: STORE_ORDER_ENGINE_WORDS.cancelSummary,
  cancelUndoneSummary: (store: string) =>
    `The ${store} order counts in full again, and its cancellation counts nowhere.`,
  freeToSpend: STORE_ORDER_ENGINE_WORDS.freeToSpend,
  severalEnvelopes: STORE_ORDER_ENGINE_WORDS.severalEnvelopes,
  store: STORE_ORDER_ENGINE_WORDS.store,
  order: 'Order',
  orderNumber: (orderNumber: string) => `Order ${orderNumber}`,
  history: 'Order history',
  ordered: 'Ordered',
  refunded: 'Refunded',
  cancelled: 'Cancelled',
  cancelledUndone: 'Cancelled, then put back',
  wholeOrderCancelled: 'Cancelled',
  outcomeRefund: 'Refund',
  outcomeCancel: 'Cancellation',
  outcomeRefundDetail: 'A store refund',
  outcomeCancelDetail: 'A cancelled order',
  undoneFailed: 'That was not undone. Nothing was changed.',
} as const;

export const SHARED_RECEIPT_WORDS = {
  title: 'Add a receipt',
  reading: 'Reading your receipt…',
  readFallback: 'pick the purchase yourself',
  readFailed: 'Runway couldn’t read this picture.',
  clearTitle: 'Is it this purchase?',
  pickedTitle: 'Add it to this purchase?',
  readAs: (facts: string) => `Read as ${facts}`,
  readNothing: 'Runway couldn’t find a total on it.',
  readForeign: (currency: string) =>
    `It’s in ${currency}, so pick the purchase it’s for.`,
  tryAgain: 'Try again',
  pictureLabel: 'The shared picture',
  pictureNumber: (index: number) => `Shared picture ${index}`,
  askTitle: 'One purchase or several?',
  askOneTitle: 'One purchase',
  askOneBody: 'Screenshots of one order. They all go on it.',
  askEachTitle: 'A purchase each',
  askEachBody: 'Runway asks about each picture in turn.',
  pictureCount: (count: number) => `${count} pictures`,
  tooMany: (max: number) =>
    `Runway takes ${max} pictures at a time, so the first ${max} are here.`,
  step: (index: number, count: number) => `Receipt ${index} of ${count}`,
  skip: 'Skip this picture',
  pickTitle: 'Which purchase is it for?',
  likely: 'Same amount',
  recent: 'Recent purchases',
  search: 'Search purchases',
  noMatch: 'No purchase matches that.',
  empty: 'No purchases in the last 60 days.',
  showMore: (count: number) => `Show ${count} more`,
  showFewer: 'Show fewer',
  attach: 'Add the receipt',
  attachAll: (count: number) => `Add the ${count} receipts`,
  attaching: 'Adding…',
  pickAnother: 'Pick another purchase',
  addNew: 'Not here? Add a purchase',
  attached: (title: string, count: number) =>
    count > 1
      ? `${count} receipts added to ${title}`
      : `Receipt added to ${title}`,
  itemsAdded: 'Its items were filled in too.',
  itemsKept: 'It already had items, so they were left as they were.',
  itemsFailed:
    'Its items couldn’t be filled in. Add them from Change this purchase.',
  undoneItemsKept:
    'Taken off. Its items stayed, since the purchase was changed meanwhile.',
  attachFailed: 'Nothing was added.',
  noneAdded: 'Nothing was added. Share them again any time.',
  someUnread: (count: number) =>
    count > 1
      ? `${count} pictures couldn’t be read, so their items are left out.`
      : 'One picture couldn’t be read, so its items are left out.',
  undone: (count: number) =>
    count > 1 ? 'The receipts were taken off.' : 'The receipt was taken off.',
  full: 'It already holds as many receipts as a purchase can.',
  undoFailed: 'It couldn’t be taken off. Remove it from the purchase.',
  notTracking:
    'Receipts go on purchases, which Runway keeps once you track your spending.',
  gone: 'This picture isn’t here anymore. Share it again from your photos.',
  notPicture: 'Runway takes pictures only.',
  done: 'Done',
} as const;

/** The way out of a pick of the person's accounts or cards that lacks the one they mean. */
export const ADD_HERE_WORDS = {
  door: (kinds: readonly ('account' | 'card')[]) =>
    kinds.length > 1
      ? 'Not here? Add an account or card'
      : kinds[0] === 'card'
        ? 'Not here? Add a card'
        : 'Not here? Add an account',
  kindTitle: 'What do you want to add?',
  kindAccount: 'An account',
  kindAccountHelp: 'Checking or savings',
  kindCard: 'A card',
  kindCardHelp: 'A credit card',
  methodTitle: 'How do you want to add it?',
  linkedNone: 'Linked. None of them can be picked for this.',
  linkedMany: 'Linked. Pick the one you meant from the list.',
  notFit: 'Saved. It can’t be picked for this, so it isn’t in the list.',
  notShown: 'Saved. It will be in the list in a moment.',
};

/** The Move money flow: money moved between Free to Spend and what the plan sets aside, in one account or from one account to another, and the bank transfers a move between accounts leaves to do. */
export const MOVE_MONEY_WORDS = {
  title: 'Move money',
  tile: 'Move money',
  fromTitle: 'Where from?',
  fromLabel: 'From',
  toTitle: 'Where to?',
  amountTitle: 'How much?',
  amountLabel: 'Amount to move',
  freeIn: (account: string) => `Free to Spend in ${account}`,
  setAsideFor: (bill: string) => `Set aside for ${bill}`,
  left: (amount: string) => `${amount} left`,
  spare: (amount: string) => `${amount} spare`,
  emptyPlaces: (count: number) => `${count} with nothing left`,
  billsDoor: (count: number) => `Set aside for a bill · ${count}`,
  searchPlaces: 'Search places',
  noMatch: 'Nothing matches that.',
  balanceUnknown: 'Update this account’s balance first',
  needFrom: 'Pick where the money comes from.',
  needTo: 'Pick where it goes.',
  needAmount: 'Enter how much to move.',
  tooMuch: (name: string) => `That is more than ${name} has.`,
  showToCheck: (name: string) => `Show amounts to check what ${name} has.`,
  reviewHeading: 'What changes',
  step: (step: number, count: number) => `Step ${step} of ${count}`,
  sentence: (amount: string, from: string, to: string) =>
    `${amount} from ${from} to ${to}`,
  neverMoves:
    'Runway never moves money itself. Make this transfer at your bank.',
  pickFrom: 'Pick where it comes from',
  back: 'Back',
  codeHeading: 'Memo code',
  change: (before: string, after: string) => `${before} → ${after}`,
  changeAfterMove: (before: string, after: string) =>
    `${before} now, ${after} after the move`,
  whenSaved: (from: MoveBank, to: MoveBank, items: readonly string[]) =>
    `${items.length === 0 ? '' : `${items.join(' and ')} ${items.length === 1 ? 'changes' : 'change'} in Runway when you save. `}${getBalanceWait(from, to)}`,
  codeHelp: 'Add this code to the transfer’s memo.',
  sameAccount: 'Both are in the same account, so no bank transfer is needed.',
  action: (amount: string) => `Move ${amount}`,
  actionEmpty: 'Move money',
  next: 'Next',
  cancel: 'Cancel',
  discardTitle: 'Leave without moving it?',
  discardMessage: 'Nothing has been moved yet.',
  moved: (amount: string, to: string) => `Moved ${amount} to ${to}`,
  todoTitle: 'To move in your bank',
  todoIntro: 'Counted in your plan. Move each in your bank.',
  todoRowAria: (amount: string, route: string, code: string | null) =>
    code === null
      ? `${amount}, ${route}. Open`
      : `${amount}, ${route}, ${code}. Open`,
  reached: (account: string) => `Reached ${account}`,
  todoSheetTitle: (amount: string) => `Move ${amount} in your bank`,
  noCode: 'No memo code between banks',
  todoUndo: 'Undo this move',
  todoUndoSub:
    'Takes it back in your plan, and the bank transfer is no longer needed',
  todoUndoReachedSub:
    'Takes it back in your plan, then move it back in your bank',
  takenBack: (amount: string, from: string, to: string) =>
    `Took back moving ${amount} from ${from} to ${to}`,
  into: (name: string) => `Into ${name}`,
} as const;

/** What a move between two accounts says once it needs a bank transfer, and where the account sheet's payday door is told apart from Move money. */
export const MOVE_TODO_WORDS = {
  movedWithCode: (amount: string, to: string, code: string) =>
    `Moved ${amount} to ${to}. Move it in your bank with ${code}`,
  putMoreDoneWithCode: (amount: string, name: string, code: string) =>
    `Put ${amount} toward ${name}. Move it in your bank with ${code}`,
  todoClearsLink: 'Runway marks it reached when your bank shows the transfer',
  todoClears: 'It clears once both balances are updated after this day',
  paydayRoute: 'Payday route',
  paydayRouteNotSet: 'Set how money moves on payday',
} as const;

export const ASK_WORDS = {
  name: 'Ask Runway',
  button: 'Ask',
  isNew: 'Ask Runway, new',
  introTitle: 'Ask Runway about your money',
  introLine:
    'Questions about your own plan, answered right here on this device.',
  introOnPhone: 'It runs on this device. Nothing you ask ever leaves it.',
  introOnlyAnswers: 'It only answers. It can’t change your plan or move money.',
  introNoInternet:
    'It can’t answer anything about news, prices or what’s happening now.',
  introSize: (size: string) =>
    `It takes about ${size} of space. You can remove it in Settings.`,
  download: (size: string) => `Download, about ${size}`,
  notNow: 'Not now',
  start: 'Start asking',
  hidden: 'Amounts are hidden, so this answer is too.',
  datesOnly: 'Amounts are hidden, so I can only tell you dates.',
  wifi: 'It’s a big download, so use Wi-Fi if you can.',
  savingData:
    'This device is saving data or on a mobile connection. Wait for Wi-Fi if you can.',
  downloading: 'Downloading…',
  downloadingOf: (done: number, total: number) =>
    `Downloading… ${done} of ${total} MB`,
  cancel: 'Cancel',
  retry: 'Try again',
  downloadProblem: {
    download: 'The download didn’t finish. Check your connection.',
    space: 'There isn’t room on this device to keep it.',
    check: 'What arrived wasn’t the expected file. Please try again later.',
  },
  lookingAt: (screen: string) => `Looking at: ${screen}`,
  screens: { home: 'Home', days: 'Days', spend: 'Spend', plan: 'Plan' },
  payday: 'A payday',
  onPhone: (isOffline: boolean) =>
    isOffline ? 'On this device · offline' : 'On this device',
  close: 'Close',
  showAmounts: 'Show amounts',
  tryAsking: 'Try asking',
  askElse: 'Ask something else',
  field: 'Ask about your money',
  send: 'Send',
  noMatch: 'I don’t have an answer for that yet. Try one of these.',
  working: 'Working on it',
  loading: 'Reading your plan…',
  footnote:
    'Answers come from your plan. It can explain, but it can’t change anything.',
  rowDescription:
    'A small download lets Ask Runway word its answers and understand more questions.',
  settingsCaption: 'Ask Runway',
  debugTitle: 'What Ask was given',
} as const;

export const RECAP_WORDS = {
  name: 'Morning recap',
  greeting: (name: string | null) =>
    name === null ? 'Good morning' : `Good morning, ${name}`,
  needsYou: 'Needs you',
  numbers: 'Your numbers',
  latePays: (count: number) => `${count} pays haven’t shown up`,
  freeWent: (isUp: boolean) => `Free to Spend went ${isUp ? 'up' : 'down'}`,
  moneyCame: 'Money came in',
  payCame: (date: string) => `Your ${date} pay came in`,
  charged: (name: string) => (name ? `1 purchase at ${name}` : '1 purchase'),
  billsPaid: (names: string, count: number) =>
    `${names} ${count === 1 ? 'was' : 'were'} paid`,
  andOthers: (biggest: string, count: number) => `${biggest} and ${count} more`,
  setAside: (name: string, amount: string | null) =>
    `${amount ?? 'Money'} set aside for ${name}`,
  takenBack: (name: string, amount: string | null) =>
    `${amount ?? 'Money'} back from ${name}`,
  wentOver: (name: string) => `${name} went over`,
  paymentUndone: (name: string) => `${name}'s payment was undone`,
  setAsideUndone: (name: string) =>
    `Setting money aside for ${name} was undone`,
  takeBackUndone: (name: string) => `Taking money back from ${name} was undone`,
  payCorrected: (day: string) => `Your ${day} pay was corrected`,
  sinceYesterday: 'Since yesterday',
  start: 'Start the day',
  turnOff: 'Turn off morning recaps',
  turningOff: 'Turning off…',
  turnOffFailed:
    'Morning recaps couldn’t be turned off, so they’re still on. Check your connection and try again.',
  turnOnFailed:
    'Morning recaps couldn’t be turned back on, so they’re still off. Check your connection and try again.',
  turnedOff: 'Morning recaps are off. Turn them on again in Settings.',
  settingsLine: 'One screen on your first open before noon',
  asOf: (time: string) => `As of ${time}`,
  debugRow: 'Why the recap did or didn’t open',
  debugTitle: 'Morning recap',
  debugDecided: 'What this device decided',
  debugNow: 'If it were asked now',
  debugCompared: 'Compared with',
} as const;

export const HOURLY_WORDS = {
  sameEach: 'Same each time',
  aRange: 'A range',
  byHour: 'By the hour',
  /** After how often it arrives, on the pay's row. */
  rowWord: 'by the hour',
  changeLabel: 'Pay from',
  typed: 'a typed amount',
  missing: 'Add how often, your rate and both hours',
  basis: (low: number, high: number, rate: string) =>
    `${low === high ? low : `${low} to ${high}`} hours a week at ${rate}`,
};

export const PAY_HOURS_WORDS = {
  choice: 'Say it by',
  hours: 'Hours worked',
  amount: 'Amount',
  notKept:
    'Hours aren’t saved, so this starts from the amount. Type them to work it out again.',
  field: {
    weekly: 'Hours in this pay',
    everyOtherWeek: 'Hours in this pay, two weeks',
    twiceMonthly: 'Hours in this pay, half a month',
    monthly: 'Hours in this pay, one month',
  },
  worked: (hours: number, rate: string, about: string, isHeld: boolean) =>
    `${hours} ${hours === 1 ? 'hour' : 'hours'} at ${rate}, about ${about}${isHeld ? ' after what’s held back' : ''}`,
};

export const CHANGE_GIVES_WORDS = {
  hidden: (name: string | null) =>
    name === null
      ? 'Show amounts to see what this changes.'
      : `${name} changes. Show amounts to see what gives.`,
  noPay: 'No pay changes.',
  free: 'Free to Spend',
  removedItem: 'Something removed',
  split: (on: string) => `Your pays split differently from ${on}.`,
  payIs: (on: string, amount: string, delta: string, isMore: boolean) =>
    `From ${on}, each pay is ${amount}, ${delta} ${isMore ? 'more' : 'less'}.`,
  onePayIs: (on: string, amount: string, delta: string, isMore: boolean) =>
    `The pay on ${on} is ${amount}, ${delta} ${isMore ? 'more' : 'less'}.`,
  gets: (
    name: string,
    delta: string,
    isMore: boolean,
    on: string,
    isOnePay: boolean,
    every: string,
  ) =>
    `${name} gets ${delta} ${isMore ? 'more' : 'less'} ${isOnePay ? `on ${on} only` : `${every} from ${on}`}.`,
  starts: (
    name: string,
    amount: string,
    on: string,
    isOnePay: boolean,
    every: string,
  ) =>
    isOnePay
      ? `${name} gets ${amount} on ${on} only.`
      : `${name} starts on ${on} with ${amount} ${every.endsWith('pay') ? `from ${every}` : every}.`,
  stops: (
    name: string,
    amount: string,
    on: string,
    isOnePay: boolean,
    every: string,
  ) =>
    isOnePay
      ? `${name} gets nothing on ${on} only, ${amount} less.`
      : `${name} stops from ${on}, ${amount} back ${every}.`,
  getsOn: (name: string, delta: string, isMore: boolean, on: string) =>
    `${name} gets ${delta} ${isMore ? 'more' : 'less'} on ${on}.`,
  getsThen: (
    name: string,
    delta: string,
    isMore: boolean,
    on: string,
    later: string,
    isLaterMore: boolean,
    every: string,
  ) =>
    `${name} gets ${delta} ${isMore ? 'more' : 'less'} on ${on}, then ${later} ${isLaterMore ? 'more' : 'less'} ${every}.`,
  asks: (name: string, isMore: boolean, on: string) =>
    `${name} asks for ${isMore ? 'more' : 'less'} from ${on}.`,
  noLongerShort: (name: string, amount: string, on: string) =>
    `${name} is no longer ${amount} short on ${on}.`,
  shortInstead: (name: string, left: string, was: string, on: string) =>
    `${name} is ${left} short on ${on} instead of ${was}.`,
  cantGet: (name: string, amount: string, on: string, hasSome: boolean) =>
    `${name} can’t get ${amount}${hasSome ? ' more' : ''} on ${on}.`,
  asksNoMore: (name: string, amount: string, on: string) =>
    `${name} stops asking for ${amount} from ${on}.`,
  full: (name: string, on: string, amount: string, every: string) =>
    `${name} is fully saved by ${on}, ${amount} back ${every}.`,
  every: {
    pay: 'each pay',
    every2: 'every other pay',
    every3: 'every third pay',
    chosen: 'on each chosen day',
    month: 'each month',
  },
  from: (names: string) => `It comes from ${names}.`,
  to: (names: string) => `It goes to ${names}.`,
  short: (
    amount: string,
    names: string | null,
    on: string | null,
    isMore = false,
  ) =>
    `That leaves ${names === null ? '' : `${names} `}${amount}${isMore ? ' more' : ''} short${on === null ? '' : ` on ${on}`}.`,
  shortGrows: (name: string, from: string, to: string, on: string | null) =>
    `${name} goes from ${from} to ${to} short${on === null ? '' : ` on ${on}`}.`,
  shortBy: (amount: string, isMore = false) =>
    `${amount}${isMore ? ' more' : ''} short`,
  itemCount: (count: number) => `${count} items`,
  setToGet: 'What it is set to get',
  otherPaysSame: (name: string) =>
    `Your other pays give ${name} the same as before.`,
  paysThatChange: 'The pays that change',
  amountFits: (amount: string) => `${amount} fits without coming up short.`,
  amountAdds: (amount: string) => `${amount} doesn’t make anything shorter.`,
  noRaiseFits: (on: string) => `Any raise comes up short on ${on}.`,
  startAfter: (on: string) => `Starting it after ${on} avoids that.`,
  onPay: (date: string) => `On ${date}`,
  andMore: (count: number) => `and ${count} more`,
  nothingGives: 'Nothing else gets less.',
  paysAdded: (on: string) => `New pays start on ${on}.`,
  paysRemoved: (on: string) => `Pays stop from ${on}.`,
  paysMove: (from: string, to: string) => `Your pay on ${from} moves to ${to}.`,
  on: {
    must: 'On your Musts list',
    should: 'On your Shoulds list',
    want: 'On your Wants list',
  },
  lastOn: {
    must: 'Last on your Musts list',
    should: 'Last on your Shoulds list',
    want: 'Last on your Wants list',
  },
  payName: 'Pay',
  playsOut: 'Here’s how it plays out, top priority first.',
  essentials: 'Essentials',
  shortLabel: 'Short',
  allCovered: 'All covered',
  essentialsShort: (names: string, amount: string) =>
    `${names === '' ? '' : `${names} `}${amount} short`,
  someShort: 'Some are still short',
  goalGetsNothing: 'Gets nothing for now, so it falls behind',
  takesBreak: 'Takes a break',
  funStuff: 'The fun stuff',
  breaks: ['takes a break', 'take a break'],
  getsLess: ['gets less', 'get less'],
  getsMore: ['gets more', 'get more'],
  staysYours: (amount: string) => `The ${amount} you have now stays yours`,
  givesCaption: 'What gives, on the first pay',
  paysCaption: (on: string) => `Every pay from ${on}`,
  everyAfter: 'And every pay after, until something else changes.',
  through: (on: string) => `Through ${on}, then it goes back.`,
  essentialsSafe: 'Every essential stays covered',
  goalsSafe: 'Your goals get the same as before',
  freeSame: 'Free to Spend stays the same each pay',
  seePays: 'See the next pays',
  moreRows: (count: number) => `Show ${count} more`,
  fewerRows: 'Show fewer',
  takeElsewhere: 'Take it from something else',
  coverElsewhere: (amount: string) => `Cover ${amount} from something else`,
  takeReset: 'Go back to what Runway suggests',
  coversNext: (name: string | undefined, later: string | null) =>
    `This covers the next ${name === undefined ? 'payments' : `${name} payment`}.${later === null ? '' : ` After that ${later} each pay is enough.`}`,
  putInNow: (amount: string, name: string) =>
    `No pay comes in time. Put ${amount} into ${name} now.`,
  putRestInNow: (amount: string, name: string) =>
    `No pay comes in time for ${amount} of it. Put that into ${name} now.`,
  shortLeftOut: (names: readonly string[]) =>
    names.length === 1
      ? `${names[0]} already gets less than planned, so it isn’t listed.`
      : `${names.length} items already get less than planned, so they aren’t listed.`,
  goalBehind: (name: string) => `${name} falls behind. What would you like?`,
  letWait: 'Let it wait',
  letWaitDetail: (
    amount: string,
    every: string,
    reachesOn: string | null | undefined,
  ) => {
    const less = `It gets ${amount} less ${every}.`;
    if (reachesOn === undefined) return `${less} Working out when it’s full.`;
    return reachesOn === null
      ? `${less} The pays ahead don’t reach it.`
      : `${less} You’d reach it on ${reachesOn}.`;
  },
  lapsed: (names: readonly string[]) =>
    names.length === 1
      ? `With these dates, your choice for ${names[0]} no longer applies.`
      : `With these dates, your choices for ${names.length} items no longer apply.`,
  pause: 'Pause it',
  pauseDetail: 'Nothing goes in until you start it again',
  pickGoal: (name: string) => `Pick what happens to ${name}.`,
  letAllWait: 'Let them all wait',
  answered: (name: string, pick: string) => `${name}: ${pick}`,
  changeAnswer: 'Change',
  sideFailed: (name: string) => `Saved, but ${name} did not change`,
  sideFailedDetail: 'Open it to change its amount.',
  debugTitle: 'Behind the scenes',
  debugMessage: (count: number) => `${count} changed pays.`,
} as const;

export const GOAL_SAVED_WORD = 'saved';

export const ROOM_CHANGE_PREFIX = 'room_';
export const ROOM_UNDO_PREFIX = 'roomUndo_';
export const ROOM_BACK_PREFIX = 'roomBack_';

export const PLAN_ROOM_WORDS = {
  title: 'Find some room',
  cardEyebrow: 'Needs a look',
  fitsEyebrow: 'Done',
  cardTitle: (gap: string) => `${gap} over your pay each month`,
  cardLine: 'Let\u2019s find some room.',
  fitsTitle: 'Your plan fits your pay now',
  fitsLine: 'What you paused can come back any time.',
  lead: (asks: string, pay: string) =>
    `Your plan asks for ${asks} a month, over your pay of ${pay}. A gap like this is common, and small changes add up.`,
  toFind: (gap: string) => `${gap} a month still to find`,
  onlyLeft: (gap: string) => `Only ${gap} a month to go`,
  barLabel: 'Found so far',
  wantTitle: 'The fun stuff could take a break',
  wantLine: 'They come back when you say.',
  shouldTitle: 'A goal could stop saving for now',
  shouldLine: LIFECYCLE_WORDS.pauseSub,
  billNote: (names: string) =>
    `Pause ${names} with the company too, or they\u2019ll keep charging you.`,
  frees: (amount: string) => `${amount} a month`,
  pause: 'Pause',
  paused: 'Paused',
  stopSaving: LIFECYCLE_WORDS.pauseConfirm,
  stop: 'Stop',
  stopped: 'Stopped',
  pauseLabel: (name: string) => `Pause ${name}`,
  stopLabel: (name: string) => `Stop saving for ${name}`,
  freeCovers: (months: number) =>
    months >= 12
      ? 'Free to Spend can cover that last bit for a year or more.'
      : `Free to Spend can cover that last bit for about ${months} months.`,
  shortAnyway: (gap: string) =>
    `Even with all of these, ${gap} a month is still to find.`,
  noOptions: 'Nothing else here can wait.',
  mustDoor: 'See your Musts',
  pauseEvery: (count: number) => `Pause all ${count}`,
  stopEvery: (count: number) => `Stop all ${count}`,
  groupLine: (names: string, amount: string) => `${names}: ${amount} a month.`,
  pauseAll: 'Pause for now',
  chooseWhich: 'Choose which',
  someOf: (count: number, of: number, done: string) =>
    `${count} of ${of} ${done.toLowerCase()}`,
  pausedTitle: 'Paused for now',
  startAgain: 'Start again',
  startAgainLabel: (name: string) => `Start ${name} again`,
  addsOver: (over: string) => `Starting it puts you ${over} over`,
  startedAgain: (name: string) => `${name} started again`,
  startSummary: (name: string) => `${name}: started again.`,
  pausedRow: 'Paused',
  billsTitle: 'Your biggest bills',
  billsLine: (bills: readonly string[]) =>
    `${bills.join(' and ')} a month. Worth a look when ${bills.length === 1 ? 'it renews' : 'they renew'}.`,
  payDoor: 'Change what you\u2019re paid',
  use: 'Use this',
  useSoFar: 'Save these for now',
  footerFits: 'Your plan fits your pay',
  nothingToFind: 'Your plan fits your pay.',
  noFigure: 'Add pay that repeats to compare it with your plan.',
  leaveTitle: 'Leave without saving?',
  leaveMessage: 'Your picks here are not saved yet.',
  saved: 'Your plan fits your pay',
  savedShort: (gap: string) => `Saved. ${gap} a month still to find.`,
  undo: 'Undo',
  undone: 'Put back as it was',
  undoRefused: 'This changed since, so nothing was undone.',
  failed: 'That didn\u2019t save. Try again.',
  summary: (names: string) => `Made room: paused ${names}.`,
  undoSummary: (names: string) => `Put back: ${names}.`,
  debugRow: 'What was counted',
  debugSub: 'Both sides of the comparison',
  debugTitle: 'What was counted',
  debugPay: 'Pay that repeats',
  debugAsks: 'What repeats',
  debugLeftOut: 'Not suggested',
  debugHorizon: 'Horizon costs that repeat',
} as const;

export const PLAN_ROOM_REASONS = {
  later: 'Starts later',
  once: 'One-time, covered on its own',
  noAmount: 'Adds no monthly amount',
  must: 'A Must is never suggested',
  paidFirst: 'A pay pays it first',
  event: 'Saves for a Horizon event',
  mustPart: 'Has a Must part',
  shouldPart: 'Has a Should part',
  shouldOther: 'Of the Shoulds, only a goal is suggested',
} as const;
