import { defineSecret } from 'firebase-functions/params';

import { isForcedFixture } from '../../emulator.js';
import { getOmdbTitle, popularOmdb, searchOmdb } from './omdb.js';
import { getTmdbTitle, getTmdbTrailerUrl, popularTmdb, searchTmdb } from './tmdb.js';
import type { MovieSearchResult, MovieSnapshot, PopularMovie } from './types.js';

export const OMDB_API_KEY = defineSecret('OMDB_API_KEY');
export const TMDB_API_KEY = defineSecret('TMDB_API_KEY');

export interface MovieProvider {
  id: 'tmdb' | 'omdb';
  isBudgeted: boolean;
  getKey: () => string;
  search: (apiKey: string, query: string, beforeUpstreamCall: () => Promise<void>) => Promise<MovieSearchResult[]>;
  /** What is in theaters or opening soon, most popular first; empty when the provider can't say. */
  popular: (apiKey: string) => Promise<PopularMovie[]>;
  getTitle: (apiKey: string, providerId: string) => Promise<MovieSnapshot>;
  /** The film's YouTube trailer link; null when it has none or the provider doesn't know trailers. */
  getTrailerUrl: (apiKey: string, providerId: string) => Promise<string | null>;
}

const PROVIDERS: Record<MovieProvider['id'], MovieProvider> = {
  tmdb: { id: 'tmdb', isBudgeted: false, getKey: () => (isForcedFixture('tmdb') ? '' : TMDB_API_KEY.value()), search: searchTmdb, popular: popularTmdb, getTitle: getTmdbTitle, getTrailerUrl: getTmdbTrailerUrl },
  omdb: { id: 'omdb', isBudgeted: true, getKey: () => (isForcedFixture('omdb') ? '' : OMDB_API_KEY.value()), search: searchOmdb, popular: popularOmdb, getTitle: getOmdbTitle, getTrailerUrl: async () => null },
};

/** TMDB whenever its key is set, otherwise OMDb; `MOVIE_PROVIDER=omdb|tmdb` forces one. */
export function pickProvider(): MovieProvider {
  const forced = process.env.MOVIE_PROVIDER;
  if (forced === 'omdb' || forced === 'tmdb') {
    return PROVIDERS[forced];
  }

  const result = !isForcedFixture('tmdb') && TMDB_API_KEY.value() ? PROVIDERS.tmdb : PROVIDERS.omdb;
  return result;
}

const KEY_PATTERNS: Array<{ provider: MovieProvider['id']; pattern: RegExp }> = [
  { provider: 'omdb', pattern: /^imdb-(tt[0-9]{7,10})$/ },
  { provider: 'tmdb', pattern: /^tmdb-([0-9]{1,9})$/ },
];

/** A saved movie keeps asking the provider that issued its key, whichever one is the default now. */
export function resolveMovieKey(movieKey: string): { provider: MovieProvider; providerId: string } | null {
  const match = KEY_PATTERNS.map(({ provider, pattern }) => ({ provider, id: movieKey.match(pattern)?.[1] })).find(
    ({ id }) => id,
  );
  const result = match?.id ? { provider: PROVIDERS[match.provider], providerId: match.id } : null;
  return result;
}
