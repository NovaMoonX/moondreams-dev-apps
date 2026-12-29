import {
  keepRecentStops,
  REPEAT_WINDOW_MS,
  type PastStop,
  type QuietSpan,
} from './suggestions';

// What the place offers remember, read from what the phone kept (src/places/suggestionsStore.ts keeps it). Pure, with
// no storage import, so the root's check:waybi-place-suggestions runs it where the app's packages aren't installed.

export type KeptStop = PastStop & { since: number };
export type SuggestionMemory = {
  declinedCells: string[];
  lastAskedAt: number | null;
  shownNewPlaces: string[];
  stops: KeptStop[];
  /** Hidden and break times seen on this phone, so their spots never count; open while one is going on. */
  quiet: QuietSpan[];
  quietSince: number | null;
  /** The person turned place ideas off (Account): no stops are kept and nothing is asked. Missing means on. */
  ideasOff: boolean;
};
export const empty = (): SuggestionMemory => ({
  declinedCells: [],
  lastAskedAt: null,
  shownNewPlaces: [],
  stops: [],
  quiet: [],
  quietSince: null,
  ideasOff: false,
});
const isStop = (x: unknown): x is KeptStop => {
  const s = x as Partial<KeptStop> | null;
  return (
    !!s &&
    [s.lat, s.lng, s.since, s.stayedMs, s.endedAt].every(
      (n) => typeof n === 'number' && Number.isFinite(n),
    ) &&
    typeof s.day === 'string'
  );
};

export function readMemory(
  raw: string | null,
  now = Date.now(),
): SuggestionMemory {
  if (!raw) return empty();
  try {
    const value = JSON.parse(raw) as Partial<SuggestionMemory>;
    const strings = (list: unknown) =>
      Array.isArray(list)
        ? list.filter((x): x is string => typeof x === 'string')
        : [];
    return {
      declinedCells: strings(value.declinedCells),
      lastAskedAt:
        typeof value.lastAskedAt === 'number' ? value.lastAskedAt : null,
      shownNewPlaces: strings(value.shownNewPlaces),
      quiet: (Array.isArray(value.quiet) ? value.quiet : []).filter(
        (q): q is QuietSpan =>
          typeof q?.from === 'number' &&
          typeof q?.to === 'number' &&
          now - q.to <= REPEAT_WINDOW_MS,
      ),
      quietSince:
        typeof value.quietSince === 'number' ? value.quietSince : null,
      ideasOff: value.ideasOff === true,
      stops: keepRecentStops(
        Array.isArray(value.stops) ? value.stops.filter(isStop) : [],
        now,
      ),
    };
  } catch {
    return empty();
  }
}

/** Every quiet time to leave out, an open one running to now. */
export const quietSpans = (
  memory: SuggestionMemory,
  now: number,
): QuietSpan[] =>
  memory.quietSince === null
    ? memory.quiet
    : [...memory.quiet, { from: memory.quietSince, to: now }];

/** Where an account's "off" choice for place ideas is kept on this phone: the choice alone, kept through sign-out. */
export const ideasOffKey = (uid: string) => `waybi:place-ideas-off:${uid}`;

/**
 * Place ideas on or off. Off deletes the stops and the Hidden and break times kept, and keeps none; on counts nothing
 * from before (no Hidden or break times were kept meanwhile, so that time is one quiet span, kept 7 days like any
 * other). "Not here" areas stay either way.
 */
export function withPlaceIdeas(
  memory: SuggestionMemory,
  on: boolean,
  now: number,
): SuggestionMemory {
  return on
    ? { ...memory, ideasOff: false, quiet: [{ from: 0, to: now }], quietSince: null }
    : { ...memory, ideasOff: true, stops: [], quiet: [], quietSince: null };
}
