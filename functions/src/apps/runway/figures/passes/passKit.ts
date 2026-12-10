import { createHash, randomUUID } from 'node:crypto';

import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';

import { getDirtyFrom } from '../../engine/closings.js';
import type { FiguresInput, Figures } from '../../engine/figures.js';
import type { ItemLook } from '../../engine/itemLooks.js';
import { makeIsLinkHistory } from '../../engine/linkHistory.js';
import {
  openMatchKeys,
  openRule,
  type ReadSealed,
} from '../../engine/openDocs.js';
import { planPath } from '../../email/emailShared.js';
import { SEALED_SCHEMA_VERSION } from '../../link/linkShared.js';
import { openWithKey, sealWithKey, type SealedPayload } from '../../planKey.js';
import type {
  ChangeDoc,
  ChangeSealed,
  DateOnly,
  DoneForYouDoc,
  DoneForYouKind,
  DoneForYouSealed,
  EmailEventDoc,
  EmailEventSealed,
  MemoryDoc,
  MemorySealed,
  OpenMemory,
  OpenRule,
  PlanItemDoc,
  ReceiptImageDoc,
  RuleDoc,
  RuleSealed,
} from '../../runwayTypes.js';
import type { PlanKey } from '../reworkPlan.js';
import type { SortLists } from '../sortPurchases.js';

/** An email event as the phone reads it, without its expiry. */
export interface PassEmailEvent extends EmailEventSealed {
  id: string;
  receivedAt: number;
  outcome: EmailEventDoc['outcome'];
  senderKind: EmailEventDoc['senderKind'];
  purchaseId: string | null;
  savedAt: number | null;
  addedByPersonAt: number | null;
  purchaseRemovedAt: number | null;
}

export interface PassLists extends SortLists {
  rules: readonly OpenRule[];
  memories: readonly OpenMemory[];
  emailEvents: readonly PassEmailEvent[];
  isLinkHistory: ReturnType<typeof makeIsLinkHistory>;
}

export interface PassContext {
  firestore: Firestore;
  key: PlanKey;
  uid: string;
  now: number;
  today: DateOnly;
  input: FiguresInput;
  figures: Figures;
  dirtyFrom: string | null;
  from: DateOnly;
  looks: ReadonlyMap<string, ItemLook>;
  /** Read once per run, and only by a pass that needs them: a pass with nothing to look at returns before asking. */
  lists: () => Promise<PassLists>;
  /** Past this, no pass starts another write; the next run takes the rest. */
  deadline: number | null;
  /** Purchases a pass already wrote in this run, so a later pass never retries one with a stale read. */
  touched: Set<string>;
}

export const isPastDeadline = (ctx: Pick<PassContext, 'deadline'>) =>
  ctx.deadline !== null && Date.now() >= ctx.deadline;

const EMAIL_EVENT_LIMIT = 50;

const orSkip = <T>(open: () => Promise<T>): Promise<T[]> =>
  open().then(
    (value) => [value],
    () => [],
  );

/** The lists the passes read, opened from the plan; each is read at most once however many passes ask. */
export function makeLists(
  firestore: Firestore,
  uid: string,
  read: ReadSealed,
  input: FiguresInput,
  itemDocs: readonly Partial<PlanItemDoc>[],
): () => Promise<PassLists> {
  const under = (name: string) =>
    firestore.collection(`${planPath(uid)}/${name}`);
  const cache: { current: Promise<PassLists> | null } = { current: null };
  const readAll = async (): Promise<PassLists> => {
    const [ruleDocs, linkDocs, memoryDocs, eventDocs] = await Promise.all([
      under('rules').get(),
      under('links').get(),
      under('memories').get(),
      under('emailEvents')
        .orderBy('receivedAt', 'desc')
        .limit(EMAIL_EVENT_LIMIT)
        .get(),
    ]);
    const links = linkDocs.docs.map((link) => ({
      id: link.id,
      createdAt: link.get('createdAt') as number,
    }));
    return {
      rules: (
        await Promise.all(
          ruleDocs.docs.map((entry) =>
            orSkip(async () => {
              const rule = { ...entry.data(), id: entry.id } as RuleDoc;
              return openRule(
                rule,
                await read<Partial<RuleSealed>>(rule.sealed),
              );
            }),
          ),
        )
      ).flat(),
      links,
      matchKeys: await openMatchKeys(itemDocs, read),
      memories: (
        await Promise.all(
          memoryDocs.docs.map((entry) =>
            orSkip(async (): Promise<OpenMemory> => {
              const data = entry.data() as MemoryDoc;
              return {
                ...(await read<MemorySealed>(data.sealed)),
                id: entry.id,
                createdAt: data.createdAt,
                updatedAt: data.updatedAt,
              };
            }),
          ),
        )
      ).flat(),
      emailEvents: (
        await Promise.all(
          eventDocs.docs.map((entry) =>
            orSkip(async (): Promise<PassEmailEvent> => {
              const data = entry.data() as EmailEventDoc;
              const payload = await read<Partial<EmailEventSealed>>(
                data.sealed,
              );
              return {
                id: entry.id,
                receivedAt: data.receivedAt,
                outcome: data.outcome,
                senderKind: data.senderKind ?? null,
                purchaseId: data.purchaseId ?? null,
                savedAt: data.savedAt ?? null,
                addedByPersonAt: data.addedByPersonAt ?? null,
                purchaseRemovedAt: data.purchaseRemovedAt ?? null,
                from: payload.from ?? '',
                subject: payload.subject ?? '',
                subjectTemplate: payload.subjectTemplate ?? '',
                snippet: payload.snippet ?? '',
                bodyText: payload.bodyText ?? null,
                readBy: payload.readBy ?? null,
                storeEmail: payload.storeEmail ?? null,
                senderLogo: payload.senderLogo ?? null,
                senderCompany: payload.senderCompany ?? null,
              };
            }),
          ),
        )
      ).flat(),
      isLinkHistory: makeIsLinkHistory(
        links,
        input.accounts,
        input.cards,
        input.zone,
      ),
    };
  };
  return () => {
    cache.current ??= readAll();
    return cache.current;
  };
}

