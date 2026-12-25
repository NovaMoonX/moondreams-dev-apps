import {
  getPaidFirstIds,
  getBillShort,
  getPaymentShortCents,
  isFundable,
  type BillFillFacts,
} from '@apps/runway/utils/billFill';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import type { CardNextStep } from '@apps/runway/store/selectors/cardNextStepSelectors';
import { describeNoticeWarning } from '@apps/runway/components/emailWords';
import {
  FIX_WORDS,
  HOME_CARD_RULES,
  HOME_CARD_WORDS,
  LATE_BILL_WORDS,
  LINK_WORDS,
  MAIN_NUDGE_WORDS,
  NEEDS_LOOK_WORDS,
  PLAN_ROOM_WORDS,
  PRIORITIES_NUDGE_WORDS,
  DRAFT_PICK_UP_WORDS,
  BANK_BACKED_WORDS,
  HORIZON_PLAN_WORDS,
} from '@apps/runway/constants';
import type { AutoCheck } from '@apps/runway/engine/autoPay';
import type {
  NoticeWarning,
  SubscriptionTask,
} from '@apps/runway/engine/bankNotices';
import { DAY_MS } from '@apps/runway/engine/dates';
import type {
  HorizonShort,
  Lookahead,
  LookaheadProblem,
} from '@apps/runway/engine/lookahead';
import type {
  Cents,
  ClosedCard,
  DateOnly,
  Level,
  MoneyRange,
  Priority,
} from '@apps/runway/types';
import { formatDayTitle } from '@apps/runway/utils/dayTitle';
import {
  describeGroupShort,
  groupProblems,
  dropBillPayShorts,
} from '@apps/runway/utils/lookaheadText';
import { describeMinimumShort } from '@apps/runway/utils/cardText';
import type { ComingUpItem } from '@apps/runway/utils/paydaySteps';

export type HomeCardKind = keyof typeof HOME_CARD_RULES;

export type HomeCardNeed = 'act' | 'know';

export type HomeCardIcon =
  | 'coming'
  | 'late'
  | 'pay'
  | 'bank'
  | 'bill'
  | 'card'
  | 'move'
  | 'email'
  | 'purchase'
  | 'warning'
  | 'horizon'
  | 'account'
  | 'done'
  | 'rule'
  | 'draft'
  | 'nudge'
  | 'new';

type HomeCardDoor =
  | { door: 'day'; dayKey: string }
  | { door: 'payday'; dayKey: string }
  | { door: 'bill'; itemId: string }
  | { door: 'latePay'; dayKey: string; cardId: string; on: DateOnly }
  | { door: 'reconnect'; linkId: string; bank: string }
  | { door: 'billsDue' }
  | { door: 'cardPay'; cardId: string }
  | { door: 'card'; cardId: string }
  | { door: 'cardMoves'; cardId: string }
  | { door: 'cardMoveList' }
  | { door: 'emailSetup' }
  | { door: 'emailOverdue' }
  | { door: 'needsHome' }
  | { door: 'place' }
  | { door: 'fixes' }
  | { door: 'findRoom' }
  | { door: 'freeToSpend' }
  | {
      door: 'cover';
      itemId: string;
      name: string;
      cents: Cents;
      dayKey: string;
    }
  | { door: 'coverFrom'; itemId: string; name: string; cents: Cents }
  | { door: 'horizonShort'; itemId: string }
  | { door: 'spend' }
  | { door: 'doneForYou' }
  | { door: 'mainAccount' }
  | { door: 'holds' }
  | { door: 'rules' }
  | { door: 'priorities' }
  | { door: 'horizonNudge'; goalId: string; targetDate: number }
  | { door: 'trackInvite' }
  | { door: 'bankBacked' }
  | { door: 'settings' }
  | { door: 'ask' }
  | { door: 'draft'; kind: HomeCardDraftKind }
  | {
      door: 'addPick';
      pickId: string;
      name: string;
      emoji: string | null;
      kind: 'bill' | 'envelope' | 'goal';
      priority: Priority;
    }
  | { door: 'more' };

/** `reveals` shows hidden amounts on the way through. */
export type HomeCardAction = HomeCardDoor & { reveals?: true };

export type HomeCardDraftKind = keyof typeof DRAFT_PICK_UP_WORDS.nouns;

/** A card's one act that asks nothing, done from its button. */
export type HomeCardAct =
  | { kind: 'moveDone'; dayKey: string; lineId: string }
  | { kind: 'cardPaid'; cardId: string; cents: Cents };

export interface HomeCard {
  id: string;
  kind: HomeCardKind;
  need: HomeCardNeed;
  rank: number;
  icon: HomeCardIcon;
  tone: 'warning' | 'pay' | 'plain';
  eyebrow: string;
  title: string;
  line: string;
  action: HomeCardAction;
  act: HomeCardAct | null;
  /** A second way out, offered beside `action` when the first is a shortcut. */
  otherAction: HomeCardAction | null;
  /** The marks closing it writes; empty on an act card, which only clears by acting. */
  closeIds: string[];
  more: HomeCard[];
  /** How a list shorter than Home says a row that would otherwise read as a count. */
  brief: { title: string; line: string; action: HomeCardAction } | null;
  why: string;
}

export interface HomeCardReason {
  id: string;
  kind: HomeCardKind;
  isShown: boolean;
  reason: string;
  closeIds: string[];
}

export interface HomeCardPay {
  dayKey: string;
  on: number;
  sourceName: string | null;
  amount: MoneyRange;
  isBankShown: boolean;
}

export interface HomeCardPick {
  id: string;
  name: string;
  emoji: string | null;
  kind: 'bill' | 'envelope' | 'goal';
  priority: Priority;
}

export interface HomeCardsInput {
  today: number;
  isHidden: boolean;
  level: Level;
  freeCents: Cents | null;
  hasConfirmedPay: boolean;
  /** Pays not confirmed and not marked as not coming, overdue ones included, oldest first. */
  openPays: HomeCardPay[];
  /** Pays marked as not coming whose gap is still open, with what bills due in it lack. */
  skippedPays: { dayKey: string; on: number; shortCents: Cents }[];
  reconnects: { linkId: string; bank: string }[];
  notShared: {
    kind: 'card' | 'account';
    id: string;
    bankName: string;
    name: string;
  }[];
  problems: LookaheadProblem[];
  /** Bills short before the next pay, which no pay can still help. */
  billShorts: BillShort[];
  /** Whether an envelope, a goal or Free to Spend holds money that could cover one. */
  hasSpare: boolean;
  /** Already held to the ones due soon enough for Home. */
  horizonShort: HorizonShort[];
  undated: { billId: string; name: string }[];
  incomeEndsOn: number | null;
  notices: NoticeWarning[];
  dueBills: {
    billId: string;
    name: string;
    dueOn: number;
    isOverdue: boolean;
  }[];
  dueCosts: {
    costId: string;
    name: string;
    dueOn: number;
    isOverdue: boolean;
  }[];
  autoChecks: AutoCheck[];
  subscriptionTasks: SubscriptionTask[];
  dueCards: {
    cardId: string;
    name: string;
    dueOn: number;
    inDays: number;
    nextStep: CardNextStep;
    /** Its bank says what it holds, so a payment is noted on its own sheet, never made. */
    isBankHeld: boolean;
    isPastDue: boolean;
    waitingCents: Cents;
    minimumCents: Cents | null;
  }[];
  halfPay: { dayKey: string; step: number } | null;
  comingUp: ComingUpItem[];
  payMoves: {
    dayKey: string;
    on: number;
    count: number;
    cents: Cents;
    names: string[];
    toName: string | null;
    isSavings: boolean;
    /** The one transfer's line when it asks nothing before it is ticked; null otherwise. */
    lineId: string | null;
  } | null;
  cardMoves: { cardId: string; name: string; cents: Cents }[];
  emailConfirm: { provider: string | null; at: number } | null;
  overdueEmails: number;
  toPlace: number;
  /** Of those, the purchases that can be placed one at a time. */
  placeable: number;
  purchasesSince: { merchant: string | null }[];
  doneForYou: { latestId: string; count: number } | null;
  isMainAccountAsked: boolean;
  /** Pay lines name accounts, yet Runway can't tell which is the main one. */
  isPaySplit: boolean;
  unheldIds: string[];
  ruleIds: string[];
  draftKind: HomeCardDraftKind | null;
  isPrioritiesAsked: boolean;
  horizonNudge: { goalId: string; name: string; targetDate: number } | null;
  isTrackInvited: boolean;
  isBankBackedNew: boolean;
  isSettingsMovedNew: boolean;
  isAskNew: boolean;
  skippedPicks: HomeCardPick[];
  /** What a usual month asks over the pay that repeats; 0 when it fits or no pay figure says. */
  roomGapCents: number;
  /** When a room-making save that was not undone happened; null without one. */
  roomSavedAt: number | null;
  closedIds: string[];
}

