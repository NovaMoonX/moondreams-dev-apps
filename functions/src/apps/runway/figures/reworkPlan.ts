import type {
  DocumentData,
  Firestore,
  QuerySnapshot,
} from 'firebase-admin/firestore';

import { createHash } from 'node:crypto';
import { logger } from 'firebase-functions';

import { getFreeToSpendFigure } from '../engine/balances.js';
import { dayInZone } from '../engine/dates.js';
import { isTrackingLevel } from '../engine/level.js';
import { getHistory } from '../engine/closings.js';
import { ENGINE_VERSION, MOVE_KINDS } from '../engine/engineConstants.js';
import {
  computeFigures,
  toFiguresInput,
  type Figures,
  type FiguresInput,
  type FiguresSnapshotSealed,
} from '../engine/figures.js';
import { getPlanMainAccountId } from '../engine/moveTick.js';
import {
  openAccount,
  openAccountBalance,
  openCard,
  openDay,
  openItem,
  openMove,
  openPlan,
  openPurchase,
  openRecord,
  openStartedPayment,
  openVersion,
  type ReadSealed,
} from '../engine/openDocs.js';
import {
  buildShareSummary,
  toShareSummaryInput,
  type SummaryFigures,
} from '../engine/shareSummary.js';
import { SEALED_SCHEMA_VERSION } from '../link/linkShared.js';
import { syncRunwayWalletCard } from '../wallet/syncWalletCard.js';
import {
  openWithKey,
  sealWithKey,
  unwrapPlanKey,
  wrappedKeyPath,
  type Keyring,
  type SealedPayload,
} from '../planKey.js';
import type {
  AccountBalanceDoc,
  AccountDoc,
  CardDoc,
  DayRecordDoc,
  IncomeDayDoc,
  MoveDoc,
  PlanDoc,
  PlanItemDoc,
  PlanSealedFields,
  PlanVersionDoc,
  PurchaseDoc,
  ShareSummary,
  StartedPaymentDoc,
} from '../runwayTypes.js';
import { runAlerts, type SendAlertPush } from './alerts.js';
import {
  isPastDeadline,
  makeLists,
  type PassContext,
} from './passes/passKit.js';
import { runPasses } from './passes/runPasses.js';
import { countNeedsHome, writeNeedsHomeCount } from './needsHomeCount.js';
import { readNeedsYou } from './reworkNeeds.js';
import { readClosing, rebuildClosingsOnServer } from './rebuildClosings.js';
import { HOUR_MS, MINUTE_MS, pickZone } from './reworkState.js';
import {
  applyPlaced,
  logSortFailure,
  sortPurchases,
  toPurposeEmojis,
  type SortContext,
} from './sortPurchases.js';
import { toItemLooks } from '../engine/itemLooks.js';

const SUMMARY_FRESH_MS = 6 * HOUR_MS;
const KNOWN_KINDS: readonly string[] = MOVE_KINDS;

export type ReworkOutcome =
  | { kind: 'gone' }
  | {
      kind: 'done';
      zone: string;
      wakeAt: number | null;
      hasPassFailure: boolean;
    }
  | { kind: 'waiting'; zone: string; wakeAt: number | null };

const planPath = (uid: string) => `apps/runway/plans/${uid}`;

const withId = <T>(entry: { id: string; data(): DocumentData }) =>
  ({ ...entry.data(), id: entry.id }) as T;

export type PlanKey = Awaited<ReturnType<typeof unwrapPlanKey>>;

const asSealed = (value: unknown) => value as SealedPayload;

/** Optional bank data: a document that will not open is left out rather than failing the plan, as the phone does. */
const openOrSkip = async <T>(open: () => Promise<T>): Promise<T[]> =>
  open().then(
    (value) => [value],
    () => [],
  );

const toDocs = <T>(snapshot: QuerySnapshot) =>
  snapshot.docs.map((entry) => withId<T>(entry));

