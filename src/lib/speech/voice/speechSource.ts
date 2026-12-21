import {
  describeThrown,
  recordSpeechEvent,
} from '@/lib/speech/speechDiagnostics';
import type {
  SpeechDelivery,
  SpeechHeldReason,
  SpeechPriority,
} from '@/lib/speech/voice/types';

const readVoiceName = (name: string | null) =>
  name === null || name === '' ? {} : { voiceName: name };

export type SpeechFetch =
  | {
      status: 'ready';
      body: ReadableStream<Uint8Array>;
      provider: string;
      contentType: string;
      /** The voice the server spoke with, which can be a stand-in for the one asked for; absent when it didn't say. */
      voiceName?: string;
    }
  | { status: 'held'; reason: SpeechHeldReason }
  | { status: 'unavailable'; detail: string };

export interface SpeechVoice {
  voiceId: string | null;
  speed: number | null;
}

export interface SpeechSource {
  fetchSpeech: (
    text: string,
    priority: SpeechPriority,
    signal: AbortSignal,
    voice?: SpeechVoice,
    delivery?: SpeechDelivery,
  ) => Promise<SpeechFetch>;
  /** Starts the speech server and checks sign-in ahead of the first line, so it isn't a cold start; speaks and counts nothing. */
  warm?: () => Promise<void>;
}

const isHeldReason = (value: unknown): value is SpeechHeldReason =>
  value === 'speechLimit' || value === 'budgetReached';

const toErrorCode = (body: string) => {
  try {
    const { error } = JSON.parse(body) as { error?: unknown };
    return typeof error === 'string' && /^[a-z][a-z-]{0,39}$/.test(error)
      ? error
      : '';
  } catch {
    return '';
  }
};

/** Asks the app's speech endpoint for audio. */
export const createSpeechSource = ({
  appId,
  url,
  getHeaders,
  readVoice,
}: {
  appId: string;
  url: string;
  getHeaders: () => Promise<Record<string, string> | null>;
  readVoice?: () => SpeechVoice;
}): SpeechSource => ({
  warm: async () => {
    const headers = await getHeaders().catch(
      (error: unknown) => `Sign-in headers failed: ${describeThrown(error)}`,
    );
    if (headers === null) return;
    if (typeof headers === 'string') {
      recordSpeechEvent(`Voice warm-up, ${headers}`);
      return;
    }
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ warm: true }),
    })
      .then((response) => {
        if (!response.ok) {
          recordSpeechEvent(`Voice warm-up answered HTTP ${response.status}`);
        }
      })
      .catch((error: unknown) => {
        recordSpeechEvent(`Voice warm-up failed: ${describeThrown(error)}`);
      });
  },
  fetchSpeech: async (text, priority, signal, voice, delivery) => {
    try {
      const headers = await getHeaders().catch(
        (error: unknown) => `Sign-in headers failed: ${describeThrown(error)}`,
      );
      if (typeof headers === 'string') {
        return { status: 'unavailable', detail: headers };
      }
      if (headers === null) {
        return { status: 'unavailable', detail: 'No sign-in headers yet' };
      }
      const { voiceId, speed } = voice ??
        readVoice?.() ?? { voiceId: null, speed: null };
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          appId,
          text,
          priority,
          voiceId,
          speed,
          ...(delivery ? { delivery } : {}),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
        signal,
      });
      if (response.status === 429) {
        const answer = (await response.json()) as { reason?: unknown };
        return isHeldReason(answer.reason)
          ? { status: 'held', reason: answer.reason }
          : { status: 'unavailable', detail: 'HTTP 429' };
      }
      if (!response.ok || response.body === null) {
        const code = response.ok
          ? ''
          : await response
              .text()
              .then(toErrorCode)
              .catch(() => '');
        return {
          status: 'unavailable',
          detail: response.ok
            ? 'No body'
            : `HTTP ${response.status}${code === '' ? '' : `: ${code}`}`,
        };
      }
      return {
        status: 'ready',
        body: response.body,
        provider: response.headers.get('X-Voice-Provider') ?? 'unknown',
        contentType: response.headers.get('Content-Type') ?? '',
        ...readVoiceName(response.headers.get('X-Voice-Name')),
      };
    } catch (error) {
      return { status: 'unavailable', detail: describeThrown(error) };
    }
  },
});

/** Whether the person picked a different voice or speed than the one a conversation is speaking with. */
export const isOtherVoice = (
  held: SpeechVoice | null,
  wanted: SpeechVoice | null,
) =>
  held !== null &&
  wanted !== null &&
  (held.voiceId !== wanted.voiceId || held.speed !== wanted.speed);

/** A source that always speaks with this voice and speed. */
export const withSpeechVoice = (
  source: SpeechSource,
  voice: SpeechVoice,
): SpeechSource => ({
  warm: source.warm,
  fetchSpeech: (text, priority, signal, _voice, delivery) =>
    source.fetchSpeech(text, priority, signal, voice, delivery),
});

interface CachedSpeech {
  chunks: Uint8Array[];
  storedAt: number;
  provider: string;
  contentType: string;
  voiceName?: string;
}

/** The last few lines' audio, kept for the session (or `maxAgeMs`, when given) so a replay costs no request. */
export const createSpeechCache = (limit = 10, maxAgeMs = Infinity) => {
  const lines = new Map<string, CachedSpeech>();
  return {
    get: (key: string) => {
      const line = lines.get(key);
      if (line && Date.now() - line.storedAt > maxAgeMs) {
        lines.delete(key);
        return undefined;
      }
      return line;
    },
    set: (key: string, speech: Omit<CachedSpeech, 'storedAt'>) => {
      lines.delete(key);
      lines.set(key, { ...speech, storedAt: Date.now() });
      [...lines.keys()]
        .slice(0, Math.max(0, lines.size - limit))
        .forEach((oldest) => lines.delete(oldest));
    },
  };
};

const toStream = (chunks: Uint8Array[]) =>
  new ReadableStream<Uint8Array>({
    start: (controller) => {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  });

/** A source that answers a line it has already fetched from `cache` (by voice and text) and keeps each answer it reads to the end. */
export const withSpeechCache = (
  source: SpeechSource,
  cache: ReturnType<typeof createSpeechCache>,
  voiceKey: string,
): SpeechSource => ({
  warm: source.warm,
  fetchSpeech: async (text, priority, signal, voice, delivery) => {
    const key = `${voiceKey}|${delivery ?? ''}|${text}`;
    const hit = cache.get(key);
    if (hit) {
      return {
        status: 'ready',
        body: toStream(hit.chunks),
        provider: hit.provider,
        contentType: hit.contentType,
        ...readVoiceName(hit.voiceName ?? null),
      };
    }
    const answer = await source.fetchSpeech(
      text,
      priority,
      signal,
      voice,
      delivery,
    );
    if (answer.status !== 'ready') return answer;
    const chunks: Uint8Array[] = [];
    return {
      ...answer,
      body: answer.body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform: (chunk, controller) => {
            chunks.push(chunk);
            controller.enqueue(chunk);
          },
          flush: () => {
            if (chunks.length > 0) {
              cache.set(key, {
                chunks,
                provider: answer.provider,
                contentType: answer.contentType,
                ...readVoiceName(answer.voiceName ?? null),
              });
            }
          },
        }),
      ),
    };
  },
});
