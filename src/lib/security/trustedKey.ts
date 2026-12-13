import { queryOptions } from '@tanstack/react-query';

import { auth } from '@lib/firebase/config';
import { queryClient } from '@lib/query/queryClient';
import { clearFallback, reportFallback } from '@lib/fallbacks/fallbacks';

import {
  canKeepDeviceSecrets,
  forgetDeviceSecret,
  keepDeviceSecret,
  markDeviceSecretChecked,
  readDeviceSecret,
} from './deviceSecrets';
import {
  BROWSER_ID_NOT_KEPT,
  type TrustedBrowser,
  checkInTrustedBrowser,
  getBrowserId,
  listTrustedBrowsers,
  registerTrustedBrowser,
  removeTrustedBrowser,
} from './trustedBrowsers';

type ServerKey = { keyId: string; key: string };

type TrustedKeyConfig<T extends ServerKey> = {
  /** Unique per app and key. */
  name: string;
  queryKey: (uid: string) => readonly unknown[];
  fetchServerKey: () => Promise<T>;
  normalize: (value: unknown) => T | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
/** A kept key the server has not confirmed for this long is removed: a lost device stops opening the data. */
export const TRUSTED_KEY_MAX_UNCHECKED_MS = 30 * DAY_MS;
const REGISTER_WAIT_MS = 10_000;
const REKEEP_WAIT_MS = 3000;
const SERVER_WAIT_MS = 6000;
const SERVER_RETRY_MS = 30_000;
const REFUSED_CODES = new Set([
  'functions/permission-denied',
  'functions/unauthenticated',
  'functions/not-found',
  'functions/failed-precondition',
]);

function readCode(error: unknown) {
  return (error as { code?: string } | null)?.code ?? '';
}

/** True when the server refused this browser's key (removed, signed out everywhere): it is about to reload, so no offline notice. */
export function isKeyRefusal(error: unknown) {
  return REFUSED_CODES.has(readCode(error));
}

/** A server-held data key with an opt-in copy in a trusted browser, which opens the data at once while the server confirms it in the background. */
export function createTrustedKeyStore<T extends ServerKey>(
  config: TrustedKeyConfig<T>,
) {
  const keptKeysInUse = new WeakSet<T>();
  const writes = new Map<string, Promise<unknown>>();
  const confirming = new Map<string, Promise<T>>();
  const serverFailedAt = new Map<string, number>();
  const writeFallbackKey = `trusted-key-write:${config.name}`;
  const openNotes = new Map<
    string,
    { source: 'kept' | 'server'; serverMs: number | null }
  >();
  const trustedQueryKey = (uid: string) =>
    [...config.queryKey(uid), 'trusted'] as const;
  const browsersQueryKey = (uid: string) =>
    [...config.queryKey(uid), 'browsers'] as const;

  // Each account's writes run in order, and one that lands after the account left is dropped.
  const queueWrite = (uid: string, write: () => Promise<void>) => {
    const next = (writes.get(uid) ?? Promise.resolve())
      .catch(() => undefined)
      .then(() => (auth.currentUser?.uid === uid ? write() : undefined));
    writes.set(uid, next);
    return next;
  };

  const readKept = async (uid: string) => {
    const text = await readDeviceSecret(
      uid,
      config.name,
      TRUSTED_KEY_MAX_UNCHECKED_MS,
    );
    if (!text) return null;
    try {
      return config.normalize(JSON.parse(text));
    } catch {
      return null;
    }
  };

  // A Firestore write never settles offline, so the list is updated in the background.
  const dropCopy = async (uid: string) => {
    void removeTrustedBrowser(uid, config.name).catch(() => undefined);
    await forgetDeviceSecret(uid, config.name);
  };

  const register = (uid: string) =>
    Promise.race([
      registerTrustedBrowser(uid, config.name),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Not saved')), REGISTER_WAIT_MS),
      ),
    ]);

  const forget = async (uid: string) => {
    await queueWrite(uid, () => dropCopy(uid));
    queryClient.setQueryData(trustedQueryKey(uid), false);
  };

  const reloadFlag = (uid: string) =>
    `trustedKeyReloaded:${config.name}:${uid}`;

  // One reload per tab session: a flag set before the reload keeps a key that keeps changing from looping.
  const reloadOnce = (uid: string) => {
    try {
      if (sessionStorage.getItem(reloadFlag(uid))) return;
      sessionStorage.setItem(reloadFlag(uid), '1');
    } catch {
      return;
    }
    window.location.reload();
  };

  const clearReloadFlag = (uid: string) => {
    try {
      sessionStorage.removeItem(reloadFlag(uid));
    } catch {
      // Nothing was kept to remove.
    }
  };

  const isStillOpen = (uid: string, kept: T) =>
    auth.currentUser?.uid === uid &&
    queryClient.getQueryData(config.queryKey(uid)) === kept;

  // Runs once per open with a kept key: bookkeeping when the server agrees, a lock when it refuses, a reload when the key changed.
  const settle = async (
    uid: string,
    kept: T,
    server: Promise<T>,
    startedAt: number,
  ) => {
    try {
      const fresh = await server;
      if (confirming.get(uid) === server) confirming.delete(uid);
      const note = openNotes.get(uid);
      if (note) note.serverMs = Date.now() - startedAt;
      const isSame = fresh.keyId === kept.keyId && fresh.key === kept.key;
      if (isSame) keptKeysInUse.delete(kept);
      const written = queueWrite(uid, async () => {
        if (!(await checkInTrustedBrowser(uid, config.name))) {
          await forgetDeviceSecret(uid, config.name);
          queryClient.setQueryData(trustedQueryKey(uid), false);
          return;
        }
        if (isSame) return markDeviceSecretChecked(uid, config.name);
        if (await readKept(uid))
          await keepDeviceSecret(uid, config.name, JSON.stringify(fresh));
      }).catch(() => undefined);
      if (isSame) {
        clearReloadFlag(uid);
        return;
      }
      if (!isStillOpen(uid, kept)) return;
      await Promise.race([
        written,
        new Promise((resolve) => setTimeout(resolve, REKEEP_WAIT_MS)),
      ]);
      queryClient.setQueryData(config.queryKey(uid), fresh);
      reloadOnce(uid);
    } catch (error) {
      if (confirming.get(uid) === server) confirming.delete(uid);
      if (!REFUSED_CODES.has(readCode(error))) return;
      const wasOpen = isStillOpen(uid, kept);
      await forget(uid).catch(() => undefined);
      if (!wasOpen) return;
      queryClient.removeQueries({
        queryKey: config.queryKey(uid),
        exact: true,
      });
      reloadOnce(uid);
    }
  };

  const confirm = (uid: string, kept: T) => {
    const existing = confirming.get(uid);
    if (existing) return existing;
    const server = config.fetchServerKey();
    confirming.set(uid, server);
    void settle(uid, kept, server, Date.now());
    return server;
  };

  // With a kept copy the person is in at once; the server confirms in the background.
  const loadKey = async (uid: string) => {
    const kept = await readKept(uid);
    if (!kept) {
      const startedAt = Date.now();
      const key = await config.fetchServerKey();
      openNotes.set(uid, {
        source: 'server',
        serverMs: Date.now() - startedAt,
      });
      return key;
    }
    confirming.delete(uid);
    keptKeysInUse.add(kept);
    openNotes.set(uid, { source: 'kept', serverMs: null });
    void confirm(uid, kept).catch(() => undefined);
    return kept;
  };

  const keyQueryOptions = (uid: string) =>
    queryOptions({
      queryKey: config.queryKey(uid),
      queryFn: () => loadKey(uid),
      staleTime: Infinity,
      retry: false,
    });

  const getKey = (uid: string) => queryClient.fetchQuery(keyQueryOptions(uid));

  const waitForServer = (uid: string, kept: T) =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('timeout')),
        SERVER_WAIT_MS,
      );
      confirm(uid, kept)
        .then(resolve, reject)
        .finally(() => clearTimeout(timer));
    });

  return {
    keyQueryOptions,
    getKey,
    /** True while this key is the device's copy and the server has not confirmed it: await `getServerKey` before creating data. */
    isKeptKey: (key: T) => keptKeysInUse.has(key),
    /** The server's key for this account, waiting up to 6 seconds on the open's background check; rejects when the server can't be reached. */
    getServerKey: async (uid: string) => {
      const current = await getKey(uid);
      if (!keptKeysInUse.has(current)) return current;
      return waitForServer(uid, current);
    },
    /** The key to seal with: the server's once it answers (up to 6 seconds), the kept copy offline or for 30 seconds after the server failed to answer; a refusal rejects. */
    getWriteKey: async (uid: string) => {
      const current = await getKey(uid);
      if (!keptKeysInUse.has(current)) return current;
      if (typeof navigator !== 'undefined' && navigator.onLine === false)
        return current;
      // A server that just failed to answer isn't waited on again for every save.
      const failedAt = serverFailedAt.get(uid);
      if (failedAt && Date.now() - failedAt < SERVER_RETRY_MS) return current;
      return waitForServer(uid, current).then(
        (serverKey) => {
          clearFallback(writeFallbackKey);
          return serverKey;
        },
        (error: unknown) => {
          if (REFUSED_CODES.has(readCode(error))) throw error;
          serverFailedAt.set(uid, Date.now());
          reportFallback({
            key: writeFallbackKey,
            feature: 'Saving sealed data',
            wanted: "the server's key",
            used: "this browser's kept key",
            reason: `the server didn't answer within ${SERVER_WAIT_MS / 1000} seconds`,
            cause: {
              stage: 'confirming the key',
              detail: readCode(error) || String(error),
            },
            facts: [
              `Key: ${config.name}`,
              `Next try after ${SERVER_RETRY_MS / 1000} seconds`,
            ],
          });
          return current;
        },
      );
    },
    /** Which key this open used and how long the server took, for a debug viewer; in memory only. */
    getOpenNote: (uid: string) => openNotes.get(uid) ?? null,
    trustedQueryOptions: (uid: string) =>
      queryOptions({
        queryKey: trustedQueryKey(uid),
        queryFn: async () => (await readKept(uid)) !== null,
        staleTime: Infinity,
        enabled: canKeepDeviceSecrets(),
      }),
    /** Keeps the key in this browser, or removes it; the switch moves at once and returns if the write fails. */
    setTrusted: async (uid: string, isTrusted: boolean) => {
      const queryKey = trustedQueryKey(uid);
      const before = queryClient.getQueryData<boolean>(queryKey);
      queryClient.setQueryData(queryKey, isTrusted);
      try {
        // Fetched outside the queue: a refused key forgets through the queue and would wait on itself.
        const key = isTrusted ? await getKey(uid) : null;
        await queueWrite(uid, async () => {
          if (!key) return dropCopy(uid);
          if (queryClient.getQueryData(queryKey) !== true) return;
          // A timed-out entry still lands when the connection returns, so it is taken back.
          await register(uid).catch((error: unknown) => {
            if (readCode(error) !== BROWSER_ID_NOT_KEPT)
              void removeTrustedBrowser(uid, config.name).catch(
                () => undefined,
              );
            throw error;
          });
          await keepDeviceSecret(uid, config.name, JSON.stringify(key)).catch(
            (error: unknown) => {
              void removeTrustedBrowser(uid, config.name).catch(
                () => undefined,
              );
              throw error;
            },
          );
        });
      } catch (error) {
        queryClient.setQueryData(queryKey, before ?? !isTrusted);
        throw error;
      }
    },
    /** Removes the kept key, for when the data it opens is deleted or replaced. */
    forget,
    otherBrowsersQueryOptions: (uid: string) =>
      queryOptions({
        queryKey: browsersQueryKey(uid),
        queryFn: async () =>
          (
            await listTrustedBrowsers(
              uid,
              config.name,
              TRUSTED_KEY_MAX_UNCHECKED_MS + DAY_MS,
            )
          ).filter((browser) => browser.browserId !== getBrowserId()),
        staleTime: 60_000,
      }),
    /** Takes these browsers off the list; each forgets its copy the next time it reaches the server. */
    removeBrowsers: (uid: string, browserIds: string[]) => {
      const queryKey = browsersQueryKey(uid);
      queryClient.setQueryData<TrustedBrowser[]>(queryKey, (browsers) =>
        browsers?.filter((browser) => !browserIds.includes(browser.browserId)),
      );
      void Promise.all(
        browserIds.map((browserId) =>
          removeTrustedBrowser(uid, config.name, browserId),
        ),
      ).catch(() => queryClient.invalidateQueries({ queryKey }));
    },
  };
}

export type TrustedKeyStore = Pick<
  ReturnType<typeof createTrustedKeyStore>,
  | 'trustedQueryOptions'
  | 'setTrusted'
  | 'otherBrowsersQueryOptions'
  | 'removeBrowsers'
  | 'getOpenNote'
>;
