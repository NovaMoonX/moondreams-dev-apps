import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type DocumentReference } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import {
  readDevices,
  removeDevice,
  type AppleDevice,
} from '../../../wallet/appleDevices.js';
import { readAppleSigning } from '../../../wallet/appleSigningSecret.js';
import {
  createPassPusher,
  isInvalidPushToken,
  type PushResult,
} from '../../../wallet/apns.js';
import {
  createGoogleWalletClient,
  GoogleWalletError,
  toGenericObject,
  type GenericObject,
} from '../../../wallet/googleWallet.js';
import { loadGoogleWalletConfig } from '../../../wallet/googleWalletConfig.js';
import { WALLET_CARDS_PATH } from '../../../wallet/passDownload.js';
import { decideCardMessage, describeCardChange } from './buildTripCard.js';
import {
  buildCardForRecord,
  hashCard,
  GOOGLE_CLASS_SUFFIX,
  readStoredCard,
  type CardForRecord,
  type StoredCard,
} from './walletCardRecord.js';

if (getApps().length === 0) {
  initializeApp();
}

/** Edits this far apart or closer are sent as one update. */
export const SETTLE_MS = 2 * 60_000;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MAX_CARDS_PER_RUN = 200;

/** Everything a card's refresh touches outside itself, so a check can drive it with a fake clock. */
export interface RefreshDeps {
  now: number;
  build: (card: StoredCard) => Promise<CardForRecord>;
  /** `false` when another run already saved this card, so this one sends nothing. */
  save: (card: StoredCard, patch: Record<string, unknown>) => Promise<boolean>;
  devices: (card: StoredCard) => Promise<(AppleDevice & { id: string })[]>;
  push: (pushToken: string) => Promise<PushResult>;
  removeDevice: (card: StoredCard, deviceId: string) => Promise<void>;
  /** `null` when Google Wallet isn't set up this run. */
  google: {
    classId: string;
    patch: (object: GenericObject) => Promise<void>;
    addMessage: (objectId: string, text: string, id: string) => Promise<void>;
  } | null;
  /** Whether Apple is set up this run: its pushes are skipped, and its cards left alone, when it isn't. */
  isAppleSetUp: boolean;
}

/** Brings one card up to date: when what it shows or says has changed it is saved and every device is woken, with a lock-screen message only for a time or place change that the day's budget and quiet hours allow. Nothing changed only clears the mark. */
export async function refreshCard(
  stored: StoredCard,
  deps: RefreshDeps,
): Promise<'unchanged' | 'updated'> {
  const { now } = deps;
  const built = await deps.build(stored);
  const decision = decideCardMessage({
    candidate: built.isVoided
      ? null
      : describeCardChange(stored.watched, built.watched),
    now,
    timezone: built.timezone,
    messageDay: stored.messageDay,
    messagesSent: stored.messagesSent,
  });
  const lastMessage = decision.message ?? stored.lastMessage;
  const cardHash = hashCard({
    card: built.card,
    watched: built.watched,
    isVoided: built.isVoided,
    lastMessage,
  });
  const nextChangeAt = built.isVoided ? null : built.card.nextChangeAt;
  if (cardHash === stored.cardHash) {
    await deps.save(stored, { dirtySince: null, nextChangeAt });
    return 'unchanged';
  }
  const isSaved = await deps.save(stored, {
    cardHash,
    nextChangeAt,
    dirtySince: null,
    watched: built.watched,
    expiresAt: built.card.expiresAt,
    ...(stored.serial === null ? {} : { 'apple.updatedAt': now }),
    lastMessage,
    messageDay: decision.messageDay,
    messagesSent: decision.messagesSent,
    ...(built.isVoided && stored.voidedAt === null ? { voidedAt: now } : {}),
    updatedAt: now,
  });
  if (!isSaved) return 'unchanged';
  if (stored.serial !== null && deps.isAppleSetUp) {
    const devices = await deps.devices(stored);
    await Promise.all(
      devices.map(async (device) => {
        const result = await deps.push(device.pushToken);
        if (isInvalidPushToken(result)) {
          await deps.removeDevice(stored, device.id);
          return;
        }
        if (!result.ok) {
          logger.warn('waypoint.wallet.pushFailed', {
            status: result.status,
            reason: result.reason,
          });
        }
      }),
    );
  }
  if (stored.google !== null && deps.google !== null) {
    const { objectId } = stored.google;
    const { google } = deps;
    try {
      await google.patch(
        toGenericObject(built.card, {
          objectId,
          classId: google.classId,
          isVoided: built.isVoided,
        }),
      );
      if (decision.message !== null) {
        await google.addMessage(
          objectId,
          decision.message,
          `m${now}${stored.messagesSent}`,
        );
      }
    } catch (error) {
      logger.warn('waypoint.wallet.googleFailed', {
        status: error instanceof GoogleWalletError ? error.status : null,
      });
    }
  }
  return 'updated';
}