export const HOME_CARD_CAP = 7;
export const CARD_DUE_ACT_DAYS = 3;
export const PAY_COMING_DAYS = 2;
export const CLOSED_CARD_DAYS = 60;
export const CLOSED_CARD_MAX = 100;

export interface ShortItem {
  /** The item, and the cost for a Horizon trip's: two costs of one trip stay two rows. */
  key: string;
  itemId: string;
  name: string;
  count: number;
  firstOn: number;
  firstDayKey: string;
  firstShortBy: Cents;
}

const PAY_PARTS = ['must', 'should', 'want'] as const;

/** A pay split by priority and what is free, never adding to more than the pay: lines past it are `shortCents`, and a line that repays Free to Spend is counted there only. */
export function getPaySplit(
  lines: readonly { tier: Priority; cents: Cents; repaysFree?: boolean }[],
  freeCents: Cents,
) {
  const own = lines.filter((line) => !line.repaysFree);
  const tiers = PAY_PARTS.map((part) => ({
    part,
    cents: own
      .filter((line) => line.tier === part)
      .reduce((sum, line) => sum + line.cents, 0),
  }));
  const planned = tiers.reduce((sum, tier) => sum + tier.cents, 0);
  const free = Math.max(0, freeCents);
  return {
    parts: [...tiers, { part: 'free' as const, cents: free }],
    totalCents: Math.max(0, planned + freeCents),
    drawnCents: planned + free,
    shortCents: Math.max(0, -freeCents),
  };
}

export type ThisPayPick<T> =
  | { kind: 'pay'; pay: T }
  | { kind: 'loading' | 'failed' | 'unfound' }
  | { kind: 'none'; next: T | null };

/**
 * The pay This pay shows: the newest confirmed or landed one in the window, else the one read from before it.
 * `none` only when the plan is known to hold no confirmed pay.
 */
export function pickThisPay<
  T extends { on: number; status: string; arrivedOn?: number | null },
>({
  today,
  isLoaded,
  confirmed,
  open,
  needsEarlier,
  earlier,
}: {
  today: number;
  isLoaded: boolean;
  /** Newest first. */
  confirmed: readonly T[];
  /** Oldest first. */
  open: readonly T[];
  needsEarlier: boolean;
  earlier: { pay: T | null; hasFailed: boolean; isCapped: boolean } | null;
}): ThisPayPick<T> {
  if (!isLoaded) return { kind: 'loading' };
  const done = confirmed.find((day) => (day.arrivedOn ?? day.on) <= today);
  const landed = open
    .filter((day) => day.on <= today && day.status !== 'notArrived')
    .at(-1);
  const pay = done && (!landed || done.on >= landed.on) ? done : landed;
  if (pay) return { kind: 'pay', pay };
  if (needsEarlier) {
    if (earlier === null) return { kind: 'loading' };
    if (earlier.hasFailed) return { kind: 'failed' };
    if (earlier.pay) return { kind: 'pay', pay: earlier.pay };
    if (earlier.isCapped) return { kind: 'unfound' };
  }
  return { kind: 'none', next: open.find((day) => day.on > today) ?? null };
}

const WEEKLY_FROM_DAYS = 28;

/** A week's share of what a pay leaves to spend until the next, in whole dollars; null under four weeks, with no next day or nothing to spend. */
export function getWeekSpend({
  payOn,
  nextOn,
  freeCents,
  wantCents,
}: {
  payOn: number;
  nextOn: number | null;
  freeCents: Cents;
  wantCents: Cents;
}): Cents | null {
  if (nextOn === null) return null;
  const days = Math.round((nextOn - payOn) / DAY_MS);
  if (days < WEEKLY_FROM_DAYS) return null;
  const spendCents = Math.max(0, freeCents) + wantCents;
  const week = Math.floor((spendCents * 7) / days / 100) * 100;
  return week > 0 ? week : null;
}

/** The next coming pay's day after `payOn`; null when none is coming, as after a pay that ended. */
export const getNextPayOn = (
  open: readonly { on: number; status: string }[],
  payOn: number,
) =>
  open.find((day) => day.on > payOn && day.status !== 'notArrived')?.on ?? null;

/** Every envelope holds nothing below zero, and each that takes money was given some; one spent down to nothing still counts. */
export const isEveryEnvelopeFunded = (
  envelopes: readonly { id: string; takesMoney: boolean }[],
  heldByItem: Readonly<Record<string, Cents>>,
  assignedByItem: Readonly<Record<string, Cents>>,
) =>
  envelopes.every(
    ({ id, takesMoney }) =>
      (assignedByItem[id] ?? 0) >= 0 &&
      (!takesMoney || (heldByItem[id] ?? 0) > 0),
  );

/** Nothing in the plan runs short, lacks a date or is due to pay; false until the walk is ready, so no line promises too early. */
export const isPlanCovered = (lookahead: Lookahead | null) =>
  lookahead !== null &&
  dropBillPayShorts(lookahead.problems).length === 0 &&
  lookahead.due.length === 0 &&
  lookahead.dueCosts.length === 0 &&
  lookahead.undated.length === 0 &&
  lookahead.horizonShort.length === 0;

/** The plan's shortfalls gathered to one line per item, soonest first. */
export function groupShortsByItem(
  problems: readonly LookaheadProblem[],
): ShortItem[] {
  const shorts = problems
    .flatMap((problem) => (problem.kind === 'short' ? [problem] : []))
    .sort((a, b) => a.on - b.on);
  const byItem = shorts.reduce<
    Record<string, ShortItem & { dayKeys: string[] }>
  >((items, short) => {
    const key = `${short.itemId}:${short.costId ?? ''}`;
    const found = items[key];
    const dayKeys = Array.from(
      new Set([...(found?.dayKeys ?? []), short.dayKey]),
    );
    return {
      ...items,
      [key]: {
        ...(found ?? {
          key,
          itemId: short.itemId,
          name: short.name,
          firstOn: short.on,
          firstDayKey: short.dayKey,
          firstShortBy: short.shortBy,
        }),
        count: dayKeys.length,
        dayKeys,
      },
    };
  }, {});
  return Object.values(byItem).sort((a, b) => a.firstOn - b.firstOn);
}

// An answer of "no" is never aged out or evicted.
const FOR_GOOD_KINDS = [
  'trackInvite',
  'priorities',
  'mainAccount',
  'settingsMoved',
  'horizonNudge',
  'askRunway',
];
const isForGood = (id: string) => FOR_GOOD_KINDS.includes(id.split(':')[0]);

