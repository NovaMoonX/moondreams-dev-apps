import { useState } from 'react';
import { Eye } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import HelpTip from '@/components/HelpTip';
import { PillGroup } from '@/components/PillGroup';
import TrendLineChart, { type TrendPoint } from '@/components/TrendLineChart';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { getNiceMoneyAxis } from '@/utils/chartUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatAxisCentsShort, formatCents } from '@/utils/moneyUtils';
import {
  MONEY_CHART_MIN_DAYS,
  MONEY_CHART_WORDS,
} from '@apps/runway/constants';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import type { MoneyPoint, MoneyRange } from '@apps/runway/engine/moneyHistory';
import { useMoneySeries } from '@apps/runway/hooks/useMoneySeries';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectIsLedgerReady } from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly } from '@apps/runway/types';

const RANGE_LABELS: Record<MoneyRange, string> = {
  '1m': '1M',
  '6m': '6M',
  '1y': '1Y',
  all: 'All',
};

const RANGE_NAMES: Record<MoneyRange, string> = {
  '1m': 'The last month',
  '6m': 'The last six months',
  '1y': 'The last year',
  all: 'Since you started',
};

function describeChange(first: number, last: number, sinceText: string) {
  const change = last - first;
  if (change === 0) return `${MONEY_CHART_WORDS.same} ${sinceText}`;
  const word = change > 0 ? MONEY_CHART_WORDS.up : MONEY_CHART_WORDS.down;
  return `${word} ${formatCents(Math.abs(change))} ${sinceText}`;
}

interface MoneyChartProps {
  today: DateOnly;
  lookahead: Lookahead | null;
}