/** Places what the person's rules fit and works the figures again from the lists as written; a sort that fails leaves the figures as first worked out. */
async function sortThenCompute(
  context: SortContext,
  shared: Parameters<typeof sortPurchases>[1],
): Promise<{ figures: Figures; input: FiguresInput }> {
  const unsorted = { figures: context.figures, input: context.input };
  try {
    const placed = await sortPurchases(context, shared);
    if (placed.length === 0) return unsorted;
    const input = applyPlaced(context.input, placed, context.from);
    return { figures: computeFigures(input), input };
  } catch (error) {
    // A throw after some writes heals itself: the writes marked the rework again, so the next run reads them.
    logSortFailure(error);
    return unsorted;
  }
}

/** The summary the phone would write, as its own decision: clear when Free to Spend is unknown, keep a current one, else seal a new one. */
async function writeShareSummary(
  firestore: Firestore,
  uid: string,
  key: Awaited<ReturnType<typeof unwrapPlanKey>>,
  stored: unknown,
  summary: SummaryFigures | null,
  isUnknown: boolean,
  now: number,
) {
  const planRef = firestore.doc(planPath(uid));
  const hasStored = typeof stored === 'object' && stored !== null;
  if (isUnknown) {
    if (hasStored) await planRef.update({ shareSummary: null });
    return;
  }
  if (summary === null) return;
  if (hasStored) {
    try {
      const { computedAt, ...old } = openWithKey(
        key.key,
        asSealed(stored),
      ) as unknown as ShareSummary;
      if (
        JSON.stringify(old) === JSON.stringify(summary) &&
        now - computedAt < SUMMARY_FRESH_MS
      ) {
        return;
      }
    } catch {
      // A summary that will not open is written again.
    }
  }
  await planRef.update({
    shareSummary: sealWithKey(
      key,
      { ...summary, computedAt: now },
      SEALED_SCHEMA_VERSION,
    ),
  });
}

/**
 * Runs the passes and the rule sort, then works out the plan's figures as the phone would for the same day, sealed,
 * with the share summary. Stale closings are rebuilt first; a pass that writes into a closed month runs once more with
 * the rebuild allowed again, so that closing is rebuilt in the same run, and the sort's in the run its write schedules.
 */
const hashOf = (uid: string) =>
  createHash('sha256').update(uid).digest('hex').slice(0, 12);