/** The saved closed marks with these added, keeping marks a standing card still needs and dropping the rest past their age. */
export function withClosedCards(
  marks: readonly ClosedCard[],
  ids: readonly string[],
  now: number,
  standingIds: readonly string[],
): ClosedCard[] {
  const all = [
    ...marks.filter(({ id }) => !ids.includes(id)),
    ...ids.map((id) => ({ id, closedAt: now })),
  ];
  const passing = all.filter(
    ({ id, closedAt }) =>
      !isForGood(id) &&
      (standingIds.includes(id) || now - closedAt < CLOSED_CARD_DAYS * DAY_MS),
  );
  const dropped = new Set(passing.slice(0, -CLOSED_CARD_MAX));
  return all.filter(
    (mark) =>
      isForGood(mark.id) || (passing.includes(mark) && !dropped.has(mark)),
  );
}

export const withoutClosedCards = (
  marks: readonly ClosedCard[],
  ids: readonly string[],
) => marks.filter(({ id }) => !ids.includes(id));

type CardFields = Pick<
  HomeCard,
  | 'id'
  | 'kind'
  | 'need'
  | 'rank'
  | 'icon'
  | 'eyebrow'
  | 'title'
  | 'line'
  | 'action'
> &
  Partial<
    Pick<
      HomeCard,
      'tone' | 'act' | 'otherAction' | 'closeIds' | 'more' | 'brief'
    >
  >;

/** How many things wait in Needs a home. */
export const countNeedsHome = (sections: {
  moves: readonly unknown[];
  moneyIn: readonly unknown[];
  maybeTwice: readonly unknown[];
  charges: readonly unknown[];
}) =>
  sections.moves.length +
  sections.moneyIn.length +
  sections.maybeTwice.length +
  sections.charges.length;

const toCard = (fields: CardFields): HomeCard => ({
  act: null,
  tone: 'plain',
  otherAction: null,
  closeIds: fields.need === 'know' ? [fields.id] : [],
  more: [],
  brief: null,
  ...fields,
  why: HOME_CARD_RULES[fields.kind],
});

const describeAmount = ({ lowCents, highCents }: MoneyRange) =>
  lowCents === highCents
    ? formatCentsShort(lowCents)
    : `${formatCentsShort(lowCents)} to\u00A0${formatCentsShort(highCents)}`;

const toHalfPayCards = ({ halfPay }: HomeCardsInput): HomeCard[] =>
  halfPay
    ? [
        toCard({
          id: `paydayHalf:${halfPay.dayKey}`,
          kind: 'paydayHalf',
          need: 'act',
          rank: 24,
          icon: 'pay',
          tone: 'pay',
          eyebrow: HOME_CARD_WORDS.halfEyebrow(halfPay.step),
          title: HOME_CARD_WORDS.halfTitle,
          line: HOME_CARD_WORDS.halfLine(halfPay.step),
          action: { door: 'payday', dayKey: halfPay.dayKey },
        }),
      ]
    : [];

const toPayCards = (input: HomeCardsInput): HomeCard[] => {
  const { today, isHidden, openPays } = input;
  const amountOf = (pay: HomeCardPay) =>
    isHidden ? null : describeAmount(pay.amount);
  return openPays.flatMap((pay): HomeCard[] => {
    const date = formatDateOrdinalUTC(pay.on);
    const days = Math.round((pay.on - today) / DAY_MS);
    const base = { icon: 'pay', eyebrow: HOME_CARD_WORDS.payday } as const;
    if (days === 0) {
      return [
        toCard({
          ...base,
          id: `paydayToday:${pay.dayKey}`,
          kind: 'paydayToday',
          need: 'act',
          rank: 10,
          tone: 'pay',
          title: HOME_CARD_WORDS.paydayTodayTitle(
            amountOf(pay),
            pay.sourceName,
          ),
          line: pay.isBankShown
            ? HOME_CARD_WORDS.payHere
            : HOME_CARD_WORDS.goThroughIt,
          action: { door: 'day', dayKey: pay.dayKey },
        }),
      ];
    }
    if (days < 0 && pay.isBankShown) {
      return [
        toCard({
          ...base,
          id: `payToConfirm:${pay.dayKey}`,
          kind: 'payToConfirm',
          need: 'act',
          rank: 22,
          tone: 'pay',
          title: HOME_CARD_WORDS.confirmTitle(date),
          line: HOME_CARD_WORDS.goThroughIt,
          action: { door: 'day', dayKey: pay.dayKey },
        }),
      ];
    }
    if (days < 0) {
      return [
        toCard({
          ...base,
          // Closing this day's mark is "it's running late": tomorrow has a new id, so it asks again.
          id: `payLate:${pay.dayKey}:${today}`,
          closeIds: [`payLate:${pay.dayKey}:${today}`],
          kind: 'payLate',
          need: 'act',
          rank: 20,
          icon: 'late',
          tone: 'pay',
          title: HOME_CARD_WORDS.lateTitle(date),
          line: HOME_CARD_WORDS.lateLine,
          action: {
            door: 'latePay',
            dayKey: pay.dayKey,
            cardId: `payLate:${pay.dayKey}:${today}`,
            on: pay.on,
          },
        }),
      ];
    }
    if (days > PAY_COMING_DAYS) return [];
    return [
      toCard({
        ...base,
        id: `payComing:${pay.dayKey}`,
        kind: 'payComing',
        need: 'know',
        rank: 100,
        icon: 'coming',
        tone: 'pay',
        eyebrow: HOME_CARD_WORDS.paydayIn(days),
        title: HOME_CARD_WORDS.comingTitle(
          formatDayTitle(pay.on),
          amountOf(pay),
        ),
        line: HOME_CARD_WORDS.comingLine,
        action: { door: 'day', dayKey: pay.dayKey },
      }),
    ];
  });
};

const isDue = (
  short: BillShort,
  dueBills: readonly { billId: string; dueOn: number }[],
) =>
  dueBills.some(
    (bill) => bill.billId === short.itemId && bill.dueOn === short.dueOn,
  );

const getDueShorts = ({ billShorts, dueBills }: HomeCardsInput) =>
  billShorts.filter((short) => isDue(short, dueBills));

