// Look now (#1784), as the phones see it: what the person asking sees (waiting, looking, a no), what the looked-at
// person's phone does (send Live until each running Look ends), the wake a push carries, and the words for each
// person's Looking choice. The server decides every ask (functions/src/apps/waybi/look.ts); these mirror its times,
// and scripts/checkLook.mjs fails when they drift. Pure, with type imports only, so that check runs it on a fixed clock.

import type { Shows } from '../data/breakTimes';

/** How long a Look lasts once allowed. Same as the server's. */
export const LOOK_MS = 5 * 60 * 1000;
/** After a Look ends, a no, or an ask nobody answered in time, the same person waits this long to ask again. Same as the server's. */
export const LOOK_GAP_MS = 5 * 60 * 1000;
/** An ask can be said yes to for this long. Same as the server's. */
export const ANSWER_WITHIN_MS = 5 * 60 * 1000;

export type LookSetting = 'ask' | 'always' | 'never';
export const LOOK_SETTINGS: readonly LookSetting[] = ['ask', 'always', 'never'];

export type LookState = 'ask' | 'allowed' | 'declined';
/** `waybi/looks/{owner}/{viewer}`, and the viewer's copy at `waybi/lookOut/{viewer}/{owner}`. Only the server writes. */
export type LookRecord = { askedAt: number; state: LookState; untilMs: number | null; answeredAt: number | null };

export const readLookSetting = (value: unknown): LookSetting =>
  value === 'always' || value === 'never' ? value : 'ask';

export function readLookRecord(value: unknown): LookRecord | null {
  if (typeof value !== 'object' || value === null) return null;
  const r = value as Record<string, unknown>;
  if (typeof r.askedAt !== 'number') return null;
  if (r.state !== 'ask' && r.state !== 'allowed' && r.state !== 'declined') return null;
  return {
    askedAt: r.askedAt,
    state: r.state,
    untilMs: typeof r.untilMs === 'number' ? r.untilMs : null,
    answeredAt: typeof r.answeredAt === 'number' ? r.answeredAt : null,
  };
}

/** Every record under one person's node, by the other person's id, skipping any that isn't one. */
export function readLookRecords(value: unknown): Record<string, LookRecord> {
  if (typeof value !== 'object' || value === null) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).flatMap(([uid, raw]) => {
      const record = readLookRecord(raw);
      return record ? [[uid, record]] : [];
    }),
  );
}

/**
 * What the person asking sees:
 * - `none`: no ask, or the last one is long over; they may ask.
 * - `waiting`: asked, no answer yet.
 * - `looking`: allowed, until `untilMs`.
 * - `no`: turned down, or left unanswered. They may ask again at `askAgainAtMs`. (A Never never gets this far: the
 *   asker's screen shows asking as turned off before they tap, `TURNED_OFF_LINE`.)
 * - `ended`: a Look ended; they may ask again at `askAgainAtMs`.
 */
export type ViewerLook =
  | { kind: 'none' }
  | { kind: 'waiting'; askedAt: number }
  | { kind: 'looking'; untilMs: number }
  | { kind: 'no'; askAgainAtMs: number }
  | { kind: 'ended'; askAgainAtMs: number };

export function viewerLook(record: LookRecord | null, nowMs: number): ViewerLook {
  if (record === null) return { kind: 'none' };
  if (record.state === 'allowed') {
    const until = record.untilMs ?? record.askedAt;
    if (until > nowMs) return { kind: 'looking', untilMs: until };
    const again = until + LOOK_GAP_MS;
    return again > nowMs ? { kind: 'ended', askAgainAtMs: again } : { kind: 'none' };
  }
  // The wait runs from when the no came, or the time to answer ran out (same as the server's `nextAskAtMs`).
  const again =
    record.state === 'declined'
      ? (record.answeredAt ?? record.askedAt) + LOOK_GAP_MS
      : record.askedAt + ANSWER_WITHIN_MS + LOOK_GAP_MS;
  if (record.state === 'ask' && nowMs - record.askedAt <= ANSWER_WITHIN_MS)
    return { kind: 'waiting', askedAt: record.askedAt };
  return again > nowMs ? { kind: 'no', askAgainAtMs: again } : { kind: 'none' };
}

