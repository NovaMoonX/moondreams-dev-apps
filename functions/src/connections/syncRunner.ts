import type {
  DocumentReference,
  DocumentSnapshot,
  Firestore,
} from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';

import {
  MAX_GRANT_ERRORS,
  type CategoryState,
  type ConnectionGrant,
} from '../vendor/connectionsContract.js';
import { readGrant } from './grants.js';
import { ReconnectNeeded } from './tokens.js';
import type { SourceCtx, SyncPageResult } from './registry.js';
import type { ReaderSink, SinkSession } from './sink.js';
import type { SourceClient } from './sourceClient.js';

export const SYNC_WINDOW_DAYS = 30;
// Longer than the slowest run the callable's timeout allows, so two runs never overlap on one grant.
export const SYNC_LEASE_MS = 300_000;
const DAY_MS = 86_400_000;
const MAX_PAGES = 50;
const READ_FAILED = 'readFailed';
const NEEDS_RECONNECT = 'needsReconnect';
// A category that reads the same as last time is left alone for this long; after it the copies are checked against the source's whole set again.
const REPAIR_MS = DAY_MS;

const cursorsPath = (uid: string) => `connectionsServer/${uid}/cursors`;
const cursorId = (grantId: string, category: string) =>
  `${grantId}__${category}`;

/** Forgets what the next read would resume from, so it reads in full: one category, or all of the grant's when `category` is null. */
export async function clearSyncCursors(
  firestore: Firestore,
  uid: string,
  grantId: string,
  category: string | null,
) {
  if (category !== null) {
    const ref = firestore.doc(
      `${cursorsPath(uid)}/${cursorId(grantId, category)}`,
    );
    if ((await ref.get()).exists) await ref.delete();
    return;
  }
  const refs = (
    await firestore.collection(cursorsPath(uid)).listDocuments()
  ).filter((ref) => ref.id.startsWith(`${grantId}__`));
  await Promise.all(refs.map((ref) => ref.delete()));
}

export interface SyncDeps {
  firestore: Firestore;
  source: SourceClient;
  sinks: Record<string, ReaderSink>;
  now: () => number;
}

export type SyncOutcome = 'synced' | 'skipped';

interface CategoryResult {
  category: string;
  ok: { state: CategoryState } | null;
  failedAt: number | null;
  errorCode: string;
  isUnchanged: boolean;
}

/** What is kept for a category between runs: where its read resumes, and what its copies matched after the last run that checked them. */
interface SavedRead {
  state: string | null;
  fingerprint: string | null;
  scope: string | null;
  checkedAt: number | null;
  earliestEnd: number | null;
}

interface Reading {
  pages: SyncPageResult[];
  isFull: boolean;
  resumeState: string | null;
}

const toText = (value: unknown) => (typeof value === 'string' ? value : null);
const toTime = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const readSaved = (snapshot: DocumentSnapshot): SavedRead => ({
  state: toText(snapshot.get('state')),
  fingerprint: toText(snapshot.get('fingerprint')),
  scope: toText(snapshot.get('scope')),
  checkedAt: toTime(snapshot.get('checkedAt')),
  earliestEnd: toTime(snapshot.get('earliestEnd')),
});

const grantRef = (firestore: Firestore, uid: string, grantId: string) =>
  firestore.doc(`connections/${uid}/grants/${grantId}`);

const takeLease = (
  firestore: Firestore,
  uid: string,
  grantId: string,
  now: number,
) =>
  firestore.runTransaction(async (transaction) => {
    const ref = grantRef(firestore, uid, grantId);
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) return null;
    const grant = readGrant(snapshot.data());
    const isHeld = grant.syncLeaseUntil !== null && grant.syncLeaseUntil > now;
    if (grant.status === 'ended' || isHeld) return null;
    transaction.update(ref, { syncLeaseUntil: now + SYNC_LEASE_MS });
    return grant;
  });

