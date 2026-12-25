import manifest from '@/lib/onDeviceText/manifest.json';

export type TextModelId = 'light' | 'standard';

/** One download as served from this site. Entries sharing a `name` are the parts of that file, in order. */
export interface TextModelFile {
  name: string;
  url: string;
  bytes: number;
  sha256: string;
}

export interface TextModelNeeds {
  minMemoryGb: number;
  needsShaderF16: boolean;
  minBufferBytes: number;
}

export interface TextModelVersion {
  id: TextModelId;
  name: string;
  /** Where the publishing script takes the files from; never read by the browser. */
  repo: string;
  revision: string;
  dtype: string;
  isAvailable: boolean;
  /** Exact once published; a rough figure until then. */
  sizeBytes: number;
  licence: string;
  licenceUrl: string;
  needs: TextModelNeeds;
  files: TextModelFile[];
}

export const TEXT_MODEL_VERSIONS = manifest.versions as TextModelVersion[];

export const TEXT_MODEL_URL_BASE = '/models/v1/';

/** The most one part may weigh: each is read into memory whole to be checked. */
export const TEXT_MODEL_PART_LIMIT = 64 * 1024 * 1024;

/** Where the model library is told its files are; nothing is served there, the kept copy answers. */
export const TEXT_MODEL_LOCAL_PATH = '/on-device-text/';

/** The service worker's copy of the engine, named again in the build's caching rule. */
export const TEXT_RUNTIME_CACHE_NAME = 'on-device-text-runtime';

export const getTextModelCacheName = (id: TextModelId) =>
  `on-device-text-${id}`;

/** A version with no published files is not offered, and callers carry on without a model. */
export const isTextModelOffered = (version: TextModelVersion) =>
  version.isAvailable && version.files.length > 0;

export const findTextModel = (id: TextModelId | null) =>
  TEXT_MODEL_VERSIONS.find((version) => version.id === id) ?? null;

export const toMegabytes = (bytes: number) => Math.round(bytes / 1_000_000);

export const TEXT_MODEL_FALLBACK_KEYS = {
  model: 'on-device-text:model',
  download: 'on-device-text:download',
  storage: 'on-device-text:storage',
};