/** The next time what the asker sees changes by itself, so a screen redraws then; null when nothing is timed. */
export function viewerLookChangesAtMs(record: LookRecord | null, nowMs: number): number | null {
  const look = viewerLook(record, nowMs);
  if (look.kind === 'waiting') return look.askedAt + ANSWER_WITHIN_MS + 1;
  if (look.kind === 'looking') return look.untilMs;
  if (look.kind === 'no' || look.kind === 'ended') return look.askAgainAtMs;
  return null;
}

/**
 * Whether the viewer may ask to look, from what each shared circle shows them of the person (`memberShows`): anyone
 * in a circle together, at any level, unless every shared circle has them on a break (owner, Dec 23, 9:58 PM ET; the
 * server checks again, one-to-one shares included). Someone already Live needs no Look.
 */
export function canAsk(shows: Shows[]): 'yes' | 'alreadyLive' | 'notShared' {
  if (shows.some((s) => s === 'live' || s === 'goLive')) return 'alreadyLive';
  return shows.some((s) => s !== 'onBreak') ? 'yes' : 'notShared';
}

/** What the asker reads when the person set Never for them: the Look now button is turned off, and this says why. */
export const turnedOffLine = (name: string) =>
  `${name} turned off asks to look from you, so you can't ask right now. ${name} can turn it back on anytime.`;

/** The people the asker may see Live right now through a Look. */
export const lookingAt = (mine: Record<string, LookRecord>, nowMs: number): string[] =>
  Object.entries(mine)
    .filter(([, record]) => viewerLook(record, nowMs).kind === 'looking')
    .map(([uid]) => uid);

/** For the looked-at person's phone (src/live/liveState.ts): every Look at them that is running, with its end. */
export const runningLooks = (atMe: Record<string, LookRecord>, nowMs: number): { until: number }[] =>
  Object.values(atMe).flatMap((record) =>
    isLooking(record, nowMs) && record.untilMs !== null ? [{ until: record.untilMs }] : [],
  );

/** For the looked-at person's own screen: who is looking at them now, the Look ending soonest first. */
export const lookersNow = (atMe: Record<string, LookRecord>, nowMs: number): { uid: string; untilMs: number }[] =>
  Object.entries(atMe)
    .flatMap(([uid, record]) =>
      isLooking(record, nowMs) && record.untilMs !== null ? [{ uid, untilMs: record.untilMs }] : [],
    )
    .sort((a, b) => a.untilMs - b.untilMs || a.uid.localeCompare(b.uid));

/** The sign's words after the bold name, the same as the Always allow notification's title. */
export const LOOKING_AT_YOU = 'is looking at where you are';

/** Whether a Look is running now: allowed and not yet over. */
export const isLooking = (record: LookRecord | null, nowMs: number) =>
  record !== null && record.state === 'allowed' && record.untilMs !== null && record.untilMs > nowMs;

/** Whether an ask can still be said yes to. */
export const isOpenAsk = (record: LookRecord | null, nowMs: number) =>
  record !== null && record.state === 'ask' && nowMs - record.askedAt <= ANSWER_WITHIN_MS;

/** The asks waiting on the looked-at person, oldest first. */
export const openAsks = (atMe: Record<string, LookRecord>, nowMs: number): string[] =>
  Object.entries(atMe)
    .filter(([, r]) => isOpenAsk(r, nowMs))
    .sort(([, a], [, b]) => a.askedAt - b.askedAt)
    .map(([uid]) => uid);

/**
 * The data part of a push that turns Live on for one Look (functions `lookWake`): the end time, or null when it isn't
 * one, is for another account, is over, or runs longer than a Look can.
 */
export function readLookWake(data: Record<string, unknown> | undefined, myUid: string | null, nowMs: number) {
  if (!data || data.wake !== 'look' || myUid === null || data.owner !== myUid) return null;
  const until = Number(data.untilMs);
  if (!Number.isFinite(until) || until <= nowMs || until > nowMs + LOOK_MS + 60 * 1000) return null;
  return until;
}

