import {
  clearFallback,
  removeFallback,
  reportFallback,
} from '@/lib/fallbacks/fallbacks';
import {
  findTextModel,
  getTextModelCacheName,
  isTextModelOffered,
  TEXT_MODEL_FALLBACK_KEYS,
  TEXT_MODEL_PART_LIMIT,
  TEXT_MODEL_VERSIONS,
  TEXT_RUNTIME_CACHE_NAME,
  type TextModelFile,
  type TextModelId,
  type TextModelVersion,
} from '@/lib/onDeviceText/config';
import { clearVerdicts } from '@/lib/onDeviceText/verdicts';

/** Why the last download didn't finish: it stopped, there was no room, or a file wasn't the one expected. */
export type TextModelProblem = 'download' | 'space' | 'check';

export interface TextModelState {
  /** The version kept here or being downloaded. */
  versionId: TextModelId | null;
  isDownloading: boolean;
  loadedBytes: number;
  totalBytes: number;
  /** Whether every part of a version is kept on this device; null until looked at. */
  isStored: boolean | null;
  /** Bytes of an unfinished download kept for the next try. */
  keptBytes: number;
  problem: TextModelProblem | null;
  /** The raw error behind `problem`, for debug viewers. */
  problemDetail: string | null;
}

class FileCheckError extends Error {}

/** Throws unless the address is on this site, so no download or read can leave it. */
export const assertSameOrigin = (url: string, origin: string) => {
  if (new URL(url, origin).origin !== origin) {
    throw new Error(`Refused an address outside this site: ${url}`);
  }
};

const toHex = (buffer: ArrayBuffer) =>
  Array.from(new Uint8Array(buffer), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

/** Throws unless the bytes are the part the manifest lists. */
export const checkPart = async (blob: Blob, file: TextModelFile) => {
  if (blob.size !== file.bytes) {
    throw new FileCheckError(`${file.url} has the wrong size`);
  }
  const digest = await crypto.subtle.digest(
    'SHA-256',
    await blob.arrayBuffer(),
  );
  if (toHex(digest) !== file.sha256) {
    throw new FileCheckError(`${file.url} is not the expected file`);
  }
};

const HASH_HEADER = 'X-Sha256';

const describe = (error: unknown) =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

const store = {
  state: {
    versionId: null,
    isDownloading: false,
    loadedBytes: 0,
    totalBytes: 0,
    isStored: null,
    keptBytes: 0,
    problem: null,
    problemDetail: null,
  } as TextModelState,
  listeners: new Set<() => void>(),
  abort: null as AbortController | null,
};

const setState = (patch: Partial<TextModelState>) => {
  store.state = { ...store.state, ...patch };
  store.listeners.forEach((listener) => listener());
};

export const subscribeTextModel = (listener: () => void) => {
  store.listeners.add(listener);
  return () => {
    store.listeners.delete(listener);
  };
};

export const getTextModelState = () => store.state;

const reportStoreFallback = (
  key: string,
  reason: string,
  stage: string,
  detail: string,
) =>
  reportFallback({
    key,
    feature: 'On-device model',
    wanted: 'the model kept on this device',
    used: 'answers without a model',
    reason,
    cause: { stage, detail },
  });

/** The parts of a version already kept and checked, and the size they add up to. */
const readKeptParts = async (version: TextModelVersion) => {
  const name = getTextModelCacheName(version.id);
  if (!(await caches.has(name))) return { urls: new Set<string>(), bytes: 0 };
  const cache = await caches.open(name);
  const kept = await Promise.all(
    version.files.map(async (file) => {
      const response = await cache.match(file.url);
      return response?.headers.get(HASH_HEADER) === file.sha256 ? file : null;
    }),
  );
  const files = kept.filter((file) => file !== null);
  return {
    urls: new Set(files.map((file) => file.url)),
    bytes: files.reduce((sum, file) => sum + file.bytes, 0),
  };
};

/** Looks for a kept version on this device. */
export const refreshTextModelStored = async () => {
  if (store.abort !== null) return;
  try {
    const found = await Promise.all(
      TEXT_MODEL_VERSIONS.filter(isTextModelOffered).map(async (version) => ({
        version,
        parts: await readKeptParts(version),
      })),
    );
    const complete = found.find(
      ({ version, parts }) => parts.urls.size === version.files.length,
    );
    const started = found.find(({ parts }) => parts.bytes > 0);
    const shown = complete ?? started;
    clearFallback(TEXT_MODEL_FALLBACK_KEYS.storage);
    setState({
      versionId: shown?.version.id ?? null,
      isStored: complete !== undefined,
      keptBytes: complete === undefined ? (started?.parts.bytes ?? 0) : 0,
      totalBytes: shown?.version.sizeBytes ?? 0,
    });
  } catch (error) {
    reportStoreFallback(
      TEXT_MODEL_FALLBACK_KEYS.storage,
      "the downloaded model couldn't be read from this browser",
      'stored model read',
      describe(error),
    );
    setState({ isStored: false });
  }
};

const readBody = async (
  body: ReadableStream<Uint8Array>,
  onBytes: (count: number) => void,
) => {
  const reader = body.getReader();
  const readNext = async (chunks: Uint8Array<ArrayBuffer>[]): Promise<Blob> => {
    const { done, value } = await reader.read();
    if (done) return new Blob(chunks);
    onBytes(value.length);
    return readNext([...chunks, value as Uint8Array<ArrayBuffer>]);
  };
  return readNext([]);
};

const fetchPart = async (
  file: TextModelFile,
  signal: AbortSignal,
  onBytes: (count: number) => void,
) => {
  assertSameOrigin(file.url, window.location.origin);
  if (file.bytes > TEXT_MODEL_PART_LIMIT) {
    throw new FileCheckError(`${file.url} is larger than a part may be`);
  }
  // Not the browser's own cache: that would keep a second copy of the whole model.
  const response = await fetch(file.url, {
    signal,
    cache: 'no-store',
    redirect: 'error',
  });
  if (!response.ok || response.body === null) {
    throw new Error(`The download answered ${response.status}`);
  }
  const blob = await readBody(response.body, onBytes);
  await checkPart(blob, file);
  return blob;
};

const getProblem = (error: unknown): TextModelProblem => {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return 'space';
  }
  return error instanceof FileCheckError ? 'check' : 'download';
};

