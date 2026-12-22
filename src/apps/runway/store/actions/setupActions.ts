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
import { syncLinks } from '@apps/runway/store/actions/linkActions';
import { recordStart } from '@apps/runway/store/actions/moveActions';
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
  type SetupAnswers,
} from '@apps/runway/utils/setupAnswers';
import { toDrafts } from '@apps/runway/utils/setupPlan';
import { saveSignedInSetup } from '@apps/runway/utils/setupStore';
import { START_DRAFT_VERSION } from '@apps/runway/utils/startDraft';
import type {
  DateOnly,
  Level,
  PlanDoc,
  RunwayEncryption,
} from '@apps/runway/types';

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

const readExistingNames = (today: DateOnly): ExistingNames => {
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

  const drafts = toDrafts(answers, today);
  const existing = readExistingNames(today);
  const carried = [...drafts.envelopes, ...drafts.goals].reduce(
    (sum, { value }) => sum + (value.startingCents ?? 0),
    0,
  );
  // The money entry is the account's total, so it is never less than what is already set aside in it.
  const moneyCents =
    answers.heldCents === null || hasBankMoney(answers)
      ? null
      : Math.max(answers.heldCents, carried);
  const holdings =
    moneyCents === null
      ? []
      : [{ holding: 'money' as const, refId: null, amountCents: moneyCents }];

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

    const result = await commitStartDraft(
      uid,
      encryption,
      {
        version: START_DRAFT_VERSION,
        savedAt: answers.savedAt,
        step: 'done',
        ...drafts,
      },
      { ...existing, startDate },
      today,
    );
    reached.added = result.added;
    // A failed save here stays on the device and is retried; the items are in the plan either way.
    void saveSignedInSetup(uid, {
      ...answers,
      committedAt: Date.now(),
      step: answers.level === 'track' ? 'track' : 'paycheck',
    });
    return {
      added: result.added,
      skipped: result.skipped,
      level: reached.level,
      unrecordedHoldings: result.unrecordedHoldings,
    };
  } catch (error) {
    if (error instanceof DraftPartialWrite) reached.added = error.result.added;
    const isUntouched =
      !reached.isStarted &&
      reached.added === 0 &&
      reached.level === getLevel(plan.trackingPeriods ?? []);
    if (isUntouched) throw error;
    throw new SetupPartialWrite(reached, error);
  }
}
