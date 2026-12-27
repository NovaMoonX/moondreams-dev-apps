import type { TextModelId } from '@/lib/onDeviceText/config';

/** How a version did on this device the last time it was tried. */
export type TextModelVerdict = 'fine' | 'slow' | 'crashed';

export type TextModelVerdicts = Partial<Record<TextModelId, TextModelVerdict>>;

const VERDICTS_KEY = 'on-device-text:verdicts';
const LOADING_KEY = 'on-device-text:loading';
const LOADING_LOCK = 'on-device-text:loading';

const listeners = new Set<() => void>();

const readStored = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const writeStored = (key: string, value: string | null) => {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Without storage the verdict lasts only as long as the page.
  }
};

export const subscribeVerdicts = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The stored text itself, so it stays equal until a verdict changes. */
export const getVerdictsSnapshot = () => readStored(VERDICTS_KEY) ?? '{}';

const readKept = (): TextModelVerdicts => {
  try {
    return JSON.parse(getVerdictsSnapshot()) as TextModelVerdicts;
  } catch {
    return {};
  }
};

const save = (verdicts: TextModelVerdicts) => {
  writeStored(VERDICTS_KEY, JSON.stringify(verdicts));
  listeners.forEach((listener) => listener());
};

export const markVerdict = (id: TextModelId, verdict: TextModelVerdict) =>
  save({ ...readKept(), [id]: verdict });

export const clearVerdicts = () => {
  writeStored(LOADING_KEY, null);
  save({});
};

const isLoadingElsewhere = async () => {
  const state = await navigator.locks?.query();
  return state?.held?.some((lock) => lock.name === LOADING_LOCK) ?? false;
};

/** The verdicts, first turning a load the page never came back from into `crashed`. */
export const readVerdicts = async () => {
  const unfinished = readStored(LOADING_KEY) as TextModelId | null;
  if (unfinished !== null && !(await isLoadingElsewhere())) {
    writeStored(LOADING_KEY, null);
    markVerdict(unfinished, 'crashed');
  }
  return readKept();
};

/** Flags a load while it runs. A tab the system kills never clears the flag; a person leaving does. */
export const trackLoading = async <T>(
  id: TextModelId,
  load: () => Promise<T>,
) => {
  const forget = () => writeStored(LOADING_KEY, null);
  const run = async () => {
    writeStored(LOADING_KEY, id);
    window.addEventListener('pagehide', forget);
    try {
      return await load();
    } finally {
      forget();
      window.removeEventListener('pagehide', forget);
    }
  };
  return navigator.locks === undefined
    ? run()
    : (navigator.locks.request(LOADING_LOCK, run) as Promise<T>);
};
