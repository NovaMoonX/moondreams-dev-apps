// A circle's invite code, asked for once and shared: the screen that makes a circle starts asking the moment the circle
// exists, so the ready screen (and Invite on a circle's screen) finds the code already on its way instead of starting a
// round trip to the server when it opens (owner, Dec 22: the code took a few seconds to show after making a circle).
// Pure and injectable, so `npm run invite:check` runs it on a fake clock. No imports.

export type CachedInvite = { code: string; expiresAt: number };

/** How long a fetched code is reused before asking again (the server hands back the same code while it's good). */
export const INVITE_REUSE_MS = 5 * 60 * 1000;

type Entry = { promise: Promise<CachedInvite>; at: number };

/**
 * Wraps the server call. `get(cid)` returns the request already in flight or a code fetched in the last few minutes;
 * a failed request is forgotten, so Try again asks the server again.
 */
export function makeInviteCache(
  fetchInvite: (cid: string) => Promise<CachedInvite>,
  now: () => number = Date.now,
) {
  const entries = new Map<string, Entry>();
  const get = (cid: string): Promise<CachedInvite> => {
    const entry = entries.get(cid);
    const time = now();
    if (entry && time - entry.at < INVITE_REUSE_MS) return entry.promise;
    const promise = fetchInvite(cid);
    entries.set(cid, { promise, at: time });
    promise.catch(() => {
      if (entries.get(cid)?.promise === promise) entries.delete(cid);
    });
    return promise;
  };
  return {
    get,
    /** Starts asking without waiting, for a screen that will need the code next. */
    prefetch: (cid: string) => {
      get(cid).catch(() => undefined);
    },
    /** Drops a circle's code, after leaving or removing it. */
    forget: (cid: string) => {
      entries.delete(cid);
    },
  };
}
