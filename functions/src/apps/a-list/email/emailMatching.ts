import { zonedDateTimeToEpoch } from '../../../notifications/zonedTime.js';
import { normalizeTitle } from '../amc.js';
import type { LocalShowtime } from './parseAmcEmail.js';
import type { Ticket, Viewing } from './emailTypes.js';

const MINUTE_MS = 60_000;
export const ATTACH_WINDOW_MS = 45 * MINUTE_MS;
export const CANCEL_WINDOW_MS = 5 * MINUTE_MS;
const SHOWTIME_MATCH_MS = MINUTE_MS;
// Kept equal to the app's previews allowance and default runtime.
const PREVIEWS_BUFFER_MINUTES = 20;
const DEFAULT_RUNTIME_MINUTES = 120;

export { normalizeTitle };

/** "AMC Park Place 16" and "Park Place 16" are one theater: the brand word and punctuation never tell two apart. */
export const normalizeTheatreName = (value: string | undefined) =>
  (value ?? '')
    .toLowerCase()
    .replace(/\bamc\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export const computeEndsAt = (
  showtimeAt: number,
  runtimeMinutes: number | null,
) =>
  showtimeAt +
  (PREVIEWS_BUFFER_MINUTES + (runtimeMinutes ?? DEFAULT_RUNTIME_MINUTES)) *
    MINUTE_MS;

const pad = (value: number) => String(value).padStart(2, '0');

/** The instant a wall-clock showtime occurs in a theater's zone. */
export const localShowtimeToEpoch = (local: LocalShowtime, timeZone: string) =>
  zonedDateTimeToEpoch(
    `${local.year}-${pad(local.month)}-${pad(local.day)}`,
    `${pad(local.hour)}:${pad(local.minute)}`,
    timeZone,
  );

export const localDayOf = (local: LocalShowtime) =>
  `${local.year}-${pad(local.month)}-${pad(local.day)}`;

type MatchableViewing = Pick<
  Viewing,
  'id' | 'movieKey' | 'showtimeAt' | 'status' | 'ticket' | 'theatre'
> & { movie: { title: string }; amcConfirmation: string | null };

const isSameTheatre = (
  viewing: Pick<Viewing, 'theatre'>,
  theatre: { theatreId: string; name: string },
) =>
  viewing.theatre !== null &&
  (viewing.theatre.theatreId === theatre.theatreId ||
    normalizeTheatreName(viewing.theatre.name) ===
      normalizeTheatreName(theatre.name));

const nearest = <T extends { showtimeAt: number }>(
  candidates: T[],
  showtimeAt: number,
) =>
  [...candidates].sort(
    (left, right) =>
      Math.abs(left.showtimeAt - showtimeAt) -
      Math.abs(right.showtimeAt - showtimeAt),
  )[0] ?? null;

/** A planned showing with no ticket yet that this reservation is for: the same movie (key or exact title) at the same theater (a showing with no theater set also fits) within 45 minutes. */
export function findAttachTarget<T extends MatchableViewing>(
  viewings: T[],
  reservation: {
    movieKey: string;
    title: string;
    theatre: { theatreId: string; name: string };
    showtimeAt: number;
  },
): T | null {
  const title = normalizeTitle(reservation.title);
  return nearest(
    viewings.filter(
      (viewing) =>
        viewing.status === 'PLANNED' &&
        viewing.ticket === null &&
        (viewing.movieKey === reservation.movieKey ||
          normalizeTitle(viewing.movie.title) === title) &&
        (viewing.theatre === null ||
          isSameTheatre(viewing, reservation.theatre)) &&
        Math.abs(viewing.showtimeAt - reservation.showtimeAt) <=
          ATTACH_WINDOW_MS,
    ),
    reservation.showtimeAt,
  );
}

export interface CancelCandidate {
  viewingId: string;
  title: string;
  showtimeAt: number;
  theatreName: string | null;
  /** Why it was taken, or the first test it failed. */
  verdict: string;
  isChosen: boolean;
}

interface CancelReading {
  confirmation: string;
  title: string;
  theatre: { theatreId: string; name: string };
  showtimeAt: number;
}

const MAX_CANDIDATES = 10;

// Words an event or format adds to a title. Anything else (a number, a subtitle) can be a sequel, which a guess must never take off.
const EVENT_WORDS = new Set(
  'fan event early access opening night screening sneak peek preview advance special first look premiere marathon double feature anniversary re release edition experience live q a with the at amc imax dolby cinema laser prime reald 3d 2d xl 70mm 35mm open caption captioned sensory friendly'.split(
    ' ',
  ),
);

/** Whether one title is the other plus only event or format words ("Avengers Doomsday" in "Avengers Doomsday Fan Event"); never a sequel or a subtitle. */
const isTitleWithin = (left: string, right: string) => {
  if (left === '' || right === '') return false;
  const [short, long] =
    left.length <= right.length ? [left, right] : [right, left];
  if (!` ${long} `.includes(` ${short} `)) return false;
  return ` ${long} `
    .replace(` ${short} `, ' ')
    .trim()
    .split(' ')
    .every((word) => word === '' || EVENT_WORDS.has(word));
};

const minutesApart = (left: number, right: number) =>
  Math.round(Math.abs(left - right) / MINUTE_MS);

/** The first test a showing fails against a cancellation, or null when it could be the one. */
function ruleOut<T extends MatchableViewing>(
  viewing: T,
  cancellation: CancelReading,
): string | null {
  if (viewing.status !== 'PLANNED') return 'Already watched';
  if (
    viewing.amcConfirmation !== null &&
    viewing.amcConfirmation !== cancellation.confirmation
  ) {
    return `Holds another confirmation (#${viewing.amcConfirmation})`;
  }
  if (viewing.theatre === null) return 'No theater set';
  if (!isSameTheatre(viewing, cancellation.theatre)) {
    return `Another theater (${viewing.theatre.name})`;
  }
  const apart = minutesApart(viewing.showtimeAt, cancellation.showtimeAt);
  if (apart * MINUTE_MS > CANCEL_WINDOW_MS) return `Starts ${apart} min apart`;
  if (
    !isTitleWithin(
      normalizeTitle(viewing.movie.title),
      normalizeTitle(cancellation.title),
    )
  ) {
    return 'Another movie';
  }
  return null;
}

/**
 * The planned showing a cancellation is for, with every nearby showing's verdict: by confirmation number, else the same title, theater and start within 5 minutes, else the one showing at that theater and start whose title is the email's plus only event or format words, or the other way round. Never a seen showing or one holding another confirmation.
 */
export function weighCancelCandidates<T extends MatchableViewing>(
  viewings: T[],
  cancellation: CancelReading,
): { target: T | null; candidates: CancelCandidate[] } {
  const byConfirmation =
    viewings.find(
      (viewing) =>
        viewing.status === 'PLANNED' &&
        viewing.amcConfirmation === cancellation.confirmation,
    ) ?? null;
  const fits = viewings.filter(
    (viewing) => ruleOut(viewing, cancellation) === null,
  );
  const title = normalizeTitle(cancellation.title);
  const exact = fits.filter(
    (viewing) => normalizeTitle(viewing.movie.title) === title,
  );
  const target =
    byConfirmation ??
    nearest(exact, cancellation.showtimeAt) ??
    (fits.length === 1 ? fits[0] : null);
  const chosenWhy =
    target === null
      ? ''
      : target === byConfirmation
        ? 'Same confirmation number'
        : exact.includes(target)
          ? 'Same movie, theater and time'
          : 'The one showing at that theater and time';
  const candidates = [...viewings]
    .sort(
      (left, right) =>
        Math.abs(left.showtimeAt - cancellation.showtimeAt) -
        Math.abs(right.showtimeAt - cancellation.showtimeAt),
    )
    .slice(0, MAX_CANDIDATES)
    .map((viewing) => ({
      viewingId: viewing.id,
      title: viewing.movie.title,
      showtimeAt: viewing.showtimeAt,
      theatreName: viewing.theatre?.name ?? null,
      verdict:
        viewing === target
          ? chosenWhy
          : (ruleOut(viewing, cancellation) ??
            (fits.length > 1 ? 'More than one showing fits' : 'Not chosen')),
      isChosen: viewing === target,
    }));
  return { target, candidates };
}

/** The planned showing a cancellation is for (`weighCancelCandidates` without the verdicts). */
export const findCancelTarget = <T extends MatchableViewing>(
  viewings: T[],
  cancellation: CancelReading,
): T | null => weighCancelCandidates(viewings, cancellation).target;

interface AmountInput {
  /** One ticket's price as the email lists it; null when it lists none. */
  emailPriceCents: number | null;
  /** AMC's list price and tax for the showing; null when AMC was not asked or has no such showing. */
  amc: { priceCents: number | null; taxCents: number | null } | null;
  /** The member's usual tax rate at this theater; null when they have no ticket there yet. */
  usualTaxRate: number | null;
}

const isClose = (left: number, right: number) => Math.abs(left - right) <= 1;

/** The price and tax to record: AMC's own figures when the email's price matches them (the email's price may already include tax), else the email's price with the member's usual rate. null when no price is known. */
export function reconcileAmounts({
  emailPriceCents,
  amc,
  usualTaxRate,
}: AmountInput): { priceCents: number; taxCents: number } | null {
  const usual = (priceCents: number) =>
    usualTaxRate === null ? 0 : Math.round(priceCents * usualTaxRate);
  const listed = amc?.priceCents ?? null;
  if (emailPriceCents === null) {
    return listed === null
      ? null
      : { priceCents: listed, taxCents: amc?.taxCents ?? usual(listed) };
  }
  if (listed !== null && isClose(emailPriceCents, listed)) {
    return { priceCents: listed, taxCents: amc?.taxCents ?? usual(listed) };
  }
  if (
    listed !== null &&
    amc?.taxCents != null &&
    isClose(emailPriceCents, listed + amc.taxCents)
  ) {
    return { priceCents: listed, taxCents: amc.taxCents };
  }
  return { priceCents: emailPriceCents, taxCents: usual(emailPriceCents) };
}

/** The most-used rate among tickets, a tie going to the most recent one; null when none has a rate. */
const mostUsedRate = (
  viewings: Pick<Viewing, 'showtimeAt' | 'ticket'>[],
): number | null => {
  const taxed = viewings
    .filter((viewing) => typeof viewing.ticket?.taxRate === 'number')
    .sort((left, right) => right.showtimeAt - left.showtimeAt);
  const counts = taxed.reduce(
    (tally, viewing) =>
      tally.set(
        viewing.ticket?.taxRate as number,
        (tally.get(viewing.ticket?.taxRate as number) ?? 0) + 1,
      ),
    new Map<number, number>(),
  );
  const most = Math.max(0, ...counts.values());
  return (
    taxed.find(
      (viewing) => counts.get(viewing.ticket?.taxRate as number) === most,
    )?.ticket?.taxRate ?? null
  );
};

/** The usual tax rate at a theater: the rate most used there, else the rate most used anywhere; a tie goes to the most recent ticket. */
export function findUsualTaxRate(
  viewings: Pick<Viewing, 'showtimeAt' | 'ticket' | 'theatre'>[],
  theatre: { theatreId: string; name: string },
): number | null {
  return (
    mostUsedRate(
      viewings.filter((viewing) => isSameTheatre(viewing, theatre)),
    ) ?? mostUsedRate(viewings)
  );
}

/** The tickets an order still holds after a refund that covers only part of them; null when the refund is the whole order, or the count is unknown (a showing typed in, or older: the cancellation then takes the whole reservation). */
export const ticketsLeftAfterRefund = (
  heldCount: number | null,
  refundedCount: number | null,
) =>
  heldCount !== null &&
  refundedCount !== null &&
  refundedCount > 0 &&
  heldCount > refundedCount
    ? heldCount - refundedCount
    : null;

/** The key a refund email is counted under once: AMC's order number, else the confirmation with the count and the refund date when printed; a repeat is never counted twice, at the cost of two unnumbered same-size refunds counting once. */
export const refundKey = (refund: {
  orderNumber: string | null;
  confirmation: string;
  refundedCount: number | null;
  refundDate: string | null;
}) =>
  refund.orderNumber ??
  [refund.confirmation, refund.refundedCount ?? 'all', refund.refundDate ?? '']
    .filter((part) => part !== '')
    .join('-');

/** An itemized ticket whose parts add up to its total; null when nothing prices it. */
export function buildTicket({
  amounts,
  format,
  standardPriceCents,
  feeAvoidedCents,
}: {
  amounts: { priceCents: number; taxCents: number } | null;
  format: Ticket['format'];
  standardPriceCents: number | null;
  feeAvoidedCents: number;
}): Ticket | null {
  if (amounts === null) return null;
  const { priceCents, taxCents } = amounts;
  return {
    entryMode: 'ITEMIZED',
    format,
    priceCents,
    standardPriceCents: format === 'STANDARD' ? null : standardPriceCents,
    feeAvoidedCents,
    taxRate:
      priceCents > 0
        ? Math.round((taxCents / priceCents) * 10_000) / 10_000
        : null,
    taxCents,
    taxChoice: null,
    totalCents: priceCents + feeAvoidedCents + taxCents,
  };
}

/** The showing AMC lists at this start time (within a minute), if any. */
export const findListedShowtime = <T extends { startsAt: number }>(
  showtimes: T[],
  startsAt: number,
) =>
  showtimes.find(
    (showtime) => Math.abs(showtime.startsAt - startsAt) <= SHOWTIME_MATCH_MS,
  ) ?? null;
