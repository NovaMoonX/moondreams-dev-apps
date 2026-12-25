import { useId, useRef } from 'react';

import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceDot,
  ReferenceArea,
  ReferenceLine,
  useIsTooltipActive,
  usePlotArea,
  useXAxisScale,
  useYAxisScale,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface TrendPoint {
  x: number;
  /** Null leaves a gap in the main line, for a stretch only the second line covers. */
  y: number | null;
  /** A second line to compare against; drawn only when `secondaryLabel` is set. */
  y2?: number | null;
}

interface TrendLineChartProps {
  data: TrendPoint[];
  yLabel?: string;
  formatX?: (value: number) => string;
  formatY?: (value: number) => string;
  /** Full-precision text for the readout, when axis ticks are rounded; defaults to `formatY`. */
  formatValue?: (value: number) => string;
  emptyLabel?: string;
  /** Names the `y2` line, dashed and muted beside the main one. */
  secondaryLabel?: string;
  /** Fixes the y-axis so a changing series visibly moves instead of re-scaling to fit; `yTicks` are its labelled values. */
  yDomain?: [number, number];
  yTicks?: number[];
  /** Labelled x values, when the default spacing would put one beside a divider. */
  xTicks?: number[];
  /** Faint vertical guides, such as where the past ends; a label sits at the top or bottom of its line. */
  dividers?: { x: number; label: string; labelAt?: 'top' | 'bottom' }[];
  /** A faintly shaded stretch of the x-axis with its own label. */
  band?: { x1: number; x2: number; label: string };
  /** A small dot on the line with a callout and arrow, always visible, such as where it crosses a guide. */
  markers?: ChartMarker[];
  /** A horizontal guide, such as break even at 0. */
  referenceY?: { value: number; label: string };
  /** Short names for the compact readout (it must fit a 320px plot); default to the full labels. */
  readoutLabels?: { main?: string; secondary?: string };
  /** Names the main line in the tooltip when the axis carries no title. */
  seriesLabel?: string;
  /** `linear` for a series that steps, where a smoothed curve would overshoot. */
  curve?: 'monotone' | 'linear';
  /** A quiet, rounded look: no grid or axis lines, a soft fill under the line, few ticks and an end dot. */
  isSoft?: boolean;
  /** Leaves a strip above the plot for the readout, so it never covers the guide line, a marker or the series. */
  isReadoutAbove?: boolean;
  /** Names the guide line on the soft look, under the line at its left end. */
  referenceLabelSoft?: boolean;
  /** Sizes the chart box. */
  className?: string;
  /** Dots on every point; off for a dense series. */
  hasDots?: boolean;
  /** Hands the point under the finger or pointer to the caller (null when it lifts) in place of the readout, for a screen that shows it in its own figure. */
  onRead?: (point: TrendPoint | null) => void;
  /** The `y2` line carries the main one on into what is expected, so it takes the series colour, dotted. */
  isSecondaryAhead?: boolean;
  /** Pixels kept above the plot for the dividers' words and the markers' callouts, so neither can cover the line or a dot. */
  labelStripPx?: number;
}

export interface ChartMarker {
  x: number;
  y: number;
  label: string;
  /** Which way the callout extends from the dot (always above it); it flips when that side has no room. */
  side?: 'left' | 'right';
  /** A hollow dot, to tell a second marker from the first. */
  isHollow?: boolean;
}

/** The series colour: an app may set `--chart-line` for every chart it draws; the primary otherwise. */
const LINE = 'var(--chart-line, var(--color-primary))';

const CALLOUT_HEIGHT = 22;
const CALLOUT_ARROW = 6;
const ARROW_HALF = 5;
const CALLOUT_LIFT = 24;
const CALLOUT_LINE = 14;
const END_DOT_RADIUS = 6;
const STRIP_WORD_ROW = 20;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const isOverlapping = (a: Box, b: Box) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