/** Drops parts an earlier publication left behind, so they don't take up room for good. */
const pruneParts = async (cache: Cache, version: TextModelVersion) => {
  const wanted = new Set(
    version.files.map((file) => new URL(file.url, window.location.origin).href),
  );
  const held = await cache.keys();
  await Promise.all(
    held
      .filter((request) => !wanted.has(request.url))
      .map((request) => cache.delete(request)),
  );
};

const deleteKept = (ids: TextModelId[]) =>
  Promise.all(ids.map((id) => caches.delete(getTextModelCacheName(id))));

const ALL_IDS = TEXT_MODEL_VERSIONS.map((version) => version.id);

/**
 * Downloads a version's parts from this site, checking each before it is kept. A failure or a closed tab keeps the
 * checked parts for the next try; a cancel or a full disk keeps nothing. Call from a tap: it is a large download.
 */
export const downloadTextModel = async (id: TextModelId) => {
  const version = findTextModel(id);
  if (store.abort !== null) return;
  if (version === null || !isTextModelOffered(version)) return;
  const previous = store.state.isStored ? store.state.versionId : null;
  const controller = new AbortController();
  store.abort = controller;
  setState({
    versionId: id,
    isDownloading: true,
    isStored: false,
    loadedBytes: 0,
    totalBytes: version.sizeBytes,
    problem: null,
    problemDetail: null,
  });
  try {
    const cache = await caches.open(getTextModelCacheName(id));
    await pruneParts(cache, version);
    const kept = await readKeptParts(version);
    setState({ loadedBytes: kept.bytes });
    const missing = version.files.filter((file) => !kept.urls.has(file.url));
    await missing.reduce(async (previous, file) => {
      await previous;
      const blob = await fetchPart(file, controller.signal, (count) =>
        setState({
          loadedBytes: Math.min(
            version.sizeBytes,
            store.state.loadedBytes + count,
          ),
        }),
      );
      controller.signal.throwIfAborted();
      await cache.put(
        file.url,
        new Response(blob, {
          headers: {
            'Content-Type': 'application/octet-stream',
            [HASH_HEADER]: file.sha256,
          },
        }),
      );
    }, Promise.resolve());
    controller.signal.throwIfAborted();
    // Only now: a failed change of version keeps the one that worked.
    await deleteKept(ALL_IDS.filter((other) => other !== id));
    // Asks the browser not to clear it when space runs short; a refusal changes nothing here.
    await navigator.storage?.persist?.().catch(() => false);
    clearFallback(TEXT_MODEL_FALLBACK_KEYS.download);
    setState({
      isDownloading: false,
      isStored: true,
      keptBytes: 0,
      loadedBytes: version.sizeBytes,
    });
  } catch (error) {
    const isCancel = controller.signal.aborted;
    const problem = isCancel ? null : getProblem(error);
    if (problem !== null) {
      console.error('The on-device model was not kept', error);
      reportStoreFallback(
        TEXT_MODEL_FALLBACK_KEYS.download,
        "the download couldn't be kept",
        'model download',
        describe(error),
      );
    }
    if (isCancel || problem === 'space') {
      await deleteKept([id]).catch(() => []);
    }
    const kept = await readKeptParts(version).catch(() => ({ bytes: 0 }));
    setState({
      isDownloading: false,
      loadedBytes: 0,
      keptBytes: kept.bytes,
      problem,
      problemDetail: problem === null ? null : describe(error),
      ...(previous !== null && previous !== id
        ? { versionId: previous, isStored: true }
        : {}),
    });
  } finally {
    store.abort = null;
  }
};

export const cancelTextModelDownload = () => store.abort?.abort();

/** Deletes everything kept and forgets how each version did, so it can be tried again. */
export const removeTextModel = async () => {
  store.abort?.abort();
  await deleteKept(ALL_IDS);
  await caches.delete(TEXT_RUNTIME_CACHE_NAME);
  Object.values(TEXT_MODEL_FALLBACK_KEYS).forEach(removeFallback);
  clearVerdicts();
  setState({
    versionId: null,
    isStored: false,
    keptBytes: 0,
    loadedBytes: 0,
    problem: null,
    problemDetail: null,
  });
};
