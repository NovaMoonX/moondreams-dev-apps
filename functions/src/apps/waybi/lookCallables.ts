import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase, type Reference } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

import {
  answerLook,
  askLook,
  endLooksNoLongerShared,
  forgetChoicesNoLongerShared,
  pruneEndedLooks,
  askLookPush,
  lookingPush,
  nextAskAtMs,
  readLookRecord,
  readLookSetting,
  yesPush,
  type LookChoiceStore,
  type LookRecord,
  type LookRetentionStore,
  type LookStore,
} from './look.js';
import { readMemberRecord, type MemberRecord } from './sharingGrants.js';
import { pushToWaybi } from './waybiDevices.js';

if (getApps().length === 0) {
  initializeApp();
}

const UID = /^[A-Za-z0-9_-]{1,128}$/;
const keysOf = (v: unknown) =>
  v && typeof v === 'object' ? Object.keys(v) : [];

// The record is kept twice: under the owner, which the rules read for the asker's Live reads and the owner's phone
// watches, and under the viewer, so their map needs one listener for all their Looks. Only this file writes either.
const mirror = (
  root: Reference,
  owner: string,
  viewer: string,
  record: LookRecord,
) => root.child(`waybi/lookOut/${viewer}/${owner}`).set(record);

const store = (root: Reference): LookStore => ({
  facts: async (owner, viewer) => {
    const [mine, theirs, direct, deletion] = await Promise.all([
      root.child(`waybi/userCircles/${viewer}`).get(),
      root.child(`waybi/userCircles/${owner}`).get(),
      root.child(`waybi/direct/${owner}/${viewer}/until`).get(),
      root.child(`waybi/deletions/${owner}`).get(),
    ]);
    const theirIds = keysOf(theirs.val());
    const both = keysOf(mine.val()).filter((cid) => theirIds.includes(cid));
    // A person shares circles with another in a handful of circles at most.
    const records = await Promise.all(
      both.map(async (cid) => {
        const [o, v] = await Promise.all([
          root.child(`waybi/circles/${cid}/members/${owner}`).get(),
          root.child(`waybi/circles/${cid}/members/${viewer}`).get(),
        ]);
        return v.exists() ? readMemberRecord(o.val()) : null;
      }),
    );
    const untilValue = direct.val();
    return {
      shared: records.filter((r): r is MemberRecord => r !== null),
      directUntil: typeof untilValue === 'number' ? untilValue : null,
      deletionPending: deletion.exists(),
    };
  },
  setting: async (owner, viewer) =>
    readLookSetting(
      (await root.child(`waybi/lookSettings/${owner}/${viewer}`).get()).val(),
    ),
  asksSince: async (owner, sinceMs) => {
    // One record per asker.
    const all = (
      await root.child(`waybi/looks/${owner}`).get()
    ).val() as Record<string, unknown> | null;
    return Object.values(all ?? {})
      .map(readLookRecord)
      .filter((r) => r !== null && r.askedAt >= sinceMs).length;
  },
  read: async (owner, viewer) =>
    readLookRecord(
      (await root.child(`waybi/looks/${owner}/${viewer}`).get()).val(),
    ),
  claimAsk: async (owner, viewer, next, nowMs) => {
    // The first pass may run on a cached null: "leave it" returns what it was given, so the server's value decides.
    const r = await root
      .child(`waybi/looks/${owner}/${viewer}`)
      .transaction(
        (now: unknown) =>
          nextAskAtMs(readLookRecord(now), nowMs) === null ? next : now,
        undefined,
        false,
      );
    const won =
      r.committed && readLookRecord(r.snapshot.val())?.askedAt === nowMs;
    if (won) await mirror(root, owner, viewer, next);
    return won;
  },
  claimChange: async (owner, viewer, ok, next) => {
    let written: LookRecord | null = null;
    const r = await root.child(`waybi/looks/${owner}/${viewer}`).transaction(
      (now: unknown) => {
        const record = readLookRecord(now);
        written = record !== null && ok(record) ? next(record) : null;
        return written ?? now;
      },
      undefined,
      false,
    );
    if (!r.committed || written === null) return null;
    await mirror(root, owner, viewer, written);
    return written;
  },
  pairsWith: async (uid) => {
    const [atThem, theirs] = await Promise.all([
      root.child(`waybi/looks/${uid}`).get(),
      root.child(`waybi/lookOut/${uid}`).get(),
    ]);
    const pairs = [
      ...keysOf(atThem.val()).map((viewer) => ({ owner: uid, viewer })),
      ...keysOf(theirs.val()).map((owner) => ({ owner, viewer: uid })),
    ];
    // A pair can be listed from both sides, once under each person.
    return pairs.filter(
      (p, i) =>
        pairs.findIndex((q) => q.owner === p.owner && q.viewer === p.viewer) ===
        i,
    );
  },
  clear: async (owner, viewer, ok) => {
    let cleared = false;
    const r = await root.child(`waybi/looks/${owner}/${viewer}`).transaction(
      (now: unknown) => {
        cleared = ok(readLookRecord(now));
        return cleared ? null : now;
      },
      undefined,
      false,
    );
    if (!r.committed || !cleared) return false;
    await root.child(`waybi/lookOut/${viewer}/${owner}`).remove();
    return true;
  },
});

