import { createHash } from 'node:crypto';

import type { Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';

import {
  ensureGenericClass,
  patchGenericObject,
  readWalletConfig,
  upsertGenericObject,
  walletId,
  WalletApiError,
  type WalletConfig,
  type WalletResource,
} from '../../../googleWallet/googleWallet.js';
import type { Figures, FiguresInput } from '../engine/figures.js';
import type { NeedsYouItem } from '../engine/needsYou.js';
import type { OpenCardStatement, OpenPlan } from '../runwayTypes.js';
import {
  buildRunwayCard,
  buildRunwayCardClass,
  buildRunwayCardOff,
  RUNWAY_CARD_CLASS,
  toRunwayCardInput,
} from './walletCard.js';

/** `apps/runway/server/{uid}/wallet/card`: what was last sent to Google for the person's card. Only Functions reach it. */
export interface WalletCardState {
  objectId: string;
  classId: string;
  hash: string;
  updatedAt: number;
}

export const walletCardStatePath = (uid: string) =>
  `apps/runway/server/${uid}/wallet/card`;

const sha = (value: string) => createHash('sha256').update(value).digest('hex');

/** The person's pass id, derived from a hash so Google never sees the account id. */
export const runwayCardObjectId = (config: WalletConfig, uid: string) =>
  walletId(config, `runway_${sha(uid).slice(0, 32)}`);

/** The card's content without its "Updated" line, so a minute passing alone never sends a change. */
const hashOfCard = (card: WalletResource) =>
  sha(
    JSON.stringify({
      ...card,
      textModulesData: (card.textModulesData as { id: string }[]).filter(
        ({ id }) => id !== 'footer',
      ),
    }),
  );

/** Sends the card to Google unless it matches what was sent last, then remembers it. */
export async function syncWalletCard(
  firestore: Firestore,
  config: WalletConfig,
  uid: string,
  card: WalletResource,
  now: number,
): Promise<boolean> {
  const ref = firestore.doc(walletCardStatePath(uid));
  const hash = hashOfCard(card);
  const stored = await ref.get();
  if (stored.exists && stored.get('hash') === hash) return false;
  await upsertGenericObject(config, card);
  const state: WalletCardState = {
    objectId: card.id,
    classId: card.classId as string,
    hash,
    updatedAt: now,
  };
  await ref.set(state);
  return true;
}

/** Turns the object off without deleting it, as Google keeps every object; what was sent is forgotten first, so a call that fails halfway is resent in full by the next rework. */
export async function turnOffWalletCard(
  firestore: Firestore,
  config: WalletConfig,
  uid: string,
  off: WalletResource,
) {
  const { id, ...fields } = off;
  await firestore.doc(walletCardStatePath(uid)).delete();
  await patchGenericObject(config, id, fields);
}

// One class serves every card: checked once per server instance, so a changed template reaches cards already saved without a read on every rework.
let checkedClassId: string | null = null;

/** Best effort at the end of a rework: a card that cannot be sent is logged by status and never fails the rework. */
export async function syncRunwayWalletCard(
  firestore: Firestore,
  uid: string,
  args: {
    figures: Figures;
    input: FiguresInput;
    plan: Pick<OpenPlan, 'homePins' | 'spendSeenAt' | 'currencyCode'>;
    now: number;
    zone: string;
    needs: NeedsYouItem[];
    statements: OpenCardStatement[];
    links: { id: string; status: string }[];
  },
) {
  try {
    const walletCardAt = (
      await firestore.doc(`apps/runway/plans/${uid}`).get()
    ).get('walletCardAt');
    if (typeof walletCardAt !== 'number') return;
    const config = readWalletConfig();
    const objectId = runwayCardObjectId(config, uid);
    const classId = walletId(config, RUNWAY_CARD_CLASS);
    if (checkedClassId !== classId) {
      // A class the API refuses still lets the card's own figures through, on the template Google already has.
      checkedClassId = await ensureGenericClass(
        config,
        buildRunwayCardClass(classId),
      ).then(
        () => classId,
        (error: unknown) => {
          logger.warn('runway.wallet.classCheckFailed', {
            status: error instanceof WalletApiError ? error.status : null,
          });
          return null;
        },
      );
    }
    const card = buildRunwayCard(
      toRunwayCardInput({ ...args, objectId, classId }),
    );
    const isSent = await syncWalletCard(firestore, config, uid, card, args.now);
    const isStillOn =
      typeof (await firestore.doc(`apps/runway/plans/${uid}`).get()).get(
        'walletCardAt',
      ) === 'number';
    if (isSent && !isStillOn) {
      // Turned off (or the plan deleted) while this card was on its way: take it back off.
      await turnOffWalletCard(
        firestore,
        config,
        uid,
        buildRunwayCardOff(objectId, classId),
      );
      return;
    }
    logger.info('runway.wallet.synced', {
      isSent,
      pinned: args.plan.homePins?.length ?? 0,
      needs: args.needs.length,
    });
  } catch (error) {
    logger.warn('runway.wallet.syncFailed', {
      status: error instanceof WalletApiError ? error.status : null,
      reason: error instanceof Error ? error.message.slice(0, 200) : 'unknown',
    });
  }
}