/** Whole minutes left, never 0 while any time is left. */
export const minutesLeft = (untilMs: number, nowMs: number) => Math.max(1, Math.ceil((untilMs - nowMs) / 60000));

const LOOK_MIN = Math.round(LOOK_MS / 60000);
const GAP_MIN = Math.round(LOOK_GAP_MS / 60000);

/** The words for each Looking choice, for the person choosing about `name`. */
export function settingCopy(setting: LookSetting, name: string): { label: string; line: string } {
  if (setting === 'always')
    return {
      label: 'Always allow',
      line: `${name} can see you Live for ${LOOK_MIN} min anytime, without asking you first. You get a notification each time.`,
    };
  if (setting === 'never')
    return {
      label: 'Never',
      line: `${name} can't ask to look at you. They see that asking is turned off for them, and you aren't notified.`,
    };
  return { label: 'Ask me', line: `You get a notification and pick yes or no each time ${name} asks.` };
}

/** What the person asking reads, in plain words. */
export function viewerLine(look: ViewerLook, name: string, nowMs: number): string {
  switch (look.kind) {
    case 'waiting':
      return `Waiting for ${name} to say yes or no.`;
    case 'looking':
      return `You can see ${name} Live for ${minutesLeft(look.untilMs, nowMs)} more min. Only you can see it.`;
    case 'no':
      return `${name} can't share right now. You can ask again in ${minutesLeft(look.askAgainAtMs, nowMs)} min.`;
    case 'ended':
      return `Your look ended. You can ask again in ${minutesLeft(look.askAgainAtMs, nowMs)} min.`;
    default:
      return `${name} gets a notification. If they say yes, you see them Live for ${LOOK_MIN} min. Only you see it.`;
  }
}

export const LOOK_TIMES = { LOOK_MIN, GAP_MIN };

/** One of this person's circles as their own phone sees it: their break there, and who is in it. */
export type MyCircleForLooks = {
  breakUntil: number | null;
  members: string[];
  /** When the person picked Hidden for this circle while it showed them, if they did: Looks answered before then end. */
  hiddenAt?: number | null;
};

/**
 * The Looks at this person whose asker still shares a circle with them where they aren't on a break, as the server's
 * own test has it (functions/src/apps/waybi/look.ts). A break wins on the phone at once: the moment it starts, a Look it
 * covers stops counting, so Live stops sending, even before the server ends the Look or with no signal at all.
 */
export function looksStillShared(
  atMe: Record<string, LookRecord>,
  circles: MyCircleForLooks[],
  nowMs: number,
): Record<string, LookRecord> {
  const open = circles.filter(({ breakUntil }) => breakUntil === null || breakUntil <= nowMs);
  // Picking Hidden ends a Look by that circle at once (#1795); a yes given after it can start a new one.
  const hidOn = (viewer: string, record: LookRecord) =>
    circles.some(
      ({ hiddenAt, members }) =>
        hiddenAt != null && members.includes(viewer) && (record.answeredAt ?? record.askedAt) <= hiddenAt,
    );
  return Object.fromEntries(
    Object.entries(atMe).filter(
      ([viewer, record]) => open.some(({ members }) => members.includes(viewer)) && !hidOn(viewer, record),
    ),
  );
}

/**
 * The person's circles for `looksStillShared` with each break picked and not sent yet in place of the database's copy
 * (src/data/pendingChoices.ts, "Not sent yet"), so a break picked with no signal stops a Look after a restart too.
 * `waiting` is the break pick by circle: its end time, or null for a break ended with no signal.
 */
export function withWaitingBreaks(
  circles: Record<string, MyCircleForLooks>,
  waiting: Record<string, number | null>,
  /** Hidden picked and not sent yet, by circle: when it was picked. */
  waitingHidden: Record<string, number> = {},
): MyCircleForLooks[] {
  return Object.entries(circles).map(([cid, circle]) => {
    const withBreak = Object.hasOwn(waiting, cid) ? { ...circle, breakUntil: waiting[cid] } : circle;
    const hidden = waitingHidden[cid];
    return hidden === undefined ? withBreak : { ...withBreak, hiddenAt: Math.max(withBreak.hiddenAt ?? 0, hidden) };
  });
}
