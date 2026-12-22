import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  query,
  where,
} from 'firebase/firestore';

import { db } from '@lib/firebase/config';
import { store } from '@/store';
import { getLevel } from '@apps/runway/engine/level';
import {
  DraftPartialWrite,
  DraftPlanNotReady,
  commitStartDraft,
  toTopRanks,
  type ExistingNames,
} from '@apps/runway/store/actions/draftActions';
import { archiveItem } from '@apps/runway/store/actions/itemActions';
import { syncLinks } from '@apps/runway/store/actions/linkActions';
import {
  recordHolding,
  recordStart,
} from '@apps/runway/store/actions/moveActions';
import {
  ensurePlan,
  moveToLink,
  moveToTrack,
} from '@apps/runway/store/actions/planActions';
import {
  selectBills,
  selectEnvelopes,
  selectGoals,
  selectGroups,
  selectIsPlanItemsLoaded,
  selectResolvedPlan,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  hasBankMoney,
  isPayHalfTyped,
  type SetupAnswers,
} from '@apps/runway/utils/setupAnswers';
import {
  getCarriedCents,
  planSetupWrites,
  toDrafts,
  type HeldItem,
  type PlanSource,
} from '@apps/runway/utils/setupPlan';
import {
  saveSignedInSetup,
  withdrawSetupMark,
} from '@apps/runway/utils/setupStore';
import { START_DRAFT_VERSION } from '@apps/runway/utils/startDraft';
import type {
  DateOnly,
  Level,
  PlanDoc,
  RunwayEncryption,
} from '@apps/runway/types';

const SAVE_WAIT_MS = 4_000;

/** A save made offline never settles, so it is waited on only so long; it stays on the device and is retried. */
const waitForSave = (save: Promise<unknown>) =>
  Promise.race([
    save,
    new Promise((resolve) => setTimeout(resolve, SAVE_WAIT_MS)),
  ]);

export interface SetupCommitResult {
  added: number;
  skipped: number;
  /** The level the plan is at afterwards; below the one asked for when no bank is linked. */
  level: Level;
  /** Goals and envelopes added without their starting amount. */
  unrecordedHoldings: string[];
}

export interface SetupReached {
  isStarted: boolean;
  level: Level;
  added: number;
}

/** A commit that failed after writing something: what was written stays, and committing again finishes the rest. */
export class SetupPartialWrite extends Error {
  reached: SetupReached;
  constructor(reached: SetupReached, cause: unknown) {
    super('Only part of the setup was saved', { cause });
    this.reached = reached;
  }
}

const readExistingNames = (
  today: DateOnly,
): Omit<ExistingNames, 'sourceIds'> => {
  const state = store.getState();
  if (!selectIsPlanItemsLoaded(state)) throw new DraftPlanNotReady();
  const sources = selectResolvedPlan(state, today);
  const bills = selectBills(state, today);
  const envelopes = selectEnvelopes(state, today);
  const goals = selectGoals(state, today);
  const names = (list: { version: { payload: { name: string } } }[]) =>
    list.map(({ version }) => version.payload.name);
  return {
    sources: names(sources),
    bills: names(bills),
    envelopes: names(envelopes),
    goals: names(goals),
    groups: selectGroups(state, today).map(({ item, version }) => ({
      id: item.id,
      name: version.payload.name,
    })),
    topRanks: toTopRanks([...bills, ...envelopes, ...goals]),
    startDate: null,
    itemCount: state.runway.items.length,
  };
};

const readPlanSources = (today: DateOnly): PlanSource[] =>
  selectResolvedPlan(store.getState(), today).map(
    ({ item, version, payLines }) => ({
      id: item.id,
      name: version.payload.name,
      lines: payLines.map((line) => ({
        id: line.item.id,
        amount: line.version.payload.amount,
        schedule: line.version.payload.schedule,
      })),
    }),
  );

const toHeldItems = (
  list: {
    item: { id: string };
    version: { payload: { name: string; startingCents?: number | null } };
  }[],
): HeldItem[] =>
  list.map(({ item, version }) => ({
    id: item.id,
    name: version.payload.name,
    startingCents: version.payload.startingCents ?? null,
  }));

/** In the order given, each income's lines before it, so one cut short is still found and finished next time. */
const archiveEntries = async (
  uid: string,
  encryption: RunwayEncryption,
  entries: { itemId: string; name: string }[],
  today: DateOnly,
  onWrite: () => void,
) => {
  for (const { itemId, name } of entries) {
    await archiveItem(
      uid,
      encryption,
      { itemId, summary: `${name}: archived.`, note: null, heldChoice: null },
      today,
    );
    onWrite();
  }
};

const readStartedIds = async (uid: string) => {
  const found = await getDocsFromServer(
    query(
      collection(db, 'apps', 'runway', 'plans', uid, 'moves'),
      where('kind', '==', 'start'),
    ),
  );
  return new Set<string>(found.docs.map((entry) => entry.get('refId')));
};

const hasStartMoney = async (uid: string, startDate: DateOnly) => {
  const found = await getDocsFromServer(
    query(
      collection(db, 'apps', 'runway', 'plans', uid, 'moves'),
      where('kind', '==', 'start'),
      where('refId', '==', null),
    ),
  );
  return found.docs.some((entry) => entry.get('date') === startDate);
};

