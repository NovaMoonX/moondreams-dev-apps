import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  CircleCheck,
  CircleDashed,
  CircleSlash,
  TrendingDown,
  TriangleAlert,
  Wallet,
} from 'lucide-react';

import SensitiveValue from '@/components/SensitiveValue';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { useAppSelector } from '@/store';
import ItemRow from '@apps/runway/components/ItemRow';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { useUntickedCount } from '@apps/runway/screens/days/payday/useTodoCount';
import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { effectiveStance, pick } from '@apps/runway/engine/stance';
import {
  DAY_STATUS_LABELS,
  DAYS_WORDS,
  MOVE_WORDS,
  NEEDS_LOOK_WORDS,
} from '@apps/runway/constants';
import {
  getDayOutcome,
  describePayEnding,
  getUnpaidFromPay,
} from '@apps/runway/utils/dayOutcome';
import { getPayShortCents } from '@apps/runway/utils/paydaySteps';
import { getOldestLate } from '@apps/runway/utils/billFill';
import {
  selectComingDays,
  selectEffectiveSplit,
  selectHistorySplitsByDay,
  selectSplitsByDay,
  selectProposedRecord,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import { type ListedDay } from '@apps/runway/engine/depositDays';

const monthFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  timeZone: 'UTC',
});
const weekdayFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  timeZone: 'UTC',
});

const SETTLED_MARKS = {
  late: TriangleAlert,
  unticked: CircleDashed,
  plain: Wallet,
  done: CircleCheck,
  short: TriangleAlert,
  light: TrendingDown,
};

const getStatusLabel = (day: ListedDay) => {
  if (day.status === 'confirmed') return DAY_STATUS_LABELS.confirmed;
  return day.isOverdue ? DAY_STATUS_LABELS.overdue : null;
};

interface IncomeDayCardProps {
  day: ListedDay;
  /** What the plan leaves short on this day, in order; they become one warning line in the detail's place. */
  shorts?: { name: string; shortBy: number }[];
  /** The next pay's uncovered shortfall, said instead of the lines'. */
  totalShort?: number;
  /** False under a heading of past pays: a confirmed one then says how it ended. */
  isConfirmedShown?: boolean;
  /** The days of the list this row is in: a late bill is told on only one of them. */
  listedPays?: readonly ListedDay[];
  /** One phrase in place of the weekday line. */
  phrase?: string;
  /** Words that lead the detail line ("Next income day"). */
  lead?: string;
  /** False where the figure is the person's own answer and nothing can show it. */
  isPrivate?: boolean;
  /** Left out, the row is only information. */
  onOpen?: () => void;
}

