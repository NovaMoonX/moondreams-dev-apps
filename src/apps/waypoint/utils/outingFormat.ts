import { formatClockTime } from '@/utils/formatUtils';

/** "1:00 to 5:00 PM", as the trip's own clock reads; the first time drops its AM or PM when both share it. */
export function formatOutingSpan(
  startTime: string | null,
  endTime: string | null,
) {
  if (startTime === null) {
    return 'No time yet';
  }
  const start = formatClockTime(startTime);
  if (endTime === null) {
    return start;
  }
  const end = formatClockTime(endTime);
  return start.slice(-2) === end.slice(-2)
    ? `${start.slice(0, -3)} to ${end}`
    : `${start} to ${end}`;
}

export const formatStopCount = (count: number) =>
  count === 0 ? 'No stops yet' : `${count} ${count === 1 ? 'stop' : 'stops'}`;
