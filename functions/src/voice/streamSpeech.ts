import { getApps, initializeApp } from 'firebase-admin/app';
import { isForcedFixture, isRunningInEmulator } from '../emulator.js';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { onRequest } from 'firebase-functions/v2/https';

import { verifyCaller } from '../assistant/verifyCaller.js';
import { isGateOpenForToken } from '../gates/assertGateOpen.js';
import {
  answerServedCors,
  isServedOrigin,
  SERVED_ORIGINS,
} from '../servedOrigins.js';
import { createOptionalSecretReader } from '../imageSearch/optionalSecret.js';
import { createDeepgramAura } from './providers/deepgramAura.js';
import { createGeminiTts } from './providers/geminiTts.js';
import { createGoogleTts } from './providers/googleTts.js';
import type { TtsProvider } from './providers/types.js';
import { releaseSpeech, reserveSpeech } from './usage.js';
import { VOICE_APPS } from './voiceApps.js';
import {
  costMicros,
  TTS_MAX_CHARS,
  VOICE_PROVIDER_DEFAULT,
} from './voiceConfig.js';

if (getApps().length === 0) {
  initializeApp();
}

export type SpeechPriority = 'ack' | 'reply' | 'summary';

export type SpeechRequest =
  | {
      ok: true;
      appId: string;
      text: string;
      priority: SpeechPriority;
      timeZone: string;
      voiceName: string;
      speed: number;
      delivery: 'whisper' | null;
    }
  | { ok: false; status: number; error: string };

const PRIORITIES: readonly string[] = ['ack', 'reply', 'summary'];
const PROVIDER_TIMEOUT_MS = 10_000;
const TONE_RATE = 24_000;

const refuse = (status: number, error: string): SpeechRequest => ({
  ok: false,
  status,
  error,
});

/** The method, origin and body checks; the person's tokens are checked by the handler. */
export function readSpeechRequest({
  method,
  origin,
  body,
  allowedOrigins,
}: {
  method: string;
  origin: string | undefined;
  body: unknown;
  allowedOrigins: readonly (string | RegExp)[];
}): SpeechRequest {
  if (method !== 'POST') return refuse(405, 'method');
  if (!isServedOrigin(origin, allowedOrigins)) return refuse(403, 'origin');

  const { appId, text, priority, timeZone, voiceId, speed, delivery } = (body ??
    {}) as Record<string, unknown>;
  if (typeof appId !== 'string' || !Object.hasOwn(VOICE_APPS, appId)) {
    return refuse(400, 'app');
  }
  if (typeof text !== 'string' || text.trim() === '')
    return refuse(400, 'text');
  if (text.length > TTS_MAX_CHARS) return refuse(413, 'too-long');
  if (typeof priority !== 'string' || !PRIORITIES.includes(priority)) {
    return refuse(400, 'priority');
  }
  if (delivery !== undefined && delivery !== null && delivery !== 'whisper') {
    return refuse(400, 'delivery');
  }
  const { voiceNames, defaultVoice, speedRange } = VOICE_APPS[appId];
  return {
    ok: true,
    appId,
    text,
    priority: priority as SpeechPriority,
    timeZone:
      typeof timeZone === 'string' && timeZone.length <= 64 ? timeZone : 'UTC',
    voiceName:
      typeof voiceId === 'string' && voiceNames.includes(voiceId)
        ? voiceId
        : defaultVoice,
    speed:
      typeof speed === 'number' &&
      Number.isFinite(speed) &&
      speed >= speedRange.min &&
      speed <= speedRange.max
        ? Math.round(speed * 100) / 100
        : 1,
    delivery: delivery === 'whisper' ? 'whisper' : null,
  };
}

const secretReader = createOptionalSecretReader({ fetch: globalThis.fetch });
const keyState = { isMissingLogged: false };

const SECRET_NAMES = {
  deepgramAura: 'DEEPGRAM_API_KEY',
  geminiTts: 'GEMINI_API_KEY',
} as const;

// One client keeps its gRPC channel open across requests.
const kept: { googleTts: TtsProvider | null } = { googleTts: null };

const getProvider = async (
  id: typeof VOICE_PROVIDER_DEFAULT | keyof typeof SECRET_NAMES,
): Promise<TtsProvider | null> => {
  if (id === 'googleTts') {
    // Locally the emulator answers a tone, unless the developer opts into real speech through their own Google sign-in.
    if (isRunningInEmulator() && process.env.VOICE_REAL_SPEECH !== '1')
      return null;
    kept.googleTts ??= createGoogleTts({
      projectId: process.env.GCLOUD_PROJECT ?? '',
    });
    return kept.googleTts;
  }
  if (isForcedFixture(id === 'deepgramAura' ? 'deepgram' : 'gemini')) {
    return null;
  }
  const apiKey = await secretReader(
    SECRET_NAMES[id],
    AbortSignal.timeout(4_000),
  );
  if (apiKey === null) return null;
  return id === 'deepgramAura'
    ? createDeepgramAura({ apiKey })
    : createGeminiTts({ apiKey });
};

