// When this phone stopped sending its spot for a while, and what the map says about it (Nova, Dec 29: a phone's sleep
// routine turned on Maximum power saving at midnight, and the circle saw one spot for 32 hours; "Our focus is picking
// the sharing back up and/or getting the user to do so once the mode is turned off"). Pure, with no imports, so
// scripts/checkSharingGap.mjs runs it on a fixed clock.
//
// Android only. A still iPhone sends nothing until it moves, so a quiet time there says nothing went wrong.

const MIN = 60_000;

/**
 * How long without a spot counts as stopped. A healthy still phone keeps one every 15 minutes, and one deep asleep
 * answers the server's silent push at 45 to 60 (functions/src/apps/waybi/quietPhones.ts), so longer than this is a
 * real stop and never just a phone lying still.
 */
export const GAP_MS = 75 * MIN;
/** How far back an opening looks for a stop that ended by itself. */
export const LOOK_BACK_MS = 48 * 60 * MIN;
/** How long "Starting your location again…" waits for a spot to reach the server before it says it isn't back. */
export const GIVE_UP_MS = 60_000;
/** A stop that ended this recently ended because Waybi just opened: the first new spot can beat this check. */
const JUST_NOW_MS = 2 * MIN;
/** Power saving is noted seconds after the last spot, or within a check or two of it. */
const SAVER_NEAR_MS = 20 * MIN;

/** One stop: from the last spot before it to the first one after, or null while none has come. */
export type Gap = { fromMs: number; toMs: number | null; saver: boolean };
export type Span = { from: number; to: number };
/** A row of the phone's battery log; only power saving turning on or off matters here. */
export type SaverRow = { atMs: number; reason?: string | null };

/** The longest part of a stop that no Hidden or break time covers: their own choice is never a stop. */
function outsideQuiet(hole: Span, quiet: readonly Span[]): Span | null {
  let parts: Span[] = [hole];
  for (const q of quiet)
    parts = parts.flatMap((p) =>
      q.to <= p.from || q.from >= p.to
        ? [p]
        : [
            { from: p.from, to: Math.max(p.from, q.from) },
            { from: Math.min(p.to, q.to), to: p.to },
          ].filter((part) => part.to > part.from),
    );
  return parts.reduce<Span | null>(
    (best, p) => (best === null || p.to - p.from > best.to - best.from ? p : best),
    null,
  );
}

/** Whether power saving was on when the spots stopped, as far as the phone noted. */
export function saverAt(fromMs: number, rows: readonly SaverRow[]): boolean {
  const last = rows
    .filter((r) => (r.reason === 'saverOn' || r.reason === 'saverOff') && r.atMs <= fromMs + SAVER_NEAR_MS)
    .reduce<SaverRow | null>((newest, r) => (newest === null || r.atMs > newest.atMs ? r : newest), null);
  return last?.reason === 'saverOn';
}

/**
 * The newest stop to tell the person about as Waybi opens, or null. `times` are when the phone kept its spots, in any
 * order; `openedBeforeMs` is when Waybi was last open, so a stop that ended before then was already told, or seen.
 */
export function findGap(input: {
  times: readonly number[];
  openedBeforeMs: number | null;
  nowMs: number;
  quiet: readonly Span[];
  saverRows: readonly SaverRow[];
}): Gap | null {
  const { openedBeforeMs, nowMs, quiet, saverRows } = input;
  const times = input.times.filter((t) => t <= nowMs).sort((a, b) => a - b);
  for (let i = times.length - 1; i >= 0; i -= 1) {
    const next = times[i + 1];
    const end = next ?? nowMs;
    if (next !== undefined && openedBeforeMs !== null && end <= openedBeforeMs) return null;
    if (end - times[i] < GAP_MS) continue;
    const part = outsideQuiet({ from: times[i], to: end }, quiet);
    if (part === null || part.to - part.from < GAP_MS) continue;
    // A stop whose end is their own Hidden or break time is over, however old the newest spot is.
    const stillGoing = next === undefined && part.to === nowMs;
    return { fromMs: part.from, toMs: stillGoing ? null : part.to, saver: saverAt(part.from, saverRows) };
  }
  return null;
}

export type GapPhase =
  | { kind: 'starting'; gap: Gap; sinceMs: number }
  | { kind: 'failed'; gap: Gap }
  | { kind: 'back'; gap: Gap & { toMs: number } };

/**
 * What to show as Waybi opens. A stop still going starts sharing again at once (opening Waybi does that by itself); one
 * that already ended is told once, unless they closed this card before: a nightly routine would show it every morning.
 */
export function phaseAtOpen(gap: Gap | null, closedBefore: boolean, nowMs: number): GapPhase | null {
  if (gap === null) return null;
  if (gap.toMs === null || nowMs - gap.toMs < JUST_NOW_MS)
    return { kind: 'starting', gap: { ...gap, toMs: null }, sinceMs: nowMs };
  return closedBefore ? null : { kind: 'back', gap: { ...gap, toMs: gap.toMs } };
}

/**
 * The next phase as time passes and spots arrive. `sentMs` is the newest spot the server has from this phone: sharing is
 * back only once the circles can really see it, never just because the phone found itself.
 */
export function nextPhase(phase: GapPhase, sentMs: number | null, nowMs: number): GapPhase {
  if (phase.kind === 'back') return phase;
  if (sentMs !== null && sentMs > phase.gap.fromMs + GAP_MS / 2)
    return { kind: 'back', gap: { ...phase.gap, toMs: sentMs } };
  if (phase.kind === 'starting' && nowMs - phase.sinceMs >= GIVE_UP_MS) return { kind: 'failed', gap: phase.gap };
  return phase;
}

/** The words of each card, with `clock` writing a moment in the phone's own time. */
export function gapWords(phase: GapPhase, clock: (ms: number) => string): { title: string; body: string } {
  if (phase.kind === 'starting')
    return { title: 'Starting your location again…', body: 'Your circles see an old spot until then.' };
  if (phase.kind === 'failed')
    return {
      title: "Your location isn't back yet",
      body: `Your circles still see your spot from ${clock(phase.gap.fromMs)}.`,
    };
  const { fromMs, toMs, saver } = phase.gap;
  const why = saver ? ', while your phone was saving power' : '';
  return { title: "You're sharing again", body: `It stopped from ${clock(fromMs)} to ${clock(toMs)}${why}.` };
}
