import { randomInt } from 'node:crypto';

import { getApps, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { logger } from 'firebase-functions';
import {
  type CallableRequest,
  HttpsError,
  onCall,
} from 'firebase-functions/v2/https';

import {
  cleanName,
  CODE_ALPHABET,
  CODE_LENGTH,
  type InviteContext,
  InviteRefusal,
  issueInvite,
  lookUpInvite,
  redeemInvite,
} from './invites.js';
import type { SharingStore } from './sharingSync.js';

if (getApps().length === 0) {
  initializeApp();
}

const CALLABLE_OPTIONS = {
  region: 'us-central1',
  timeoutSeconds: 30,
  enforceAppCheck: true,
} as const;

function adminStore(): SharingStore {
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
  };
}

const randomCode = () =>
  Array.from(
    { length: CODE_LENGTH },
    () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
  ).join('');

function contextFor(auth: CallableRequest['auth']): InviteContext {
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  return {
    store: adminStore(),
    uid: auth.uid,
    now: Date.now(),
    name: cleanName(auth.token.name),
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
  answer('waybi.invites.create', () =>
    issueInvite(
      contextFor(request.auth),
      (request.data as { cid?: unknown } | null)?.cid,
      randomCode,
    ),
  ),
);

/** Reads what an invite code leads to (`preview: true`) or joins its circle with it. */
export const redeemWaybiInvite = onCall(CALLABLE_OPTIONS, (request) =>
  answer('waybi.invites.redeem', async () => {
    const data = (request.data ?? {}) as { code?: unknown; preview?: unknown };
    const context = contextFor(request.auth);
    if (data.preview === true)
      return (await lookUpInvite(context, data.code)).look;
    return redeemInvite(context, data.code);
  }),
);
