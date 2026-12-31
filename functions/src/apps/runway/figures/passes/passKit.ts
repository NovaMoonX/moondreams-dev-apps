import { createHash, randomUUID } from 'node:crypto';

import type {
  DocumentSnapshot,
  Firestore,
  Transaction,
} from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';

import { getDirtyFrom } from '../../engine/closings.js';
import { dayInZone } from '../../engine/dates.js';
import type { FiguresInput, Figures } from '../../engine/figures.js';
import type { ItemLook } from '../../engine/itemLooks.js';
import type { TransferPlan } from '../../engine/moveTick.js';
import { makeIsLinkHistory } from '../../engine/linkHistory.js';
import { getLinkHistoryRanges } from '../../engine/mergeMatch.js';
import {
  openMatchBrands,
  openMatchKeys,
  openMatchSources,
  openPurchase,
  openRule,
  type ReadSealed,
} from '../../engine/openDocs.js';
import { planPath } from '../../email/emailShared.js';
import { SEALED_SCHEMA_VERSION } from '../../link/linkShared.js';
import { openWithKey, sealWithKey, type SealedPayload } from '../../planKey.js';
import type {
  CardMoveRecord,
  ChangeDoc,
  ChangeSealed,
  DateOnly,
  DoneForYouDoc,
  DoneForYouKind,
  DoneForYouSealed,
  EmailEventDoc,
  EmailEventSealed,
  MemoryDoc,
  MatchBrand,
  MemorySealed,
  OpenMemory,
  OpenPurchase,
  OpenReleasedCharge,
  PlanItemDoc,
  PurchaseDoc,
  ReceiptImageDoc,
  ReleasedChargeDoc,
  ReleasedChargeSealed,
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
  noticeAnswer: EmailEventDoc['noticeAnswer'];
  expiresAt: number;
}

/** Each list is read at most once per run, and only when a pass or the sort asks for it. */
export interface PassLists {
  sort: () => Promise<SortLists>;
  isLinkHistory: () => Promise<ReturnType<typeof makeIsLinkHistory>>;
  /** The logo and website each bill kept from its matched charges. */
  matchBrands: () => Promise<Record<string, MatchBrand>>;
  /** Purchases dated around the days banks were linked, before the recent window: the history the phone reads at the Link level. */
  linkHistory: () => Promise<readonly OpenPurchase[]>;
  memories: () => Promise<readonly OpenMemory[]>;
  emailEvents: () => Promise<readonly PassEmailEvent[]>;
  /** Purchases dated from `from` up to, not including, `to`: read on the call, so a caller asks once. */
  purchasesBetween: (
    from: DateOnly,
    to: DateOnly,
  ) => Promise<readonly OpenPurchase[]>;
  /** The notes of dropped pending charges; read only when the plan is at Link. */
  releasedCharges: () => Promise<readonly OpenReleasedCharge[]>;
  skipped: () => number;
}

export interface PassContext {
  firestore: Firestore;
  key: PlanKey;
  uid: string;
  now: number;
  today: DateOnly;
  input: FiguresInput;
  /** The plan's saved transfer choices, which a pass ticking a payday's move reads as the payday list does. */
  transferPlan: Omit<TransferPlan, 'records'>;
  /** The transfers for a card the person recorded, which a bank transfer may already answer. */
  cardMoveRecords: readonly CardMoveRecord[];
  figures: Figures;
  dirtyFrom: string | null;
  from: DateOnly;
  looks: ReadonlyMap<string, ItemLook>;
  /** Read once per run, and only by a pass that needs them: a pass with nothing to look at returns before asking. */
  lists: PassLists;
  /** Past this, no pass starts another write; the next run takes the rest. */
  deadline: number | null;
  /** Purchases a pass already wrote in this run, so a later pass never retries one with a stale read. */
  touched: Set<string>;
  /** The passes that logged a failure this run, so a run that wrote nothing still comes back soon to retry them. */
  failed: Set<string>;
}

export const isPastDeadline = (ctx: Pick<PassContext, 'deadline'>) =>
  ctx.deadline !== null && Date.now() >= ctx.deadline;

const EMAIL_EVENT_LIMIT = 50;

/** The expiry field is a Firestore Timestamp (the TTL field); an event without one reads as already expired. */
const toExpiryMs = (value: unknown) =>
  (value as { toMillis?: () => number } | null | undefined)?.toMillis?.() ?? 0;

const once = <T>(load: () => Promise<T>): (() => Promise<T>) => {
  const cache: { current: Promise<T> | null } = { current: null };
  return () => {
    cache.current ??= load();
    return cache.current;
  };
};

