import { getApps, initializeApp } from 'firebase-admin/app';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { lookUpMovie } from './movieLookup.js';
import { OMDB_API_KEY, TMDB_API_KEY } from './movieProvider.js';
import type { MovieSnapshot } from './types.js';

if (getApps().length === 0) {
  initializeApp();
}

export const getMovie = onCall(
  {
    region: 'us-central1',
    maxInstances: 5,
    timeoutSeconds: 20,
    secrets: [OMDB_API_KEY, TMDB_API_KEY],
    cors: ['https://apps.moondreams.dev', /^https:\/\/moondreams-dev-apps.*\.web\.app$/],
  },
  async (request): Promise<MovieSnapshot> => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Sign in to look up a movie.');
    }

    const movieKey = typeof request.data?.movieKey === 'string' ? request.data.movieKey : '';
    const movie = await lookUpMovie(uid, movieKey);
    if (!movie) {
      throw new HttpsError('invalid-argument', 'That movie id is not valid.');
    }
    return movie;
  },
);