const toBillCards = (input: HomeCardsInput): HomeCard[] => {
  const due = [
    ...input.dueBills.map((bill) => ({ ...bill, id: bill.billId })),
    ...input.dueCosts.map((cost) => ({ ...cost, id: cost.costId })),
  ].sort((a, b) => a.dueOn - b.dueOn);
  const [first] = due;
  const isPast = due.some((entry) => entry.isOverdue);
  const shorts = input.isHidden ? [] : getDueShorts(input);
  const shortAmount = formatCentsShort(
    shorts.reduce((sum, { shortCents }) => sum + shortCents, 0),
  );
  const getDueLine = (bill: (typeof due)[number]) => {
    const short = shorts.find(({ itemId }) => itemId === bill.id);
    if (short?.late)
      return describeLateShort(short.late, short.shortCents, false);
    const line = bill.isOverdue
      ? HOME_CARD_WORDS.billWasDue(formatDateOrdinalUTC(bill.dueOn))
      : HOME_CARD_WORDS.billDueToday;
    return shorts.length > 0
      ? HOME_CARD_WORDS.billDueShort(shortAmount, line)
      : line;
  };
  const getSeveralLine = () => {
    const [only, ...others] = shorts;
    if (only?.late && others.length === 0)
      return `${only.name}: ${describeLateShort(only.late, only.shortCents, false)}`;
    return shorts.length > 0
      ? HOME_CARD_WORDS.billsDueShort(shorts.length, due.length, shortAmount)
      : HOME_CARD_WORDS.purchasesLine(due.map(({ name }) => name));
  };
  const bills: HomeCard[] = first
    ? [
        toCard({
          id: `billDue:${first.id}:${first.dueOn}`,
          kind: 'billDue',
          need: 'act',
          rank: 30,
          icon: shorts.length > 0 ? 'warning' : 'bill',
          tone: isPast || shorts.length > 0 ? 'warning' : 'plain',
          eyebrow: HOME_CARD_WORDS.billsEyebrow,
          title:
            due.length === 1
              ? isPast
                ? HOME_CARD_WORDS.billPast(first.name)
                : HOME_CARD_WORDS.billToday(first.name)
              : isPast
                ? HOME_CARD_WORDS.billsPast(due.length)
                : HOME_CARD_WORDS.billsToday(due.length),
          line: due.length === 1 ? getDueLine(first) : getSeveralLine(),
          action: { door: 'billsDue' },
          brief:
            due.length === 1
              ? null
              : {
                  title: isPast
                    ? HOME_CARD_WORDS.billPast(first.name)
                    : HOME_CARD_WORDS.billToday(first.name),
                  line: HOME_CARD_WORDS.andMore(due.length - 1),
                  action: { door: 'billsDue' },
                },
        }),
      ]
    : [];
  const [check] = input.autoChecks;
  const checks: HomeCard[] = check
    ? [
        toCard({
          id: `autoCheck:${check.billId}:${check.dueOn}`,
          kind: 'autoCheck',
          need: 'act',
          rank: 46,
          icon: 'bill',
          eyebrow: HOME_CARD_WORDS.checkEyebrow,
          title: HOME_CARD_WORDS.checkTitle(
            input.autoChecks.length,
            check.billName,
          ),
          line: HOME_CARD_WORDS.checkLine(input.autoChecks.length),
          action: { door: 'billsDue' },
        }),
      ]
    : [];
  const [task] = input.subscriptionTasks;
  const cancelled: HomeCard[] = task
    ? [
        toCard({
          id: `cancelled:${task.eventId}`,
          kind: 'cancelled',
          need: 'act',
          rank: 48,
          icon: 'bill',
          eyebrow: HOME_CARD_WORDS.billsEyebrow,
          title: HOME_CARD_WORDS.cancelledTitle(
            input.subscriptionTasks.length,
            task.billName,
          ),
          line: HOME_CARD_WORDS.cancelledLine,
          action: { door: 'billsDue' },
        }),
      ]
    : [];
  return [...bills, ...checks, ...cancelled];
};

/** A card's due words and the sheet it opens, said the same wherever the due card is asked about. */
export function describeDueCard(
  due: HomeCardsInput['dueCards'][number],
  isHidden: boolean,
) {
  const title = due.isPastDue
    ? HOME_CARD_WORDS.cardPast(due.name)
    : due.inDays === 0
      ? HOME_CARD_WORDS.cardToday(due.name)
      : HOME_CARD_WORDS.cardIn(due.name, due.inDays);
  const line = HOME_CARD_WORDS.cardLine(
    formatDateOrdinalUTC(due.dueOn),
    isHidden || due.waitingCents === 0
      ? null
      : formatCentsShort(due.waitingCents),
    isHidden || due.minimumCents === null
      ? null
      : describeMinimumShort(due.minimumCents),
  );
  const view = due.nextStep === 'pay' ? ('pay' as const) : ('menu' as const);
  return { title, line, view };
}

const toCardDueCards = (input: HomeCardsInput): HomeCard[] =>
  input.dueCards.map((due) => {
    const isSoon = due.isPastDue || due.inDays <= CARD_DUE_ACT_DAYS;
    const kind = isSoon ? 'cardDue' : 'cardSoon';
    const { title, line, view } = describeDueCard(due, input.isHidden);
    return toCard({
      id: `${kind}:${due.cardId}:${due.dueOn}`,
      kind,
      need: isSoon ? 'act' : 'know',
      rank: due.isPastDue ? 28 : isSoon ? 31 : 105,
      icon: 'card',
      tone: due.isPastDue ? 'warning' : 'plain',
      eyebrow: HOME_CARD_WORDS.cardEyebrow,
      title,
      line,
      action: {
        door: view === 'pay' ? 'cardPay' : 'card',
        cardId: due.cardId,
      },
      act:
        isSoon &&
        !input.isHidden &&
        due.nextStep === 'pay' &&
        !due.isBankHeld &&
        due.waitingCents > 0 &&
        (due.minimumCents === null || due.minimumCents >= due.waitingCents)
          ? {
              kind: 'cardPaid',
              cardId: due.cardId,
              cents: due.waitingCents,
            }
          : null,
    });
  });

const toTodoCards = (input: HomeCardsInput): HomeCard[] => {
  const { payMoves, cardMoves, isHidden } = input;
  // The half-done walk's card already opens this pay's to-dos.
  const pay: HomeCard[] =
    payMoves && input.halfPay?.dayKey !== payMoves.dayKey
      ? [
          toCard({
            id: `payMoves:${payMoves.dayKey}`,
            kind: 'payMoves',
            need: 'act',
            rank: 50,
            icon: 'move',
            eyebrow: HOME_CARD_WORDS.todoEyebrow(
              formatDateOrdinalUTC(payMoves.on),
            ),
            title: HOME_CARD_WORDS.todoTitle(
              payMoves.count,
              isHidden ? null : formatCentsShort(payMoves.cents),
              payMoves.isSavings,
            ),
            line:
              payMoves.count === 1 && payMoves.toName !== null
                ? HOME_CARD_WORDS.todoOneLine(payMoves.names, payMoves.toName)
                : HOME_CARD_WORDS.todoLine,
            action: { door: 'day', dayKey: payMoves.dayKey },
            act:
              !isHidden && payMoves.lineId
                ? {
                    kind: 'moveDone',
                    dayKey: payMoves.dayKey,
                    lineId: payMoves.lineId,
                  }
                : null,
          }),
        ]
      : [];
  const [move] = cardMoves;
  const moves: HomeCard[] = move
    ? [
        toCard({
          id: `cardMoves:${move.cardId}`,
          kind: 'cardMoves',
          need: 'act',
          rank: 52,
          icon: 'move',
          eyebrow: HOME_CARD_WORDS.cardMoveEyebrow,
          title:
            cardMoves.length === 1
              ? HOME_CARD_WORDS.cardMoveTitle(
                  move.name,
                  isHidden ? null : formatCentsShort(move.cents),
                )
              : HOME_CARD_WORDS.cardMovesTitle(cardMoves.length),
          line: HOME_CARD_WORDS.cardMoveLine,
          action:
            cardMoves.length === 1
              ? { door: 'cardMoves', cardId: move.cardId }
              : { door: 'cardMoveList' },
        }),
      ]
    : [];
  return [...pay, ...moves];
};

const findCovering = (
  input: HomeCardsInput,
  { kind, itemId, costId }: ComingUpItem,
): HomeCardKind | null => {
  const isShort =
    kind === 'bill'
      ? input.billShorts.some((short) => short.itemId === itemId)
      : input.problems.some(
          (problem) => problem.kind === 'short' && problem.itemId === itemId,
        );
  if (kind === 'card') {
    if (input.dueCards.some((due) => due.cardId === itemId)) return 'cardDue';
    return input.cardMoves.some((move) => move.cardId === itemId)
      ? 'cardMoves'
      : null;
  }
  if (kind === 'cost') {
    if (input.dueCosts.some((due) => due.costId === costId)) return 'billDue';
    if (input.horizonShort.some((short) => short.itemId === itemId))
      return 'horizonShort';
    return null;
  }
  if (input.dueBills.some((due) => due.billId === itemId)) return 'billDue';
  if (input.autoChecks.some((check) => check.billId === itemId))
    return 'autoCheck';
  if (input.subscriptionTasks.some((task) => task.billId === itemId))
    return 'cancelled';
  return isShort ? 'fix' : null;
};

