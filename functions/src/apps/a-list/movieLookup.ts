import { reserveLookup } from './lookupBudget.js';
import { isFresh, readCache, writeCache } from './movieCache.js';
import { resolveMovieKey } from './movieProvider.js';
import type { MovieSnapshot } from './types.js';

const DAY_MS = 86_400_000;
const RELEASED_CACHE_MS = 30 * DAY_MS;
// Unreleased (or undated) movies are the ones whose dates move, so they're re-checked daily.
const UNRELEASED_CACHE_MS = DAY_MS;

function getCacheAge(movie: MovieSnapshot) {
  const isReleased = movie.releaseDate !== null && movie.releaseDate <= Date.now();
  return isReleased ? RELEASED_CACHE_MS : UNRELEASED_CACHE_MS;
}

/** A movie's current details from the shared cache or its provider, counted against the person's lookups where the provider is limited; null for a key no provider issued. */
export async function lookUpMovie(uid: string, movieKey: string): Promise<MovieSnapshot | null> {
  const resolved = resolveMovieKey(movieKey);
  if (!resolved) {
    return null;
  }

  const cached = await readCache<MovieSnapshot>('movieCache', movieKey);
  if (cached && isFresh(cached, getCacheAge(cached.value))) {
    return cached.value;
  }

  const { provider, providerId } = resolved;
  if (provider.isBudgeted) {
    await reserveLookup(uid);
  }
  const movie = await provider.getTitle(provider.getKey(), providerId);
  await writeCache('movieCache', movieKey, movie);
  return movie;
}