const getDotBox = (x: number, y: number): Box => ({
  x: x - END_DOT_RADIUS - 2,
  y: y - END_DOT_RADIUS - 2,
  width: END_DOT_RADIUS * 2 + 4,
  height: END_DOT_RADIUS * 2 + 4,
});

/** Where a marker's callout sits inside the plot: above its dot, unless that covers the end dot. */
function placeCallout({
  cx,
  cy,
  label,
  side,
  plot,
  endDot,
  isAbove = false,
}: {
  cx: number;
  cy: number;
  label: string;
  side: 'left' | 'right';
  plot: Box;
  endDot: { x: number; y: number } | null;
  isAbove?: boolean;
}) {
  const getWidth = (text: string) => text.length * 6 + 20;
  // Above the plot the strip over the y-axis is free too.
  const left = isAbove ? 2 : plot.x + 2;
  const right = plot.x + plot.width - 2;
  const lines = getWidth(label) > right - left ? label.split(' · ') : [label];
  const width = Math.max(...lines.map(getWidth));
  const height = CALLOUT_HEIGHT + (lines.length - 1) * CALLOUT_LINE;
  const lean = ARROW_HALF + 1;
  const leftX = cx - width + lean;
  const rightX = cx - lean;
  const preferred = side === 'left' ? leftX : rightX;
  const other = side === 'left' ? rightX : leftX;
  const fits = (x: number) => x >= left && x + width <= right;
  const isPreferred = fits(preferred);
  const x = Math.max(
    left,
    Math.min(
      isPreferred ? preferred : fits(other) ? other : leftX,
      right - width,
    ),
  );
  // Off its safe side, the box rides higher on a longer pointer so a line rising beneath it stays visible.
  const arrowLength = CALLOUT_ARROW + (isPreferred ? 0 : CALLOUT_LIFT);
  const above = Math.max(plot.y, cy - arrowLength - 4 - height);
  const dots = endDot ? [getDotBox(endDot.x, endDot.y), getDotBox(cx, cy)] : [];
  const isClear = (y: number) =>
    y >= plot.y &&
    y + height <= plot.y + plot.height &&
    !dots.some((dot) => isOverlapping({ x, y, width, height }, dot));
  const isEndCovered =
    endDot !== null &&
    isOverlapping(
      { x, y: above, width, height },
      getDotBox(endDot.x, endDot.y),
    );
  const y = !isEndCovered
    ? above
    : ([
        endDot.y - END_DOT_RADIUS - 3 - height,
        endDot.y + END_DOT_RADIUS + 3,
        cy + CALLOUT_ARROW + 4,
      ].find(isClear) ?? above);
  return isAbove
    ? {
        x,
        y: plot.y - STRIP_WORD_ROW - height,
        width,
        height,
        lines,
        isBelow: false,
      }
    : { x, y, width, height, lines, isBelow: y > cy };
}