const COMING_ICONS = { bill: 'bill', cost: 'horizon', card: 'card' } as const;

const toComingId = ({ itemId, costId, dueOn }: ComingUpItem) =>
  `comingUp:${costId ?? itemId}:${dueOn}`;

const describeComing = (item: ComingUpItem, isHidden: boolean) => {
  if (item.shortCents > 0) {
    return isHidden
      ? NEEDS_LOOK_WORDS.short
      : HOME_CARD_WORDS.comingShort(formatCentsShort(item.shortCents));
  }
  const amount = isHidden ? null : formatCentsShort(item.cents);
  if (item.kind !== 'bill') return HOME_CARD_WORDS.comingOwed(amount);
  return item.isSelfPaying
    ? HOME_CARD_WORDS.comingPaysItself(amount)
    : HOME_CARD_WORDS.comingToPay(amount);
};

const toComingCards = (input: HomeCardsInput): HomeCard[] =>
  input.comingUp
    .filter((item) => findCovering(input, item) === null)
    .sort((a, b) => a.dueOn - b.dueOn || (a.name < b.name ? -1 : 1))
    .map((item) => {
      const id = toComingId(item);
      return toCard({
        id,
        kind: 'comingUp',
        need: 'know',
        rank: 102,
        icon: COMING_ICONS[item.kind],
        closeIds: item.isSelfPaying ? [id] : [],
        eyebrow: HOME_CARD_WORDS.comingEyebrow,
        title: HOME_CARD_WORDS.comingItem(
          item.name,
          formatDateOrdinalUTC(item.dueOn),
        ),
        line: describeComing(item, input.isHidden),
        action:
          item.kind === 'card'
            ? { door: 'cardPay', cardId: item.itemId }
            : item.kind === 'cost'
              ? { door: 'horizonShort', itemId: item.itemId }
              : { door: 'bill', itemId: item.itemId },
      });
    });

const toEmailCards = (input: HomeCardsInput): HomeCard[] => {
  const { emailConfirm, overdueEmails, toPlace, placeable, level } = input;
  const confirm: HomeCard[] = emailConfirm
    ? [
        toCard({
          id: `emailConfirm:${emailConfirm.at}`,
          kind: 'emailConfirm',
          need: 'act',
          rank: 60,
          icon: 'email',
          eyebrow: HOME_CARD_WORDS.emailEyebrow,
          title: HOME_CARD_WORDS.confirmEmailTitle(emailConfirm.provider),
          line: HOME_CARD_WORDS.confirmEmailLine,
          action: { door: 'emailSetup' },
        }),
      ]
    : [];
  const overdue: HomeCard[] =
    overdueEmails > 0
      ? [
          toCard({
            id: 'emailOverdue',
            kind: 'emailOverdue',
            need: 'act',
            rank: 62,
            icon: 'email',
            eyebrow: HOME_CARD_WORDS.emailEyebrow,
            title: HOME_CARD_WORDS.overdueTitle(overdueEmails),
            line: HOME_CARD_WORDS.overdueLine,
            action: { door: 'emailOverdue' },
          }),
        ]
      : [];
  const place: HomeCard[] =
    level !== 'plan' && toPlace > 0
      ? [
          toCard({
            id: 'purchasesToPlace',
            kind: 'purchasesToPlace',
            need: 'act',
            rank: 95,
            icon: 'purchase',
            eyebrow: HOME_CARD_WORDS.placeEyebrow,
            title:
              placeable > 0
                ? HOME_CARD_WORDS.placeTitle(placeable)
                : HOME_CARD_WORDS.sortTitle(toPlace),
            line:
              placeable > 0 && toPlace > placeable
                ? HOME_CARD_WORDS.placeAlsoLine(toPlace - placeable)
                : HOME_CARD_WORDS.placeLine,
            action: { door: placeable > 0 ? 'place' : 'needsHome' },
          }),
        ]
      : [];
  return [...confirm, ...overdue, ...place];
};

export interface BillShort {
  itemId: string;
  name: string;
  /** The row it belongs to: the oldest unpaid payment of a bill to pay now. */
  dueOn: number;
  /** The first of its payments that is short, the one to open. */
  openDueOn: number;
  shortCents: Cents;
  /** No row asks to pay it (put off, or not yet due with its money taken by an older one), so its shortfall is said on its own. */
  isUnlisted: boolean;
  /** What money moved in today can still reach; zero when only marking it paid is left. */
  coverCents: Cents;
  late: { count: number; dueOn: number; shortCents: Cents } | null;
}

export const describeLateShort = (
  late: NonNullable<BillShort['late']>,
  shortCents: Cents,
  isHidden: boolean,
) => {
  const isMore = shortCents > late.shortCents;
  const describe = isMore ? LATE_BILL_WORDS.rowInAll : LATE_BILL_WORDS.rowShort;
  return describe(
    late.count,
    formatDateOrdinalUTC(late.dueOn),
    isHidden ? null : formatCentsShort(isMore ? shortCents : late.shortCents),
  );
};

const describeBillShort = (short: BillShort): FixRow => ({
  eyebrow: HOME_CARD_WORDS.shortEyebrow,
  title: HOME_CARD_WORDS.shortTitle(
    short.name,
    formatCentsShort(short.shortCents),
  ),
  line: HOME_CARD_WORDS.dueOn(formatDateOrdinalUTC(short.dueOn)),
});