// Locally the default voice needs the developer's own Google sign-in, so a local Gemini key speaks the same voice instead.
const pickProviderId = (): typeof VOICE_PROVIDER_DEFAULT | 'geminiTts' =>
  isRunningInEmulator() &&
  process.env.VOICE_REAL_SPEECH !== '1' &&
  !isForcedFixture('google-tts') &&
  !isForcedFixture('gemini') &&
  (process.env[SECRET_NAMES.geminiTts] ?? '').trim() !== ''
    ? 'geminiTts'
    : VOICE_PROVIDER_DEFAULT;

const TONE_CHUNKS = 4;

const makeTone = () => {
  const count = Math.round(TONE_RATE * 0.6);
  const fade = Math.round(TONE_RATE * 0.05);
  const pcm = new Uint8Array(count * 2);
  const view = new DataView(pcm.buffer);
  Array.from({ length: count }).forEach((_, index) =>
    view.setInt16(
      index * 2,
      Math.round(
        Math.sin((2 * Math.PI * 440 * index) / TONE_RATE) *
          3_000 *
          Math.min(1, index / fade, (count - index) / fade),
      ),
      true,
    ),
  );
  const size = Math.ceil(count / TONE_CHUNKS) * 2;
  return Array.from({ length: TONE_CHUNKS }, (_, index) =>
    pcm.slice(index * size, (index + 1) * size),
  ).filter((chunk) => chunk.length > 0);
};

const toStatus = (error: unknown) =>
  Number(/answered (\d{3})/.exec(String(error))?.[1]) || null;