function DayRow({
  day,
  shorts = [],
  totalShort,
  isConfirmedShown = true,
  listedPays = [],
  phrase,
  lead,
  isPrivate = true,
  untickedCount,
  onOpen,
}: IncomeDayCardProps & { untickedCount: number }) {
  const { isHidden } = useValuesHidden();
  const stance = effectiveStance(
    useAppSelector(selectStance),
    day.stanceOverride,
  );
  const record = useAppSelector((state) =>
    day.status === 'confirmed' ? selectEffectiveSplit(state, day.dayKey) : null,
  );
  const proposed = useAppSelector((state) =>
    day.status === 'confirmed' && !isConfirmedShown
      ? selectProposedRecord(state, day.dayKey)
      : null,
  );
  const items = useAppSelector((state) => state.runway.items);
  const billFacts = useBillFillFacts(todayAsUtcDate(), null);
  const comingDays = useAppSelector((state) =>
    selectComingDays(state, todayAsUtcDate()),
  );
  const splits = useAppSelector(selectSplitsByDay);
  const olderSplits = useAppSelector(selectHistorySplitsByDay);
  const isSkipped = day.status === 'notArrived';
  const plannedCents = pick(stance, day.amount, 'income');
  const cents = isSkipped ? 0 : (record?.arrivedCents ?? plannedCents);
  const isRanged =
    day.status === 'coming' && day.amount.lowCents !== day.amount.highCents;
  const getOutcome = () => {
    if (!record) return null;
    const billIds = new Set(
      items.flatMap((item) => (item.kind === 'bill' ? [item.id] : [])),
    );
    const { hasUnpaid, lateNames } = getUnpaidFromPay(
      day,
      record.lines,
      billIds,
      billFacts,
      listedPays.flatMap(({ dayKey, on }) => {
        const split = splits.get(dayKey) ?? olderSplits.get(dayKey);
        return split ? [{ dayKey, on, lines: split.lines }] : [];
      }),
    );
    const late =
      lateNames.length === 0
        ? null
        : DAYS_WORDS.billsLate(lateNames[0], lateNames.length);
    const outcome = getDayOutcome({
      expectedCents: proposed?.payload.expectedCents ?? null,
      arrivedCents: record.arrivedCents,
      freeToSpendCents: record.freeToSpendCents,
      lines: record.lines,
      proposedLines: proposed?.payload.lines ?? [],
      freeName: MOVE_WORDS.freeToSpend,
      billIds,
      shortCents: getPayShortCents(
        { payOn: day.on, lines: record.lines },
        billIds,
        comingDays,
        billFacts,
      ),
    });
    const ending = describePayEnding({
      outcome,
      late,
      isAnyLate: [...billIds].some(
        (id) => getOldestLate(id, billFacts) !== null,
      ),
      untickedCount,
      hasUnpaid,
      isHidden,
    });
    return {
      text: ending.text,
      Mark: SETTLED_MARKS[ending.mark],
      isWarning: ending.mark === 'short' && !isHidden,
    };
  };
  const getEnding = () => {
    if (isConfirmedShown) return null;
    if (isSkipped) {
      return {
        text: DAYS_WORDS.skippedWas(formatCentsShort(plannedCents)),
        Mark: CircleSlash,
      };
    }
    return getOutcome();
  };
  const ending = getEnding();
  const getStatusText = () => {
    if (ending) return ending.text;
    if (isSkipped) {
      return DAYS_WORDS.skippedWas(formatCentsShort(plannedCents));
    }
    return day.status === 'confirmed' && !isConfirmedShown
      ? null
      : getStatusLabel(day);
  };
  const statusLabel = getStatusText();
  const title = day.sourceName ?? day.payLineName;
  const plain = [
    lead ?? weekdayFormatter.format(day.on),
    day.sourceName ? day.payLineName : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const [firstShort] = shorts;
  const shortFigure = firstShort ? formatCentsShort(firstShort.shortBy) : '';
  const totalFigure = formatCentsShort(totalShort ?? 0);
  const getNote = () => {
    if (totalShort !== undefined)
      return totalShort > 0 ? DAYS_WORDS.short(totalFigure) : undefined;
    if (!firstShort) return undefined;
    return shorts.length === 1
      ? `${firstShort.name} ${shortFigure} short`
      : `${shorts.length} short, ${firstShort.name} ${shortFigure}`;
  };
  const note = getNote();
  // Hidden, a coming day's warning is neutral like every other.
  const isQuietShort = note !== undefined && isHidden;
  const getWarningLine = () => {
    if (note === undefined || isHidden) return undefined;
    if (totalShort !== undefined)
      return <SensitiveValue>{DAYS_WORDS.short(totalFigure)}</SensitiveValue>;
    return shorts.length === 1 ? (
      <>
        {firstShort.name} <SensitiveValue>{`${shortFigure} `}</SensitiveValue>
        short
      </>
    ) : (
      <>
        {shorts.length} short
        <span className='max-[359px]:hidden'>
          {' · '}
          {firstShort.name} <SensitiveValue>{shortFigure}</SensitiveValue>
        </span>
      </>
    );
  };
  const warningLine = getWarningLine();
  const detail = note ?? statusLabel ?? phrase ?? plain;
  const amount = formatCents(cents);

  return (
    <ItemRow
      name={title}
      leading={
        <span
          className='border-border bg-background flex size-10 shrink-0 flex-col items-center justify-center rounded-xl border text-center'
          aria-hidden='true'
        >
          <span className='text-muted-foreground text-[10px] leading-3 font-semibold uppercase'>
            {monthFormatter.format(day.on)}
          </span>
          <span className='text-base leading-5 font-semibold tabular-nums'>
            {new Date(day.on).getUTCDate()}
          </span>
        </span>
      }
      detail={warningLine || isQuietShort ? undefined : detail}
      detailNode={
        isQuietShort ? (
          <span className='text-muted-foreground flex items-start gap-1.5 text-sm'>
            <TriangleAlert
              className='mt-0.5 size-3.5 shrink-0'
              aria-hidden='true'
            />
            {NEEDS_LOOK_WORDS.short}
          </span>
        ) : ending && !warningLine && !note ? (
          <span
            className={join(
              'flex items-start gap-1.5 text-sm',
              'isWarning' in ending && ending.isWarning
                ? 'text-(--runway-warning-ink)'
                : 'text-muted-foreground',
            )}
          >
            <ending.Mark
              className='mt-0.5 size-3.5 shrink-0'
              aria-hidden='true'
            />
            <span className='min-w-0 text-pretty'>
              {isPrivate ? <MaskedText>{ending.text}</MaskedText> : ending.text}
            </span>
          </span>
        ) : undefined
      }
      warningLine={warningLine}
      figure={amount}
      hiddenAriaLabel={`${formatDateOrdinalUTC(day.on)}, ${title}. Amount hidden.${onOpen ? ' Open this day' : ''}`}
      ariaLabel={`${formatDateOrdinalUTC(day.on)}, ${[title, detail].filter(Boolean).join(', ')}, ${formatCents(cents)}${isRanged ? ' planned' : ''}.${onOpen ? ' Open this day' : ''}`}
      isPrivate={isPrivate}
      onOpen={onOpen}
    />
  );
}

function SettledDayRow(props: IncomeDayCardProps) {
  return <DayRow {...props} untickedCount={useUntickedCount(props.day)} />;
}

/** One income day as a row: the date, where it comes from, one line and the take-home amount; it opens that day. */
function IncomeDayCard(props: IncomeDayCardProps) {
  return props.day.status === 'confirmed' &&
    props.isConfirmedShown === false ? (
    <SettledDayRow {...props} />
  ) : (
    <DayRow {...props} untickedCount={0} />
  );
}

export default IncomeDayCard;