/** The bills that stay short with everything Free to Spend can do: one entry for all of a bill's missed payments, and one for its soonest payment still to come that won't be whole by its day. */
export const getBillShorts = (
  facts: BillFillFacts,
  comingDays: readonly { on: number }[],
  dueBills: readonly {
    billId: string;
    dueOn: number;
    laterDueOn?: readonly number[];
    isPutOff?: boolean;
  }[] = [],
  names: Readonly<Record<string, string>> = {},
): BillShort[] => {
  const nextPayOn =
    comingDays.find((day) => day.on >= facts.today)?.on ??
    Number.POSITIVE_INFINITY;
  const getShort = (billId: string, dueOn: number, fallbackCents: Cents) => {
    const payment = facts.payments[billId]?.find(
      (entry) => entry.dueOn === dueOn,
    );
    return payment
      ? getPaymentShortCents(billId, payment, facts)
      : fallbackCents;
  };
  const toShort = (
    billId: string,
    name: string,
    dueOns: readonly number[],
    isUnlisted: boolean,
    fallbackCents: Cents = 0,
  ): BillShort[] => {
    const list = facts.payments[billId] ?? [];
    const shorts = dueOns
      .map((dueOn) => ({
        dueOn,
        cents: getShort(billId, dueOn, fallbackCents),
      }))
      .filter((entry) => entry.cents > 0);
    const isReachable = (dueOn: number) => {
      const payment = list.find((entry) => entry.dueOn === dueOn);
      return !payment || isFundable(payment, list, facts.today);
    };
    const lateDueOns = dueOns.filter((dueOn) => dueOn < facts.today);
    const lateShorts = shorts.filter((entry) => entry.dueOn < facts.today);
    const late =
      lateShorts.length > 0
        ? {
            count: lateDueOns.length,
            dueOn: lateDueOns[0],
            shortCents: lateShorts.reduce((sum, entry) => sum + entry.cents, 0),
          }
        : null;
    return shorts.length > 0
      ? [
          {
            itemId: billId,
            name,
            dueOn: dueOns[0],
            openDueOn: shorts[0].dueOn,
            shortCents: shorts.reduce((sum, entry) => sum + entry.cents, 0),
            isUnlisted,
            coverCents: shorts
              .filter((entry) => isReachable(entry.dueOn))
              .reduce((sum, entry) => sum + entry.cents, 0),
            late,
          },
        ]
      : [];
  };
  const due = dueBills
    .filter((bill) => Object.hasOwn(names, bill.billId))
    .map((bill) => ({
      billId: bill.billId,
      dueOns: [bill.dueOn, ...(bill.laterDueOn ?? [])],
      isPutOff: bill.isPutOff === true,
    }));
  const isListed = (billId: string, dueOn: number) =>
    due.some((bill) => bill.billId === billId && bill.dueOns.includes(dueOn));
  const coming = Object.keys(names)
    .flatMap((billId) => {
      const short = getBillShort(billId, facts, (dueOn) =>
        isListed(billId, dueOn),
      );
      return short ? [{ billId, dueOn: short.dueOn }] : [];
    })
    .sort((a, b) => a.dueOn - b.dueOn);
  // A cost's payment has no bill behind it to ask.
  const covered = (facts.billCover?.payments ?? []).filter(
    ({ billId, dueOn, payOn }) =>
      !Object.hasOwn(names, billId) &&
      !isListed(billId, dueOn) &&
      (payOn < nextPayOn || getPaidFirstIds(billId, dueOn, facts).length > 0),
  );
  return [
    ...due.flatMap(({ billId, dueOns, isPutOff }) =>
      toShort(billId, names[billId], dueOns, isPutOff),
    ),
    ...coming.flatMap(({ billId, dueOn }) =>
      toShort(billId, names[billId], [dueOn], false),
    ),
    ...covered.flatMap(({ billId, name, dueOn, shortCents }) =>
      toShort(billId, name, [dueOn], false, shortCents),
    ),
  ];
};

/** What the plan is short, each thing named once, so the count on Home and the list it opens never differ. */
export const splitFixes = ({
  problems,
  billShorts,
  dueBills = [],
}: {
  problems: readonly LookaheadProblem[];
  billShorts: readonly BillShort[];
  /** Bills the due card holds, which says what they are short itself. */
  dueBills?: readonly { billId: string; dueOn: number }[];
}) => {
  const shorts = groupShortsByItem(dropBillPayShorts(problems));
  return {
    shorts,
    billShorts: billShorts
      .filter((short) => !isDue(short, dueBills))
      .filter(
        ({ itemId }, index, listed) =>
          listed.findIndex((other) => other.itemId === itemId) === index &&
          !shorts.some((short) => short.itemId === itemId),
      ),
    groups: groupProblems(
      problems.filter(
        (problem) =>
          problem.kind !== 'short' &&
          !billShorts.some(({ itemId }) => itemId === problem.billId),
      ),
    ),
  };
};

interface FixRow {
  eyebrow: string;
  title: string;
  line: string;
}

const describeShort = (short: ShortItem): FixRow => {
  const amount = formatCentsShort(short.firstShortBy);
  const date = formatDateOrdinalUTC(short.firstOn);
  return {
    eyebrow: HOME_CARD_WORDS.shortEyebrow,
    title:
      short.count === 1
        ? HOME_CARD_WORDS.shortTitle(short.name, amount)
        : HOME_CARD_WORDS.shortTimesTitle(short.name, short.count),
    line:
      short.count === 1
        ? HOME_CARD_WORDS.shortOn(date)
        : HOME_CARD_WORDS.shortTimesLine(amount, date),
  };
};

const toFixRows = (
  input: HomeCardsInput,
  { shorts, billShorts, groups }: ReturnType<typeof splitFixes>,
): FixRow[] => {
  const asRow = (title: string): FixRow => ({
    eyebrow: HOME_CARD_WORDS.fixEyebrow,
    title,
    line: '',
  });
  const rows = [
    ...input.notShared.map((fix) =>
      asRow(LINK_WORDS.notSharedTitle(fix.bankName, fix.name)),
    ),
    ...shorts.map(describeShort),
    ...billShorts.map(describeBillShort),
    ...groups.map((group) => {
      const { before, figure, after } = describeGroupShort(group);
      return asRow(`${before}${figure ?? ''}${after}`);
    }),
    ...input.notices.map((warning) => asRow(describeNoticeWarning(warning))),
    ...(input.undated.length === 0
      ? []
      : [asRow(FIX_WORDS.needsDate(input.undated.map(({ name }) => name)))]),
  ];
  if (rows.length > 0 || input.incomeEndsOn === null) return rows;
  return [
    asRow(FIX_WORDS.incomeEnds(formatDateOrdinalUTC(input.incomeEndsOn))),
  ];
};

const toWarningCards = (input: HomeCardsInput): HomeCard[] => {
  const fixes = splitFixes(input);
  const { shorts, billShorts } = fixes;
  const rows = toFixRows(input, fixes);
  const overCents = Math.max(0, -(input.freeCents ?? 0));
  const isFixable = rows.length + input.horizonShort.length > 0;
  const isDueShort = getDueShorts(input).length > 0;
  const isOverPay = input.roomGapCents > 0;
  const isGivingAway =
    input.isHidden && (isFixable || overCents > 0 || isDueShort || isOverPay);
  const getHiddenDoor = () => {
    if (isFixable) return 'fixes' as const;
    if (overCents > 0) return 'freeToSpend' as const;
    return isDueShort ? ('billsDue' as const) : ('findRoom' as const);
  };
  const base = {
    need: 'act',
    icon: 'warning',
    tone: 'warning',
    action: { door: 'fixes' },
  } as const;
  if (isGivingAway) {
    return [
      toCard({
        ...base,
        id: 'fix',
        kind: 'fix',
        rank: 37,
        eyebrow: HOME_CARD_WORDS.fixEyebrow,
        title: NEEDS_LOOK_WORDS.title,
        line: NEEDS_LOOK_WORDS.door,
        action: { door: getHiddenDoor(), reveals: true },
      }),
    ];
  }
  const over: HomeCard[] =
    overCents > 0
      ? [
          toCard({
            ...base,
            id: 'over',
            kind: 'over',
            rank: 33,
            eyebrow: HOME_CARD_WORDS.overEyebrow,
            title: HOME_CARD_WORDS.overTitle(formatCentsShort(overCents)),
            line: HOME_CARD_WORDS.overLine,
            action: { door: 'freeToSpend' },
          }),
        ]
      : [];
  const horizon = input.horizonShort.map((short) =>
    toCard({
      ...base,
      id: `horizonShort:${short.itemId}:${short.dueOn}`,
      kind: 'horizonShort',
      rank: 40,
      icon: 'horizon',
      eyebrow: HOME_CARD_WORDS.shortEyebrow,
      title:
        short.kind === 'fronted'
          ? FIX_WORDS.frontedSummary(
              short.name,
              formatDateOrdinalUTC(short.dueOn),
              formatDateOrdinalUTC(short.payOn),
            )
          : HOME_CARD_WORDS.horizonTitle(
              short.name,
              formatCentsShort(short.shortCents),
            ),
      line: HOME_CARD_WORDS.around(
        formatDateOrdinalUTC(short.dueOn),
        short.dueOn <
          (input.openPays.find((pay) => pay.on >= input.today)?.on ??
            short.dueOn),
      ),
      action: { door: 'horizonShort', itemId: short.itemId },
    }),
  );
  const room: HomeCard[] = isOverPay
    ? [
        toCard({
          ...base,
          id: 'planRoom',
          kind: 'planRoom',
          rank: 38,
          eyebrow: PLAN_ROOM_WORDS.cardEyebrow,
          title: PLAN_ROOM_WORDS.cardTitle(
            formatCentsShort(input.roomGapCents),
          ),
          line: PLAN_ROOM_WORDS.cardLine,
          action: { door: 'findRoom' },
        }),
      ]
    : [];
  const [first] = rows;
  if (!first) return [...over, ...room, ...horizon];
  const nextPay = input.openPays.find((pay) => pay.on >= input.today);
  const nextShorts = shorts.filter(
    (short) => short.firstDayKey === nextPay?.dayKey,
  );
  const covered = nextShorts.find(
    (short) =>
      input.freeCents !== null && input.freeCents >= short.firstShortBy,
  );
  const more = rows.length - 1;
  const lead = covered ? describeShort(covered) : first;
  const isOne = rows.length === 1;
  const [coverable] =
    isOne && input.hasSpare
      ? [
          ...billShorts
            .filter((short) => short.coverCents > 0)
            .map((short) => ({
              itemId: short.itemId,
              name: short.name,
              cents: short.coverCents,
            })),
          ...nextShorts.map((short) => ({
            itemId: short.itemId,
            name: short.name,
            cents: short.firstShortBy,
          })),
        ]
      : [];
  const fix = toCard({
    ...base,
    id: 'fix',
    kind: 'fix',
    rank: 37,
    eyebrow: lead.eyebrow,
    title:
      covered || isOne ? lead.title : HOME_CARD_WORDS.fixTitle(rows.length),
    line: covered
      ? more > 0
        ? HOME_CARD_WORDS.coverMore(HOME_CARD_WORDS.coverLine, more)
        : HOME_CARD_WORDS.coverLine
      : isOne
        ? lead.line
        : first.title,
    action: covered
      ? {
          door: 'cover',
          itemId: covered.itemId,
          name: covered.name,
          cents: covered.firstShortBy,
          dayKey: covered.firstDayKey,
        }
      : coverable
        ? { door: 'coverFrom', ...coverable }
        : { door: 'fixes' },
    otherAction: covered ? { door: 'fixes' } : null,
    brief: isOne
      ? null
      : {
          title: lead.title,
          line: HOME_CARD_WORDS.andMore(more),
          action: { door: 'fixes' },
        },
  });
  return [...over, fix, ...room, ...horizon];
};

