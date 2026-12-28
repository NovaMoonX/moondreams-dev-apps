import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  keepRecentStops,
  REPEAT_WINDOW_MS,
  type PastStop,
  type QuietSpan,
} from './suggestions';

// What the two place offers remember, on this phone only and never sent anywhere (src/places/suggestions.ts):
// the areas someone said "Not here" to, when Waybi last asked, which new circle places it already told about, and
// long stops from the last 7 days (where, which day, how long; never Hidden or break time). Stops older than 7 days
// are removed on every read and write. Signing out and deleting the account clear all of it, and so does deleting
// the app.

const KEY = 'waybi:place-suggestions';
/** A "Not here" is kept for good, but the list stays small: the oldest go past this many. */
const MAX_DECLINED = 200;
const MAX_SHOWN = 200;

type KeptStop = PastStop & { since: number };
export type SuggestionMemory = {
  declinedCells: string[];
  lastAskedAt: number | null;
  shownNewPlaces: string[];
  stops: KeptStop[];
  /** Hidden and break times seen on this phone, so their spots never count; open while one is going on. */
  quiet: QuietSpan[];
  quietSince: number | null;
};
const empty = (): SuggestionMemory => ({
  declinedCells: [],
  lastAskedAt: null,
  shownNewPlaces: [],
  stops: [],
  quiet: [],
  quietSince: null,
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
      stops: keepRecentStops(
        Array.isArray(value.stops) ? value.stops.filter(isStop) : [],
        now,
      ),
    };
  } catch {
    return empty();
  }
}

let memory: SuggestionMemory | null = null;
async function load(): Promise<SuggestionMemory> {
  memory ??= readMemory(await AsyncStorage.getItem(KEY).catch(() => null));
  return memory;
}
async function save(next: SuggestionMemory) {
  memory = next;
  await AsyncStorage.setItem(KEY, JSON.stringify(next)).catch((error) => {
    // The offer may come back once; nothing else depends on it.
    console.warn('Waybi could not remember a place suggestion answer', error);
  });
}

export const loadSuggestionMemory = load;

/** "Not here": the whole area around the spot, kept for good. */
export async function rememberNotHere(cells: readonly string[], now: number) {
  const current = await load();
  const declined = [...new Set([...current.declinedCells, ...cells])].slice(
    -MAX_DECLINED,
  );
  await save({ ...current, declinedCells: declined, lastAskedAt: now });
}

/** The offer was shown (or added as a place): no other ask for a day. */
export async function rememberAsked(now: number) {
  await save({ ...(await load()), lastAskedAt: now });
}

/** A new circle place was told about, or its card closed: never again for that place. */
export async function rememberNewPlaceShown(key: string) {
  const current = await load();
  await save({
    ...current,
    shownNewPlaces: [...new Set([...current.shownNewPlaces, key])].slice(
      -MAX_SHOWN,
    ),
  });
}

/** Keeps (or updates) the current long stop, and drops any older than 7 days. */
export async function rememberStop(stop: KeptStop, now: number) {
  const current = await load();
  const others = current.stops.filter((kept) => kept.since !== stop.since);
  await save({ ...current, stops: keepRecentStops([...others, stop], now) });
}

/**
 * Called whenever this phone sees whether its person is Hidden or on a break in any circle. A quiet time opens when
 * it starts and closes when it ends; Waybi is open at both moments, since both are picked in the app (a break that
 * ends by itself closes at its end time, passed as `endedAt`).
 */
export async function noteQuiet(
  quietNow: boolean,
  now: number,
  endedAt: number = now,
) {
  const current = await load();
  if (quietNow && current.quietSince === null)
    await save({ ...current, quietSince: now });
  if (!quietNow && current.quietSince !== null) {
    const span = { from: current.quietSince, to: Math.min(endedAt, now) };
    const quiet = [...current.quiet, span].filter(
      (q) => now - q.to <= REPEAT_WINDOW_MS,
    );
    await save({ ...current, quiet, quietSince: null });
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

/** For sign-out and account deletion. */
export async function forgetSuggestionMemory() {
  memory = empty();
  await AsyncStorage.removeItem(KEY).catch(() => undefined);
}
