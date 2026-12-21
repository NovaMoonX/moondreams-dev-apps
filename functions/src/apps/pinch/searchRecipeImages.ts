import { HttpsError, onCall } from 'firebase-functions/v2/https';

import {
  MIN_QUERY_LENGTH,
  normalizeQuery,
  searchImages,
} from '../../imageSearch/searchImages.js';
import { ImageSearchError } from '../../imageSearch/types.js';
import { createImageSearchDeps } from './imageSearchDeps.js';

export const searchRecipeImages = onCall(
  {
    region: 'us-central1',
    maxInstances: 5,
    timeoutSeconds: 30,
    cors: [
      'https://apps.moondreams.dev',
      /^https:\/\/moondreams-dev-apps.*\.web\.app$/,
    ],
  },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Sign in to look for photos.');
    }

    const query = normalizeQuery(request.data?.query);
    if (query.length < MIN_QUERY_LENGTH) {
      throw new HttpsError(
        'invalid-argument',
        'Search for a title of at least 2 characters.',
      );
    }

    try {
      const results = await searchImages(query, createImageSearchDeps(uid));
      return { results };
    } catch (error) {
      if (error instanceof ImageSearchError && error.code === 'rate_limited') {
        throw new HttpsError(
          'resource-exhausted',
          'Photo search is resting for a moment. Try again soon.',
        );
      }
      console.error('image search could not answer', {
        reason: error instanceof ImageSearchError ? error.code : 'unexpected',
      });
      throw new HttpsError(
        'unavailable',
        'We couldn’t look up photos just now.',
      );
    }
  },
);