/** A match touching a month already closed is left for the phone, which rebuilds that closing. A write checks again inside its transaction with the plan's `dirtyFrom` as it reads it there. */
export const isInClosedMonth = (
  ctx: Pick<PassContext, 'dirtyFrom' | 'today'>,
  dates: readonly DateOnly[],
) => getDirtyFrom(ctx.dirtyFrom, dates, ctx.today).isTouched;

export const sealFor = (ctx: Pick<PassContext, 'key'>, value: object) =>
  sealWithKey(ctx.key, { ...value }, SEALED_SCHEMA_VERSION);

export const openFor = <T extends object>(
  ctx: Pick<PassContext, 'key'>,
  sealed: unknown,
) => openWithKey(ctx.key.key, sealed as SealedPayload) as T;

export const planDoc = (
  ctx: Pick<PassContext, 'firestore' | 'uid'>,
  path: string,
) => ctx.firestore.doc(`${planPath(ctx.uid)}/${path}`);

/** A change-log entry in the shape the phone writes. */
export function writeChange(
  transaction: Transaction,
  ctx: PassContext,
  {
    summary,
    itemIds,
    createdAt,
  }: { summary: string; itemIds: string[]; createdAt: number },
) {
  const change: ChangeDoc = {
    id: randomUUID(),
    kind: 'purchaseChange',
    createdAt,
    effectiveFrom: null,
    itemIds,
    sealed: sealFor(ctx, { summary, note: null } satisfies ChangeSealed),
  };
  transaction.set(planDoc(ctx, `changes/${change.id}`), change);
}

/** Records what a pass did, under an id made from its inputs so a retry or a race on the phone fails instead of writing twice. */
export function createDone(
  transaction: Transaction,
  ctx: PassContext,
  id: string,
  kind: DoneForYouKind,
  sealed: DoneForYouSealed,
) {
  const entry: DoneForYouDoc = {
    id,
    kind,
    createdAt: Date.now(),
    undoneAt: null,
    sealed: sealFor(ctx, sealed),
  };
  transaction.create(planDoc(ctx, `doneForYou/${id}`), entry);
}

/** Receipt photos' documents, read before the transaction. */
export async function readReceiptImages(
  ctx: PassContext,
  purchaseId: string,
): Promise<ReceiptImageDoc[]> {
  const found = await ctx.firestore
    .collection(`${planPath(ctx.uid)}/purchases/${purchaseId}/receiptImages`)
    .get();
  return found.docs.map((entry) => entry.data() as ReceiptImageDoc);
}

/** Each photo keeps the `purchaseId` its stored bytes sit under. */
export function moveReceiptImages(
  transaction: Transaction,
  ctx: PassContext,
  fromId: string,
  toId: string,
  images: readonly ReceiptImageDoc[],
) {
  images.forEach((image) => {
    transaction.set(
      planDoc(ctx, `purchases/${toId}/receiptImages/${image.id}`),
      image,
    );
    transaction.delete(
      planDoc(ctx, `purchases/${fromId}/receiptImages/${image.id}`),
    );
  });
}

/** A failure is logged by its pass and code alone, never a name or an amount. */
export function logPassFailure(pass: string, uid: string, error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  logger.warn('runway.pass.failed', {
    pass,
    user: createHash('sha256').update(uid).digest('hex').slice(0, 12),
    code: typeof code === 'string' || typeof code === 'number' ? code : null,
  });
}
