import { createHash } from 'node:crypto';

import type { Firestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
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
import { describeWalletCard } from '../engine/walletCardText.js';
import { walletBackHash, walletBackText } from './walletBackImage.js';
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
  /** The hash of the back's rows the picture at `imageUri` shows. */
  backHash: string | null;
  imageUri: string | null;
  imagePath: string | null;
  /** The picture before this one, kept since Google may still be fetching it. */
  previousImagePath: string | null;
  /** A back whose picture could not be drawn, so the same rows are not asked for again. */
  failedBackHash: string | null;
}

export const walletCardStatePath = (uid: string) =>
  `apps/runway/server/${uid}/wallet/card`;

/** `apps/runway/server/{uid}/wallet/back`: the rows a picture of the back is wanted for. Only Functions reach it. */
export interface WalletBackRequest {
  hash: string;
  sections: {
    title: string;
    total: string | null;
    rows: {
      label: string;
      amount: string | null;
      note: string | null;
      isOver: boolean;
      isSoon: boolean | null;
    }[];
  }[];
  /** What a screen reader says for the picture, so the drawing can put it on the card itself; missing on a request written before the field. */
  description: string | null;
  requestedAt: number;
}

export const walletBackRequestPath = (uid: string) =>
  `apps/runway/server/${uid}/wallet/back`;

export const walletImagePrefix = (uid: string) => `apps/runway/wallet/${uid}/`;

const REDRAW_AFTER_MS = 5 * 60_000;

const NO_IMAGE: Pick<
  WalletCardState,
  'backHash' | 'imageUri' | 'imagePath' | 'previousImagePath' | 'failedBackHash'
> = {
  backHash: null,
  imageUri: null,
  imagePath: null,
  previousImagePath: null,
  failedBackHash: null,
};

/** Best effort: the draw request and every picture of the back are removed, and a failure is logged and never stops the caller. */
export async function deleteWalletBack(firestore: Firestore, uid: string) {
  try {
    await firestore.doc(walletBackRequestPath(uid)).delete();
    const [files] = await getStorage()
      .bucket()
      .getFiles({ prefix: walletImagePrefix(uid) });
    await Promise.all(
      files.map((file) => file.delete({ ignoreNotFound: true })),
    );
  } catch (error) {
    logger.warn('runway.wallet.backCleanupFailed', {
      reason: error instanceof Error ? error.message.slice(0, 200) : 'unknown',
    });
  }
}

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
  stored: Partial<WalletCardState> | null,
): Promise<boolean> {
  const ref = firestore.doc(walletCardStatePath(uid));
  const hash = hashOfCard(card);
  if (stored !== null && stored.hash === hash) return false;
  await upsertGenericObject(config, card);
  const state = {
    objectId: card.id,
    classId: card.classId as string,
    hash,
    updatedAt: now,
  };
  // Only this sync's own fields: the picture's fields are written by the drawing function.
  await ref.set(
    stored === null || !('backHash' in stored)
      ? { ...state, ...NO_IMAGE }
      : state,
    {
      merge: true,
    },
  );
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
  await deleteWalletBack(firestore, uid);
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
    const cardInput = toRunwayCardInput({ ...args, objectId, classId });
    const stateRef = firestore.doc(walletCardStatePath(uid));
    const storedSnapshot = await stateRef.get();
    const stored = storedSnapshot.exists
      ? (storedSnapshot.data() as Partial<WalletCardState>)
      : null;
    const { sections } = describeWalletCard(cardInput);
    const backHash = walletBackHash(sections);
    // A picture that is a little behind still stands in for the text until the fresh one arrives.
    const card = buildRunwayCard(
      cardInput,
      stored?.imageUri ? { uri: stored.imageUri } : null,
    );
    const isSent = await syncWalletCard(
      firestore,
      config,
      uid,
      card,
      args.now,
      stored,
    );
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
    if (stored?.backHash !== backHash && stored?.failedBackHash !== backHash) {
      const requestRef = firestore.doc(walletBackRequestPath(uid));
      const pending = await requestRef.get();
      // A drawing that never answered (its function was stopped) is asked for again.
      const isWaiting =
        pending.get('hash') === backHash &&
        args.now - (pending.get('requestedAt') ?? 0) < REDRAW_AFTER_MS;
      if (!isWaiting) {
        // A drawing of these rows that never answered may have been stopped: its older picture no longer tells the truth.
        if (pending.get('hash') === backHash && stored?.imageUri) {
          await stateRef.update({ imageUri: null });
        }
        const request: WalletBackRequest = {
          hash: backHash,
          sections: sections.map(({ title, total, rows }) => ({
            title,
            total,
            rows,
          })),
          description: walletBackText(sections),
          requestedAt: args.now,
        };
        await requestRef.set(request);
      }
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
