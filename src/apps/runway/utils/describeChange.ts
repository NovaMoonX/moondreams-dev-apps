import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import { CHANGE_GIVES_WORDS as WORDS } from '@apps/runway/constants';
import type { DayEffect } from '@apps/runway/engine/whatIf';
import type {
  BillSealed,
  Cents,
  EnvelopeSealed,
  GoalSealed,
  Priority,
} from '@apps/runway/types';
import { getPerPayTake } from '@apps/runway/utils/setAmounts';

export interface ChangedPay {
  dayKey: string;
  /** The income the pay comes from, said when two pays share a day. */
  title: string;
  on: number;
  kind: 'changed' | 'added' | 'removed';
  effect: DayEffect;
  names: Record<string, { name: string }>;
  /** Goals that ask this pay for nothing because they hold their target by then. */
  fullIds?: readonly string[];
}

export interface ChangedItem {
  priority: Priority;
  isGoal: boolean;
  /** Ranked last in its priority. */
  isLast: boolean;
  /** A bill is short by its due day, never by one pay's share. */
  isBill?: boolean;
  /** How often it is funded, when that isn't every pay. */
  every?: string;
}

/** What is short once the change is made, read over the whole changed plan. */
export interface ChangeStanding {
  /** What each bill is short by its due day, before the change and after it. */
  bills: Readonly<
    Record<
      string,
      {
        beforeCents: Cents;
        afterCents: Cents;
        /** What the change newly leaves short of payments not yet due, each with the day its money leaves. */
        open: readonly { cents: Cents; payOn: number }[];
      }
    >
  >;
  /** The coming pays that carry shares. */
  payOns: readonly number[];
  /** Some Must is short after the change, whether or not the change caused it. */
  isMustShort: boolean;
}

export type ChangeScope =
  { kind: 'onward' } | { kind: 'onePay' } | { kind: 'until'; lastOn: number };

export interface DescribeChangeInput {
  pays: readonly ChangedPay[];
  items: Readonly<Record<string, ChangedItem>>;
  subject: { itemId: string; name: string } | null;
  scope: ChangeScope;
  isHidden: boolean;
  /** Item ids that lead the list, such as the ones a reorder moved. */
  leadIds?: ReadonlySet<string>;
  /** Something comes up short that the lines alone don't show, so nothing is called safe or untouched. */
  isNewlyShort?: boolean;
  standing?: ChangeStanding;
  /** The dates a take from each pay would cover; without them no take is sized. */
  takeSpan?: { effectiveFrom: number; effectiveUntil: number | null };
}

export interface GiveRow {
  id: string;
  name: string;
  note: string | null;
  beforeCents: Cents;
  afterCents: Cents;
}

export interface PayRow {
  dayKey: string;
  on: number;
  from: string | null;
  left: string;
  right: string | null;
  /** The pay's other moved lines, told when the row is opened. */
  more: string[];
}

export interface PriorityRow {
  id: Priority | 'free';
  name: string;
  detail: string;
  deltaCents: Cents;
}

export interface GoalBehind {
  itemId: string;
  name: string;
  lessCents: Cents;
  every: string;
}

export interface ChangeReading {
  sentence: string;
  gives: GiveRow[];
  pays: PayRow[];
  after: string | null;
  safe: string[];
  priorities: PriorityRow[] | null;
  goalsBehind: GoalBehind[];
  shortCents: Cents;
  /** What each pay has to find for `shortCents`; a bill's share is split over the pays before it is due. */
  takeCents: Cents;
  isHidden: boolean;
}

const FREE_ID = 'free';
const PAYS_SHOWN = 4;
const TIERS: readonly Priority[] = ['must', 'should', 'want'];

const listNames = (names: readonly string[]) => {
  if (names.length > 3)
    return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
  return names.length < 3
    ? names.join(' and ')
    : `${names[0]}, ${names[1]} and ${names[2]}`;
};

const money = formatCentsShort;

