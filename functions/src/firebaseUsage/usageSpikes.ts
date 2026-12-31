export const SPIKE_BASELINE_DAYS = 14;

export const MONTH_GAP_DAYS = 28;

export const MIN_BASELINE_DAYS = 7;

export const SPIKE_RATIO = 2;

export const GROWTH_RATIO = 1.5;

export const GROWTH_WEEK_DAYS = 7;

export const USAGE_HISTORY_DAYS = MONTH_GAP_DAYS + GROWTH_WEEK_DAYS;

/** How long a climb that was told about stays quiet unless it gets worse. */
export const GROWTH_QUIET_DAYS = 7;

export const WORSE_RATIO = 1.25;

const MB = 1_000_000;
const GB = 1_000_000_000;

/** Nothing below these ever alerts, whatever the ratio: each sits at or above the metric's normal day and its free amount. */
export const CPU_FLOOR_VCPU_SECONDS = 30_000;
export const FIRESTORE_READS_FLOOR = 200_000;
/** A week's average has no freak days in it, so a climb is told from a lower level than a single day. */
export const CPU_GROWTH_FLOOR = 20_000;
export const FIRESTORE_READS_GROWTH_FLOOR = 100_000;
export const FIRESTORE_WRITES_FLOOR = 40_000;
export const RTDB_DOWNLOAD_FLOOR_BYTES = 360 * MB;
export const STORAGE_DOWNLOAD_FLOOR_BYTES = 1 * GB;
export const FUNCTION_REQUESTS_FLOOR = 15_000;

export interface SpikeMetric {
  id: string;
  floor: number;
  growthFloor: number;
  /** The subject and its verb: "Realtime Database downloads were". */
  subject: string;
  format: (value: number) => string;
}

const formatBytes = (bytes: number) =>
  bytes >= GB
    ? `${(bytes / GB).toFixed(1)} GB`
    : `${Math.round(bytes / MB).toLocaleString('en-US')} MB`;
const formatCount = (value: number) =>
  Math.round(value).toLocaleString('en-US');

export const SPIKE_METRICS: SpikeMetric[] = [
  {
    id: 'functions-cpu',
    floor: CPU_FLOOR_VCPU_SECONDS,
    growthFloor: CPU_GROWTH_FLOOR,
    subject: 'Function CPU time was',
    format: (value) => `${formatCount(value)} vCPU-seconds`,
  },
  {
    id: 'firestore-reads',
    floor: FIRESTORE_READS_FLOOR,
    growthFloor: FIRESTORE_READS_GROWTH_FLOOR,
    subject: 'Firestore reads were',
    format: formatCount,
  },
  {
    id: 'firestore-writes',
    floor: FIRESTORE_WRITES_FLOOR,
    growthFloor: FIRESTORE_WRITES_FLOOR,
    subject: 'Firestore writes were',
    format: formatCount,
  },
  {
    id: 'rtdb-download',
    floor: RTDB_DOWNLOAD_FLOOR_BYTES,
    growthFloor: RTDB_DOWNLOAD_FLOOR_BYTES,
    subject: 'Realtime Database downloads were',
    format: formatBytes,
  },
  {
    id: 'storage-download',
    floor: STORAGE_DOWNLOAD_FLOOR_BYTES,
    growthFloor: STORAGE_DOWNLOAD_FLOOR_BYTES,
    subject: 'Storage downloads were',
    format: formatBytes,
  },
  {
    id: 'functions-calls',
    floor: FUNCTION_REQUESTS_FLOOR,
    growthFloor: FUNCTION_REQUESTS_FLOOR,
    subject: 'Function requests were',
    format: formatCount,
  },
];

export type SpikeReason = 'spike' | 'growth' | 'monthGrowth';

export interface SpikeFlag {
  id: string;
  reason: SpikeReason;
  /** The latest complete day for a spike; the last seven days' mean for growth. */
  latest: number;
  /** The median of the 14 days before for a spike; the mean of the seven days before the week for growth, or of the same week four weeks earlier for monthGrowth. */
  baseline: number;
}

export interface SpikeJudgement {
  status: 'ok' | 'flag' | 'too-short';
  flag: SpikeFlag | null;
  days: number;
  latest: number;
  median: number | null;
  weekMean: number | null;
  priorWeekMean: number | null;
  monthAgoMean: number | null;
}

const sum = (values: number[]) =>
  values.reduce((total, value) => total + value, 0);
const mean = (values: number[]) => sum(values) / values.length;
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};

const toWeekMean = (days: number[], daysBack: number) => {
  const end = days.length - daysBack;
  if (end < GROWTH_WEEK_DAYS) return null;
  const week = days.slice(end - GROWTH_WEEK_DAYS, end);
  // A day that reads 0 is more likely missing data than no use, and would make a normal week look like a climb.
  return week.includes(0) ? null : mean(week);
};