function MoneyChart({ today, lookahead }: MoneyChartProps) {
  const balances = useAppSelector(selectBalances);
  const isLedgerReady = useAppSelector(selectIsLedgerReady);
  const [range, setRange] = useState<MoneyRange>('all');
  const [reading, setReading] = useState<TrendPoint | null>(null);
  const { isHidden, toggle } = useValuesHidden();
  const series = useMoneySeries(range, today, lookahead);
  const pick = (point: MoneyPoint) => point.allCents;
  const isKnown = balances.isStarted && balances.hasMoney;
  const history = series.history ?? [];
  const isYoung = series.spanDays < MONEY_CHART_MIN_DAYS;
  const hasChart = isLedgerReady && isKnown && !isYoung && history.length >= 2;
  const now = history.at(-1) ?? null;
  const ahead = series.ahead.slice(1);
  const data: TrendPoint[] = [
    ...history.map((point, index) => ({
      x: point.on,
      y: pick(point),
      ...(index === history.length - 1 && ahead.length > 0
        ? { y2: pick(point) }
        : {}),
    })),
    ...ahead.map((point) => ({ x: point.on, y: null, y2: pick(point) })),
  ];
  const values = data.flatMap((point) =>
    [point.y, point.y2].filter((entry): entry is number => entry != null),
  );
  const axis = getNiceMoneyAxis(
    Math.min(...values, 0),
    Math.max(...values, 0),
    3,
  );
  const lowest = ahead.reduce<MoneyPoint | null>(
    (low, point) => (low === null || pick(point) <= pick(low) ? point : low),
    null,
  );
  const end = ahead.at(-1) ?? null;
  const hasLowest =
    lowest !== null &&
    now !== null &&
    pick(now) - pick(lowest) >= (axis.domain[1] - axis.domain[0]) / 10 &&
    lowest.on !== end?.on;
  const formatDay = (x: number) =>
    x === today ? MONEY_CHART_WORDS.today : formatDateOrdinalUTC(x);
  const sinceText =
    series.range === 'all' && !series.isPartial
      ? MONEY_CHART_WORDS.sinceStart
      : `${MONEY_CHART_WORDS.since} ${formatDateOrdinalUTC(history[0]?.on ?? today)}`;
  const getNote = () => {
    if (reading !== null) {
      return reading.x > today
        ? `${MONEY_CHART_WORDS.expected} ${formatDateOrdinalUTC(reading.x)}`
        : `${MONEY_CHART_WORDS.on} ${formatDay(reading.x)}`;
    }
    if (isHidden || !hasChart || now === null) return MONEY_CHART_WORDS.today;
    return describeChange(pick(history[0]), pick(now), sinceText);
  };

  if (!isKnown) return null;
  const help = [
    MONEY_CHART_WORDS.allHelp,
    hasChart && ahead.length > 0 ? MONEY_CHART_WORDS.aheadHelp : null,
    hasChart && series.endsOn !== null
      ? MONEY_CHART_WORDS.endsHelp(formatDateOrdinalUTC(series.endsOn))
      : null,
  ].filter((entry): entry is string => entry !== null);
  const readCents = reading === null ? null : (reading.y ?? reading.y2 ?? null);

  return (
    <section
      aria-label={MONEY_CHART_WORDS.overTime}
      className='bg-card border-border space-y-3 rounded-2xl border p-4'
    >
      <div>
        <div className='flex items-center justify-between gap-2'>
          <h3 className='font-semibold'>{MONEY_CHART_WORDS.overTime}</h3>
          <HelpTip title={MONEY_CHART_WORDS.overTime}>
            {help.map((entry) => (
              <p key={entry}>{entry}</p>
            ))}
          </HelpTip>
        </div>
        {!isHidden && hasChart && (
          <p className='text-muted-foreground text-sm'>
            {readCents !== null && `${formatCents(readCents)} · `}
            {getNote()}
          </p>
        )}
      </div>
      {isHidden ? (
        <Button
          variant='tertiary'
          size='sm'
          className='-ml-2 h-auto gap-1.5 py-1 text-sm font-normal'
          onClick={toggle}
        >
          <Eye className='h-4 w-4' aria-hidden='true' />
          {MONEY_CHART_WORDS.hidden}
        </Button>
      ) : !hasChart ? (
        <p className='text-muted-foreground text-sm'>
          {MONEY_CHART_WORDS.young}
        </p>
      ) : (
        <div
          role='img'
          aria-label={`${MONEY_CHART_WORDS.all}, ${RANGE_NAMES[series.range].toLowerCase()}: ${getNote()}.${end === null ? '' : ` ${MONEY_CHART_WORDS.expected} ${formatCents(pick(end))} on ${formatDateOrdinalUTC(end.on)}.`}`}
          className='-mr-3'
        >
          <TrendLineChart
            isSoft
            isSecondaryAhead
            className={
              hasLowest
                ? 'h-44 [@media(max-height:600px)]:h-40'
                : 'h-36 [@media(max-height:600px)]:h-28'
            }
            // The words sit above the plot: a callout row for the lowest point over a row for Today.
            labelStripPx={ahead.length === 0 ? undefined : hasLowest ? 58 : 20}
            data={data}
            seriesLabel={MONEY_CHART_WORDS.all}
            secondaryLabel={
              ahead.length > 0 ? MONEY_CHART_WORDS.expected : undefined
            }
            curve='linear'
            hasDots={false}
            formatX={formatDay}
            formatY={formatAxisCentsShort}
            yDomain={axis.domain}
            yTicks={axis.ticks}
            dividers={
              ahead.length > 0
                ? [
                    {
                      x: today,
                      label: MONEY_CHART_WORDS.today,
                      labelAt: 'top',
                    },
                  ]
                : undefined
            }
            markers={
              hasLowest && lowest !== null && reading === null
                ? [
                    {
                      x: lowest.on,
                      y: pick(lowest),
                      label: `${MONEY_CHART_WORDS.lowest} ${formatAxisCentsShort(pick(lowest))} · ${formatDay(lowest.on)}`,
                      side: 'left',
                    },
                  ]
                : undefined
            }
            onRead={setReading}
          />
        </div>
      )}
      {series.ranges.length > 1 && !isHidden && hasChart && (
        <div className='flex min-w-0 items-center gap-2'>
          <span className='text-muted-foreground text-xs'>
            {MONEY_CHART_WORDS.past}
          </span>
          <PillGroup
            isThin
            label={MONEY_CHART_WORDS.range}
            options={series.ranges.map((entry) => ({
              value: entry,
              label: RANGE_LABELS[entry],
              ariaLabel: RANGE_NAMES[entry],
            }))}
            value={series.range}
            onChange={(next) => {
              setReading(null);
              setRange(next);
            }}
          />
        </div>
      )}
    </section>
  );
}

export default MoneyChart;
