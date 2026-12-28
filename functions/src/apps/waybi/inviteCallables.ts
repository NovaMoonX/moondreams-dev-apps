import { randomInt } from 'node:crypto';

import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import {
  type CallableRequest,
  HttpsError,
  onCall,
} from 'firebase-functions/v2/https';

import { hasBlockedWord } from '../../vendor/waybiWords/words.js';
import { isRunningInEmulator } from '../../emulator.js';
import {
  cleanName,
  CODE_ALPHABET,
  CODE_LENGTH,
  type InviteContext,
  InviteRefusal,
  type InviteStore,
  issueInvite,
  lookUpInvite,
  redeemInvite,
} from './invites.js';
import { removeFromCircle } from './removeMember.js';

if (getApps().length === 0) {
  initializeApp();
}

// App Check is required on every deployed call. The emulators can't check a development build's debug token (only
// the real App Check service knows it), so there every call would be refused and no invite could be tested locally
// (Mac emulator check on #1656).
const CALLABLE_OPTIONS = {
  region: 'us-central1',
  timeoutSeconds: 30,
  enforceAppCheck: !isRunningInEmulator(),
} as const;

function adminStore(): InviteStore {
  const root = getDatabase().ref();
  return {
    read: async (path) => (await root.child(path).get()).val(),
    write: async (path, value) => {
      await (value === null
        ? root.child(path).remove()
        : root.child(path).set(value));
    },
    transaction: async (path, update) =>
      (await root.child(path).transaction(update, undefined, false)).committed,
    update: async (values) => {
      await root.update(values);
    },
  };
}

const randomCode = () =>
  Array.from(
    { length: CODE_LENGTH },
    () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
  ).join('');

/**
 * The caller's context. Their name is read from their account, not the ID token, whose name is the one they had when
 * it was made: a name added or changed since (linking another way in, say) is missing from it until it refreshes.
 */
async function contextFor(
  auth: CallableRequest['auth'],
  { withName }: { withName: boolean },
): Promise<InviteContext> {
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const name = withName
    ? cleanName((await getAuth().getUser(auth.uid)).displayName)
    : null;
  return {
    store: adminStore(),
    uid: auth.uid,
    now: Date.now(),
    // A name with a word Waybi doesn't allow stays out of the circle: they join as someone with no name set.
    name: name !== null && hasBlockedWord(name) ? null : name,
  };
}

async function answer<T>(event: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof InviteRefusal) {
      logger.info(`${event}.refused`, { reason: error.reason });
      throw new HttpsError(error.code, error.message, { reason: error.reason });
    }
    if (error instanceof HttpsError) throw error;
    logger.error(`${event}.failed`, {
      name: error instanceof Error ? error.name : 'unknown',
    });
    throw new HttpsError('internal', 'The invite could not be handled.');
  }
}

/** Gives a member their circle's invite code (the current one, or a new one once it is used up or nearly expired). */
export const createWaybiInvite = onCall(CALLABLE_OPTIONS, (request) =>
  answer('waybi.invites.create', async () =>
    issueInvite(
      await contextFor(request.auth, { withName: true }),
      (request.data as { cid?: unknown } | null)?.cid,
      randomCode,
    ),
  ),
);

/** Reads what an invite code leads to (`preview: true`) or joins its circle with it. */
export const redeemWaybiInvite = onCall(CALLABLE_OPTIONS, (request) =>
  answer('waybi.invites.redeem', async () => {
    const data = (request.data ?? {}) as { code?: unknown; preview?: unknown };
    const preview = data.preview === true;
    const context = await contextFor(request.auth, { withName: !preview });
    if (preview) return (await lookUpInvite(context, data.code)).look;
    return redeemInvite(context, data.code);
  }),
);

/** Takes someone out of a circle, for the person who made it (removeMember.ts). */
export const removeWaybiMember = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = request.auth?.uid;
  if (!caller) throw new HttpsError('unauthenticated', 'Sign in first.');
  const { cid, uid } = (request.data ?? {}) as { cid?: unknown; uid?: unknown };
  const result = await answer('waybi.circles.remove', () =>
    removeFromCircle(adminStore(), { caller, cid, uid }),
  );
  if (!result.ok) {
    logger.info('waybi.circles.remove.refused', { reason: result.reason });
    throw new HttpsError(
      result.reason === 'not-allowed' ? 'permission-denied' : 'failed-precondition',
      'Not removed.',
      { reason: result.reason },
    );
  }
  logger.info('waybi.circles.removed');
  return { ok: true };
});