const toKnowCards = (input: HomeCardsInput): HomeCard[] => {
  const know = (
    fields: Omit<CardFields, 'need'> & { isShown: boolean },
  ): HomeCard[] => {
    const { isShown, ...card } = fields;
    return isShown ? [toCard({ ...card, need: 'know' })] : [];
  };
  const { level, skippedPicks, draftKind, horizonNudge, doneForYou } = input;
  const [pick] = skippedPicks;
  const [purchase] = input.purchasesSince;
  return [
    ...(pick
      ? [
          toCard({
            id: `skipped:${pick.id}`,
            kind: 'skipped',
            need: 'know',
            // Before anything is confirmed, finishing setup is the next step, so it leads the warnings.
            rank: input.hasConfirmedPay ? 110 : 35,
            icon: 'new',
            eyebrow: HOME_CARD_WORDS.skippedEyebrow,
            title: HOME_CARD_WORDS.skippedTitle(
              skippedPicks.map(({ name }) => name),
            ),
            line: HOME_CARD_WORDS.skippedLine(skippedPicks.length),
            action: {
              door: 'addPick',
              pickId: pick.id,
              name: pick.name,
              emoji: pick.emoji,
              kind: pick.kind,
              priority: pick.priority,
            },
            closeIds: skippedPicks.map(({ id }) => `skipped:${id}`),
          }),
        ]
      : []),
    ...know({
      isShown: level !== 'plan' && purchase !== undefined,
      id: `purchasesSince:${input.today}`,
      kind: 'purchasesSince',
      rank: 120,
      icon: 'purchase',
      eyebrow: HOME_CARD_WORDS.purchasesEyebrow,
      title: HOME_CARD_WORDS.purchasesTitle(input.purchasesSince.length),
      line: HOME_CARD_WORDS.purchasesLine(
        input.purchasesSince.flatMap(({ merchant }) =>
          merchant === null ? [] : [merchant],
        ),
      ),
      action: { door: 'spend' },
    }),
    ...know({
      isShown: doneForYou !== null,
      id: `doneForYou:${doneForYou?.latestId ?? ''}`,
      kind: 'doneForYou',
      rank: 130,
      icon: 'done',
      eyebrow: HOME_CARD_WORDS.doneEyebrow,
      title: HOME_CARD_WORDS.doneTitle(doneForYou?.count ?? 0),
      line: HOME_CARD_WORDS.doneLine,
      action: { door: 'doneForYou' },
    }),
    ...know({
      isShown: input.isMainAccountAsked,
      id: 'mainAccount',
      kind: 'mainAccount',
      rank: 140,
      icon: 'account',
      eyebrow: HOME_CARD_WORDS.accountEyebrow,
      title: MAIN_NUDGE_WORDS.title,
      line: input.isPaySplit
        ? MAIN_NUDGE_WORDS.whySplit
        : MAIN_NUDGE_WORDS.whyNone,
      action: { door: 'mainAccount' },
    }),
    ...know({
      isShown: !input.isMainAccountAsked && input.unheldIds.length > 0,
      id: `unkept:${input.unheldIds[0]}`,
      kind: 'unkept',
      rank: 150,
      icon: 'account',
      eyebrow: HOME_CARD_WORDS.accountEyebrow,
      title: HOME_CARD_WORDS.unkeptTitle(input.unheldIds.length),
      line: HOME_CARD_WORDS.unkeptLine,
      action: { door: 'holds' },
      closeIds: input.unheldIds.map((id) => `unkept:${id}`),
    }),
    ...know({
      isShown: level === 'link' && input.ruleIds.length > 0,
      id: `rules:${input.ruleIds[0]}`,
      kind: 'rules',
      rank: 160,
      icon: 'rule',
      eyebrow: HOME_CARD_WORDS.rulesEyebrow,
      title: HOME_CARD_WORDS.rulesTitle(input.ruleIds.length),
      line: HOME_CARD_WORDS.rulesLine,
      action: { door: 'rules' },
      closeIds: input.ruleIds.map((id) => `rules:${id}`),
    }),
    ...(draftKind === null
      ? []
      : know({
          isShown: true,
          id: `draft:${draftKind}:${input.today}`,
          kind: 'draft',
          rank: 170,
          icon: 'draft',
          eyebrow: HOME_CARD_WORDS.draftEyebrow,
          title: DRAFT_PICK_UP_WORDS.title(
            DRAFT_PICK_UP_WORDS.nouns[draftKind],
          ),
          line: HOME_CARD_WORDS.draftLine,
          action: { door: 'draft', kind: draftKind },
        })),
    ...know({
      isShown: input.isPrioritiesAsked,
      id: 'priorities',
      kind: 'priorities',
      rank: 180,
      icon: 'nudge',
      eyebrow: HOME_CARD_WORDS.nudgeEyebrow,
      title: PRIORITIES_NUDGE_WORDS.title,
      line: '',
      action: { door: 'priorities' },
    }),
    ...(horizonNudge === null
      ? []
      : know({
          isShown: true,
          id: `horizonNudge:${horizonNudge.goalId}:${horizonNudge.targetDate}`,
          kind: 'horizonNudge',
          rank: 190,
          icon: 'horizon',
          eyebrow: HOME_CARD_WORDS.horizonEyebrow,
          title: HORIZON_PLAN_WORDS.nudgeTitle,
          line: HORIZON_PLAN_WORDS.nudgeSub(
            horizonNudge.name,
            formatDateOrdinalUTC(horizonNudge.targetDate),
          ),
          action: {
            door: 'horizonNudge',
            goalId: horizonNudge.goalId,
            targetDate: horizonNudge.targetDate,
          },
        })),
    ...know({
      isShown: input.isTrackInvited,
      id: 'trackInvite',
      kind: 'trackInvite',
      rank: 200,
      icon: 'nudge',
      eyebrow: HOME_CARD_WORDS.trackEyebrow,
      title: HOME_CARD_WORDS.trackTitle,
      line: HOME_CARD_WORDS.trackLine,
      action: { door: 'trackInvite' },
    }),
    ...know({
      isShown: input.roomSavedAt !== null && input.roomGapCents === 0,
      id: `roomFits:${input.roomSavedAt}`,
      kind: 'roomFits',
      rank: 112,
      icon: 'done',
      eyebrow: PLAN_ROOM_WORDS.fitsEyebrow,
      title: PLAN_ROOM_WORDS.fitsTitle,
      line: PLAN_ROOM_WORDS.fitsLine,
      action: { door: 'findRoom' },
    }),
    ...know({
      isShown: input.isBankBackedNew,
      id: 'bankBacked',
      kind: 'bankBacked',
      rank: 115,
      icon: 'new',
      eyebrow: HOME_CARD_WORDS.newEyebrow,
      title: BANK_BACKED_WORDS.title,
      line: HOME_CARD_WORDS.bankLine,
      action: { door: 'bankBacked' },
    }),
    ...know({
      isShown: input.isSettingsMovedNew,
      id: 'settingsMoved',
      kind: 'settingsMoved',
      rank: 117,
      icon: 'new',
      eyebrow: HOME_CARD_WORDS.newEyebrow,
      title: HOME_CARD_WORDS.settingsMovedTitle,
      line: HOME_CARD_WORDS.settingsMovedLine,
      action: { door: 'settings' },
    }),
    ...know({
      isShown: input.isAskNew,
      id: 'askRunway',
      kind: 'askRunway',
      rank: 118,
      icon: 'new',
      eyebrow: HOME_CARD_WORDS.newEyebrow,
      title: HOME_CARD_WORDS.askTitle,
      line: HOME_CARD_WORDS.askLine,
      action: { door: 'ask' },
    }),
  ];
};

