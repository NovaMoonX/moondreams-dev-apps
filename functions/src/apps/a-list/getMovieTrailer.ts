import { getApps, initializeApp } from 'firebase-admin/app';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { isFresh, readCache, toCacheId, writeCache } from './movieCache.js';
import { OMDB_API_KEY, resolveMovieKey, TMDB_API_KEY } from './movieProvider.js';

if (getApps().length === 0) {
  initializeApp();
}

const DAY_MS = 86_400_000;
const FOUND_CACHE_MS = 7 * DAY_MS;
// A film with no trailer yet is asked about again the next day.
const MISSING_CACHE_MS = DAY_MS;

export const getMovieTrailer = onCall(
  {
    region: 'us-central1',
    maxInstances: 5,
    timeoutSeconds: 20,
    secrets: [OMDB_API_KEY, TMDB_API_KEY],
    cors: ['https://apps.moondreams.dev', /^https:\/\/moondreams-dev-apps.*\.web\.app$/],
  },
  async (request): Promise<{ trailerUrl: string | null }> => {
    if (!request.auth?.uid) {
      throw new HttpsError('unauthenticated', 'Sign in to look up a trailer.');
    }

    const movieKey = typeof request.data?.movieKey === 'string' ? request.data.movieKey : '';
    const resolved = resolveMovieKey(movieKey);
    if (!resolved) {
      throw new HttpsError('invalid-argument', 'That movie id is not valid.');
    }

    const cacheId = toCacheId(`trailer:${movieKey}`);
    const cached = await readCache<string | null>('searchCache', cacheId);
    if (cached && isFresh(cached, cached.value === null ? MISSING_CACHE_MS : FOUND_CACHE_MS)) {
      return { trailerUrl: cached.value };
    }

    const { provider, providerId } = resolved;
    const trailerUrl = await provider.getTrailerUrl(provider.getKey(), providerId);
    await writeCache('searchCache', cacheId, trailerUrl);
    return { trailerUrl };
  },
);
