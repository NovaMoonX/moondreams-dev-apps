import { SITE_VERSION } from './app.constants';
import { fetchLiveVersion, getVersionStatus } from './liveVersion';
import { hasUnsavedWork } from './unsavedWork';
import { clearFallback, reportFallback } from '../fallbacks/fallbacks';

const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000;

/** Why the last tap loaded nothing: the newest version couldn't be fetched, or something was typed during the wait. */
export type UpdateProblem = 'unreachable' | 'typing';

interface UpdateState {
  isAvailable: boolean;
  isUpdating: boolean;
  liveVersion: string | null;
  problem: UpdateProblem | null;
}

const listeners = new Set<() => void>();
let state: UpdateState = {
  isAvailable: false,
  isUpdating: false,
  liveVersion: null,
  problem: null,
};

const setState = (patch: Partial<UpdateState>) => {
  const next = { ...state, ...patch };
  const keys = Object.keys(patch) as (keyof UpdateState)[];
  if (keys.every((key) => next[key] === state[key])) return;
  state = next;
  listeners.forEach((listener) => listener());
};

export function subscribeToUpdateState(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getUpdateState() {
  return state;
}

const getRegistration = async () => {
  if (!('serviceWorker' in navigator)) return undefined;
  return navigator.serviceWorker.getRegistration().catch(() => undefined);
};

/** Asks the site which version it serves, offers it everywhere when it is newer than this page, and starts its download. The page itself never reloads on its own. */
export async function checkForUpdate() {
  void getRegistration()
    .then((registration) => registration?.update())
    .catch(() => undefined);
  const liveVersion = await fetchLiveVersion();
  if (!liveVersion) return;
  const status = getVersionStatus(SITE_VERSION, liveVersion);
  setState({
    liveVersion,
    isAvailable:
      status === 'outdated' || (status !== 'latest' && state.isAvailable),
  });
}

/**
 * Offers a new version on a sign that this page is old: a worker took over, or a lazy file is gone. A page already
 * running the live build is not old, though its worker may only now have finished downloading. With the live version
 * unreadable, the last one read stands: a wrong guess here offers the version already open, and the next check corrects it.
 */
export async function noteNewBuild() {
  if (state.isUpdating) return;
  const liveVersion = (await fetchLiveVersion()) ?? state.liveVersion;
  const isLive = SITE_VERSION !== 'dev' && liveVersion === SITE_VERSION;
  if (isLive || state.isUpdating) return;
  setState({ isAvailable: true, liveVersion });
}

/**
 * Pages stay alive in the background and rarely navigate, so the browser's own update check seldom runs. Re-check on
 * resume, on reconnecting and every 15 minutes; a worker that takes over a page loaded under an older one is a sign too.
 */
export function watchForAppUpdates() {
  const check = () => {
    void checkForUpdate();
  };
  check();
  window.setInterval(check, UPDATE_CHECK_INTERVAL_MS);
  window.addEventListener('online', check);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });

  if (!('serviceWorker' in navigator)) return;
  // A page loaded with no worker (first visit, hard reload) is claimed once; that claim replaces nothing.
  let isClaimed = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!isClaimed) {
      isClaimed = true;
      return;
    }
    void noteNewBuild();
  });
}

const STALE_CHUNK_RELOAD_KEY = 'staleChunkReloadAt';
const STALE_CHUNK_RELOAD_WINDOW_MS = 30 * 1000;
// Chrome, Firefox and Safari word a failed `import()` differently; a CSS preload failing is the same cause.
const STALE_CHUNK_MESSAGE =
  /dynamically imported module|Importing a module script failed|Unable to preload CSS/i;

/** Whether an error is a lazy screen's file failing to load, which after a deploy means this page runs an older version. */
export function isStaleChunkError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const result = STALE_CHUNK_MESSAGE.test(message);
  return result;
}

const readLastReload = () => {
  try {
    return Number(window.sessionStorage.getItem(STALE_CHUNK_RELOAD_KEY) ?? 0);
  } catch {
    return Number.POSITIVE_INFINITY;
  }
};

// A store that reads but refuses writes (full) would leave the screen on Loading, since the reload never happens.
const canWriteStamp = () => {
  try {
    window.sessionStorage.setItem(`${STALE_CHUNK_RELOAD_KEY}:probe`, '1');
    window.sessionStorage.removeItem(`${STALE_CHUNK_RELOAD_KEY}:probe`);
    return true;
  } catch {
    return false;
  }
};