/** The lists the passes and the sort read, opened from the plan; a record that will not open is skipped and counted. */
export function makeLists(
  firestore: Firestore,
  uid: string,
  read: ReadSealed,
  input: FiguresInput,
  itemDocs: readonly Partial<PlanItemDoc>[],
  from: DateOnly,
): PassLists {
  const under = (name: string) =>
    firestore.collection(`${planPath(uid)}/${name}`);
  const skips = { count: 0 };
  const orSkip = <T>(open: () => Promise<T>): Promise<T[]> =>
    open().then(
      (value) => [value],
      () => {
        skips.count += 1;
        return [];
      },
    );
  const links = once(async () =>
    (await under('links').get()).docs.map((link) => ({
      id: link.id,
      createdAt: link.get('createdAt') as number,
    })),
  );
  const rules = once(async () =>
    (
      await Promise.all(
        (await under('rules').get()).docs.map((entry) =>
          orSkip(async () => {
            const rule = { ...entry.data(), id: entry.id } as RuleDoc;
            return openRule(rule, await read<Partial<RuleSealed>>(rule.sealed));
          }),
        ),
      )
    ).flat(),
  );
  return {
    sort: once(async () => {
      const [openRules, openLinks, matchKeys, matchSources] = await Promise.all(
        [
          rules(),
          links(),
          openMatchKeys(itemDocs, read),
          openMatchSources(itemDocs, read),
        ],
      );
      return {
        rules: openRules,
        links: openLinks,
        matchKeys,
        matchSources,
      };
    }),
    matchBrands: once(() => openMatchBrands(itemDocs, read)),
    isLinkHistory: once(async () =>
      makeIsLinkHistory(await links(), input.accounts, input.cards, input.zone),
    ),
    linkHistory: once(async () =>
      (
        await Promise.all(
          getLinkHistoryRanges(
            (await links()).map((link) =>
              dayInZone(link.createdAt, input.zone),
            ),
            from,
          ).map(async ([start, end]) =>
            Promise.all(
              (
                await under('purchases')
                  .where('date', '>=', start)
                  .where('date', '<', end)
                  .get()
              ).docs.map((entry) =>
                orSkip(() =>
                  openPurchase(
                    { ...(entry.data() as PurchaseDoc), id: entry.id },
                    read,
                  ),
                ),
              ),
            ),
          ),
        )
      ).flat(2),
    ),
    memories: once(async () =>
      (
        await Promise.all(
          (await under('memories').get()).docs.map((entry) =>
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
    ),
    emailEvents: once(async () =>
      (
        await Promise.all(
          (
            await under('emailEvents')
              .orderBy('receivedAt', 'desc')
              .limit(EMAIL_EVENT_LIMIT)
              .get()
          ).docs.map((entry) =>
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
                noticeAnswer: data.noticeAnswer ?? null,
                expiresAt: toExpiryMs(data.expiresAt),
                from: payload.from ?? '',
                subject: payload.subject ?? '',
                subjectTemplate: payload.subjectTemplate ?? '',
                snippet: payload.snippet ?? '',
                bodyText: payload.bodyText ?? null,
                readBy: payload.readBy ?? null,
                storeEmail: payload.storeEmail ?? null,
                bankNotice: payload.bankNotice ?? null,
                senderLogo: payload.senderLogo ?? null,
                senderCompany: payload.senderCompany ?? null,
              };
            }),
          ),
        )
      ).flat(),
    ),
    purchasesBetween: async (from, to) =>
      (
        await Promise.all(
          (
            await under('purchases')
              .where('date', '>=', from)
              .where('date', '<', to)
              .get()
          ).docs.map((entry) =>
            orSkip(() =>
              openPurchase(
                { ...(entry.data() as PurchaseDoc), id: entry.id },
                read,
              ),
            ),
          ),
        )
      ).flat(),
    releasedCharges: once(async () =>
      (
        await Promise.all(
          (await under('releasedCharges').get()).docs.map((entry) =>
            orSkip(async (): Promise<OpenReleasedCharge> => {
              const data = entry.data() as ReleasedChargeDoc;
              const payload = await read<Partial<ReleasedChargeSealed>>(
                data.sealed,
              );
              return {
                id: entry.id,
                date: data.date,
                title: payload.title ?? null,
                amountCents: payload.amountCents ?? 0,
                lines: payload.lines ?? [],
              };
            }),
          ),
        )
      ).flat(),
    ),
    skipped: () => skips.count,
  };
}

/**
 * Marks the closing of every closed month among `dates` (the record's days before and after the write) stale, as the
 * phone's ledger writes do, so the next run rebuilds it. `plan` is the plan read earlier in the same transaction; it
 * writes, so it is called after the transaction's last read, once per transaction with every date it touches.
 */
export function markLedgerWrite(
  transaction: Transaction,
  ctx: Pick<PassContext, 'firestore' | 'uid' | 'today'>,
  plan: DocumentSnapshot,
  dates: readonly (DateOnly | null)[],
): void {
  const { dirtyFrom, isTouched } = getDirtyFrom(
    (plan.get('dirtyFrom') as string | null | undefined) ?? null,
    dates.filter((date): date is DateOnly => date !== null),
    ctx.today,
  );
  if (!isTouched) return;
  transaction.update(planDoc(ctx, ''), {
    dirtyFrom,
    updatedAt: Math.max(
      Date.now(),
      ((plan.get('updatedAt') as number | undefined) ?? 0) + 1,
    ),
  });
}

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

/** A payment's change-log entry in the shape the phone writes: its sealed `move` carries what the payment's Undo needs. */
export function writePaymentChange(
  transaction: Transaction,
  ctx: PassContext,
  sealed: ChangeSealed,
  billId: string,
) {
  const change: ChangeDoc = {
    id: randomUUID(),
    kind: 'paymentChange',
    createdAt: Date.now(),
    effectiveFrom: null,
    itemIds: [billId],
    sealed: sealFor(ctx, sealed),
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

/** A record a pass can never write is logged as a skip, which sets no retry wake: a retry can't fix it. */
export function logPassSkip(
  pass: string,
  ctx: Pick<PassContext, 'uid'>,
  code: string,
) {
  logger.warn('runway.pass.skipped', {
    pass,
    user: createHash('sha256').update(ctx.uid).digest('hex').slice(0, 12),
    code,
  });
}

/** A failure is logged by its pass and code alone, never a name or an amount. */
export function logPassFailure(
  pass: string,
  ctx: Pick<PassContext, 'uid' | 'failed'>,
  error: unknown,
) {
  ctx.failed.add(pass);
  const code = (error as { code?: unknown } | null)?.code;
  logger.warn('runway.pass.failed', {
    pass,
    user: createHash('sha256').update(ctx.uid).digest('hex').slice(0, 12),
    code: typeof code === 'string' || typeof code === 'number' ? code : null,
  });
}
