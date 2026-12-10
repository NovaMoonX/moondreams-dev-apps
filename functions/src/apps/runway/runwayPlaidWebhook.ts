import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { onRequest } from 'firebase-functions/v2/https';

import { itemIndexPath, type ItemIndexDoc } from './link/grant.js';
import { LINK_SECRETS } from './link/linkShared.js';
import { asProviderCode } from './link/provider.js';
import { getWebhookKey } from './link/providerPlaid.js';
import { requestLinkSync } from './link/linkSyncRequests.js';
import { verifyPlaidWebhook } from './link/webhookVerify.js';

if (getApps().length === 0) {
  initializeApp();
}

/**
 * Plaid's webhook. A request that does not carry a valid signed header over its own body is answered 401 and does
 * nothing. A valid "updates available" or card-details notice asks for a sync of the link its item belongs to and answers
 * at once; the sync itself runs in `runRunwayLinkSync`. Logs ids only.
 */
export const runwayPlaidWebhook = onRequest(
  {
    region: 'us-central1',
    maxInstances: 5,
    timeoutSeconds: 120,
    secrets: [...LINK_SECRETS],
  },
  async (request, response) => {
    if (request.method !== 'POST') {
      response.status(405).send('Method not allowed');
      return;
    }
    const isVerified = await verifyPlaidWebhook(
      request.header('Plaid-Verification'),
      request.rawBody ?? Buffer.alloc(0),
      Date.now(),
      getWebhookKey,
    );
    if (!isVerified) {
      logger.warn('runway.webhook.rejected');
      response.status(401).send('Unauthorized');
      return;
    }

    const body = request.body as {
      webhook_type?: unknown;
      webhook_code?: unknown;
      item_id?: unknown;
      error?: { error_code?: unknown } | null;
    };
    const isStatementsNotice =
      body.webhook_type === 'LIABILITIES' &&
      body.webhook_code === 'DEFAULT_UPDATE';
    const isSyncNotice =
      isStatementsNotice ||
      (body.webhook_type === 'TRANSACTIONS' &&
        body.webhook_code === 'SYNC_UPDATES_AVAILABLE') ||
      (body.webhook_type === 'ITEM' && body.webhook_code === 'LOGIN_REPAIRED');
    if (
      isSyncNotice &&
      typeof body.item_id === 'string' &&
      body.item_id !== '' &&
      !body.item_id.includes('/')
    ) {
      const firestore = getFirestore();
      const owner = await firestore.doc(itemIndexPath(body.item_id)).get();
      if (owner.exists) {
        const { uid, linkId } = owner.data() as ItemIndexDoc;
        // The sync runs in its own function, so a long one is never cut off once Plaid has its answer.
        const isQueued = await requestLinkSync(firestore, {
          uid,
          linkId,
          isStatementsDue: isStatementsNotice,
        }).then(
          () => true,
          () => false,
        );
        if (!isQueued) {
          logger.warn('runway.webhook.queueFailed', { linkId });
          response.status(500).send('Try again');
          return;
        }
        logger.info('runway.webhook.queued', { linkId });
      } else {
        logger.warn('runway.webhook.unknownItem');
      }
    } else if (
      body.webhook_type !== 'TRANSACTIONS' ||
      asProviderCode(body.error?.error_code) !== null
    ) {
      logger.info('runway.webhook.other', {
        type: asProviderCode(body.webhook_type),
        code: asProviderCode(body.webhook_code),
        errorCode: asProviderCode(body.error?.error_code),
      });
    }
    response.status(200).send('ok');
  },
);