/** Whether a missing lazy file may reload the page into the new version: online, and not already tried in the last half minute (then it is a real fault). */
export function canReloadForStaleChunk() {
  const result =
    navigator.onLine &&
    Date.now() - readLastReload() >= STALE_CHUNK_RELOAD_WINDOW_MS &&
    canWriteStamp();
  return result;
}

/** Reloads into the new version, noting when so a page that still can't load its files is not reloaded again. */
export function reloadForStaleChunk() {
  try {
    window.sessionStorage.setItem(STALE_CHUNK_RELOAD_KEY, String(Date.now()));
  } catch {
    return;
  }
  window.location.reload();
}

const NEW_WORKER_WAIT_MS = 20 * 1000;

const waitForActivation = (worker: ServiceWorker) =>
  new Promise<boolean>((resolve) => {
    const settle = () => {
      if (worker.state === 'activated') resolve(true);
      if (worker.state === 'redundant') resolve(false);
    };
    worker.addEventListener('statechange', settle);
    settle();
  });

// Resolves true once the newest worker is in charge. One already on its way can itself be out of date (two releases
// close together), so it asks again after each takeover until nothing newer comes back.
const settleOnNewestWorker = async (deadline: number): Promise<boolean> => {
  const registration = await getRegistration();
  if (!registration || Date.now() > deadline) return false;
  const isChecked = await registration.update().then(
    () => true,
    () => false,
  );
  if (!isChecked) return false;
  const next = registration.installing ?? registration.waiting;
  if (!next) return registration.active ? waitForActivation(registration.active) : false;
  return (await waitForActivation(next)) && settleOnNewestWorker(deadline);
};

