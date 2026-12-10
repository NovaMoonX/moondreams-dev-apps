import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';

import { loadKeyring, RUNWAY_MASTER_KEYS } from '../getRunwayKey.js';
import { LINK_SECRETS } from './linkShared.js';
import { syncRunwayLink } from './syncRunwayLink.js';

if (getApps().length === 0) {
  initializeApp();
}

const REQUESTS_PATH = 'apps/runway/server/_syncRequests/links';

/** `apps/runway/server/_syncRequests/links/{uid}_{linkId}`: a link the bank said has news. Only Functions reach it. */
export interface LinkSyncRequest {
  uid: string;
  linkId: string;
  isStatementsDue: boolean;
  requestedAt: number;
}

const requestPath = (uid: string, linkId: string) =>
  `${REQUESTS_PATH}/${uid}_${linkId}`;

/** Asks for one link's sync; a notice that comes while one runs writes again, so the newer one runs after it. Statements asked once stay asked. */
export async function requestLinkSync(
  firestore: Firestore,
  request: Omit<LinkSyncRequest, 'requestedAt'>,
) {
  const ref = firestore.doc(requestPath(request.uid, request.linkId));
  await firestore.runTransaction(async (transaction) => {
    const waiting = (await transaction.get(ref)).data() as
      LinkSyncRequest | undefined;
    transaction.set(ref, {
      ...request,
      isStatementsDue:
        request.isStatementsDue || waiting?.isStatementsDue === true,
      requestedAt: Date.now(),
    } satisfies LinkSyncRequest);
  });
}

/** Removes the request unless a newer notice replaced it while the sync ran; that newer write starts its own run. */
const finish = (firestore: Firestore, request: LinkSyncRequest) =>
  firestore.runTransaction(async (transaction) => {
    const ref = firestore.doc(requestPath(request.uid, request.linkId));
    const current = (await transaction.get(ref)).data() as
      LinkSyncRequest | undefined;
    if (current?.requestedAt === request.requestedAt) transaction.delete(ref);
  });

/** Runs the sync a webhook asked for, with the whole timeout to itself; what a failed run missed, the hourly backstop's sync brings in. */
export const runRunwayLinkSync = onDocumentWritten(
  {
    document: `${REQUESTS_PATH}/{requestId}`,
    region: 'us-central1',
    timeoutSeconds: 300,
    memory: '512MiB',
    secrets: [...LINK_SECRETS, RUNWAY_MASTER_KEYS],
  },
  async (event) => {
    const after = event.data?.after;
    if (!after?.exists) return;
    const request = after.data() as LinkSyncRequest;
    const firestore = getFirestore();
    try {
      const result = await syncRunwayLink(
        firestore,
        loadKeyring(),
        request.uid,
        request.linkId,
        { isFresh: false, isStatementsDue: request.isStatementsDue },
      );
      logger.info('runway.webhook.synced', {
        linkId: request.linkId,
        state: result.state,
      });
    } catch {
      logger.warn('runway.webhook.syncFailed', { linkId: request.linkId });
    }
    await finish(firestore, request);
  },
);