/** Whether the latest of `days` (complete days, oldest first) is a spike, or the last week is a climb on the week before or on four weeks earlier. Too few earlier days read as no alert. */
export function judgeMetric(
  id: string,
  days: number[],
  floor: number,
  growthFloor = floor,
): SpikeJudgement {
  const latest = days.at(-1) ?? 0;
  const baselineDays = days.slice(0, -1).slice(-SPIKE_BASELINE_DAYS);
  const isShort = baselineDays.length < MIN_BASELINE_DAYS;
  const normal = isShort ? null : median(baselineDays);
  const weekMean = toWeekMean(days, 0);
  const priorWeekMean = toWeekMean(days, GROWTH_WEEK_DAYS);
  const monthAgoMean = toWeekMean(days, MONTH_GAP_DAYS);
  const reading = {
    days: days.length,
    latest,
    median: normal,
    weekMean,
    priorWeekMean,
    monthAgoMean,
  };
  if (normal === null) return { status: 'too-short', flag: null, ...reading };
  if (latest > floor && latest >= normal * SPIKE_RATIO)
    return {
      status: 'flag',
      flag: { id, reason: 'spike', latest, baseline: normal },
      ...reading,
    };
  if (weekMean === null || weekMean <= growthFloor)
    return { status: 'ok', flag: null, ...reading };
  if (priorWeekMean !== null && weekMean >= priorWeekMean * GROWTH_RATIO)
    return {
      status: 'flag',
      flag: { id, reason: 'growth', latest: weekMean, baseline: priorWeekMean },
      ...reading,
    };
  if (monthAgoMean !== null && weekMean >= monthAgoMean * GROWTH_RATIO)
    return {
      status: 'flag',
      flag: {
        id,
        reason: 'monthGrowth',
        latest: weekMean,
        baseline: monthAgoMean,
      },
      ...reading,
    };
  return { status: 'ok', flag: null, ...reading };
}

/** A spike is one day and a climb a week's average, so each is remembered on its own and never compared with the other. */
const toMemoKey = (flag: SpikeFlag) =>
  `${flag.id}:${flag.reason === 'spike' ? 'spike' : 'climb'}`;

export interface AlertMemo {
  day: string;
  toldValue: number;
}

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) =>
  (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS;

/** Which flags to tell about and what to remember: a spike flagged the day before, or a climb flagged in the last week, is told again only when it got worse than what was told. */
export function planAlerts(
  flags: SpikeFlag[],
  previous: Record<string, AlertMemo>,
  day: string,
) {
  const recent = Object.fromEntries(
    Object.entries(previous).filter(
      ([, memo]) => daysBetween(memo.day, day) <= GROWTH_QUIET_DAYS,
    ),
  );
  const toMemo = (flag: SpikeFlag) =>
    Object.hasOwn(recent, toMemoKey(flag)) ? recent[toMemoKey(flag)] : null;
  const announce = flags.filter((flag) => {
    const memo = toMemo(flag);
    const quietDays = flag.reason === 'spike' ? 1 : GROWTH_QUIET_DAYS;
    if (!memo || daysBetween(memo.day, day) > quietDays) return true;
    return flag.latest > memo.toldValue * WORSE_RATIO;
  });
  const flagged = Object.fromEntries(
    flags.map((flag) => {
      const isTold = announce.includes(flag);
      const toldValue = isTold
        ? flag.latest
        : (toMemo(flag)?.toldValue ?? flag.latest);
      return [toMemoKey(flag), { day, toldValue }];
    }),
  );
  return { announce, memos: { ...recent, ...flagged } };
}

const toTimes = (ratio: number) => {
  const rounded = Number(ratio.toPrecision(2));
  return `${rounded.toLocaleString('en-US')} times`;
};

/** One plain sentence for a flag, such as "Realtime Database downloads were 2.6 GB yesterday, about 140 times normal". */
export function describeFlag(flag: SpikeFlag) {
  const metric = SPIKE_METRICS.find((candidate) => candidate.id === flag.id);
  if (!metric) return null;
  const subject = metric.subject.replace(/ (was|were)$/, '');
  if (flag.reason !== 'spike') {
    const when =
      flag.reason === 'growth' ? 'the week before' : 'four weeks ago';
    const against =
      flag.baseline > 0
        ? `about ${toTimes(flag.latest / flag.baseline)} ${when}`
        : `up from almost none ${when}`;
    return `${subject} averaged ${metric.format(flag.latest)} a day this week, ${against}`;
  }
  const against =
    flag.baseline > 0
      ? `about ${toTimes(flag.latest / flag.baseline)} normal`
      : 'up from almost none';
  return `${metric.subject} ${metric.format(flag.latest)} yesterday, ${against}`;
}

export function buildSpikePush(flags: SpikeFlag[]) {
  const sentences = flags.flatMap((flag) => describeFlag(flag) ?? []);
  const shown = sentences.slice(0, 2).map((sentence) => `${sentence}.`);
  const more = sentences.length - shown.length;
  const body =
    more > 0
      ? `${shown.join(' ')} ${more} more also changed.`
      : shown.join(' ');
  const title = flags.some((flag) => flag.reason === 'spike')
    ? 'Google usage jumped'
    : 'Google usage is climbing';
  return { title, body };
}
