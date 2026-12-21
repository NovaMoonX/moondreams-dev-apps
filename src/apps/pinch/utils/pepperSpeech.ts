import {
  createSpeechCache,
  createSpeechSource,
  withSpeechCache,
  type SpeechFetch,
  type SpeechSource,
} from '@/lib/speech/voice/speechSource';
import type { SpeechPriority } from '@/lib/speech/voice/types';
import {
  getHttpFunctionUrl,
  getSignedHeaders,
} from '@lib/firebase/httpFunction';

const CACHE_LINES = 4;
const CACHE_MAX_AGE_MS = 5 * 60_000;
const PREFETCH_TIMEOUT_MS = 30_000;

const drain = async (body: ReadableStream<Uint8Array>) => {
  const reader = body.getReader();
  const pump = async (): Promise<void> => {
    const chunk = await reader.read();
    if (!chunk.done) return pump();
  };
  await pump().catch(() => undefined);
};

/** Pepper's voice: the server's default for the app (Zephyr), never a pick; `prefetch` fetches a line ahead of its turn so it starts at once, and one never played is dropped after five minutes. */
export const createPepperSpeechSource = (): SpeechSource & {
  prefetch: (text: string, priority?: SpeechPriority) => void;
} => {
  const cached = withSpeechCache(
    createSpeechSource({
      appId: 'pinch',
      url: getHttpFunctionUrl('streamSpeech'),
      getHeaders: getSignedHeaders,
      readVoice: () => ({ voiceId: null, speed: null }),
    }),
    createSpeechCache(CACHE_LINES, CACHE_MAX_AGE_MS),
    'pepper',
  );
  const pending = new Map<string, Promise<SpeechFetch | null>>();
  return {
    warm: cached.warm,
    fetchSpeech: async (text, priority, signal, voice, delivery) => {
      const early = await pending.get(text);
      pending.delete(text);
      if (early) return early;
      return cached.fetchSpeech(text, priority, signal, voice, delivery);
    },
    prefetch: (text, priority = 'reply') => {
      if (text.trim() === '' || pending.has(text)) return;
      const job = cached
        .fetchSpeech(text, priority, AbortSignal.timeout(PREFETCH_TIMEOUT_MS))
        .then((answer): SpeechFetch | null => {
          if (answer.status !== 'ready') return null;
          // One branch fills the cache; the other is handed to the line if it plays while still arriving.
          const [toCache, toPlay] = answer.body.tee();
          void drain(toCache).then(() => {
            if (pending.get(text) !== job) return;
            pending.delete(text);
            void toPlay.cancel().catch(() => undefined);
          });
          return { ...answer, body: toPlay };
        })
        .catch((): null => null);
      pending.set(text, job);
    },
  };
};