async function syncCategory(
  deps: SyncDeps,
  session: SinkSession,
  ctx: SourceCtx,
  grantId: string,
  category: string,
  windowStart: number,
  isForced: boolean,
): Promise<CategoryResult> {
  const { grant } = ctx;
  const now = deps.now();
  try {
    const cursorRef = deps.firestore.doc(
      `${cursorsPath(ctx.uid)}/${cursorId(grantId, category)}`,
    );
    const saved = readSaved(await cursorRef.get());
    const readFrom = async (
      cursor: string | null,
      taken: SyncPageResult[],
    ): Promise<Reading> => {
      const page = await deps.source.syncPage(grant.connectorId, ctx, {
        category,
        cursor,
        resumeState: taken.length === 0 ? saved.state : null,
        windowStart,
      });
      const pages = [...taken, page];
      // A gone token restarts the read from its first page, so the last page
      // alone says whether the read was complete.
      if (page.isDone || page.cursor === null)
        return {
          pages,
          isFull: page.isFull && page.isDone,
          resumeState: page.isDone ? page.resumeState : null,
        };
      if (pages.length >= MAX_PAGES)
        return { pages, isFull: false, resumeState: null };
      return readFrom(page.cursor, pages);
    };
    const { pages, isFull, resumeState } = await readFrom(null, []);
    const writes = pages.map((page) => ({
      grantId,
      connectorId: grant.connectorId,
      accountId: grant.accountId,
      category,
      records: page.records,
      isFull: page.isFull,
      windowStart,
      now,
      deepLink: (ref: string) =>
        deps.source.deepLink(grant.connectorId, ref, ctx),
    }));

    const scope = `${grant.createdAt}:${grant.categories[category]?.changedAt ?? 0}`;
    const lastState = grant.categoryState[category];
    const isTrusted =
      !isForced &&
      grant.keptCopies === null &&
      lastState !== undefined &&
      lastState.lastOkAt !== null &&
      lastState.lastError === null &&
      saved.scope === scope &&
      saved.checkedAt !== null &&
      saved.checkedAt <= now &&
      now - saved.checkedAt < REPAIR_MS &&
      (saved.earliestEnd === null || saved.earliestEnd >= windowStart) &&
      pages.every((page) => page.deletedRefs.length === 0);
    const isEmptyDelta =
      !isFull &&
      saved.state !== null &&
      resumeState !== null &&
      pages.every((page) => page.records.length === 0);
    const fingerprint = isEmptyDelta
      ? null
      : await session.fingerprint({ isFull, pages: writes });
    if (
      isTrusted &&
      (isEmptyDelta ||
        (fingerprint !== null && fingerprint === saved.fingerprint))
    )
      return {
        category,
        ok: {
          state: {
            lastOkAt: now,
            lastError: null,
            count: lastState?.count ?? 0,
          },
        },
        failedAt: null,
        errorCode: READ_FAILED,
        isUnchanged: true,
      };

    if (saved.fingerprint !== null || saved.checkedAt !== null)
      await cursorRef.update({ fingerprint: null, checkedAt: null });
    await pages.reduce(async (done, page, index) => {
      await done;
      await session.writePage(writes[index]);
      if (page.deletedRefs.length > 0)
        await session.deleteRefs(grantId, category, page.deletedRefs);
    }, Promise.resolve());
    const totals = await session.finishCategory({
      grantId,
      category,
      isFull,
      windowStart,
      now,
    });
    await cursorRef.set({
      state: resumeState,
      updatedAt: now,
      fingerprint,
      scope,
      checkedAt: now,
      earliestEnd: totals.earliestEnd,
    });
    return {
      category,
      ok: {
        state: { lastOkAt: now, lastError: null, count: totals.count },
      },
      failedAt: null,
      errorCode: READ_FAILED,
      isUnchanged: false,
    };
  } catch (error) {
    const errorCode =
      error instanceof ReconnectNeeded ? NEEDS_RECONNECT : READ_FAILED;
    logger.warn('connections.sync.categoryFailed', {
      connectorId: grant.connectorId,
      grantId,
      category,
      code: errorCode,
      cause: errorCause(error),
    });
    return {
      category,
      ok: null,
      failedAt: now,
      errorCode,
      isUnchanged: false,
    };
  }
}

/** The error's name and code only: never its message, which can carry what was read. */
export const errorCause = (error: unknown) => ({
  name: error instanceof Error ? error.name : typeof error,
  code:
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : null,
});

const sequence = (items: (() => Promise<CategoryResult>)[]) =>
  items.reduce<Promise<CategoryResult[]>>(async (done, next) => {
    const results = await done;
    return results.some((result) => result.errorCode === NEEDS_RECONNECT)
      ? results
      : [...results, await next()];
  }, Promise.resolve([]));

/** One grant's sync: a short lease, each switched-on category read and handed to the reader's sink, then the grant's state written once. A category that reads as it did last time is left alone unless `isForced` (the person asked) or a day has passed. */
export async function syncGrant(
  deps: SyncDeps,
  uid: string,
  grantId: string,
  { isForced = false }: { isForced?: boolean } = {},
): Promise<SyncOutcome> {
  const startedAt = deps.now();
  const grant = await takeLease(deps.firestore, uid, grantId, startedAt);
  if (!grant) return 'skipped';
  const sink = Object.hasOwn(deps.sinks, grant.readerAppId)
    ? deps.sinks[grant.readerAppId]
    : undefined;
  const ref = grantRef(deps.firestore, uid, grantId);
  try {
    return await runLeased(
      deps,
      uid,
      grantId,
      grant,
      sink,
      startedAt,
      isForced,
    );
  } catch (error) {
    await releaseLease(deps.firestore, ref).catch(() => undefined);
    throw error;
  }
}

const releaseLease = (
  firestore: Firestore,
  ref: DocumentReference,
  fields: Record<string, unknown> = {},
) =>
  firestore.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) return;
    const isEnded = readGrant(snapshot.data()).status === 'ended';
    transaction.update(ref, {
      ...(isEnded ? {} : fields),
      syncLeaseUntil: null,
    });
  });

