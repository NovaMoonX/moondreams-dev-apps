import { EMAIL_EVENT_KEEP_DAYS } from '@apps/a-list/constants';
import { formatTimeInZone } from '@apps/a-list/utils/theatreTime';
import type {
  AListEmailEvent,
  AListEmailOutcome,
  Viewing,
} from '@apps/a-list/types';

export const EMAIL_OUTCOME_EMOJIS: Record<AListEmailOutcome, string> = {
  added: '🎬',
  attached: '🎟️',
  canceled: '🚫',
  partlyCanceled: '✂️',
  cancelNotFound: '🔍',
  alreadyHandled: '♻️',
  confirm: '📬',
  notTicket: '📭',
  unread: '🤔',
};

/** "Wed, Nov 25, 4:15 PM" on the theater's wall clock (the device's when the theater has no zone). */
export function formatShowtimeLine(epoch: number, timeZone: string | null) {
  const day = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(timeZone ? { timeZone } : {}),
  }).format(epoch);
  return `${day}, ${formatTimeInZone(epoch, timeZone)}`;
}

/** What happened to the calendar, in words. */
export function describeEmailEvent(
  event: AListEmailEvent,
  timeZone: string | null,
) {
  const title =
    event.movieTitle
      ?.replace(/\[image:[^\]]*\]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim() ||
    event.removedViewing?.movie.title ||
    null;
  const when =
    event.showtimeAt === null
      ? null
      : formatShowtimeLine(event.showtimeAt, timeZone);
  const named = title ?? 'a showing';
  const titles: Record<AListEmailOutcome, string> = {
    added: `Added ${named}${when ? ` · ${when}` : ''}`,
    attached: `Ticket added to ${named}`,
    canceled: `Took ${named} off your calendar`,
    partlyCanceled: `Part of the ${named} order was refunded`,
    alreadyHandled: 'Already on your calendar',
    cancelNotFound: `Couldn’t find ${named} on your calendar`,
    notTicket: 'Not an AMC ticket email',
    unread: 'Couldn’t read this AMC email',
    confirm: 'Asked to confirm forwarding',
  };
  return titles[event.outcome];
}

/** The sentence under the email in its sheet: what the app did and why. */
export function describeEmailOutcome(event: AListEmailEvent) {
  const lines: Record<AListEmailOutcome, string> = {
    added: 'A new showing went on your calendar with its ticket.',
    attached:
      'That showing was already on your calendar, so its ticket went onto it.',
    canceled:
      'AMC cancelled this reservation, so the showing came off your calendar.',
    partlyCanceled:
      'AMC refunded some of this order’s tickets, so the showing stays on your calendar.',
    cancelNotFound:
      'AMC cancelled a reservation, but no showing on your calendar matched it, so nothing came off.',
    alreadyHandled: 'You’d already forwarded this one, so nothing changed.',
    confirm: 'Your email service asked to confirm forwarding to this address.',
    notTicket: 'It wasn’t a reservation or a cancellation, so it was skipped.',
    unread:
      'It looked like an AMC reservation, but the details couldn’t be read. Nothing changed.',
  };
  return lines[event.outcome];
}

/** Whether Undo makes sense: the email changed something, and hasn't been undone. */
export function canUndoEmailEvent(event: AListEmailEvent) {
  if (event.undoneAt !== null) return false;
  if (event.outcome === 'canceled') return event.removedViewing !== null;
  return (
    (event.outcome === 'added' || event.outcome === 'attached') &&
    event.viewingId !== null
  );
}

export const MOVED_ON_MESSAGE =
  'You’ve changed this showing since, so it was left as it is.';

export const UNDO_SUBTITLES: Partial<Record<AListEmailOutcome, string>> = {
  added: 'Take this showing off your calendar',
  attached: 'Remove the ticket, keep the showing',
  canceled: 'Put the showing back on your calendar',
};

const NOTICE_OUTCOMES: AListEmailOutcome[] = [
  'added',
  'attached',
  'canceled',
  'partlyCanceled',
];

/** The emails that changed the calendar and haven't been told about yet. */
export function getUnseenChanges(
  events: AListEmailEvent[],
  seenThrough: number | null,
) {
  return events.filter(
    (event) =>
      NOTICE_OUTCOMES.includes(event.outcome) &&
      event.undoneAt === null &&
      event.receivedAt > (seenThrough ?? 0),
  );
}

const DAY_MS = 86_400_000;

/** The instant the server handled the email, which it stamps on what it wrote: the event's expiry less its keep time. */
export const getEmailHandledAt = (event: AListEmailEvent) =>
  event.expiresAt - EMAIL_EVENT_KEEP_DAYS * DAY_MS;

const LOOK_AROUND_MS = 12 * 60 * 60 * 1000;

const toWords = (title: string) =>
  ` ${title
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;

const isSameMovie = (left: string, right: string) => {
  const [a, b] = [toWords(left), toWords(right)];
  return a.trim() !== '' && b.trim() !== '' && (a.includes(b) || b.includes(a));
};

const weighedShowings = (event: AListEmailEvent, viewings: Viewing[]) => {
  if (event.cancelCandidates !== null) {
    return event.cancelCandidates
      .map((candidate) =>
        viewings.find((viewing) => viewing.id === candidate.viewingId),
      )
      .filter((viewing): viewing is Viewing => viewing !== undefined);
  }
  const showtimeAt = event.showtimeAt;
  if (showtimeAt === null) return [];
  return viewings
    .filter(
      (viewing) => Math.abs(viewing.showtimeAt - showtimeAt) <= LOOK_AROUND_MS,
    )
    .sort(
      (left, right) =>
        Math.abs(left.showtimeAt - showtimeAt) -
        Math.abs(right.showtimeAt - showtimeAt),
    );
};

/** For a cancellation that matched nothing, the planned showing of the movie it names that it most likely meant: one the server weighed (nearest first; for an email kept before it did, any within 12 hours), still planned and holding no other confirmation; null when none fits. */
export function findLikelyShowing(
  event: AListEmailEvent,
  viewings: Viewing[],
): Viewing | null {
  if (event.outcome !== 'cancelNotFound' || event.movieTitle === null) {
    return null;
  }
  const title = event.movieTitle;
  return (
    weighedShowings(event, viewings).find(
      (viewing) =>
        viewing.status === 'PLANNED' &&
        (viewing.amcConfirmation === null ||
          viewing.amcConfirmation === event.confirmation) &&
        isSameMovie(viewing.movie.title, title),
    ) ?? null
  );
}

/** An email the app couldn't act on that may have left the calendar wrong: one it couldn't read, or a cancellation it couldn't match while the showing it likely meant is still planned. Taking that showing off, or Undo, clears it. */
export const needsALook = (event: AListEmailEvent, viewings: Viewing[]) =>
  event.undoneAt === null &&
  (event.outcome === 'unread' || findLikelyShowing(event, viewings) !== null);

/** The emails that need a look and haven't been told about yet. */
export const getUnseenProblems = (
  events: AListEmailEvent[],
  viewings: Viewing[],
  seenThrough: number | null,
) =>
  events.filter(
    (event) =>
      event.receivedAt > (seenThrough ?? 0) && needsALook(event, viewings),
  );
