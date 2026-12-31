import { GoogleAuth } from 'google-auth-library';

import type { UsageMetricSpec } from './pricing.js';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/monitoring.read'] });

export class MonitoringAccessError extends Error {}

interface TimeSeriesResponse {
  timeSeries?: { points?: { interval: { endTime: string }; value: { int64Value?: string; doubleValue?: number } }[] }[];
}

/** UTC midnight at the start of the month containing `now`. */
export function getMonthStart(now: number) {
  const date = new Date(now);
  const result = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
  return result;
}

interface QueryInput {
  projectId: string;
  metricType: string;
  start: number;
  end: number;
  isStock: boolean;
}

async function queryPoints({ projectId, metricType, start, end, isStock }: QueryInput) {
  const params = new URLSearchParams({
    filter: `metric.type="${metricType}"`,
    'interval.startTime': new Date(start).toISOString(),
    'interval.endTime': new Date(end).toISOString(),
    'aggregation.alignmentPeriod': isStock ? `${DAY_MS / 1000}s` : `${HOUR_MS / 1000}s`,
    'aggregation.perSeriesAligner': isStock ? 'ALIGN_MAX' : 'ALIGN_SUM',
    'aggregation.crossSeriesReducer': 'REDUCE_SUM',
  });

  const client = await auth.getClient();
  const response = await client
    .request<TimeSeriesResponse>({
      url: `https://monitoring.googleapis.com/v3/projects/${projectId}/timeSeries?${params.toString()}`,
    })
    .catch((error: { response?: { status?: number; data?: { error?: { status?: string } } } }) => {
      if (error.response?.status === 403 && error.response.data?.error?.status === 'PERMISSION_DENIED') {
        throw new MonitoringAccessError();
      }
      throw error;
    });

  return (response.data.timeSeries ?? []).flatMap((series) => series.points ?? []);
}

const toNumber = (point: { value: { int64Value?: string; doubleValue?: number } }) =>
  Number(point.value.int64Value ?? point.value.doubleValue ?? 0);

/** Sums hourly points into `dayCount` UTC days starting at `firstDayStart`, oldest first. */
const sumByDay = (points: Awaited<ReturnType<typeof queryPoints>>, firstDayStart: number, dayCount: number) =>
  points.reduce<number[]>((days, point) => {
    const end = Date.parse(point.interval.endTime);
    const index = Math.min(dayCount - 1, Math.max(0, Math.floor((end - 1 - firstDayStart) / DAY_MS)));
    days[index] += toNumber(point);
    return days;
  }, Array.from({ length: dayCount }, () => 0));

/**
 * One summed value per UTC day since the start of the month (oldest first), for a counter metric;
 * for a gauge (`stock`) the latest reading as the only entry. Days without data read as 0.
 */
export async function readMetric(projectId: string, spec: UsageMetricSpec, now: number) {
  const monthStart = getMonthStart(now);
  const isStock = spec.period === 'stock';
  // Hourly buckets ending on the hour are summed into UTC days below; a daily bucket would end at `now`
  // and straddle two days. Stock series are sampled sparsely, so a day-wide bucket keeps every series in it.
  const end = isStock ? now : Math.floor(now / HOUR_MS) * HOUR_MS;
  const start = isStock ? now - 3 * DAY_MS : monthStart;
  const points = await queryPoints({ projectId, metricType: spec.metricType, start, end, isStock });

  if (isStock) {
    const latest = [...points].sort((a, b) => a.interval.endTime.localeCompare(b.interval.endTime)).at(-1);
    const result = [latest ? toNumber(latest) : 0];
    return result;
  }

  return sumByDay(points, monthStart, Math.floor((now - monthStart) / DAY_MS) + 1);
}

/** The totals for each of the last `dayCount` complete UTC days of a counter metric, oldest first; today is left out. Days without data read as 0. */
export async function readDailyTotals(projectId: string, metricType: string, dayCount: number, now: number) {
  const end = Math.floor(now / DAY_MS) * DAY_MS;
  const start = end - dayCount * DAY_MS;
  const points = await queryPoints({ projectId, metricType, start, end, isStock: false });
  return sumByDay(points, start, dayCount);
}
