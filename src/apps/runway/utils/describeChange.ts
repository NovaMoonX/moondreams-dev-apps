import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import {
  CHANGE_GIVES_WORDS as WORDS,
  MAX_PREVIEW_DAYS,
} from '@apps/runway/constants';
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
  givenBefore?: Readonly<Record<string, Cents>>;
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
        name?: string;
        beforeCents: Cents;
        afterCents: Cents;
        /** What the change newly leaves short of payments not yet due, each with the day its money leaves. */
        open: readonly { cents: Cents; payOn: number; dueOn?: number }[];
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
  /** The changed pay line arrives once. */
  isOncePay?: boolean;
  freeNowCents?: Cents | null;
  /** The subject's own set amount, before the change and after it. */
  asked?: { beforeCents: Cents; afterCents: Cents } | null;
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
  lines: PayLine[];
  /** The pay's other moved lines, told when the row is opened. */
  more: PayLine[];
}

export interface PayLine {
  name: string;
  figure: string;
}

export interface PlayRow {
  id: string;
  kind: 'essentials' | 'item' | 'fun' | 'free';
  name: string;
  detail: string | null;
  figure: string;
  isShort: boolean;
  /** Its amount reads the same before the change and after it. */
  isSame: boolean;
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
  plays: PlayRow[] | null;
  pays: PayRow[];
  after: string | null;
  paysCaption: string | null;
  safe: string[];
  goalsBehind: GoalBehind[];
  shortCents: Cents;
  /** The pay the changed item can't get its figure on, though saving would still store it. */
  cantGetOn: number | null;
  /** The items `shortCents` is short of, by name. */
  shortNames: string[];
  /** One pay is left short and nothing else falls due short on a later day. */
  isShortOnce: boolean;
  shortOn: number | null;
  /** The part of `shortCents` a take can cover, the one figure a door and a cover page say. */
  coverCents: Cents;
  /** What each pay has to find for `shortCents`; a bill's share is split over the pays before it is due. */
  takeCents: Cents;
  billTakeCents: Cents;
  billTakeItemId: string | null;
  /** What every pay needs once the next payment is met, where that is less than `takeCents`. */
  laterTakeCents: Cents | null;
  /** The part of `shortCents` due before any pay can carry it, so no take covers it. */
  dueNow: { cents: Cents; itemId: string } | null;
  isHidden: boolean;
}

const FREE_ID = 'free';
const PAYS_SHOWN = 3;
const LINES_SHOWN = 2;
/** A monthly share skips up to five weekly pays, so only a longer quiet tail means a change is over. */
const QUIET_PAYS_ENDED = 6;
const PRIORITY_ORDER: Record<Priority, number> = {
  must: 0,
  should: 1,
  want: 2,
};
const NAMES_SHOWN = 5;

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
const getShortEntries = (
  { effect, names }: ChangedPay,
  items: DescribeChangeInput['items'],
  subjectId: string | null,
) =>
  [...effect.lines, ...effect.shortened].flatMap((entry) => {
    const { itemId, key } = entry;
    const cents = (entry.afterShortCents ?? 0) - (entry.beforeShortCents ?? 0);
    return cents > 0 &&
      !items[itemId]?.isBill &&
      (itemId === subjectId || items[itemId]?.priority === 'must')
      ? [
          {
            itemId,
            name: names[key]?.name ?? WORDS.removedItem,
            cents,
            isMore: (entry.beforeShortCents ?? 0) > 0,
          },
        ]
      : [];
  });

const getShort = (
  pay: ChangedPay,
  items: DescribeChangeInput['items'],
  subjectId: string | null,
): Cents =>
  getShortEntries(pay, items, subjectId).reduce(
    (sum, { cents }) => sum + cents,
    0,
  );

export const nameShort = (names: readonly string[]) =>
  names.length > 2
    ? `${names[0]}, ${names[1]} and ${names.length - 2} more`
    : names.join(' and ');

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

const shortAfterOf = ({ effect }: ChangedPay, itemId: string): Cents =>
  [...effect.lines, ...effect.shortened]
    .filter((entry) => entry.itemId === itemId)
    .reduce((sum, entry) => sum + (entry.afterShortCents ?? 0), 0);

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