const ENTRY_SCRIPT = /\/assets\/index-[^"']+\.js/;

const toDetail = (error: unknown) =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

// The query keeps the worker from answering with the page it holds.
const fetchLiveEntry = async (): Promise<{ entry: string | null; detail: string }> => {
  try {
    const response = await fetch(`/index.html?live=${Date.now()}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    const entry = response.ok ? ((await response.text()).match(ENTRY_SCRIPT)?.[0] ?? null) : null;
    return { entry, detail: `status ${response.status}, ${entry ? 'read' : 'no entry script'}` };
  } catch (error) {
    return { entry: null, detail: toDetail(error) };
  }
};

const getPrecacheNames = async () => {
  if (!('caches' in window)) return [];
  const names = await caches.keys();
  return names.filter((name) => name.startsWith('workbox-precache'));
};

// A worker that still holds an older page would answer the reload with it; without that page it goes to the network.
// The rest stays, so a new worker still downloading keeps what it has.
const dropOlderPages = async (liveEntry: string) => {
  const names = await getPrecacheNames();
  await Promise.all(
    names.map(async (name) => {
      const cache = await caches.open(name);
      const pages = (await cache.keys()).filter(
        ({ url }) => new URL(url).pathname === '/index.html',
      );
      await Promise.all(
        pages.map(async (page) => {
          const html = await (await cache.match(page))?.text();
          if (!html?.includes(liveEntry)) await cache.delete(page);
        }),
      );
    }),
  );
};

// Only the worker's precache: the voice models and cached photos live in other caches and stay.
const clearPrecache = async () => {
  const names = await getPrecacheNames();
  await Promise.all(names.map((name) => caches.delete(name)));
};

const prepareNewestBuild = async () => {
  const isSettled = await withinTime(
    settleOnNewestWorker(Date.now() + NEW_WORKER_WAIT_MS),
    false,
    NEW_WORKER_WAIT_MS,
  );
  const { entry, detail } = await fetchLiveEntry();
  if (!entry) return { isReady: isSettled, detail };
  return dropOlderPages(entry).then(
    () => ({ isReady: true, detail }),
    (error: unknown) => ({ isReady: isSettled, detail: toDetail(error) }),
  );
};

/**
 * Loads the newest build when the person asks for it, in one reload however many releases went out since. Every offer
 * to update ends here and it never runs on its own. Resolves with the problem when nothing reloaded, which every offer
 * also shows: the newest version couldn't be fetched, or something was typed during the wait, which nobody agreed to lose.
 */
export async function updateToLatest(): Promise<UpdateProblem | null> {
  if (state.isUpdating) return null;
  const hadUnsavedWork = hasUnsavedWork();
  setState({ isUpdating: true, problem: null });
  const { isReady, detail } = await prepareNewestBuild().catch((error: unknown) => ({
    isReady: false,
    detail: toDetail(error),
  }));
  const isReachable = isReady && navigator.onLine;
  if (!isReachable) {
    reportFallback({
      key: 'app-update',
      feature: 'Updating the site',
      wanted: `version ${state.liveVersion ?? 'newest'}`,
      used: `version ${SITE_VERSION}, still open`,
      reason: "the newest version couldn't be fetched",
      cause: {
        stage: isReady ? 'going offline before the reload' : 'fetching the live page',
        detail,
      },
    });
  }
  if (isReachable) clearFallback('app-update');
  // Ahead of 'unreachable', since a refresh that can't reach the new version still reloads.
  if (!hadUnsavedWork && hasUnsavedWork()) {
    setState({ isUpdating: false, problem: 'typing' });
    return 'typing';
  }
  if (!isReachable) {
    setState({ isUpdating: false, problem: 'unreachable' });
    return 'unreachable';
  }
  window.location.reload();
  return null;
}

/** Reloads the page, into the newest version when one is out and can be fetched; otherwise into the one it has, so a refresh or a crash's way out always happens. */
export async function reloadPage() {
  const problem =
    state.isAvailable && navigator.onLine ? await updateToLatest() : 'unreachable';
  if (problem === 'unreachable') window.location.reload();
}

// Static imports only (`from"./x.js"`, `import"./x.js"`): a lazy `import("./x.js")` can't fail the module that names it.
const STATIC_IMPORT = /(?:from|import)\s*["'](\.\/[^"']+\.js)["']/g;

type FileProblem = { url: string; note: string };

const FILE_FETCH_MS = 8000;
// A stalled phone connection never settles a fetch, and a screen waiting on one would sit on Loading for good.
const withinTime = <T>(work: Promise<T>, fallback: T, ms: number) =>
  Promise.race([work, new Promise<T>((resolve) => window.setTimeout(() => resolve(fallback), ms))]);

/**
 * Fetches a build file and every file it imports, as the page would, and lists the ones that don't come back as
 * JavaScript. A module fails to load when any file under it does, and the error names only the top one.
 */
export async function checkModuleFiles(entry: string, init?: RequestInit) {
  const seen = new Set<string>();
  const problems: FileProblem[] = [];
  const visit = async (url: string): Promise<void> => {
    if (seen.has(url)) return;
    seen.add(url);
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(FILE_FETCH_MS) }).catch(() => null);
    const type = response?.headers.get('content-type') ?? '';
    if (!response?.ok || !type.includes('javascript')) {
      problems.push({ url, note: `${response?.status ?? 'failed'} ${type || 'no type'}` });
      return;
    }
    const text = await response.text().catch(() => '');
    const imports = Array.from(text.matchAll(STATIC_IMPORT), (match) => new URL(match[1], url).href);
    await Promise.all(imports.map(visit));
  };
  await visit(entry);
  return { checkedCount: seen.size, problems };
}

const dropFromPrecache = async (url: string) => {
  const names = await getPrecacheNames();
  await Promise.all(
    names.map(async (name) => (await caches.open(name)).delete(url, { ignoreSearch: true })),
  );
};

/**
 * Replaces the files under a module that came back wrong (a page stored under a file's name, in the worker's cache or
 * the browser's): each is dropped from the worker's cache and fetched again past the browser's. Online only.
 */
export async function repairModuleFiles(entry: string) {
  if (!navigator.onLine) return;
  const repair = async () => {
    // `reload` refreshes the browser's copy of every file the worker doesn't hold; the worker's copies are checked as they are.
    const { problems } = await checkModuleFiles(entry, { cache: 'reload' }).catch(() => ({
      problems: [] as FileProblem[],
    }));
    await Promise.all(
      problems.map(async ({ url }) => {
        await dropFromPrecache(url).catch(() => undefined);
        await fetch(url, { cache: 'reload', signal: AbortSignal.timeout(FILE_FETCH_MS) }).catch(() => undefined);
      }),
    );
  };
  await withinTime(repair(), undefined, 15000);
}

/**
 * Reloads with this build's cached files dropped, the module that failed and everything under it fetched again past
 * the browser's cache, and the worker re-checked. The worker fetches dropped files from the network.
 */
export async function restartWithFreshFiles(entry: string | null) {
  setState({ isUpdating: true });
  // Offline, the dropped files could not be fetched again and every app would stop opening.
  if (!navigator.onLine) {
    window.location.reload();
    return;
  }
  await clearPrecache().catch(() => undefined);
  if (entry) await withinTime(checkModuleFiles(entry, { cache: 'reload' }).catch(() => undefined), undefined, 15000);
  const registration = await getRegistration();
  await Promise.race([
    registration?.update().catch(() => undefined),
    new Promise((resolve) => window.setTimeout(resolve, 4000)),
  ]);
  window.location.reload();
}
