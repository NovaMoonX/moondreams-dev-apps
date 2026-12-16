import { httpsCallable } from 'firebase/functions';

import { functions } from '@/lib/firebase/config';

export interface VideoChannel {
  title: string;
  /** An https address; load it through `FallbackImage`. */
  imageUrl: string;
}

/** A YouTube video's channel name and picture, or null when they can't be found. */
export async function getVideoChannel(
  videoId: string,
): Promise<VideoChannel | null> {
  const callable = httpsCallable<
    { videoId: string },
    { channel: VideoChannel | null }
  >(functions, 'getVideoChannel');
  const result = await callable({ videoId });
  return result.data.channel;
}