const toReconnectCards = (input: HomeCardsInput): HomeCard[] =>
  input.reconnects.map(({ linkId, bank }) =>
    toCard({
      id: `reconnect:${linkId}`,
      kind: 'reconnect',
      need: 'act',
      rank: 25,
      icon: 'bank',
      tone: 'warning',
      eyebrow: HOME_CARD_WORDS.reconnectEyebrow,
      title: LINK_WORDS.reconnectTitle(bank),
      line: HOME_CARD_WORDS.reconnectLine,
      action: { door: 'reconnect', linkId, bank },
    }),
  );

const toSkippedCards = (input: HomeCardsInput): HomeCard[] =>
  input.skippedPays.map((pay) => {
    const date = formatDateOrdinalUTC(pay.on);
    const id = `paySkipped:${pay.dayKey}`;
    const isShort = pay.shortCents > 0;
    return toCard({
      id,
      kind: 'paySkipped',
      need: isShort ? 'act' : 'know',
      rank: isShort ? 21 : 99,
      icon: 'late',
      tone: isShort ? 'warning' : 'plain',
      eyebrow: HOME_CARD_WORDS.paySkippedEyebrow(date),
      title: isShort
        ? HOME_CARD_WORDS.paySkippedShort(
            input.isHidden ? null : formatCentsShort(pay.shortCents),
          )
        : HOME_CARD_WORDS.paySkippedCovered,
      line: HOME_CARD_WORDS.paySkippedLine,
      action: { door: 'day', dayKey: pay.dayKey },
      closeIds: isShort ? [] : [id],
    });
  });

/** Act cards past the cap fold into one card that holds them, so none is dropped. */
const capActs = (acts: HomeCard[]): HomeCard[] => {
  if (acts.length <= HOME_CARD_CAP) return acts;
  const rest = acts.slice(HOME_CARD_CAP - 1);
  return [
    ...acts.slice(0, HOME_CARD_CAP - 1),
    toCard({
      id: 'more',
      kind: 'more',
      need: 'act',
      rank: rest[0].rank,
      icon: rest[0].icon,
      tone: rest.some(({ tone }) => tone === 'warning') ? 'warning' : 'plain',
      eyebrow: HOME_CARD_WORDS.moreEyebrow,
      title: HOME_CARD_WORDS.moreTitle(rest.length),
      line: HOME_CARD_WORDS.moreLine(rest[0].title, rest.length - 1),
      action: { door: 'more' },
      more: rest,
    }),
  ];
};

/** Home's cards in the order they show, and every candidate with whether it shows and why. */
export function buildHomeCards(input: HomeCardsInput): {
  cards: HomeCard[];
  why: HomeCardReason[];
} {
  const candidates = [
    ...toHalfPayCards(input),
    ...toPayCards(input),
    ...toSkippedCards(input),
    ...toReconnectCards(input),
    ...toBillCards(input),
    ...toCardDueCards(input),
    ...toTodoCards(input),
    ...toComingCards(input),
    ...toEmailCards(input),
    ...toWarningCards(input),
    ...toKnowCards(input),
  ].sort((a, b) => a.rank - b.rank);
  const closed = new Set(input.closedIds);
  const isClosed = (card: HomeCard) =>
    card.closeIds.length > 0 && card.closeIds.every((id) => closed.has(id));
  const open = candidates.filter((card) => !isClosed(card));
  // The answer to the person's own save folds into the last card rather than dropping off the end.
  const isKeptPastCap = (card: HomeCard) =>
    card.need === 'act' || card.kind === 'roomFits';
  const acts = capActs(open.filter(isKeptPastCap));
  const room = Math.max(0, HOME_CARD_CAP - acts.length);
  const knows = open.filter((card) => !isKeptPastCap(card)).slice(0, room);
  const cards = [...acts, ...knows].sort((a, b) => a.rank - b.rank);
  const shownIds = new Set(
    cards.flatMap((card) => [card.id, ...card.more.map(({ id }) => id)]),
  );
  const why = (Object.keys(HOME_CARD_RULES) as HomeCardKind[]).flatMap(
    (kind): HomeCardReason[] => {
      const found = [...candidates, ...cards.filter((c) => c.kind === 'more')]
        .filter((card) => card.kind === kind)
        .map((card) => {
          const isShown = shownIds.has(card.id);
          const outcome = isShown
            ? 'Shown'
            : isClosed(card)
              ? 'Closed'
              : 'Over the cap of seven';
          return {
            id: card.id,
            kind,
            isShown,
            reason: `${outcome}. ${card.why}`,
            closeIds: card.closeIds,
          };
        });
      const covered =
        kind === 'comingUp'
          ? input.comingUp.flatMap((item) => {
              const by = findCovering(input, item);
              return by === null
                ? []
                : [
                    {
                      id: toComingId(item),
                      kind,
                      isShown: false,
                      reason: `Left to the ${by} card. ${HOME_CARD_RULES[kind]}`,
                      closeIds: [],
                    },
                  ];
            })
          : [];
      return found.length + covered.length > 0
        ? [...found, ...covered]
        : [
            {
              id: kind,
              kind,
              isShown: false,
              reason: `Not now. ${HOME_CARD_RULES[kind]}`,
              closeIds: [],
            },
          ];
    },
  );
  return { cards, why };
}
