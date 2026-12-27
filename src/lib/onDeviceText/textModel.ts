import {
  clearFallback,
  removeFallback,
  reportFallback,
} from '@/lib/fallbacks/fallbacks';
import {
  findTextModel,
  getTextModelCacheName,
  TEXT_MODEL_FALLBACK_KEYS,
  TEXT_MODEL_LOCAL_PATH,
  type TextModelVersion,
} from '@/lib/onDeviceText/config';
import {
  getTextModelState,
  refreshTextModelStored,
} from '@/lib/onDeviceText/modelStore';
import {
  markVerdict,
  readVerdicts,
  trackLoading,
} from '@/lib/onDeviceText/verdicts';
import type {
  FromTextWorker,
  ToTextWorker,
} from '@/lib/onDeviceText/workerMessages';

export interface GenerateOptions {
  system: string;
  prompt: string;
  maxTokens: number;
  signal?: AbortSignal;
  /** The whole answer so far, each time more of it arrives. */
  onText?: (text: string) => void;
}

const LOAD_TIMEOUT_MS = 120_000;
const IDLE_UNLOAD_MS = 2 * 60_000;
const SLOW_FIRST_WORDS_MS = 10_000;
// About the length of a real ask, so the timing test reads as much as one does.
const TEST_PROMPT = 'The sky is blue and the grass is green today. '.repeat(40);

const store = {
  worker: null as Worker | null,
  loading: null as Promise<void> | null,
  onMessage: null as ((message: FromTextWorker) => void) | null,
  onCrash: null as ((error: Error) => void) | null,
  abandon: null as (() => void) | null,
  queue: Promise.resolve() as Promise<unknown>,
  idleId: null as number | null,
  nextId: 1,
};

/** Frees the model from memory; the download stays. */
export const unloadTextModel = () => {
  if (store.idleId !== null) window.clearTimeout(store.idleId);
  store.worker?.terminate();
  store.worker = null;
  store.loading = null;
  store.idleId = null;
  store.onMessage = null;
  store.onCrash = null;
  store.abandon?.();
  removeFallback(TEXT_MODEL_FALLBACK_KEYS.model);
};

const reportModelFailure = (stage: string, error: unknown) =>
  reportFallback({
    key: TEXT_MODEL_FALLBACK_KEYS.model,
    feature: 'On-device model',
    wanted: 'the model kept on this device',
    used: 'answers without a model',
    reason: "it couldn't answer",
    cause: {
      stage,
      detail: error instanceof Error ? error.message : String(error),
    },
  });

const startWorker = (version: TextModelVersion) => {
  const worker = new Worker(new URL('./textWorker.ts', import.meta.url), {
    type: 'module',
  });
  store.worker = worker;
  return new Promise<void>((resolve, reject) => {
    const timeoutId = window.setTimeout(
      () => reject(new Error('The model took too long to start')),
      LOAD_TIMEOUT_MS,
    );
    const settle = (error: Error | null) => {
      window.clearTimeout(timeoutId);
      store.abandon = null;
      if (error === null) resolve();
      else reject(error);
    };
    store.abandon = () => settle(new Error('The model was unloaded'));
    store.onCrash = settle;
    worker.onerror = (event) =>
      store.onCrash?.(new Error(event.message || 'The model stopped'));
    worker.onmessage = (event: MessageEvent<FromTextWorker>) => {
      const message = event.data;
      if (message.type === 'ready') settle(null);
      else if (message.type === 'failed' && message.id === null) {
        settle(new Error(message.message));
      } else store.onMessage?.(message);
    };
    const load: ToTextWorker = {
      type: 'load',
      modelId: version.id,
      localPath: TEXT_MODEL_LOCAL_PATH,
      cacheName: getTextModelCacheName(version.id),
      files: version.files.map(({ name, url }) => ({ name, url })),
      dtype: version.dtype,
      device: 'webgpu',
    };
    worker.postMessage(load);
  });
};

const loadModel = (version: TextModelVersion) => {
  store.loading ??= trackLoading(version.id, () => startWorker(version));
  return store.loading;
};

const readUsableVersion = async () => {
  if (getTextModelState().isStored === null) await refreshTextModelStored();
  const { isStored, versionId } = getTextModelState();
  const version = isStored ? findTextModel(versionId) : null;
  if (version === null) return null;
  const verdict = (await readVerdicts())[version.id];
  return verdict === 'slow' || verdict === 'crashed'
    ? null
    : { version, isTested: verdict === 'fine' };
};

const ask = (
  version: TextModelVersion,
  isTested: boolean,
  { system, prompt, maxTokens, signal, onText }: GenerateOptions,
) =>
  new Promise<string | null>((resolve, reject) => {
    const worker = store.worker!;
    const id = store.nextId;
    store.nextId += 1;
    const post = (message: ToTextWorker) => worker.postMessage(message);
    const stop = () => post({ type: 'stop', id });
    // Timers are held back in a hidden tab, so only a wait the person watched counts.
    const timing = {
      id: isTested
        ? null
        : window.setTimeout(() => {
            if (document.hidden) return;
            markVerdict(version.id, 'slow');
            unloadTextModel();
          }, SLOW_FIRST_WORDS_MS),
    };
    const stopTiming = () => {
      if (timing.id !== null) window.clearTimeout(timing.id);
      timing.id = null;
    };
    const end = () => {
      stopTiming();
      signal?.removeEventListener('abort', stop);
      store.onMessage = null;
      store.onCrash = null;
      store.abandon = null;
    };
    const markFine = () => {
      if (timing.id === null) return;
      stopTiming();
      markVerdict(version.id, 'fine');
    };
    store.abandon = () => {
      end();
      resolve(null);
    };
    store.onCrash = (error) => {
      end();
      reject(error);
    };
    store.onMessage = (message) => {
      if (message.type === 'ready' || message.id !== id) return;
      if (message.type === 'failed') {
        end();
        reject(new Error(message.message));
        return;
      }
      markFine();
      if (message.type === 'text') {
        onText?.(message.text);
        return;
      }
      end();
      resolve(signal?.aborted ? null : message.text);
    };
    signal?.addEventListener('abort', stop);
    post({ type: 'generate', id, system, prompt, maxTokens });
  });

const run = async (options: GenerateOptions) => {
  const usable = await readUsableVersion();
  if (usable === null || options.signal?.aborted) return null;
  if (store.idleId !== null) window.clearTimeout(store.idleId);
  try {
    await loadModel(usable.version);
    if (options.signal?.aborted) return null;
    const text = await ask(usable.version, usable.isTested, options);
    clearFallback(TEXT_MODEL_FALLBACK_KEYS.model);
    return text;
  } catch (error) {
    console.error('The on-device model could not answer', error);
    unloadTextModel();
    reportModelFailure('model run', error);
    return null;
  } finally {
    if (store.worker !== null) {
      store.idleId = window.setTimeout(unloadTextModel, IDLE_UNLOAD_MS);
    }
  }
};

/**
 * Writes an answer with the kept model, loading it first when needed; one at a time. Null when there is no usable
 * model, it failed or the ask was aborted, so the caller answers without one.
 */
export const generate = (options: GenerateOptions) => {
  const result = store.queue.then(() => run(options));
  store.queue = result.catch(() => null);
  return result;
};

/** Times a first answer once, so a version too slow here is ruled out before anyone waits on it. */
export const testTextModel = async () => {
  const usable = await readUsableVersion();
  if (usable === null || usable.isTested) return;
  await generate({
    system: 'Reply with OK.',
    prompt: TEST_PROMPT,
    maxTokens: 4,
  });
};
