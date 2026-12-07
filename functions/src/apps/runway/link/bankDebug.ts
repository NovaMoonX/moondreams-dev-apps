import { createHmac } from 'node:crypto';

import type { Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';

import { purchaseIdFor, type Target } from './syncPlan.js';
import type { NormalizedTransaction } from './provider.js';

export const EVENT_DAYS = 120;
export const RUN_DAYS = 30;

export type BankEventKind = 'added' | 'modified' | 'removed';

export interface BankEvent {
  readable: {
    purchaseId: string;
    targetId: string | null;
    linkId: string;
    at: number;
    kind: BankEventKind;
    isPending: boolean | null;
    expiresAtMs: number;
  };
  sealed: {
    raw: Record<string, unknown> | null;
    providerTransactionId: string;
    pendingTransactionId: string | null;
    providerAccountId: string | null;
    amountCents: number | null;
    date: number | null;
  };
}

/** A retried round writes the same event ids, so it overwrites instead of repeating. */
export const bankEventId = (
  subkey: Buffer,
  linkId: string,
  startCursor: string | null,
  providerTransactionId: string,
  kind: BankEventKind,
) =>
  createHmac('sha256', subkey)
    .update(
      [linkId, startCursor ?? 'start', providerTransactionId, kind].join('|'),
    )
    .digest('hex')
    .slice(0, 32);

const targetIdOf = (target: Target | undefined) =>
  target?.accountId ?? target?.cardId ?? null;

/** One entry for every transaction the bank sent, an unbound account's included. */
export function toBankEvents(
  linkId: string,
  now: number,
  keyOf: (providerTransactionId: string) => string,
  targets: ReadonlyMap<string, Target>,
  docIds: ReadonlyMap<string, string>,
  added: readonly NormalizedTransaction[],
  modified: readonly NormalizedTransaction[],
  removed: readonly string[],
): BankEvent[] {
  const expiresAtMs = now + EVENT_DAYS * 86_400_000;
  const seen = (kind: 'added' | 'modified') => (tx: NormalizedTransaction) => {
    const event: BankEvent = {
      readable: {
        purchaseId:
          docIds.get(tx.providerTransactionId) ??
          purchaseIdFor(keyOf(tx.providerTransactionId)),
        targetId: targetIdOf(targets.get(tx.providerAccountId)),
        linkId,
        at: now,
        kind,
        isPending: tx.isPending,
        expiresAtMs,
      },
      sealed: {
        raw: tx.raw,
        providerTransactionId: tx.providerTransactionId,
        pendingTransactionId: tx.pendingTransactionId,
        providerAccountId: tx.providerAccountId,
        amountCents: tx.amountCents,
        date: tx.date,
      },
    };
    return event;
  };
  const gone = (providerTransactionId: string): BankEvent => ({
    readable: {
      purchaseId:
        docIds.get(providerTransactionId) ??
        purchaseIdFor(keyOf(providerTransactionId)),
      targetId: null,
      linkId,
      at: now,
      kind: 'removed',
      isPending: null,
      expiresAtMs,
    },
    sealed: {
      raw: null,
      providerTransactionId,
      pendingTransactionId: null,
      providerAccountId: null,
      amountCents: null,
      date: null,
    },
  });
  return [
    ...added.map(seen('added')),
    ...modified.map(seen('modified')),
    ...removed.map(gone),
  ];
}

export interface SharingDoc {
  seenAt: number | null;
  stoppedAt: number | null;
}

/** For each bound account or card, whether the bank still lists it: listed means seen now, missing means stopped since the first time it was missing. */
export function toSharingStates(
  targets: ReadonlyMap<string, Target>,
  listedIds: ReadonlySet<string>,
  previous: ReadonlyMap<string, SharingDoc>,
  now: number,
): Map<string, SharingDoc> {
  return new Map(
    [...targets].flatMap(
      ([providerAccountId, target]): [string, SharingDoc][] => {
        const targetId = targetIdOf(target);
        if (targetId === null) return [];
        const before = previous.get(targetId);
        return [
          [
            targetId,
            listedIds.has(providerAccountId)
              ? { seenAt: now, stoppedAt: null }
              : {
                  seenAt: before?.seenAt ?? null,
                  stoppedAt: before?.stoppedAt ?? now,
                },
          ],
        ];
      },
    ),
  );
}

const DELETE_CHUNK = 450;

/** Removes a link's bank events, sync runs and sharing notes once the link is gone; a failure is logged and never stops the caller. */
export async function deleteLinkDebugDocs(
  firestore: Firestore,
  uid: string,
  linkId: string,
) {
  await Promise.all(
    ['bankEvents', 'syncRuns', 'bankSharing'].map(async (collection) => {
      const found = await firestore
        .collection(`apps/runway/plans/${uid}/${collection}`)
        .where('linkId', '==', linkId)
        .get();
      const chunks = Array.from(
        { length: Math.ceil(found.docs.length / DELETE_CHUNK) },
        (_, index) =>
          found.docs.slice(index * DELETE_CHUNK, (index + 1) * DELETE_CHUNK),
      );
      await chunks.reduce(
        (previous, chunk) =>
          previous.then(async () => {
            const batch = firestore.batch();
            chunk.forEach((entry) => batch.delete(entry.ref));
            await batch.commit();
          }),
        Promise.resolve(),
      );
    }),
  ).catch(() => {
    logger.warn('runway.link.debugDocsNotDeleted', { linkId });
  });
}