/**
 * Writes the finished setup to the plan: the level, the starting day and money, then the items. Safe to run again
 * after a failure: the level never moves down, the money is recorded once and names already there are skipped.
 */
export async function commitSetup(
  uid: string,
  encryption: RunwayEncryption,
  answers: SetupAnswers,
  today: DateOnly,
): Promise<SetupCommitResult> {
  await ensurePlan(uid, encryption);
  const snapshot = await getDocFromServer(
    doc(db, 'apps', 'runway', 'plans', uid),
  );
  const plan = snapshot.data() as PlanDoc;
  const reached: SetupReached = {
    isStarted: false,
    level: getLevel(plan.trackingPeriods ?? []),
    added: 0,
  };
  if (answers.committedAt !== null) {
    return {
      added: 0,
      skipped: 0,
      level: reached.level,
      unrecordedHoldings: [],
    };
  }

  if (isPayHalfTyped(answers)) throw new Error('The pay is not typed yet.');
  const drafts = toDrafts(answers, today);
  const existing = readExistingNames(today);
  // The money entry is the account's total, so it is never less than what is already set aside in it.
  const moneyCents =
    answers.heldCents === null || hasBankMoney(answers)
      ? null
      : Math.max(answers.heldCents, getCarriedCents(drafts));
  const holdings =
    moneyCents === null
      ? []
      : [{ holding: 'money' as const, refId: null, amountCents: moneyCents }];
  const sources = readPlanSources(today);
  const state = store.getState();
  const envelopes = toHeldItems(selectEnvelopes(state, today));
  const goals = toHeldItems(selectGoals(state, today));
  const marked = {
    ...answers,
    commitStartedAt: answers.commitStartedAt ?? Date.now(),
  };
  await waitForSave(saveSignedInSetup(uid, marked));
  let hasArchived = false;

  try {
    const wantsTracking = answers.level === 'track' || answers.level === 'link';
    let startDate = plan.startDate ?? null;
    if (wantsTracking && reached.level === 'plan') {
      await moveToTrack(uid, encryption, today, holdings);
      startDate = today;
      reached.level = 'track';
      reached.isStarted = true;
    } else if (
      moneyCents !== null &&
      (startDate === null ||
        (startDate === today && !(await hasStartMoney(uid, today))))
    ) {
      await recordStart(uid, encryption, today, holdings);
      startDate = today;
      reached.isStarted = true;
    }

    const isBankLinked = store
      .getState()
      .runway.links.some((link) => link.status !== 'revoked');
    if (answers.level === 'link' && reached.level === 'track' && isBankLinked) {
      await moveToLink(uid, encryption, today);
      reached.level = 'link';
      void syncLinks().catch((error: unknown) =>
        console.error('The first sync did not run', error),
      );
    }

    const isRetry = answers.commitStartedAt !== null;
    const writes = planSetupWrites(
      drafts,
      {
        sources,
        bills: existing.bills,
        envelopes,
        goals,
        startedIds:
          isRetry && startDate !== null ? await readStartedIds(uid) : new Set(),
        isRetry,
      },
      today,
    );
    await archiveEntries(uid, encryption, writes.archive, today, () => {
      hasArchived = true;
    });

    const unrecorded: string[] = [];
    if (startDate !== null) {
      for (const { name, ...holding } of writes.missingHoldings) {
        const isRecorded = await recordHolding(
          uid,
          encryption,
          startDate,
          holding,
        ).catch((error) => {
          console.error(error);
          return false;
        });
        if (!isRecorded) unrecorded.push(name);
      }
    }

    const result = await commitStartDraft(
      uid,
      encryption,
      {
        version: START_DRAFT_VERSION,
        savedAt: answers.savedAt,
        step: 'done',
        ...drafts,
      },
      {
        ...existing,
        sources: writes.keptSources,
        sourceIds: writes.sourceIds,
        startDate,
      },
      today,
    );
    reached.added = result.added;
    // A failed save here stays on the device and is retried; the items are in the plan either way.
    await waitForSave(
      saveSignedInSetup(uid, {
        ...marked,
        committedAt: Date.now(),
        step: answers.level === 'track' ? 'track' : 'paycheck',
      }),
    );
    return {
      added: result.added,
      skipped: result.skipped,
      level: reached.level,
      unrecordedHoldings: [...unrecorded, ...result.unrecordedHoldings],
    };
  } catch (error) {
    if (error instanceof DraftPartialWrite) reached.added = error.result.added;
    const isUntouched =
      !hasArchived &&
      !reached.isStarted &&
      reached.added === 0 &&
      reached.level === getLevel(plan.trackingPeriods ?? []);
    if (isUntouched) {
      // Puts the mark back as it was: only a first try that wrote nothing is left unstarted.
      if (answers.commitStartedAt === null)
        withdrawSetupMark(marked.commitStartedAt);
      await waitForSave(saveSignedInSetup(uid, answers));
      throw error;
    }
    throw new SetupPartialWrite(reached, error);
  }
}