/**
 * After `uid`'s record in a circle is written (syncWaybiCircleMember): ends the Looks with them that lost the map.
 * Never throws, so the sharing sync it runs beside isn't held up.
 */
export async function endWaybiLooksFor(
  root: Reference,
  uid: string,
): Promise<number> {
  try {
    const ended = await endLooksNoLongerShared(store(root), uid, Date.now());
    if (ended > 0) logger.info('waybi.look.endedOffMap', { ended });
    return ended;
  } catch (error) {
    logger.warn('waybi.look.endFailed', {
      code: (error as { code?: string })?.code ?? 'unknown',
    });
    return 0;
  }
}

/** Both people's circles, by id. */
const circlesOf = async (root: Reference, uid: string) =>
  keysOf((await root.child(`waybi/userCircles/${uid}`).get()).val());

const choiceStore = (root: Reference): LookChoiceStore => ({
  choicesOf: async (uid) =>
    keysOf((await root.child(`waybi/lookSettings/${uid}`).get()).val()),
  membersOf: async (cid) =>
    keysOf((await root.child(`waybi/circles/${cid}/members`).get()).val()),
  shareACircle: async (a, b) => {
    const [mine, theirs] = await Promise.all([
      circlesOf(root, a),
      circlesOf(root, b),
    ]);
    const both = mine.filter((cid) => theirs.includes(cid));
    // In a circle together means both member records are there, whatever level or break.
    const there = await Promise.all(
      both.map(async (cid) => {
        const [x, y] = await Promise.all([
          root.child(`waybi/circles/${cid}/members/${a}`).get(),
          root.child(`waybi/circles/${cid}/members/${b}`).get(),
        ]);
        return x.exists() && y.exists();
      }),
    );
    return there.some(Boolean);
  },
  removeChoices: async (a, b) => {
    await root.update({
      [`waybi/lookSettings/${a}/${b}`]: null,
      [`waybi/lookSettings/${b}/${a}`]: null,
    });
  },
});

/**
 * After `uid`'s record in `cid` is removed (syncWaybiCircleMember): the Always allow or Never choices between them
 * and anyone they no longer share a circle with are removed. Never throws, so the sharing sync isn't held up.
 */
export async function forgetWaybiLookChoicesFor(
  root: Reference,
  cid: string,
  uid: string,
): Promise<number> {
  try {
    const cleared = await forgetChoicesNoLongerShared(
      choiceStore(root),
      uid,
      cid,
    );
    if (cleared > 0) logger.info('waybi.look.choicesForgotten', { cleared });
    return cleared;
  } catch (error) {
    logger.warn('waybi.look.forgetFailed', {
      code: (error as { code?: string })?.code ?? 'unknown',
    });
    return 0;
  }
}

const retentionStore = (root: Reference): LookRetentionStore => ({
  all: async () => {
    // One small record per pair that asked in the last day or so; the job keeps both nodes that small.
    const [looks, out] = await Promise.all([
      root.child('waybi/looks').get(),
      root.child('waybi/lookOut').get(),
    ]);
    const entries = (v: unknown) =>
      v && typeof v === 'object'
        ? Object.entries(v as Record<string, unknown>)
        : [];
    const list = (node: string, tree: unknown) =>
      entries(tree).flatMap(([first, under]) =>
        entries(under).map(([second, value]) => ({
          path: `waybi/${node}/${first}/${second}`,
          record: readLookRecord(value),
        })),
      );
    return [...list('looks', looks.val()), ...list('lookOut', out.val())];
  },
  removeIf: async (path, ok) => {
    let removed = false;
    const r = await root.child(path).transaction(
      (now: unknown) => {
        removed = now !== null && ok(readLookRecord(now));
        return removed ? null : now;
      },
      undefined,
      false,
    );
    return r.committed && removed;
  },
});