/** A small dot with a label above it and an arrow pointing at the dot, kept inside the plot. It leans left or right so two callouts can sit side by side; a rising line leaves the up-left of a point clear, so left is the safer side. */
function MarkerCallout({
  cx,
  cy,
  label,
  side = 'left',
  isHollow = false,
  endPoint,
  isAbove,
}: {
  cx?: number;
  cy?: number;
  label: string;
  side?: 'left' | 'right';
  isHollow?: boolean;
  endPoint: TrendPoint | null;
  isAbove: boolean;
}) {
  const plot = usePlotArea();
  const isTooltipActive = useIsTooltipActive();
  const endDot = useDotPosition(endPoint);
  if (cx === undefined || cy === undefined || !plot) return null;

  const box = placeCallout({ cx, cy, label, side, plot, endDot, isAbove });
  const base = box.isBelow ? box.y + 0.5 : box.y + box.height - 0.5;
  const tip = box.isBelow ? cy + 4 : cy - 4;
  const arrowX = Math.max(box.x + 8, Math.min(cx, box.x + box.width - 8));
  // A box lifted far off its dot gets a hairline: a filled pointer that long reads as data.
  const isFar =
    isAbove || Math.abs(tip - base) > CALLOUT_ARROW + CALLOUT_LIFT + 1;
  const dot = (
    <circle
      cx={cx}
      cy={cy}
      r={4.5}
      fill={isHollow ? 'var(--color-popover)' : LINE}
      stroke={isHollow ? LINE : 'var(--color-popover)'}
      strokeWidth={2}
    />
  );
  // The readout takes the same strip while a point is being read, so the callout steps aside.
  if (isTooltipActive) return <g pointerEvents='none'>{dot}</g>;

  return (
    <g pointerEvents='none'>
      <rect
        x={box.x}
        y={box.y}
        width={box.width}
        height={box.height}
        rx={CALLOUT_HEIGHT / 2}
        fill='var(--color-popover)'
        stroke='var(--color-border)'
      />
      {isFar ? (
        <line
          x1={arrowX}
          y1={base}
          x2={cx}
          y2={box.isBelow ? cy + 5 : cy - 5}
          stroke='var(--color-muted-foreground)'
          strokeOpacity={0.5}
        />
      ) : (
        <>
          <path
            d={`M${arrowX - ARROW_HALF},${base} L${arrowX},${tip} L${arrowX + ARROW_HALF},${base} Z`}
            fill='var(--color-popover)'
            stroke='var(--color-border)'
            strokeLinejoin='round'
          />
          <rect
            x={arrowX - ARROW_HALF - 0.5}
            y={box.isBelow ? box.y - 0.5 : box.y + box.height - 2}
            width={ARROW_HALF * 2 + 1}
            height={2.5}
            fill='var(--color-popover)'
          />
        </>
      )}
      <text
        textAnchor='middle'
        fontSize={11}
        fontWeight={500}
        fill='var(--color-popover-foreground)'
      >
        {box.lines.map((line, index) => (
          <tspan
            key={line}
            x={box.x + box.width / 2}
            y={box.y + CALLOUT_HEIGHT / 2 + 4 + index * CALLOUT_LINE}
          >
            {line}
          </tspan>
        ))}
      </text>
      {dot}
    </g>
  );
}

function useDotPosition(point: TrendPoint | null) {
  const xScale = useXAxisScale();
  const yScale = useYAxisScale();
  const x = point === null ? undefined : xScale?.(point.x);
  const y = point?.y == null ? undefined : yScale?.(point.y);
  return x === undefined || y === undefined ? null : { x, y };
}

/** A vertical guide whose word gives way to a marker's callout; the line stays. */
function DividerLine({
  divider,
  markers,
  endPoint,
  isAbove,
}: {
  divider: { x: number; label: string; labelAt?: 'top' | 'bottom' };
  markers: readonly ChartMarker[];
  endPoint: TrendPoint | null;
  isAbove: boolean;
}) {
  const plot = usePlotArea();
  const xScale = useXAxisScale();
  const yScale = useYAxisScale();
  const isTooltipActive = useIsTooltipActive();
  const endDot = useDotPosition(endPoint);
  const isAtBottom = divider.labelAt === 'bottom';
  const isWordCovered = () => {
    const at = xScale?.(divider.x);
    if (!plot || !yScale || at === undefined || isTooltipActive) return false;
    const width = divider.label.length * 6;
    const word = {
      x: isAtBottom ? at - 5 - width : at + 3,
      y: isAtBottom ? plot.y + plot.height - 15 : plot.y + 5,
      width,
      height: 10,
    };
    return markers.some((marker) => {
      const cx = xScale?.(marker.x);
      const cy = yScale(marker.y);
      if (cx === undefined || cy === undefined) return false;
      const { side = 'left', label } = marker;
      return isOverlapping(
        placeCallout({ cx, cy, label, side, plot, endDot }),
        word,
      );
    });
  };

  const getLabel = () => {
    // Left of the guide: a callout's pointer only ever comes down to the right of it.
    if (isAbove) {
      return ({ viewBox }: { viewBox?: { x?: number; y?: number } }) => (
        <text
          x={(viewBox?.x ?? 0) - 4}
          y={(viewBox?.y ?? 0) - 9}
          textAnchor='end'
          fontSize={10}
          fill='var(--color-muted-foreground)'
        >
          {divider.label}
        </text>
      );
    }
    if (isWordCovered()) return undefined;
    return {
      value: divider.label,
      position: isAtBottom
        ? ('insideBottomRight' as const)
        : ('insideTopLeft' as const),
      fill: 'var(--color-muted-foreground)',
      fontSize: 10,
      stroke: 'var(--color-popover)',
      strokeWidth: 4,
      paintOrder: 'stroke',
    };
  };

  return (
    <ReferenceLine
      x={divider.x}
      stroke='var(--color-muted-foreground)'
      strokeOpacity={0.35}
      strokeWidth={1}
      label={getLabel()}
    />
  );
}