/** How often an item takes from a pay, in words; a rule spread over a period takes from every pay. */
export const getFundedEvery = (
  payload: BillSealed | EnvelopeSealed | GoalSealed,
) => {
  if ('funding' in payload) {
    const { cadence, pay } = payload.funding;
    if (cadence.kind === 'everyNth')
      return cadence.n === 2 ? WORDS.every.every2 : WORDS.every.every3;
    if (cadence.kind === 'chosen') return WORDS.every.chosen;
    return pay && pay.monthDay !== null ? WORDS.every.month : WORDS.every.pay;
  }
  const { fundedBy, timing } = payload;
  if (fundedBy.kind === 'chosen') return WORDS.every.chosen;
  const isMonthly =
    timing.kind === 'date' && timing.schedule.kind === 'monthly';
  const isOncePerDue =
    fundedBy.kind === 'lastBefore' ||
    (fundedBy.kind === 'pay' && fundedBy.monthDay !== null);
  return isMonthly && isOncePerDue ? WORDS.every.month : WORDS.every.pay;
};

/** What the item being changed, and any Must, can't get on one pay that it could before. */
const getShort = (
  { effect }: ChangedPay,
  items: DescribeChangeInput['items'],
  subjectId: string | null,
): Cents =>
  [...effect.lines, ...effect.shortened]
    .filter(
      ({ itemId }) =>
        !items[itemId]?.isBill &&
        (itemId === subjectId || items[itemId]?.priority === 'must'),
    )
    .reduce(
      (sum, entry) =>
        sum +
        Math.max(
          0,
          (entry.afterShortCents ?? 0) - (entry.beforeShortCents ?? 0),
        ),
      0,
    );

const isPayMoved = ({ effect }: ChangedPay) =>
  effect.moneyBeforeCents !== effect.moneyAfterCents;

const findLine = (pay: ChangedPay, itemId: string) => {
  const lines = pay.effect.lines.filter((line) => line.itemId === itemId);
  return lines.length === 0
    ? null
    : {
        beforeCents: lines.reduce((sum, line) => sum + line.beforeCents, 0),
        afterCents: lines.reduce((sum, line) => sum + line.afterCents, 0),
      };
};

/** How much shorter the item itself comes on a pay, whether or not its money moved. */
const getShorter = ({ effect }: ChangedPay, itemId: string): Cents =>
  [...effect.lines, ...effect.shortened]
    .filter((entry) => entry.itemId === itemId)
    .reduce(
      (sum, entry) =>
        sum + (entry.afterShortCents ?? 0) - (entry.beforeShortCents ?? 0),
      0,
    );

const toRows = (
  pay: ChangedPay,
  items: DescribeChangeInput['items'],
): GiveRow[] => [
  ...pay.effect.lines.map((line) => {
    const item = items[line.itemId];
    return {
      id: line.key,
      name: pay.names[line.key]?.name ?? WORDS.removedItem,
      note:
        item === undefined || line.afterCents > line.beforeCents
          ? null
          : item.isLast
            ? WORDS.lastOn[item.priority]
            : WORDS.on[item.priority],
      beforeCents: line.beforeCents,
      afterCents: line.afterCents,
    };
  }),
  ...(pay.effect.freeBeforeCents === pay.effect.freeAfterCents
    ? []
    : [
        {
          id: FREE_ID,
          name: WORDS.free,
          note: null,
          beforeCents: pay.effect.freeBeforeCents,
          afterCents: pay.effect.freeAfterCents,
        },
      ]),
];

const getMoveSentence = (pays: readonly ChangedPay[]) => {
  const removed = pays.filter((pay) => pay.kind === 'removed');
  const added = pays.filter((pay) => pay.kind === 'added');
  if (pays.length !== removed.length + added.length) return null;
  if (removed.length === 0)
    return WORDS.paysAdded(formatDateOrdinalUTC(added[0].on));
  if (added.length === 0)
    return WORDS.paysRemoved(formatDateOrdinalUTC(removed[0].on));
  return WORDS.paysMove(
    formatDateOrdinalUTC(removed[0].on),
    formatDateOrdinalUTC(added[0].on),
  );
};