/** For the daily job (pruneWaybiPoints): removes the Looks, nos and asks that ended a day ago or more. */
export async function pruneWaybiLooks(
  root: Reference,
  nowMs: number,
): Promise<number> {
  const removed = await pruneEndedLooks(retentionStore(root), nowMs);
  logger.info('waybi.looks.pruned', { removed });
  return removed;
}

const CODES: Record<
  string,
  | 'invalid-argument'
  | 'not-found'
  | 'resource-exhausted'
  | 'failed-precondition'
  | 'permission-denied'
> = {
  turnedOff: 'permission-denied',
  badAnswer: 'invalid-argument',
  noAsk: 'not-found',
  notLooking: 'not-found',
  tooSoon: 'resource-exhausted',
  tooManyAsks: 'resource-exhausted',
};
const refuse = (reason: string, message: string): never => {
  logger.info('waybi.look.refused', { reason });
  throw new HttpsError(CODES[reason] ?? 'failed-precondition', message, {
    reason,
  });
};

/** A push that fails after the record was written never turns the call into an error. */
async function tryPush(send: () => Promise<{ sent: number }>): Promise<number> {
  try {
    return (await send()).sent;
  } catch (error) {
    logger.warn('waybi.look.pushFailed', {
      code: (error as { code?: string })?.code ?? 'unknown',
    });
    return 0;
  }
}

async function nameOf(uid: string): Promise<string> {
  try {
    return (await getAuth().getUser(uid)).displayName ?? '';
  } catch (error) {
    logger.warn('waybi.look.nameFailed', {
      code: (error as { code?: string })?.code ?? 'unknown',
    });
    return '';
  }
}

const OPTIONS = { region: 'us-central1', timeoutSeconds: 30 } as const;

/**
 * Signed in only. Asks to see `of` Live for a few minutes. Their choice for the asker decides: Ask me sends them a
 * notification to answer; Always allow lets the asker look now, tells them someone is looking and wakes their phone
 * into Live; Never turns it down without telling them.
 */
export const askWaybiLook = onCall(OPTIONS, async (request) => {
  const viewer = request.auth?.uid;
  if (!viewer) throw new HttpsError('unauthenticated', 'Sign in to look.');
  const owner = request.data?.of;
  if (typeof owner !== 'string' || !UID.test(owner))
    throw new HttpsError('invalid-argument', 'Who to look at is missing.');
  const root = getDatabase().ref();
  const result = await askLook(store(root), viewer, owner, Date.now());
  if (!result.ok) return refuse(result.reason, 'Not asked.');
  const { record } = result;
  const sent =
    record.state === 'declined'
      ? 0
      : await tryPush(async () => {
          const name = await nameOf(viewer);
          return pushToWaybi(
            root,
            [owner],
            record.state === 'allowed'
              ? lookingPush(name, viewer, owner, record.untilMs ?? 0)
              : askLookPush(name, viewer),
          );
        });
  logger.info('waybi.look.asked', { state: record.state, sent });
  // The asker's screen says when the person has no phone that can hear it yet; a Never reads as a no.
  return {
    state: record.state,
    untilMs: record.untilMs ?? null,
    delivered: record.state === 'declined' || sent > 0,
  };
});

/** Signed in only. The looked-at person's answer to `from`: yes (a Look for a few minutes), no, or stop one now. */
export const answerWaybiLook = onCall(OPTIONS, async (request) => {
  const owner = request.auth?.uid;
  if (!owner) throw new HttpsError('unauthenticated', 'Sign in to answer.');
  const viewer = request.data?.from;
  if (typeof viewer !== 'string' || !UID.test(viewer))
    throw new HttpsError('invalid-argument', 'Whose ask is missing.');
  const root = getDatabase().ref();
  const choice = request.data?.answer;
  const result = await answerLook(
    store(root),
    owner,
    viewer,
    choice,
    Date.now(),
  );
  if (!result.ok) return refuse(result.reason, 'Not answered.');
  const sent =
    choice === 'yes'
      ? await tryPush(async () =>
          pushToWaybi(root, [viewer], yesPush(await nameOf(owner), owner)),
        )
      : 0;
  logger.info('waybi.look.answered', { answer: choice, sent });
  return { state: result.record.state, untilMs: result.record.untilMs ?? null };
});