const listTaking = (names: readonly string[], one: string, many: string) => {
  const listed =
    names.length > NAMES_SHOWN
      ? `${names.slice(0, NAMES_SHOWN - 1).join(', ')} and ${names.length - NAMES_SHOWN + 1} more`
      : names.join(', ');
  return `${listed} ${names.length === 1 ? one : many}`;
};

/** "$80 → $40", or the one figure when both read the same. */
export const toArrow = (before: string, after: string) =>
  before === after ? after : `${before} → ${after}`;

const toFigure = (beforeCents: Cents, afterCents: Cents) =>
  toArrow(money(beforeCents), money(afterCents));

const toPlayFigure = (beforeCents: Cents, afterCents: Cents) => ({
  figure: toFigure(beforeCents, afterCents),
  isSame: beforeCents === afterCents,
});

const getPlays = (
  pay: ChangedPay,
  items: DescribeChangeInput['items'],
  {
    shortCents,
    shortNames,
    isCovered,
    freeNowCents,
  }: {
    shortCents: Cents;
    shortNames: readonly string[];
    isCovered: boolean;
    freeNowCents: Cents | null;
  },
): PlayRow[] => {
  const itemIdOf = new Map(
    pay.effect.lines.map((line) => [line.key, line.itemId]),
  );
  const givenAfter = (itemId: string) =>
    pay.effect.lines
      .filter((line) => line.itemId === itemId)
      .reduce(
        (sum, line) => sum + line.afterCents - line.beforeCents,
        pay.givenBefore?.[itemId] ?? 0,
      );
  const sumOf = (priority: Priority) => {
    const ids = Object.entries(items)
      .filter(([, item]) => item.priority === priority && !item.isGoal)
      .map(([id]) => id);
    const before = ids.reduce(
      (sum, id) => sum + (pay.givenBefore?.[id] ?? 0),
      0,
    );
    const after = ids.reduce((sum, id) => sum + givenAfter(id), 0);
    return toPlayFigure(before, after);
  };
  const isEssential = (row: GiveRow) => {
    const item = items[itemIdOf.get(row.id) ?? ''];
    return item?.priority === 'must' && !item.isGoal;
  };
  const isFun = (row: GiveRow) => {
    const item = items[itemIdOf.get(row.id) ?? ''];
    return item?.priority === 'want' && !item.isGoal;
  };
  const moved = toRows(pay, items).filter(
    (row) => row.id !== FREE_ID && row.beforeCents !== row.afterCents,
  );
  const rankOf = (row: GiveRow) =>
    PRIORITY_ORDER[items[itemIdOf.get(row.id) ?? '']?.priority ?? 'should'];
  const essentials = Object.values(items).some(
    (item) => item.priority === 'must' && !item.isGoal,
  );
  const getEssentials = () => {
    if (shortCents > 0)
      return WORDS.essentialsShort(nameShort(shortNames), money(shortCents));
    return isCovered ? WORDS.allCovered : WORDS.someShort;
  };
  const describeItem = (row: GiveRow): PlayRow => {
    const { beforeCents, afterCents } = row;
    const isGoal = items[itemIdOf.get(row.id) ?? '']?.isGoal === true;
    const getDetail = () => {
      if (afterCents !== 0) return null;
      return isGoal ? WORDS.goalGetsNothing : WORDS.takesBreak;
    };
    return {
      id: row.id,
      kind: 'item',
      isShort: false,
      name: row.name,
      detail: getDetail(),
      ...toPlayFigure(beforeCents, afterCents),
    };
  };
  const fun = moved.filter(isFun);
  const namesWhere = (test: (row: GiveRow) => boolean) =>
    fun.filter(test).map((row) => row.name);
  const funGroups = [
    [namesWhere((row) => row.afterCents === 0), WORDS.breaks] as const,
    [
      namesWhere(
        (row) => row.afterCents > 0 && row.afterCents < row.beforeCents,
      ),
      WORDS.getsLess,
    ] as const,
    [
      namesWhere((row) => row.afterCents > row.beforeCents),
      WORDS.getsMore,
    ] as const,
  ];
  return [
    ...(essentials
      ? [
          {
            id: 'essentials',
            kind: 'essentials' as const,
            name: WORDS.essentials,
            detail: getEssentials(),
            ...sumOf('must'),
            isShort: shortCents > 0 || !isCovered,
          },
        ]
      : []),
    ...moved
      .filter((row) => !isEssential(row) && !isFun(row))
      .sort((a, b) => rankOf(a) - rankOf(b))
      .map(describeItem),
    ...(fun.length > 0
      ? [
          {
            id: 'fun',
            kind: 'fun' as const,
            name: WORDS.funStuff,
            isShort: false,
            detail: funGroups
              .filter(([names]) => names.length > 0)
              .map(([names, verb]) => listTaking(names, verb[0], verb[1]))
              .join(' · '),
            ...sumOf('want'),
            // Its items can move while their total stands.
            isSame: false,
          },
        ]
      : []),
    {
      id: FREE_ID,
      kind: 'free',
      name: WORDS.free,
      isShort: false,
      detail:
        freeNowCents !== null && freeNowCents > 0
          ? WORDS.staysYours(money(freeNowCents))
          : null,
      ...toPlayFigure(pay.effect.freeBeforeCents, pay.effect.freeAfterCents),
    },
  ];
};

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
  isOncePay = false,
  freeNowCents = null,
  asked = null,
}: DescribeChangeInput): ChangeReading {
  const empty = {
    gives: [],
    plays: null,
    pays: [],
    after: null,
    paysCaption: null,
    safe: [],
    goalsBehind: [],
    shortCents: 0,
    cantGetOn: null,
    shortNames: [],
    isShortOnce: false,
    shortOn: null,
    coverCents: 0,
    takeCents: 0,
    billTakeCents: 0,
    billTakeItemId: null,
    laterTakeCents: null,
    dueNow: null,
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
  const subjectId = subject?.itemId ?? null;
  const shortDays = changed.filter(
    (pay) => getShort(pay, items, subjectId) > 0,
  );
  const [shortPay] = shortDays;
  const lineShort = shortPay ? getShortEntries(shortPay, items, subjectId) : [];
  const lineShortCents = lineShort.reduce((sum, { cents }) => sum + cents, 0);
  const billsShort = ownBills.filter(
    ([, bill]) => bill.afterCents > bill.beforeCents,
  );
  const shortNames = [
    ...new Set([
      ...billsShort.map(
        ([id, bill]) =>
          bill.name ??
          pays.find((pay) => pay.names[id])?.names[id].name ??
          WORDS.removedItem,
      ),
      ...lineShort.map(({ name }) => name),
    ]),
  ];
  const shortCents = lineShortCents + billShortCents;
  const takePayOns =
    takeSpan === undefined
      ? []
      : (standing?.payOns ?? []).filter(
          (on) =>
            on >= takeSpan.effectiveFrom &&
            (takeSpan.effectiveUntil === null || on < takeSpan.effectiveUntil),
        );
  const openBills = ownBills.filter(([, bill]) => bill.open.length > 0);
  const open = openBills.flatMap(([, bill]) => bill.open);
  const billTake = getPerPayTake(open, takePayOns);
  const takeCents = takeSpan === undefined ? 0 : lineShortCents + billTake;
  // What the bill itself asks more of a later pay, once the payment that sized the take is met.
  const sizedOn = Math.max(...open.map(({ payOn }) => payOn));
  const laterRise = Math.max(
    0,
    ...pays
      .filter((pay) => pay.on > sizedOn)
      .map((pay) =>
        pay.effect.lines
          .filter((line) => ownBills.some(([id]) => id === line.itemId))
          .reduce((sum, line) => sum + line.afterCents - line.beforeCents, 0),
      ),
  );
  const unreached = ownBills.flatMap(([itemId, bill]) => {
    const reached = bill.open
      .filter(({ payOn }) => takePayOns.some((on) => on <= payOn))
      .reduce((sum, { cents }) => sum + cents, 0);
    const cents = bill.afterCents - bill.beforeCents - reached;
    return takeSpan !== undefined && cents > 0 ? [{ itemId, cents }] : [];
  });
  const dueNow =
    unreached.length === 0
      ? null
      : {
          itemId: unreached[0].itemId,
          cents: unreached.reduce((sum, { cents }) => sum + cents, 0),
        };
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
    ...rows.filter(isSubjectRow).map((row) => ({ ...row, note: null })),
    ...(laterGiver ? [laterGiver] : []),
    ...[...givers, ...(ownDelta > 0 ? [] : gainers)].sort(
      (a, b) => Number(isLead(b)) - Number(isLead(a)),
    ),
  ];

  const covered = changed.filter((pay) => pay.on >= first.on);
  const isSteadyPay = covered.every(
    (pay) =>
      pay.effect.moneyAfterCents === first.effect.moneyAfterCents &&
      pay.effect.moneyBeforeCents === first.effect.moneyBeforeCents,
  );
  // A monthly or chosen-day item is expected to skip pays; one that takes from each pay is not.
  const deltas = covered.flatMap((pay) => {
    const line = subject ? findLine(pay, subject.itemId) : null;
    if (line) return [line.afterCents - line.beforeCents];
    return every === WORDS.every.pay ? [0] : [];
  });
  /** The words for pays that don't all move the item alike, so "each pay" is never claimed of them. */
  const getUneven = (name: string) => {
    if (deltas.every((delta) => delta === ownDelta)) return null;
    const [later, ...rest] = deltas.slice(1);
    const amount = money(Math.abs(ownDelta));
    return later && rest.every((delta) => delta === later)
      ? WORDS.getsThen(
          name,
          amount,
          ownDelta > 0,
          date,
          money(Math.abs(later)),
          later > 0,
          every,
        )
      : WORDS.getsOn(name, amount, ownDelta > 0, date);
  };
  /** A shortfall that shrinks while the pay's money stands still says nothing about what is asked. */
  const getEased = (name: string) => {
    if (asked?.afterCents === 0)
      return WORDS.asksNoMore(name, money(-shorter), date);
    if (asked && asked.afterCents !== asked.beforeCents)
      return WORDS.asks(name, asked.afterCents > asked.beforeCents, date);
    const leftCents = subject ? shortAfterOf(first, subject.itemId) : 0;
    return leftCents === 0
      ? WORDS.noLongerShort(name, money(-shorter), date)
      : WORDS.shortInstead(
          name,
          money(leftCents),
          money(leftCents - shorter),
          date,
        );
  };

  const getLead = () => {
    if (subject === null && payDelta !== 0) {
      const figure = money(first.effect.moneyAfterCents);
      const delta = money(Math.abs(payDelta));
      // A change that ends after a single pay is about that pay alone.
      return isOnePay ||
        isOncePay ||
        !isSteadyPay ||
        (scope.kind === 'until' && changed.length === 1)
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
        : getEased(subject.name);
    if (subject === null || own === null || ownDelta === 0)
      return WORDS.split(date);
    const isFull =
      own.afterCents === 0 && first.fullIds?.includes(subject.itemId);
    const uneven = isOnePay || isFull ? null : getUneven(subject.name);
    if (uneven !== null) return uneven;
    if (own.beforeCents === 0)
      return WORDS.starts(
        subject.name,
        money(own.afterCents),
        date,
        isOnePay,
        every,
      );
    if (isFull)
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
  const billDays = billsShort.flatMap(([, bill]) =>
    bill.open.flatMap(({ dueOn }) => (dueOn === undefined ? [] : [dueOn])),
  );
  const shortDaysOn = [...billDays, ...(shortPay ? [shortPay.on] : [])];
  const shortOn = shortDaysOn.length > 0 ? Math.min(...shortDaysOn) : null;
  const getShortLine = () => {
    const on = shortOn === null ? null : formatDateOrdinalUTC(shortOn);
    const wasShort =
      lineShort.length === 0 &&
      billsShort.every(([, bill]) => bill.beforeCents);
    if (wasShort && billsShort.length === 1) {
      const [[, bill]] = billsShort;
      return WORDS.shortGrows(
        shortNames[0],
        money(bill.beforeCents),
        money(bill.afterCents),
        on,
      );
    }
    return WORDS.short(
      money(shortCents),
      shortNames.length === 1 && shortNames[0] === subject?.name
        ? null
        : nameShort(shortNames),
      on,
      wasShort,
    );
  };
  const getRest = () => {
    // The lead already gave this figure.
    if (shortCents > 0 && !(shortCents === shorter && shortPay === first))
      return getShortLine();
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
    const mine = subject
      ? lines.find((row) =>
          pay.effect.lines.some(
            (line) => line.key === row.id && line.itemId === subject.itemId,
          ),
        )
      : undefined;
    const others = lines.filter((row) => row.id !== mine?.id);
    const giver = others.find((row) => row.afterCents < row.beforeCents);
    const ordered = [
      ...(mine ? [mine] : []),
      ...(giver ? [giver] : []),
      ...others.filter((row) => row !== giver),
    ].map((row) => ({
      name: row.name,
      figure: toFigure(row.beforeCents, row.afterCents),
    }));
    const shorts = getShortEntries(pay, items, subjectId);
    const withShorts = [
      ...ordered.map((line) => {
        const short = shorts.find(({ name }) => name === line.name);
        return short
          ? {
              ...line,
              figure: `${line.figure}, ${WORDS.shortBy(money(short.cents), short.isMore)}`,
            }
          : line;
      }),
      ...shorts
        .filter(({ name }) => !ordered.some((line) => line.name === name))
        .map(({ name, cents, isMore }) => ({
          name,
          figure: WORDS.shortBy(money(cents), isMore),
        })),
    ];
    const told =
      withShorts.length === 0
        ? [{ name: WORDS.payName, figure: money(pay.effect.moneyAfterCents) }]
        : withShorts;
    return {
      lines: told.slice(0, LINES_SHOWN),
      more: told.slice(LINES_SHOWN),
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

  const isPayChange = subject === null && payDelta !== 0;
  const isCovered = !isMustShort && !isNewlyShort && billShortCents === 0;
  const moving = changed.filter(
    (pay) =>
      toRows(pay, items).length > 0 ||
      isPayMoved(pay) ||
      shortDays.includes(pay),
  );
  const lastMovedOn = Math.max(...moving.map((pay) => pay.on));
  // The walk stops at its cap, past which nothing is known.
  const isOver =
    scope.kind === 'onward' &&
    !isPayChange &&
    pays.length < MAX_PREVIEW_DAYS &&
    (standing?.payOns ?? []).filter((on) => on > lastMovedOn).length >=
      QUIET_PAYS_ENDED;
  const getAfter = () => {
    if (isOnePay || isOncePay) return null;
    if (scope.kind === 'until')
      return WORDS.through(formatDateOrdinalUTC(scope.lastOn));
    if (!isOver) return WORDS.everyAfter;
    return subject && items[subject.itemId]?.isBill && ownDelta > 0
      ? WORDS.coversNext(subject.name, null)
      : null;
  };

  // A pay that carries the amount some other way shows no line of its own.
  const askedRow =
    subject !== null &&
    asked !== null &&
    asked.beforeCents !== asked.afterCents &&
    ownDelta === 0
      ? {
          id: subject.itemId,
          name: subject.name,
          note: WORDS.setToGet,
          ...asked,
        }
      : null;
  const isAllSafe = shortCents === 0 && !isNewlyShort;
  const dueLater = shortCents - (dueNow?.cents ?? 0);

  const lead = getLead();
  const getPayRest = () => (shortCents > 0 ? getShortLine() : WORDS.playsOut);
  const rest = isPayChange ? getPayRest() : getRest();
  return {
    sentence: rest ? `${lead} ${rest}` : lead,
    gives: isPayChange
      ? []
      : [
          ...(askedRow ? [askedRow] : []),
          ...listed.filter((row) => row.beforeCents !== row.afterCents),
        ],
    plays: isPayChange
      ? getPlays(first, items, {
          shortCents,
          shortNames,
          isCovered,
          freeNowCents,
        })
      : null,
    pays: isOnePay ? [] : getPayRows(moving.slice(0, PAYS_SHOWN)),
    after:
      askedRow && moving.length > 0
        ? WORDS.otherPaysSame(askedRow.name)
        : getAfter(),
    paysCaption: askedRow || isOncePay ? WORDS.paysThatChange : null,
    safe:
      isPayChange || !isAllSafe
        ? []
        : [
            ...(isMustHit || !isCovered ? [] : [WORDS.essentialsSafe]),
            ...(hasGoal && !isGoalHit ? [WORDS.goalsSafe] : []),
            ...(isFreeSame ? [WORDS.freeSame] : []),
          ],
    goalsBehind,
    shortCents,
    cantGetOn: subject !== null && shorter > 0 ? first.on : null,
    shortNames,
    isShortOnce:
      shortDays.length === 1 &&
      [...billDays, shortDays[0].on].every((on) => on === shortOn),
    shortOn,
    coverCents: Math.max(0, dueLater),
    takeCents,
    laterTakeCents:
      laterRise > 0 && laterRise < billTake ? lineShortCents + laterRise : null,
    billTakeCents: billTake,
    billTakeItemId: openBills.length === 1 ? openBills[0][0] : null,
    dueNow,
    isHidden,
  };
}
