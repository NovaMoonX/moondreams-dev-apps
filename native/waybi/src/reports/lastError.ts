import { cleanErrorCode } from '@shared/reports/details';

// The code of the last failure Waybi showed, for a report made soon after it: "Something went wrong" is easier to find
// with `functions/unavailable` beside it. Only the code, never the message, which can name a person or a place.

const KEPT_MS = 10 * 60 * 1000;

let last: { code: string; atMs: number } | null = null;

export function noteErrorCode(value: unknown, nowMs = Date.now()) {
  const code = cleanErrorCode(value);
  // A newer failure without a code clears the old one, or a report would name the wrong failure.
  last = code === null ? null : { code, atMs: nowMs };
}

export const lastErrorCode = (nowMs = Date.now()): string | null =>
  last !== null && nowMs - last.atMs < KEPT_MS ? last.code : null;