async function runLeased(
  deps: SyncDeps,
  uid: string,
  grantId: string,
  grant: ConnectionGrant,
  sink: ReaderSink | undefined,
  startedAt: number,
  isForced: boolean,
): Promise<SyncOutcome> {
  const ref = grantRef(deps.firestore, uid, grantId);
  if (!sink) {
    await releaseLease(deps.firestore, ref);
    return 'skipped';
  }

  const ctx: SourceCtx = { uid, accountId: grant.accountId, grant };
  const status = await deps.source.status(grant.connectorId, ctx);
  if (status !== 'ok') {
    await releaseLease(deps.firestore, ref, { status, updatedAt: deps.now() });
    logger.info('connections.sync.status', {
      connectorId: grant.connectorId,
      status,
    });
    return 'synced';
  }

  const session = sink.openSession(deps.firestore, uid);
  const toWindowStart = (category: string) =>
    startedAt -
    Math.max(
      SYNC_WINDOW_DAYS,
      deps.source.historyDays?.(grant.connectorId, category) ?? 0,
    ) *
      DAY_MS;
  const results = await sequence(
    Object.entries(grant.categories)
      .filter(
        ([category, state]) =>
          state.isOn && !deps.source.isLive?.(grant.connectorId, category),
      )
      .map(
        ([category]) =>
          () =>
            syncCategory(
              deps,
              session,
              ctx,
              grantId,
              category,
              toWindowStart(category),
              isForced,
            ),
      ),
  );
  await settle(deps, session, uid, grantId, grant, results);
  logger.info('connections.sync.done', {
    connectorId: grant.connectorId,
    ok: results.filter((result) => result.ok).length,
    failed: results.filter((result) => !result.ok).length,
    unchanged: results.filter((result) => result.isUnchanged).length,
    durationMs: deps.now() - startedAt,
  });
  return 'synced';
}

const toKeptCopies = (
  grant: ConnectionGrant,
  results: CategoryResult[],
  keptCount: number | null,
): ConnectionGrant['keptCopies'] => {
  if (
    !grant.keptCopies ||
    keptCount === null ||
    results.some((result) => !result.ok)
  )
    return grant.keptCopies;
  return keptCount > 0
    ? { count: keptCount, deleteAfter: grant.keptCopies.deleteAfter }
    : null;
};

async function settle(
  deps: SyncDeps,
  session: SinkSession,
  uid: string,
  grantId: string,
  leased: ConnectionGrant,
  results: CategoryResult[],
) {
  const ref = grantRef(deps.firestore, uid, grantId);
  const now = deps.now();
  // A live grant gains kept copies only by being reconnected, which needs it ended first, so one leased without them settles without them.
  const keptCount =
    leased.keptCopies === null ? null : await session.countKept(grantId);
  const fresh = await deps.firestore.runTransaction(async (transaction) => {
    const current = readGrant((await transaction.get(ref)).data());
    if (current.status === 'ended') return current;
    const stillOn = results.filter(
      (result) => current.categories[result.category]?.isOn === true,
    );
    const errors = [
      ...stillOn.flatMap((result) =>
        result.failedAt === null
          ? []
          : [
              {
                category: result.category,
                code: result.errorCode,
                at: result.failedAt,
              },
            ],
      ),
      ...current.errors.filter(
        (error) =>
          !stillOn.some((result) => result.category === error.category),
      ),
    ].slice(0, MAX_GRANT_ERRORS);
    const keptCopies = toKeptCopies(current, stillOn, keptCount);
    transaction.update(ref, {
      ...Object.fromEntries(
        stillOn.map((result) => [
          `categoryState.${result.category}`,
          result.ok?.state ?? {
            lastOkAt: current.categoryState[result.category]?.lastOkAt ?? null,
            count: current.categoryState[result.category]?.count ?? 0,
            lastError: { code: result.errorCode, at: result.failedAt ?? now },
          },
        ]),
      ),
      ...(current.status === 'live' ? {} : { status: 'live' }),
      errors,
      keptCopies,
      lastSyncAt: now,
      syncLeaseUntil: null,
      updatedAt: now,
    });
    return current;
  });

  if (fresh.status === 'ended') {
    await (fresh.keptCopies && fresh.endedAt !== null
      ? session.keepGrant(
          grantId,
          fresh.endedAt,
          fresh.keptCopies.deleteAfter ?? fresh.endedAt,
        )
      : session.deleteGrant(grantId));
    return;
  }
  const categoryIds = Array.from(
    new Set([
      ...Object.keys(fresh.categories),
      ...Object.keys(fresh.categoryState),
      ...results.map((result) => result.category),
    ]),
  );
  const isUntouched =
    results.length > 0 && results.every((result) => result.isUnchanged);
  await Promise.all(
    categoryIds
      .filter((id) => fresh.categories[id]?.isOn !== true)
      .filter(
        (id) =>
          !isUntouched || results.some((result) => result.category === id),
      )
      .map((id) =>
        Promise.all([
          session.deleteCategory(grantId, id),
          clearSyncCursors(deps.firestore, uid, grantId, id),
        ]),
      ),
  );
}
