import type { Firestore } from 'firebase-admin/firestore';

import {
  getListedDays,
  getDepositDays,
  toChainsByDay,
  toSplitsByDay,
} from '../engine/depositDays.js';
import { ENGINE_VERSION } from '../engine/engineConstants.js';
import type { FiguresInput } from '../engine/figures.js';
import { findHistoryDuplicates } from '../engine/linkHistory.js';
import { findLostPairs } from '../engine/matching.js';
import { toHistoryPurchases } from '../engine/mergeMatch.js';
import {
  countNeedsHomeRows,
  findLostDeposits,
  findMoneyInAsks,
  findPendingHolds,
  listNeedsHome,
  toNeedsHomeSections,
} from '../engine/needsHomeList.js';
import type { DateOnly, SortingState } from '../runwayTypes.js';
import type { PassLists } from './passes/passKit.js';

export const needsHomeCountPath = (uid: string) =>
  `apps/runway/server/${uid}/figures/needsHome`;

/** What the server last counted in Needs a home: the rows the screen draws, from the run's own lists. */
export interface NeedsHomeCountDoc {
  count: number;
  engineVersion: number;
  computedAt: number;
}

/** Counts Needs a home's rows exactly as the phone's selectors do, from a run that has just placed what its rules fit; no charge is held for a merge, since this run has seen every change. */
export async function countNeedsHome(args: {
  input: FiguresInput;
  lists: Pick<PassLists, 'isLinkHistory' | 'linkHistory'>;
  sorting: SortingState | null;
  from: DateOnly;
  today: DateOnly;
}): Promise<number> {
  const { input, from } = args;
  const [isLinkHistory, linkHistory] = await Promise.all([
    args.lists.isLinkHistory(),
    args.lists.linkHistory(),
  ]);
  const waiting = input.needsHome;
  const listed = getListedDays(
    input.items,
    input.versions,
    args.today,
    input.days,
  );
  const lostDeposits = findLostDeposits(
    input.purchases,
    new Set([
      ...listed.open.map((day) => day.dayKey),
      ...listed.confirmed.map((day) => day.dayKey),
      ...input.days.map((day) => day.id),
    ]),
    from,
  );
  const lostPairs = findLostPairs([...waiting, ...input.purchases], from);
  const historyPurchases = toHistoryPurchases(input.purchases, linkHistory);
  const moneyInAsks = findMoneyInAsks({
    waiting,
    lostDeposits,
    lostPairs,
    depositDays: getDepositDays(
      listed,
      toSplitsByDay(toChainsByDay(input.records)),
    ),
    purchases: input.purchases,
    holds: findPendingHolds(input.purchases, waiting),
  });
  return countNeedsHomeRows(
    toNeedsHomeSections(
      listNeedsHome({
        waiting,
        lostDeposits,
        lostPairs,
        historyPurchases,
        duplicates: findHistoryDuplicates(historyPurchases, isLinkHistory),
        sorting: args.sorting,
        moneyInAsks,
        merging: new Set(),
        isLinkHistory,
      }),
    ),
  );
}

export const writeNeedsHomeCount = (
  firestore: Firestore,
  uid: string,
  count: number,
  now: number,
) =>
  firestore.doc(needsHomeCountPath(uid)).set({
    count,
    engineVersion: ENGINE_VERSION,
    computedAt: now,
  } satisfies NeedsHomeCountDoc);
