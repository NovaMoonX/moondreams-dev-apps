import { isProblemNumber } from '../../functions/src/apps/waybi/problemReports.ts';

/** A question or a no goes out with words the owner approved, from her sheet, so neither can be set from here. */
const STATUSES = ['new', 'fixing', 'fixed'] as const;
const MAX_AT_ONCE = 50;

export type StatusRequest = {
  numbers: string[];
  status: (typeof STATUSES)[number];
  fixedIn: string | null;
};

/** What a run was asked to do, or an error that says what is wrong with it. */
export function readStatusRequest(
  env: Record<string, string | undefined>,
): StatusRequest {
  const numbers = [
    ...new Set((env.REPORTS ?? '').split(/[\s,]+/).filter(Boolean)),
  ];
  if (numbers.length === 0 || numbers.length > MAX_AT_ONCE)
    throw new Error(`Give between 1 and ${MAX_AT_ONCE} report numbers.`);
  if (!numbers.every(isProblemNumber))
    throw new Error('A report number looks like WB-12.');
  const status = STATUSES.find((known) => known === env.STATUS);
  if (!status) throw new Error(`The state is one of ${STATUSES.join(', ')}.`);
  const version = env.VERSION?.trim() ?? '';
  if (status !== 'fixed') {
    if (version !== '') throw new Error('Only a fixed report has a version.');
    return { numbers, status, fixedIn: null };
  }
  // People are notified at once, so the version must be one they can install.
  if (!/^\d{1,3}\.\d{1,3}\.\d{1,4}$/.test(version))
    throw new Error('A fixed report needs the version it is fixed in.');
  return { numbers, status, fixedIn: version };
}
