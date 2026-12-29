import AsyncStorage from '@react-native-async-storage/async-storage';

import { keepRecentStops, REPEAT_WINDOW_MS } from './suggestions';
import { empty, type KeptStop, quietSpans, readMemory, type SuggestionMemory } from './suggestionsMemory';

export { quietSpans, readMemory, type SuggestionMemory };

// What the two place offers remember, on this phone only and never sent anywhere (src/places/suggestions.ts):
// the areas someone said "Not here" to, when Waybi last asked, which new circle places it already told about, and
// long stops from the last 7 days (where, which day, how long; never Hidden or break time). Stops older than 7 days
// are removed on every read and write. Signing out and deleting the account clear all of it, and so does deleting
// the app. With place ideas turned off (Account), no stops and no Hidden or break times are kept, and turning it off
// deletes both.

const KEY = 'waybi:place-suggestions';
/** A "Not here" is kept for good, but the list stays small: the oldest go past this many. */
const MAX_DECLINED = 200;
const MAX_SHOWN = 200;

let memory: SuggestionMemory | null = null;
const listeners = new Set<() => void>();
/**
 * Called when place ideas are turned on or off, or the memory is cleared, so an open map and the Account switch
 * follow. Not on other saves: the map reads the memory once per visit, so a card stays up until answered.
 */
export function onSuggestionMemory(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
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
  if (current.ideasOff) return;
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
  // Hidden and break times are kept only so place ideas never count those stops; with place ideas off, none are kept.
  if (current.ideasOff) return;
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

/**
 * Place ideas on or off (Account, on by default; owner, Dec 29). Off deletes the stops kept so far and keeps no new
 * ones; the areas someone said "Not here" to stay, so turning it back on never brings those questions back.
 */
export async function setPlaceIdeas(on: boolean) {
  const current = await load();
  const now = Date.now();
  await save(
    on
      ? // Nothing from before it was turned on counts: no Hidden or break times were kept meanwhile, so that time is
        // treated as one quiet span (kept 7 days like any other).
        { ...current, ideasOff: false, quiet: [{ from: 0, to: now }], quietSince: null }
      : { ...current, ideasOff: true, stops: [], quiet: [], quietSince: null },
  );
  listeners.forEach((listener) => listener());
}

/** For sign-out and account deletion. */
export async function forgetSuggestionMemory() {
  memory = empty();
  listeners.forEach((listener) => listener());
  await AsyncStorage.removeItem(KEY).catch(() => undefined);
}