export const streamSpeech = onRequest(
  {
    region: 'us-central1',
    maxInstances: 10,
    timeoutSeconds: 30,
  },
  async (req, res) => {
    if (answerServedCors(req, res)) return;
    const fail = (status: number, error: string, extra = {}) => {
      res.status(status).json({ error, ...extra });
    };

    // A warm-up starts the instance and checks the caller's tokens ahead of the first line; it speaks and counts nothing.
    const isWarm = (req.body as { warm?: unknown } | undefined)?.warm === true;
    const request = isWarm
      ? null
      : readSpeechRequest({
          method: req.method,
          origin: req.headers.origin,
          body: req.body,
          allowedOrigins: SERVED_ORIGINS,
        });
    if (request !== null && !request.ok) {
      return fail(request.status, request.error);
    }
    if (isWarm && req.method !== 'POST') return fail(405, 'method');
    if (isWarm && !isServedOrigin(req.headers.origin, SERVED_ORIGINS)) {
      return fail(403, 'origin');
    }

    // Building the provider's client costs no money, so it runs while the caller's tokens are checked; nothing is synthesized until the line is allowed.
    const providerId = pickProviderId();
    const providerPromise =
      request === null
        ? null
        : getProvider(providerId).catch((error: unknown) => {
            logger.error('voice.providerBuildFailed', {
              event: 'voice.providerBuildFailed',
              error: String(error),
            });
            return 'failed' as const;
          });
    const caller = await verifyCaller(req);
    if ('error' in caller) return fail(401, caller.error);
    const { uid } = caller;
    if (request === null) {
      const warmProvider = await getProvider(VOICE_PROVIDER_DEFAULT);
      await warmProvider?.warm?.().catch((error: unknown) => {
        logger.warn('voice.warmFailed', {
          event: 'voice.warmFailed',
          error: String(error),
        });
      });
      res.status(204).end();
      return;
    }

    const { appId, text, timeZone, voiceName, speed, delivery } = request;
    const isWhisper = delivery === 'whisper';
    const limits = VOICE_APPS[appId];
    const built = await providerPromise;
    if (built === 'failed') return fail(503, 'unavailable');
    const provider = built;
    if (provider === null && !isRunningInEmulator()) {
      if (!keyState.isMissingLogged) {
        keyState.isMissingLogged = true;
        logger.error('voice.speechKeyMissing', {
          event: 'voice.speechKeyMissing',
        });
      }
      return fail(503, 'unavailable');
    }
    keyState.isMissingLogged = false;

    const firestore = getFirestore();
    const now = Date.now();
    const characters = text.length;
    const cost = costMicros(
      providerId,
      { characters, audioSeconds: Math.ceil(characters / 12) },
      isWhisper,
    );
    const release = () =>
      releaseSpeech(firestore, {
        uid,
        now,
        timeZone,
        characters,
        costMicros: cost,
      });
    // The gate read and the reservation do not depend on each other, so they run together; a closed gate gives the reservation back.
    const [isGateOk, held] = await Promise.all([
      limits.gate === null
        ? true
        : isGateOpenForToken(
            caller.token,
            appId,
            limits.gate.id,
            limits.gate.defaultRollout,
          ).catch((error: unknown) => {
            logger.warn('voice.gateReadFailed', {
              appId,
              error: String(error),
            });
            return false;
          }),
      reserveSpeech(firestore, {
        uid,
        limits,
        now,
        timeZone,
        characters,
        costMicros: cost,
      }).catch(() => {
        logger.error('voice.reserveFailed', { event: 'voice.reserveFailed' });
        return 'failed' as const;
      }),
    ]);
    if (!isGateOk) {
      if (held === null) await release().catch(() => undefined);
      return fail(403, 'gate');
    }
    if (held === 'failed') return fail(503, 'unavailable');
    if (held !== null) return fail(429, 'held', { reason: held });

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Access-Control-Expose-Headers',
      'X-Voice-Provider, X-Voice-Name',
    );
    if (provider === null) {
      res.setHeader('Content-Type', `audio/L16; rate=${TONE_RATE}; channels=1`);
      res.setHeader('X-Voice-Provider', 'emulator');
      res.status(200);
      makeTone().forEach((chunk) => res.write(chunk));
      res.end();
      return;
    }

    const aborter = new AbortController();
    const isEnded = { value: false };
    const isClientGone = { value: false };
    res.on('close', () => {
      if (isEnded.value) return;
      isClientGone.value = true;
      aborter.abort();
    });
    // The timeout guards only the wait for the first audio; a long line may stream for longer.
    const firstAudioTimer = setTimeout(
      () => aborter.abort(new Error('No audio in time')),
      PROVIDER_TIMEOUT_MS,
    );
    const signal = aborter.signal;

    const voiceIdOf = (name: string) =>
      providerId === 'googleTts'
        ? isWhisper
          ? name
          : `en-US-Chirp3-HD-${name}`
        : limits.voices[providerId];
    // A whispered line names its own voice, and only Google has a voice per stand-in name.
    const voicesToTry =
      isWhisper || providerId !== 'googleTts'
        ? [voiceName]
        : [
            voiceName,
            ...limits.fallbackVoices.filter((name) => name !== voiceName),
          ];
    const speakWith = async (
      names: string[],
    ): Promise<{
      name: string;
      contentType: string;
      reader: ReadableStreamDefaultReader<Uint8Array>;
      first: Uint8Array;
    } | null> => {
      const [name, ...rest] = names;
      if (name === undefined || isClientGone.value) return null;
      const speech = await provider
        .speak({
          text,
          voiceId: voiceIdOf(name),
          format: 'mp3',
          speed,
          ...(isWhisper && { delivery }),
          signal,
        })
        .catch((error: unknown) => {
          if (isClientGone.value) return null;
          const status = toStatus(error);
          // A stale channel after a long idle answers UNAVAILABLE; the next request builds a fresh client.
          if (status === 503) kept.googleTts = null;
          logger.error('voice.speechFailed', {
            event: 'voice.speechFailed',
            status,
            delivery,
            voiceName: name,
          });
          if (
            (status === 401 || status === 403) &&
            providerId !== 'googleTts'
          ) {
            secretReader.forget(SECRET_NAMES[providerId]);
          }
          return null;
        });
      const reader = speech?.stream.getReader() ?? null;
      const first = reader ? await reader.read().catch(() => null) : null;
      if (speech && reader && first && !first.done && first.value.length > 0) {
        return {
          name,
          contentType: speech.contentType,
          reader,
          first: first.value,
        };
      }
      await reader?.cancel().catch(() => undefined);
      if (speech && !isClientGone.value) {
        kept.googleTts = null;
        logger.error('voice.speechFailed', {
          event: 'voice.speechFailed',
          status: null,
          delivery,
          voiceName: name,
        });
      }
      return aborter.signal.aborted ? null : speakWith(rest);
    };
    const spoken = await speakWith(voicesToTry);
    clearTimeout(firstAudioTimer);
    if (spoken === null) {
      await release();
      if (isClientGone.value) return;
      return fail(502, 'unavailable');
    }
    const { reader } = spoken;

    logger.info('voice.speechStarted', {
      event: 'voice.speechStarted',
      providerId,
      voiceName: spoken.name,
      speed,
      delivery,
    });
    res.status(200);
    res.setHeader('Content-Type', spoken.contentType);
    res.setHeader('X-Voice-Provider', providerId);
    res.setHeader('X-Voice-Name', spoken.name);
    const write = async (bytes: Uint8Array) => {
      if (res.destroyed) throw new Error('The client left');
      if (res.write(bytes)) return;
      await new Promise((resolve) => {
        res.once('drain', resolve);
        res.once('close', resolve);
      });
    };
    const pump = async (): Promise<void> => {
      const chunk = await reader.read();
      if (chunk.done) return;
      await write(chunk.value);
      return pump();
    };
    try {
      await write(spoken.first);
      await pump();
    } catch (error) {
      if (aborter.signal.aborted) {
        logger.info('voice.speechLeft', { event: 'voice.speechLeft' });
      } else {
        logger.error('voice.speechCut', {
          event: 'voice.speechCut',
          status: toStatus(error),
        });
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
    isEnded.value = true;
    res.end();
  },
);