export async function reworkPlan(
  firestore: Firestore,
  keyring: Keyring,
  uid: string,
  now: number,
  sendAlertPush?: SendAlertPush,
  options: {
    deadline?: number;
    canRebuild?: boolean;
    passesRun?: boolean;
    /** A pass failed in the run that wrote and called this one, so the retry wake still applies. */
    hadPassFailure?: boolean;
  } = {},
): Promise<ReworkOutcome> {
  const planSnapshot = await firestore.doc(planPath(uid)).get();
  if (!planSnapshot.exists) return { kind: 'gone' };
  const planKey = await unwrapPlanKey(firestore, keyring, uid).catch(
    async (error: unknown) => {
      if ((await firestore.doc(wrappedKeyPath(uid)).get()).exists) throw error;
      return null;
    },
  );
  if (planKey === null) return { kind: 'gone' };

  const read: ReadSealed = async <T extends object>(sealed: unknown) =>
    openWithKey(planKey.key, asSealed(sealed)) as T;
  const planDoc = { ...planSnapshot.data(), uid } as PlanDoc;
  const plan = openPlan(
    planDoc,
    planDoc.sealed ? await read<PlanSealedFields>(planDoc.sealed) : null,
  );
  const zone = pickZone(plan.timeZone, plan.notifyTimeZone);
  const today = dayInZone(now, zone);
  const dirtyFrom = plan.dirtyFrom;
  const history = getHistory({
    startDate: plan.startDate,
    dirtyFrom,
    closing: await readClosing(firestore, uid, dirtyFrom, planKey.key),
    today,
    hasFailed: false,
  });
  if (history.status !== 'ready') {
    const clearFigures = () =>
      firestore.doc(`${planPath(uid)}/figures/current`).delete();
    const isRebuilt =
      options.canRebuild !== false &&
      (await rebuildClosingsOnServer(firestore, planKey, uid, today, {
        deadline: options.deadline,
      }).catch(async (error: unknown) => {
        await clearFigures();
        throw error;
      }));
    const isPastDeadline =
      options.deadline !== undefined && Date.now() >= options.deadline;
    if (isRebuilt && !isPastDeadline) {
      return reworkPlan(firestore, keyring, uid, now, sendAlertPush, {
        ...options,
        canRebuild: false,
      });
    }
    // Stored figures could pass as current (bank writes don't move the plan's stamp), so they go until the
    // closings are whole; a rebuild's own write marks the plan, and a run out of time may have written nothing.
    await clearFigures();
    return {
      kind: 'waiting',
      zone,
      wakeAt: isPastDeadline ? Date.now() + MINUTE_MS : null,
    };
  }
  const { closing, from } = history;

  const under = (name: string) =>
    firestore.collection(`${planPath(uid)}/${name}`);
  const [
    items,
    versions,
    cards,
    accounts,
    accountBalances,
    startedPayments,
    dayDocs,
    recentMoves,
    startMoves,
    purchases,
    needsHome,
  ] = await Promise.all([
    under('items').get(),
    under('versions').get(),
    under('cards').get(),
    under('accounts').get(),
    under('accountBalances').get(),
    under('startedPayments').get(),
    under('days').where('expectedOn', '>=', from).get(),
    under('moves').where('date', '>=', from).get(),
    under('moves').where('kind', '==', 'start').get(),
    under('purchases').where('date', '>=', from).get(),
    under('purchases').where('needsHome', '==', true).get(),
  ]);

  const days = await Promise.all(
    toDocs<IncomeDayDoc & { id: string }>(dayDocs).map((day) =>
      openDay(day, read),
    ),
  );
  const [records, moves] = await Promise.all([
    Promise.all(
      days
        .filter((day) => day.status === 'confirmed')
        .map(async (day) =>
          Promise.all(
            toDocs<DayRecordDoc & { id: string }>(
              await under(`days/${day.id}/records`).get(),
            ).map((record) => openRecord(record, read)),
          ),
        ),
    ),
    Promise.all(
      [
        ...new Map(
          [...toDocs<MoveDoc>(recentMoves), ...toDocs<MoveDoc>(startMoves)].map(
            (move) => [move.id, move],
          ),
        ).values(),
      ]
        .filter((move) => KNOWN_KINDS.includes(move.kind))
        .map((move) => openMove(move, read)),
    ),
  ]);
  const itemDocs = toDocs<Partial<PlanItemDoc> & { id: string }>(items);
  const input = toFiguresInput({
    today,
    zone,
    plan,
    items: itemDocs.map(openItem),
    versions: (
      await Promise.all(
        toDocs<PlanVersionDoc>(versions).map((version) =>
          openVersion(version, read),
        ),
      )
    ).filter((version) => version !== null),
    days,
    moves,
    records: records.flat(),
    purchases: await Promise.all(
      toDocs<PurchaseDoc>(purchases).map((purchase) =>
        openPurchase(purchase, read),
      ),
    ),
    needsHome: await Promise.all(
      toDocs<PurchaseDoc>(needsHome).map((purchase) =>
        openPurchase(purchase, read),
      ),
    ),
    cards: await Promise.all(
      toDocs<CardDoc & { id: string }>(cards).map((card) =>
        openCard(card, read),
      ),
    ),
    savedAccounts: await Promise.all(
      toDocs<AccountDoc & { id: string }>(accounts).map((account) =>
        openAccount(account, read),
      ),
    ),
    accountBalances: (
      await Promise.all(
        toDocs<AccountBalanceDoc>(accountBalances).map((entry) =>
          openOrSkip(() => openAccountBalance(entry, read)),
        ),
      )
    ).flat(),
    startedPayments: (
      await Promise.all(
        toDocs<StartedPaymentDoc>(startedPayments).map((entry) =>
          openOrSkip(() => openStartedPayment(entry, read)),
        ),
      )
    ).flat(),
    closing,
  });
  const lists = makeLists(firestore, uid, read, input, itemDocs, from);
  const firstFigures = computeFigures(input);
  const passContext: PassContext = {
    firestore,
    key: planKey,
    uid,
    now,
    today,
    input,
    cardMoveRecords: plan.cardMoves?.records ?? [],
    transferPlan: {
      routes: plan.moneyRoutes ?? [],
      mainAccountId: getPlanMainAccountId(
        plan.mainAccountId,
        input.accounts.filter((account) => account.archivedAt === null),
        input.items,
        input.versions,
        today,
      ),
    },
    figures: firstFigures,
    dirtyFrom,
    from,
    looks: toItemLooks(input.versions, toPurposeEmojis(input.versions)),
    lists,
    deadline: options.deadline ?? null,
    touched: new Set(),
    failed: new Set(),
  };
  const passWrites =
    options.passesRun === true ? 0 : await runPasses(passContext);
  if (passWrites > 0 && isPastDeadline(passContext)) {
    return { kind: 'waiting', zone, wakeAt: Date.now() + MINUTE_MS };
  }
  if (passWrites > 0) {
    return reworkPlan(firestore, keyring, uid, now, sendAlertPush, {
      ...options,
      passesRun: true,
      canRebuild: true,
      hadPassFailure: passContext.failed.size > 0,
    });
  }
  const { figures, input: sortedInput } = await sortThenCompute(
    {
      input,
      figures: firstFigures,
      readLists: lists.sort,
      from,
    },
    { firestore, key: planKey, uid, now, today },
  );
  const snapshot: FiguresSnapshotSealed = {
    timeZone: zone,
    level: figures.level,
    balances: figures.balances,
    billCover: figures.billCover,
    bankBacking: figures.bankBacking,
    nextPayOn: figures.nextPayOn,
    dueBeforePay: figures.dueBeforePay,
  };
  const planRef = firestore.doc(planPath(uid));
  const isWritten = await firestore.runTransaction(async (transaction) => {
    if (!(await transaction.get(planRef)).exists) return false;
    transaction.set(firestore.doc(`${planPath(uid)}/figures/current`), {
      id: 'current',
      engineVersion: ENGINE_VERSION,
      asOf: today,
      computedAt: now,
      planStamp: plan.updatedAt,
      sealed: sealWithKey(planKey, { ...snapshot }, SEALED_SCHEMA_VERSION),
    });
    return true;
  });
  if (!isWritten) return { kind: 'gone' };
  // The evening push sends only a count stamped with this run, so a failure here leaves it waiting for the next run.
  await countNeedsHome({
    input: sortedInput,
    lists,
    sorting: plan.sorting ?? null,
    from,
    today,
  })
    .then((count) => writeNeedsHomeCount(firestore, uid, count, now))
    .catch((error: unknown) => {
      logger.warn('runway.needsHomeCount.failed', {
        uidHash: hashOf(uid),
        message: error instanceof Error ? error.message : String(error),
      });
    });

  await writeShareSummary(
    firestore,
    uid,
    planKey,
    planSnapshot.get('shareSummary'),
    buildShareSummary(
      toShareSummaryInput(figures, {
        today,
        currency: plan.currencyCode,
        startDate: plan.startDate,
        recentFrom: from,
      }),
    ),
    getFreeToSpendFigure(figures.balances).kind === 'unknown',
    now,
  );
  if (plan.walletCardAt !== null) {
    await syncRunwayWalletCard(firestore, uid, {
      figures,
      input,
      plan,
      now,
      zone,
      ...(await readNeedsYou(firestore, planPath(uid), read, {
        input,
        figures,
        recentFrom: from,
      })),
    });
  }
  const wakeAt = !isTrackingLevel(figures.level)
    ? null
    : await runAlerts(
        firestore,
        {
          uid,
          key: planKey.key,
          balances: figures.balances,
          items: input.items,
          versions: input.versions,
          today,
          zone,
          now,
        },
        sendAlertPush,
      );
  return {
    kind: 'done',
    zone,
    wakeAt,
    hasPassFailure:
      passContext.failed.size > 0 || options.hadPassFailure === true,
  };
}
