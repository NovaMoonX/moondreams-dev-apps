import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import { isForcedFixture, isRunningInEmulator } from '../emulator.js';
import { createOptionalSecretReader } from '../imageSearch/optionalSecret.js';
import type { FetchLike } from '../imageSearch/types.js';
import { createDailyReserve } from './dailyCap.js';
import { YOUTUBE_KEY_NAME } from './searchVideos.js';
import {
  isRecord,
  request,
  toText,
  VIDEOS_ENDPOINT,
  VIDEO_ID,
} from './youtube.js';

const CHANNELS_ENDPOINT = 'https://www.googleapis.com/youtube/v3/channels';
const DEADLINE_MS = 10_000;

export interface VideoChannel {
  title: string;
  imageUrl: string;
}

const toHttpsUrl = (value: unknown) => {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
};

const pickThumbnail = (thumbnails: unknown) => {
  if (!isRecord(thumbnails)) return null;
  for (const size of ['default', 'medium', 'high']) {
    const entry = thumbnails[size];
    const url = isRecord(entry) ? toHttpsUrl(entry.url) : null;
    if (url) return url;
  }
  return null;
};

const firstItem = (value: unknown) =>
  isRecord(value) && Array.isArray(value.items) && isRecord(value.items[0])
    ? value.items[0]
    : null;

/** A video's channel name and picture, or null when it can't be found. Never throws. */
export async function readVideoChannel(input: {
  fetch: FetchLike;
  key: string;
  videoId: string;
  signal: AbortSignal;
}): Promise<VideoChannel | null> {
  try {
    const video = firstItem(
      await request(
        input.fetch,
        `${VIDEOS_ENDPOINT}?${new URLSearchParams({ part: 'snippet', id: input.videoId })}`,
        input.key,
        input.signal,
      ),
    );
    const snippet = video && isRecord(video.snippet) ? video.snippet : null;
    const channelId =
      snippet && typeof snippet.channelId === 'string' ? snippet.channelId : '';
    const title = snippet ? toText(snippet.channelTitle) : '';
    if (channelId === '' || title === '') return null;
    const channel = firstItem(
      await request(
        input.fetch,
        `${CHANNELS_ENDPOINT}?${new URLSearchParams({ part: 'snippet', id: channelId })}`,
        input.key,
        input.signal,
      ),
    );
    const imageUrl =
      channel && isRecord(channel.snippet)
        ? pickThumbnail(channel.snippet.thumbnails)
        : null;
    return imageUrl ? { title, imageUrl } : null;
  } catch {
    return null;
  }
}

const fixtureChannel: VideoChannel = {
  title: 'Sample Channel',
  imageUrl: 'https://example.com/sample-channel.png',
};

let readSecret: ReturnType<typeof createOptionalSecretReader> | null = null;

/** The channel name and picture of one YouTube video for a signed-in person, so any app can show who made it. The key is read at run time; without one the answer is null (a fixture in the emulator). */
export const getVideoChannel = onCall(
  {
    region: 'us-central1',
    cors: [
      'https://apps.moondreams.dev',
      /^https:\/\/moondreams-dev-apps.*\.web\.app$/,
    ],
  },
  async (call): Promise<{ channel: VideoChannel | null }> => {
    if (!call.auth?.uid) {
      throw new HttpsError(
        'unauthenticated',
        'You must be signed in to look up a video.',
      );
    }
    const videoId =
      typeof call.data?.videoId === 'string' ? call.data.videoId : '';
    if (!VIDEO_ID.test(videoId)) {
      throw new HttpsError('invalid-argument', 'Provide a valid video id.');
    }
    if (isForcedFixture('youtube')) return { channel: fixtureChannel };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEADLINE_MS);
    try {
      const fetchLike: FetchLike = (url, init) => fetch(url, init);
      readSecret ??= createOptionalSecretReader({ fetch: fetchLike });
      const key = await readSecret(YOUTUBE_KEY_NAME, controller.signal);
      if (key === null) {
        return { channel: isRunningInEmulator() ? fixtureChannel : null };
      }
      const reserve = createDailyReserve(
        getFirestore(),
        'server/videoChannel/days',
      );
      if (!(await reserve())) return { channel: null };
      return {
        channel: await readVideoChannel({
          fetch: fetchLike,
          key,
          videoId,
          signal: controller.signal,
        }),
      };
    } catch {
      return { channel: null };
    } finally {
      clearTimeout(timer);
    }
  },
);