function TrendLineChart({
  data,
  yLabel,
  formatX = (value) =>
    new Date(value).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    }),
  formatY = (value) => String(value),
  formatValue,
  emptyLabel = 'Not enough data yet to chart a trend.',
  secondaryLabel,
  referenceY,
  yDomain,
  yTicks,
  xTicks,
  markers,
  dividers,
  band,
  hasDots = true,
  seriesLabel,
  readoutLabels,
  curve = 'monotone',
  className = 'h-64',
  isSoft = false,
  isReadoutAbove = false,
  referenceLabelSoft = false,
  onRead,
  isSecondaryAhead = false,
  labelStripPx,
}: TrendLineChartProps) {
  const fillId = `trend-soft-fill-${useId().replace(/:/g, '')}`;
  const touchedAt = useRef(0);
  const isTouching = useRef(false);
  if (data.length < 2) {
    return (
      <p className='text-muted-foreground py-8 text-center text-sm'>
        {emptyLabel}
      </p>
    );
  }

  const sorted = [...data].sort((left, right) => left.x - right.x);
  const last =
    sorted.filter((point) => point.y !== null).at(-1) ??
    sorted[sorted.length - 1];
  const tickStyle = {
    fill: 'var(--color-muted-foreground)',
    fontSize: isSoft ? 11 : 12,
  };

  const firstX = sorted[0].x;
  const lastX = sorted[sorted.length - 1].x;
  // A date at either end of the plot is anchored inward at its own point (the chart nudges an end label to centre it), so it never runs past the chart's edge.
  const renderSoftTick = ({
    x,
    y,
    payload,
  }: {
    x: number | string;
    y: number | string;
    payload: { value: unknown; coordinate?: number };
  }) => (
    <text
      x={
        payload.value === firstX || payload.value === lastX
          ? (payload.coordinate ?? x)
          : x
      }
      y={y}
      dy='0.71em'
      textAnchor={
        payload.value === firstX
          ? 'start'
          : payload.value === lastX
            ? 'end'
            : 'middle'
      }
      {...tickStyle}
    >
      {formatX(Number(payload.value))}
    </text>
  );

  const readoutText = formatValue ?? formatY;
  const read = ({ activeTooltipIndex }: { activeTooltipIndex?: unknown }) =>
    onRead?.(
      activeTooltipIndex == null
        ? null
        : (sorted[Number(activeTooltipIndex)] ?? null),
    );
  const stopReading = () => onRead?.(null);
  // The chart reports moves a frame late and a tap ends with emulated mouse moves, either of which would pick a point again after the finger lifted.
  const readMouse = (state: { activeTooltipIndex?: unknown }) => {
    if (Date.now() - touchedAt.current > 1000) read(state);
  };
  const readTouch = (state: { activeTooltipIndex?: unknown }) => {
    if (isTouching.current) read(state);
  };
  const startTouch = () => {
    isTouching.current = true;
  };
  const stopTouch = () => {
    isTouching.current = false;
    touchedAt.current = Date.now();
    stopReading();
  };
  const renderReadout = ({
    active,
    payload,
    label,
  }: {
    active?: boolean;
    payload?: readonly { dataKey?: unknown; value?: unknown }[];
    label?: unknown;
  }) => {
    if (!active || !payload?.length) return null;

    const main = payload.find((item) => item.dataKey === 'y');
    const other = payload.find((item) => item.dataKey === 'y2');
    return (
      <div className='border-border bg-popover text-popover-foreground rounded-full border px-2.5 py-1 text-[11px] whitespace-nowrap shadow-sm'>
        <span className='font-medium'>{formatX(Number(label))}</span>
        {main && main.value != null && (
          <span>
            {' '}
            · {readoutLabels?.main ?? seriesLabel ?? yLabel}{' '}
            {readoutText(Number(main.value))}
          </span>
        )}
        {other && other.value != null && secondaryLabel && (
          <span className='text-muted-foreground'>
            {' '}
            · {readoutLabels?.secondary ?? secondaryLabel}{' '}
            {readoutText(Number(other.value))}
          </span>
        )}
      </div>
    );
  };

  return (
    <div
      data-no-swipe=''
      className={join(
        'w-full',
        isSoft && 'touch-pan-y touch-pinch-zoom',
        className,
      )}
      onTouchStartCapture={onRead ? startTouch : undefined}
      onTouchEndCapture={onRead ? stopTouch : undefined}
      onTouchCancelCapture={onRead ? stopTouch : undefined}
      onPointerUpCapture={
        onRead
          ? (event) => {
              if (event.pointerType !== 'mouse') stopTouch();
            }
          : undefined
      }
      onPointerCancelCapture={onRead ? stopTouch : undefined}
    >
      <ResponsiveContainer width='100%' height='100%'>
        <ComposedChart
          data={sorted}
          margin={{
            top: labelStripPx ?? (isReadoutAbove ? 34 : 8),
            right: isSoft ? 12 : 16,
            bottom: 0,
            left: 0,
          }}
          onMouseMove={onRead ? readMouse : undefined}
          onTouchMove={onRead ? readTouch : undefined}
          onTouchStart={onRead ? readTouch : undefined}
          onMouseLeave={onRead ? stopReading : undefined}
        >
          <defs>
            <linearGradient id={fillId} x1='0' y1='0' x2='0' y2='1'>
              <stop offset='0%' stopColor={LINE} stopOpacity={0.32} />
              <stop offset='100%' stopColor={LINE} stopOpacity={0} />
            </linearGradient>
          </defs>
          {!isSoft && (
            <CartesianGrid strokeDasharray='3 3' stroke='var(--color-border)' />
          )}
          <XAxis
            dataKey='x'
            type='number'
            domain={['dataMin', 'dataMax']}
            ticks={xTicks}
            tickFormatter={formatX}
            stroke='var(--color-muted-foreground)'
            tick={isSoft ? renderSoftTick : tickStyle}
            axisLine={!isSoft}
            tickLine={!isSoft}
            tickCount={isSoft ? 3 : undefined}
            tickMargin={isSoft ? 6 : undefined}
          />
          <YAxis
            tickFormatter={formatY}
            stroke='var(--color-muted-foreground)'
            tick={tickStyle}
            width={isSoft ? 56 : 48}
            axisLine={!isSoft}
            tickLine={!isSoft}
            tickCount={isSoft ? 3 : undefined}
            domain={yDomain}
            ticks={yTicks}
            allowDataOverflow={yDomain !== undefined}
            label={
              yLabel
                ? {
                    value: yLabel,
                    angle: -90,
                    position: 'insideLeft',
                    fill: 'var(--color-muted-foreground)',
                  }
                : undefined
            }
          />
          <Tooltip
            labelFormatter={(value) => formatX(Number(value))}
            formatter={(value, name) => [
              readoutText(Number(value)),
              name === 'y2' ? secondaryLabel : (seriesLabel ?? yLabel ?? ''),
            ]}
            separator={isSoft ? ': ' : undefined}
            isAnimationActive={isSoft ? false : undefined}
            position={isSoft ? { y: 0 } : undefined}
            wrapperStyle={isSoft ? { maxWidth: '100%' } : undefined}
            cursor={
              isSoft
                ? {
                    stroke: LINE,
                    strokeOpacity: 0.35,
                    strokeWidth: 2,
                    strokeLinecap: 'round',
                  }
                : undefined
            }
            content={onRead ? () => null : isSoft ? renderReadout : undefined}
            contentStyle={{
              background: 'var(--color-popover)',
              color: 'var(--color-popover-foreground)',
              border: '1px solid var(--color-border)',
              borderRadius: isSoft ? 16 : 8,
            }}
          />
          {referenceY && (
            <ReferenceLine
              y={referenceY.value}
              stroke='var(--color-muted-foreground)'
              strokeOpacity={isSoft ? 0.6 : 1}
              strokeWidth={1}
              strokeDasharray={isSoft ? undefined : '4 4'}
              ifOverflow='extendDomain'
              label={
                isSoft && !referenceLabelSoft
                  ? undefined
                  : {
                      value: referenceY.label,
                      position: isSoft ? 'insideBottomLeft' : 'insideTopRight',
                      fill: 'var(--color-muted-foreground)',
                      fontSize: 11,
                    }
              }
            />
          )}
          {secondaryLabel && (
            <Line
              type={curve}
              dataKey='y2'
              stroke={
                isSecondaryAhead
                  ? LINE
                  : isSoft
                    ? 'var(--color-foreground)'
                    : 'var(--color-muted-foreground)'
              }
              strokeOpacity={isSoft ? 0.85 : 1}
              strokeWidth={isSoft ? 3 : 2}
              strokeDasharray={isSoft ? '0.1 7' : '5 4'}
              strokeLinecap='round'
              isAnimationActive={!isSoft}
              dot={false}
              activeDot={{ r: 4 }}
            />
          )}
          {isSoft ? (
            <Area
              type={curve}
              dataKey='y'
              stroke={LINE}
              strokeWidth={3}
              strokeLinecap='round'
              strokeLinejoin='round'
              fill={`url(#${fillId})`}
              isAnimationActive={false}
              dot={false}
              activeDot={{ r: 5 }}
            />
          ) : (
            <Line
              type={curve}
              dataKey='y'
              stroke={LINE}
              strokeWidth={2}
              dot={hasDots ? { r: 3, fill: LINE } : false}
              activeDot={{ r: 5 }}
            />
          )}
          {band && (
            <ReferenceArea
              x1={band.x1}
              x2={band.x2}
              fill={LINE}
              fillOpacity={0.06}
              stroke='none'
              label={{
                value: band.label,
                position: 'insideTopRight',
                fill: 'var(--color-muted-foreground)',
                fontSize: 10,
              }}
            />
          )}
          {dividers?.map((divider) => (
            <DividerLine
              key={divider.x}
              divider={divider}
              markers={markers ?? []}
              endPoint={isSoft ? last : null}
              isAbove={labelStripPx !== undefined}
            />
          ))}
          {markers?.map((marker) => (
            <ReferenceDot
              key={marker.label}
              x={marker.x}
              y={marker.y}
              shape={
                <MarkerCallout
                  label={marker.label}
                  side={marker.side}
                  isHollow={marker.isHollow}
                  endPoint={isSoft ? last : null}
                  isAbove={labelStripPx !== undefined}
                />
              }
            />
          ))}
          {isSoft && (
            <ReferenceDot
              x={last.x}
              y={last.y ?? undefined}
              r={6}
              fill={LINE}
              stroke='var(--color-popover)'
              strokeWidth={3}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export default TrendLineChart;
