import {
  isTextModelOffered,
  TEXT_MODEL_VERSIONS,
  type TextModelId,
  type TextModelVersion,
} from '@/lib/onDeviceText/config';
import {
  readVerdicts,
  type TextModelVerdicts,
} from '@/lib/onDeviceText/verdicts';

export type TextModelBlock =
  | 'unoffered'
  | 'browser'
  | 'graphics'
  | 'memory'
  | 'slow'
  | 'crashed'
  | 'space';

export interface TextModelDevice {
  /** Secure page with workers, Cache Storage, hashing and WebAssembly. */
  isSupportedBrowser: boolean;
  gpu: { hasShaderF16: boolean; maxBufferBytes: number } | null;
  /** Null where the browser doesn't say (every iPhone). */
  memoryGb: number | null;
  freeBytes: number | null;
  isSavingData: boolean;
  storedId: TextModelId | null;
  verdicts: TextModelVerdicts;
}

export interface TextModelFit {
  /** The most capable version this device can run; null with `block` saying why. */
  best: TextModelVersion | null;
  others: TextModelVersion[];
  block: TextModelBlock | null;
  reason: string | null;
  /** Why each version that is offered but left out can't run here. */
  blocks: Partial<Record<TextModelId, TextModelBlock>>;
  isSavingData: boolean;
}

export const TEXT_MODEL_BLOCK_REASONS: Record<TextModelBlock, string> = {
  unoffered: 'The download isn’t offered yet.',
  browser: 'This browser can’t run a model on the device.',
  graphics: 'This device’s graphics can’t run it.',
  memory: 'This device doesn’t have enough memory for it.',
  slow: 'It was too slow on this device.',
  crashed: 'The page closed while it was starting, so it stays off here.',
  space: 'There isn’t room on this device to keep it.',
};

// What a device that doesn't say is taken to have: enough for the smallest version only.
const UNSTATED_MEMORY_GB = 4;
const SPACE_MARGIN = 2;

const getVersionBlock = (
  version: TextModelVersion,
  device: TextModelDevice,
): TextModelBlock | null => {
  if (!device.isSupportedBrowser) return 'browser';
  const { needs } = version;
  const { gpu } = device;
  if (
    gpu === null ||
    (needs.needsShaderF16 && !gpu.hasShaderF16) ||
    gpu.maxBufferBytes < needs.minBufferBytes
  ) {
    return 'graphics';
  }
  if ((device.memoryGb ?? UNSTATED_MEMORY_GB) < needs.minMemoryGb) {
    return 'memory';
  }
  const verdict = device.verdicts[version.id];
  if (verdict === 'slow' || verdict === 'crashed') return verdict;
  if (
    device.storedId !== version.id &&
    device.freeBytes !== null &&
    device.freeBytes < version.sizeBytes * SPACE_MARGIN
  ) {
    return 'space';
  }
  return null;
};

/** Which offered versions a described device can run. */
export const pickVersion = (
  device: TextModelDevice,
  versions: TextModelVersion[] = TEXT_MODEL_VERSIONS,
): TextModelFit => {
  const checked = versions
    .filter(isTextModelOffered)
    .sort((a, b) => b.sizeBytes - a.sizeBytes)
    .map((version) => ({ version, block: getVersionBlock(version, device) }));
  const [best = null, ...others] = checked
    .filter((entry) => entry.block === null)
    .map((entry) => entry.version);
  // The smallest version's reason: whatever stops it stops them all.
  const block =
    best === null ? (checked.at(-1)?.block ?? ('unoffered' as const)) : null;
  return {
    best,
    others,
    block,
    reason: block === null ? null : TEXT_MODEL_BLOCK_REASONS[block],
    blocks: Object.fromEntries(
      checked
        .filter((entry) => entry.block !== null)
        .map((entry) => [entry.version.id, entry.block]),
    ),
    isSavingData: device.isSavingData,
  };
};

interface GpuNavigator {
  gpu?: {
    requestAdapter: () => Promise<{
      features: { has: (name: string) => boolean };
      limits: { maxBufferSize: number };
    } | null>;
  };
  deviceMemory?: number;
  connection?: { saveData?: boolean };
}

const readGpu = async (): Promise<TextModelDevice['gpu']> => {
  try {
    const adapter = await (navigator as GpuNavigator).gpu?.requestAdapter();
    return adapter
      ? {
          hasShaderF16: adapter.features.has('shader-f16'),
          maxBufferBytes: adapter.limits.maxBufferSize,
        }
      : null;
  } catch {
    return null;
  }
};

const readFreeBytes = async () => {
  try {
    const estimate = await navigator.storage?.estimate?.();
    return estimate?.quota === undefined
      ? null
      : estimate.quota - (estimate.usage ?? 0);
  } catch {
    return null;
  }
};

export const readTextModelFit = async (storedId: TextModelId | null) => {
  const [gpu, freeBytes, verdicts] = await Promise.all([
    readGpu(),
    readFreeBytes(),
    readVerdicts(),
  ]);
  const { deviceMemory, connection } = navigator as GpuNavigator;
  return pickVersion({
    isSupportedBrowser:
      window.isSecureContext &&
      typeof Worker !== 'undefined' &&
      typeof caches !== 'undefined' &&
      typeof WebAssembly !== 'undefined' &&
      crypto.subtle !== undefined,
    gpu,
    memoryGb: deviceMemory ?? null,
    freeBytes,
    isSavingData: connection?.saveData === true,
    storedId,
    verdicts,
  });
};