/** One change in words and figures: what gives, the next pays and what stays safe. */
export function describeGives({
  pays,
  items,
  subject,
  scope,
  isHidden,
  leadIds,
  isNewlyShort = false,
  standing,
  takeSpan,
}: DescribeChangeInput): ChangeReading {
  const empty = {
    gives: [],
    pays: [],
    after: null,
    safe: [],
    priorities: null,
    goalsBehind: [],
    shortCents: 0,
    takeCents: 0,
    isHidden,
  };
  if (isHidden)
    return { ...empty, sentence: WORDS.hidden(subject?.name ?? null) };
  const changed = pays.filter((pay) => pay.kind === 'changed');
  if (changed.length === 0)
    return {
      ...empty,
      sentence: (pays.length > 0 && getMoveSentence(pays)) || WORDS.noPay,
    };

  const first =
    changed.find((pay) =>
      subject
        ? findLine(pay, subject.itemId) !== null ||
          getShort(pay, items, subject.itemId) > 0
        : isPayMoved(pay),
    ) ??
    changed.find(
      (pay) => subject !== null && getShorter(pay, subject.itemId) !== 0,
    ) ??
    changed[0];
  const date = formatDateOrdinalUTC(first.on);
  const isOnePay = scope.kind === 'onePay';
  const ownBills = Object.entries(standing?.bills ?? {}).filter(
    ([id]) => id === subject?.itemId || items[id]?.priority === 'must',
  );
  const billShortCents = ownBills.reduce(
    (sum, [, { beforeCents, afterCents }]) =>
      sum + Math.max(0, afterCents - beforeCents),
    0,
  );
  const lineShortCents = getShort(first, items, subject?.itemId ?? null);
  const shortCents = lineShortCents + billShortCents;
  const takeCents =
    takeSpan === undefined
      ? 0
      : lineShortCents +
        getPerPayTake(
          ownBills.flatMap(([, bill]) => bill.open),
          (standing?.payOns ?? []).filter(
            (on) =>
              on >= takeSpan.effectiveFrom &&
              (takeSpan.effectiveUntil === null ||
                on < takeSpan.effectiveUntil),
          ),
        );
  const every = (subject && items[subject.itemId]?.every) || WORDS.every.pay;
  const rows = toRows(first, items);
  const own = subject ? findLine(first, subject.itemId) : null;
  const payDelta = first.effect.moneyAfterCents - first.effect.moneyBeforeCents;
  const ownDelta = own ? own.afterCents - own.beforeCents : 0;
  const isSubjectRow = (row: GiveRow) =>
    subject !== null &&
    first.effect.lines.some(
      (line) => line.key === row.id && line.itemId === subject.itemId,
    );
  const givers = rows.filter(
    (row) => !isSubjectRow(row) && row.afterCents < row.beforeCents,
  );
  const gainers = rows.filter(
    (row) => !isSubjectRow(row) && row.afterCents > row.beforeCents,
  );
  const isLead = (row: GiveRow) => !!leadIds?.has(row.id);
  // A bill is short by its due day, so one pay's share never names it.
  const shorter =
    subject && ownDelta === 0 && !items[subject.itemId]?.isBill
      ? getShorter(first, subject.itemId)
      : 0;
  const shortRows = first.effect.shortened.flatMap((entry): GiveRow[] =>
    shorter > 0 && entry.itemId === subject?.itemId
      ? [
          {
            id: entry.key,
            name: first.names[entry.key]?.name ?? subject.name,
            note: WORDS.stillShort(money(entry.afterShortCents)),
            beforeCents: entry.putInCents,
            afterCents: entry.putInCents,
          },
        ]
      : [],
  );
  const lossOf = (row: GiveRow) => row.beforeCents - row.afterCents;
  const firstLoss = Math.max(
    0,
    ...givers.filter((row) => row.id !== FREE_ID).map(lossOf),
  );
  // What a later pay takes the most from is named up front when this pay takes less from anything.
  const [laterGiver] = changed
    .filter((pay) => pay !== first)
    .flatMap((pay) =>
      toRows(pay, items)
        .filter(
          (row) =>
            row.id !== FREE_ID &&
            lossOf(row) > firstLoss &&
            !rows.some(({ id }) => id === row.id) &&
            !pay.effect.lines.some(
              (line) => line.key === row.id && line.itemId === subject?.itemId,
            ),
        )
        .map((row) => ({
          ...row,
          note: WORDS.onPay(formatDateOrdinalUTC(pay.on)),
        })),
    )
    .sort((a, b) => lossOf(b) - lossOf(a));
  const listed = [
    ...shortRows,
    ...rows.filter(isSubjectRow).map((row) => ({ ...row, note: null })),
    ...(laterGiver ? [laterGiver] : []),
    ...[...givers, ...(ownDelta > 0 ? [] : gainers)].sort(
      (a, b) => Number(isLead(b)) - Number(isLead(a)),
    ),
  ];

  const getLead = () => {
    if (subject === null && payDelta !== 0) {
      const figure = money(first.effect.moneyAfterCents);
      const delta = money(Math.abs(payDelta));
      return isOnePay
        ? WORDS.onePayIs(date, figure, delta, payDelta > 0)
        : WORDS.payIs(date, figure, delta, payDelta > 0);
    }
    if (subject !== null && shorter !== 0)
      return shorter > 0
        ? WORDS.cantGet(
            subject.name,
            money(shorter),
            date,
            first.effect.shortened.some(
              (entry) =>
                entry.itemId === subject.itemId &&
                (entry.putInCents > 0 || (entry.beforeShortCents ?? 0) > 0),
            ),
          )
        : WORDS.asksNoMore(subject.name, money(-shorter), date);
    if (subject === null || own === null || ownDelta === 0)
      return WORDS.split(date);
    if (own.beforeCents === 0)
      return WORDS.starts(
        subject.name,
        money(own.afterCents),
        date,
        isOnePay,
        every,
      );
    if (own.afterCents === 0 && first.fullIds?.includes(subject.itemId))
      return WORDS.full(subject.name, date, money(own.beforeCents), every);
    if (own.afterCents === 0)
      return WORDS.stops(
        subject.name,
        money(own.beforeCents),
        date,
        isOnePay,
        every,
      );
    return WORDS.gets(
      subject.name,
      money(Math.abs(ownDelta)),
      ownDelta > 0,
      date,
      isOnePay,
      every,
    );
  };
  const getRest = () => {
    // The lead already gave this figure.
    if (shortCents > 0 && shortCents !== shorter)
      return WORDS.short(money(shortCents));
    if (givers.length > 0)
      return WORDS.from(listNames(givers.map((row) => row.name)));
    if (gainers.length > 0 && ownDelta <= 0)
      return WORDS.to(listNames(gainers.map((row) => row.name)));
    return subject && !isNewlyShort ? WORDS.nothingGives : null;
  };

  const goalsBehind = first.effect.lines.flatMap((line) =>
    items[line.itemId]?.isGoal &&
    line.itemId !== subject?.itemId &&
    line.afterCents < line.beforeCents
      ? [
          {
            itemId: line.itemId,
            name: first.names[line.key]?.name ?? WORDS.removedItem,
            lessCents: line.beforeCents - line.afterCents,
            every: items[line.itemId]?.every ?? WORDS.every.pay,
          },
        ]
      : [],
  );

  const getPayCells = (pay: ChangedPay) => {
    const lines = toRows(pay, items);
    const describe = (row: GiveRow) =>
      `${row.name} ${money(row.beforeCents)} → ${money(row.afterCents)}`;
    const mine = subject
      ? lines.find((row) =>
          pay.effect.lines.some(
            (line) => line.key === row.id && line.itemId === subject.itemId,
          ),
        )
      : undefined;
    const others = lines.filter((row) => row.id !== mine?.id);
    const other =
      others.find((row) => row.afterCents < row.beforeCents) ??
      (mine && mine.afterCents < mine.beforeCents
        ? others.find((row) => row.afterCents > row.beforeCents)
        : undefined);
    const restOf = (told: (GiveRow | undefined)[]) =>
      lines.filter((row) => !told.includes(row)).map(describe);
    if (mine)
      return {
        left: describe(mine),
        right: other ? describe(other) : null,
        more: restOf([mine, other]),
      };
    if (subject === null && isPayMoved(pay))
      return {
        left: WORDS.pay(money(pay.effect.moneyAfterCents)),
        right: other ? describe(other) : null,
        more: restOf([other]),
      };
    const [head, next] = lines;
    return {
      left: head ? describe(head) : WORDS.sameMoney,
      right: next ? describe(next) : null,
      more: restOf([head, next]),
    };
  };

  const getPayRows = (shown: readonly ChangedPay[]): PayRow[] =>
    shown.map((pay) => ({
      dayKey: pay.dayKey,
      on: pay.on,
      from: shown.some((other) => other !== pay && other.on === pay.on)
        ? pay.title
        : null,
      ...getPayCells(pay),
    }));

  const isMustShort = standing?.isMustShort === true;
  const isMustHit = changed.some((pay) =>
    [...pay.effect.lines, ...pay.effect.shortened].some(
      (entry) =>
        items[entry.itemId]?.priority === 'must' &&
        !items[entry.itemId]?.isBill &&
        ((entry.afterShortCents ?? 0) > 0 ||
          ('afterCents' in entry &&
            entry.itemId !== subject?.itemId &&
            entry.afterCents < entry.beforeCents)),
    ),
  );
  const isFreeSame = changed.every(
    (pay) => pay.effect.freeBeforeCents === pay.effect.freeAfterCents,
  );
  const hasGoal = Object.values(items).some((item) => item.isGoal);
  // A pay added or taken away moves what goals get without a line to show it.
  const isGoalHit =
    changed.length !== pays.length ||
    changed.some((pay) =>
      pay.effect.lines.some(
        (line) =>
          items[line.itemId]?.isGoal && line.afterCents !== line.beforeCents,
      ),
    );

  const getPriorities = (): PriorityRow[] => [
    ...TIERS.map((tier) => {
      const inTier = first.effect.lines.filter(
        (line) => items[line.itemId]?.priority === tier,
      );
      const less = inTier.filter((line) => line.afterCents < line.beforeCents);
      const names = listNames(
        less.map((line) => first.names[line.key]?.name ?? WORDS.removedItem),
      );
      const deltaCents = inTier.reduce(
        (sum, line) => sum + line.afterCents - line.beforeCents,
        0,
      );
      return {
        id: tier,
        name: WORDS.tiers[tier],
        detail:
          less.length > 0
            ? WORDS.getsLess(names, less.length)
            : deltaCents > 0
              ? WORDS.getsMore
              : WORDS.allCovered,
        deltaCents,
      };
    }),
    {
      id: FREE_ID,
      name: WORDS.free,
      detail: WORDS.leftEachPay(money(first.effect.freeAfterCents)),
      deltaCents: first.effect.freeAfterCents - first.effect.freeBeforeCents,
    },
  ];

  const lead = getLead();
  const rest = getRest();
  return {
    sentence: rest ? `${lead} ${rest}` : lead,
    gives: listed,
    pays: isOnePay
      ? []
      : getPayRows(
          changed
            .filter((pay) => toRows(pay, items).length > 0 || isPayMoved(pay))
            .slice(0, PAYS_SHOWN),
        ),
    after: isOnePay
      ? null
      : scope.kind === 'until'
        ? WORDS.through(formatDateOrdinalUTC(scope.lastOn))
        : WORDS.everyAfter,
    safe: [
      ...(isMustHit || isMustShort || isNewlyShort || billShortCents > 0
        ? []
        : [WORDS.essentialsSafe]),
      ...(hasGoal && !isGoalHit ? [WORDS.goalsSafe] : []),
      ...(isFreeSame ? [WORDS.freeSame] : []),
    ],
    priorities: subject === null && payDelta < 0 ? getPriorities() : null,
    goalsBehind,
    shortCents,
    takeCents,
    isHidden,
  };
}