/** The patch to save after a rebuild: an edit that landed meanwhile keeps the card marked, so the next run picks it up. */
export const patchUnlessEdited = (
  stored: StoredCard,
  currentLastEditAt: number | null,
  patch: Record<string, unknown>,
): Record<string, unknown> =>
  currentLastEditAt === stored.lastEditAt
    ? patch
    : { ...patch, dirtySince: currentLastEditAt };

const saveUnlessEdited = (
  ref: DocumentReference,
  stored: StoredCard,
  patch: Record<string, unknown>,
) =>
  ref.firestore.runTransaction(async (transaction) => {
    const current = await transaction.get(ref);
    if (!current.exists || current.get('cardHash') !== stored.cardHash) {
      return false;
    }
    const lastEditAt = current.get('lastEditAt');
    transaction.update(
      ref,
      patchUnlessEdited(
        stored,
        typeof lastEditAt === 'number' ? lastEditAt : null,
        patch,
      ),
    );
    return true;
  });

/** Keeps every Wallet card current: cards whose trip changed more than two minutes ago, and cards whose next moment on the clock has come, five minutes at a time. */
export const refreshWaypointWalletCards = onSchedule(
  { region: 'us-central1', schedule: 'every 5 minutes', timeoutSeconds: 300 },
  async () => {
    const [signing, googleConfig] = await Promise.all([
      readAppleSigning(),
      loadGoogleWalletConfig(),
    ]);
    if (signing === null && googleConfig === null) {
      logger.info('waypoint.wallet.refreshSkipped', { reason: 'not-set-up' });
      return;
    }
    const db = getFirestore();
    const now = Date.now();
    const cards = db.collection(WALLET_CARDS_PATH);
    const [dirty, due] = await Promise.all([
      cards
        .where('dirtySince', '<=', now - SETTLE_MS)
        .limit(MAX_CARDS_PER_RUN)
        .get(),
      cards.where('nextChangeAt', '<=', now).limit(MAX_CARDS_PER_RUN).get(),
    ]);
    const found = [
      ...new Map(
        [...dirty.docs, ...due.docs].map((doc) => [doc.id, doc]),
      ).values(),
    ].map((doc) => ({ doc, card: readStoredCard(doc.id, doc.data()) }));
    const isLive = (card: StoredCard | null): card is StoredCard =>
      card !== null &&
      (card.expiresAt === null || card.expiresAt + DAY_MS > now);
    const isSetUpHere = (card: StoredCard) =>
      (card.serial !== null && signing !== null) ||
      (card.google !== null && googleConfig !== null);
    // A card past its end, or with no pass at all, would sort first in every run and crowd out the rest.
    await Promise.all(
      found
        .filter(({ card }) => !isLive(card))
        .map(({ doc }) =>
          doc.ref.update({ dirtySince: null, nextChangeAt: null }),
        ),
    );
    const docs = found
      .map(({ card }) => card)
      .filter(isLive)
      .filter(isSetUpHere)
      .slice(0, MAX_CARDS_PER_RUN);
    if (docs.length === 0) return;
    const pusher = signing === null ? null : createPassPusher(signing);
    const googleClient =
      googleConfig === null ? null : createGoogleWalletClient(googleConfig);
    const refCard = (card: StoredCard) => cards.doc(card.cardId);
    // A card whose rebuild throws waits an hour, so it never holds a place in every run.
    const park = (card: StoredCard) =>
      saveUnlessEdited(refCard(card), card, {
        dirtySince: null,
        nextChangeAt: now + HOUR_MS,
      }).catch(() => false);
    try {
      const results = await Promise.all(
        docs.map((card) =>
          refreshCard(card, {
            now,
            build: (stored) => buildCardForRecord(db, stored, now),
            save: (stored, patch) =>
              saveUnlessEdited(refCard(stored), stored, patch),
            devices: (stored) => readDevices(refCard(stored)),
            push: (pushToken) =>
              pusher === null
                ? Promise.resolve({ ok: false, status: 0, reason: null })
                : pusher.push(pushToken),
            removeDevice: (stored, deviceId) =>
              removeDevice(db, refCard(stored), deviceId),
            isAppleSetUp: signing !== null,
            google:
              googleClient === null || googleConfig === null
                ? null
                : {
                    classId: `${googleConfig.issuerId}.${GOOGLE_CLASS_SUFFIX}`,
                    patch: googleClient.patchObject,
                    addMessage: googleClient.addMessage,
                  },
          }).catch(async (error) => {
            logger.error('waypoint.wallet.refreshFailed', {
              name: (error as Error)?.name ?? 'Error',
              code: (error as { code?: unknown })?.code ?? null,
            });
            await park(card);
            return 'failed' as const;
          }),
        ),
      );
      logger.info('waypoint.wallet.refreshed', {
        updated: results.filter((result) => result === 'updated').length,
        failed: results.filter((result) => result === 'failed').length,
      });
    } finally {
      pusher?.close();
    }
  },
);

export default refreshWaypointWalletCards;
