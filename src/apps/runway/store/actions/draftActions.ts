import { collection, getDocsFromServer } from 'firebase/firestore';

import { NEW_CHOICE } from '@/components/forms/PickOrCreate';
import { db } from '@lib/firebase/config';
import { ENVELOPE_ORDER_STEP, PRIORITIES } from '@apps/runway/constants';
import {
  createBill,
  createEnvelope,
  createGoal,
  createIncome,
} from '@apps/runway/store/actions/itemActions';
import { recordHolding } from '@apps/runway/store/actions/moveActions';
import { resolveGroupChoice } from '@apps/runway/utils/groupChoice';
import { isCardFeeGroup } from '@apps/runway/engine/cardFees';
import {
  mapDraftSource,
  toNewEntries,
  toStartHoldingCents,
} from '@apps/runway/utils/setupPlan';
import type { StartDraft } from '@apps/runway/utils/startDraft';
import type { Priority, RunwayEncryption } from '@apps/runway/types';

/** What the plan already holds, by name, so a draft never adds a second one. */
export interface ExistingNames {
  sources: string[];
  /** The plan's own income sources by name, for a rule that draws on one the draft doesn't make again. */
  sourceIds: ReadonlyMap<string, string>;
  bills: string[];
  envelopes: string[];
  goals: string[];
  /** The plan's groups, so a name a bill is for joins the one that has it. */
  groups: { id: string; name: string }[];
  /** The highest rank used in each tier by any bill, envelope or goal, so added items sort after them. */
  topRanks: Record<Priority, number>;
  /** The plan's starting day, when it has one. */
  startDate: number | null;
  /** How many item documents the app holds, so a plan still being read from a cold cache is not taken for an empty one. */
  itemCount: number;
}

/** The plan on the server holds more than the app has read so far. */
export class DraftPlanNotReady extends Error {}

export interface DraftCommitResult {
  added: number;
  skipped: number;
  /** The ids of the draft's entries that were written. */
  addedIds: string[];
  /** Goals and envelopes whose starting amount did not record; they were added without it. */
  unrecordedHoldings: string[];
}

/** A write failed part way: what was written stays written, and `result` says which entries those were. */
export class DraftPartialWrite extends Error {
  result: DraftCommitResult;
  constructor(result: DraftCommitResult, cause: unknown) {
    super('Only part of the draft was written', { cause });
    this.result = result;
  }
}

const norm = (name: string) => name.trim().toLowerCase();

/** Writes the draft to the plan with the normal actions, an item at a time, skipping names the plan already has. */
export async function commitStartDraft(
  uid: string,
  encryption: RunwayEncryption,
  draft: StartDraft,
  existing: ExistingNames,
  today: number,
): Promise<DraftCommitResult> {
  const confirmed = await getDocsFromServer(
    collection(db, 'apps', 'runway', 'plans', uid, 'items'),
  );
  if (confirmed.size !== existing.itemCount) throw new DraftPlanNotReady();
  const fresh = toNewEntries(draft, existing);
  const toCount = ({ incomes, bills, envelopes, goals }: typeof fresh) =>
    incomes.length + bills.length + envelopes.length + goals.length;
  const result: DraftCommitResult = {
    added: 0,
    skipped: toCount(draft) - toCount(fresh),
    addedIds: [],
    unrecordedHoldings: [],
  };
  const ranks = { ...existing.topRanks };
  const nextRank = (priority: Priority) => {
    ranks[priority] += ENVELOPE_ORDER_STEP;
    return ranks[priority];
  };
  const sourceIds = new Map(existing.sourceIds);
  const madeGroups: { id: string; name: string }[] = [];
  const toGroup = (
    forName: string | null | undefined,
    forEmoji: string | null | undefined,
  ) => {
    const choice = resolveGroupChoice(NEW_CHOICE, forName ?? '', [
      ...existing.groups.filter((group) => !isCardFeeGroup(group.id)),
      ...madeGroups,
    ]);
    return choice.newGroup === null
      ? choice
      : {
          ...choice,
          newGroup: { ...choice.newGroup, emoji: forEmoji?.trim() || null },
        };
  };
  const rememberGroup = (
    made: { name: string } | null,
    groupId: string | null,
  ) => {
    if (made !== null && groupId !== null)
      madeGroups.push({ id: groupId, name: made.name });
  };

  try {
    for (const { id, value } of fresh.incomes) {
      const key = norm(value.sourceName);
      const { sourceId } = await createIncome(uid, encryption, {
        ...value,
        sourceId: sourceIds.get(key) ?? null,
      });
      sourceIds.set(key, sourceId);
      result.added += 1;
      result.addedIds.push(id);
    }
    for (const { id, value, forName, forEmoji } of fresh.bills) {
      const { groupId, newGroup } = toGroup(forName, forEmoji);
      const created = await createBill(uid, encryption, {
        startDate: today,
        bill: { ...value, groupId, orderIndex: nextRank(value.priority) },
        newGroup,
      });
      rememberGroup(newGroup, created.groupId);
      result.added += 1;
      result.addedIds.push(id);
    }
    for (const { id, value, forName, forEmoji } of fresh.envelopes) {
      const { groupId, newGroup } = toGroup(forName, forEmoji);
      const heldCents = toStartHoldingCents(value, existing.startDate);
      const created = await createEnvelope(uid, encryption, {
        startDate: today,
        envelope: {
          ...value,
          groupId,
          funding: mapDraftSource(value.funding, sourceIds),
          orderIndex: nextRank(value.priority),
          ...(existing.startDate !== null ? { startingCents: undefined } : {}),
        },
        newGroup,
      });
      rememberGroup(newGroup, created.groupId);
      if (existing.startDate !== null && heldCents > 0) {
        const isRecorded = await recordHolding(
          uid,
          encryption,
          existing.startDate,
          {
            holding: 'envelope',
            refId: created.envelopeId,
            amountCents: heldCents,
          },
        ).catch((error) => {
          console.error(error);
          return false;
        });
        if (!isRecorded) result.unrecordedHoldings.push(value.name);
      }
      result.added += 1;
      result.addedIds.push(id);
    }
    for (const { id, value } of fresh.goals) {
      const heldCents = toStartHoldingCents(value, existing.startDate);
      const hasStartDay = existing.startDate !== null;
      const { goalId } = await createGoal(uid, encryption, {
        startDate: today,
        goal: {
          ...value,
          funding: mapDraftSource(value.funding, sourceIds),
          orderIndex: nextRank(value.priority),
          ...(hasStartDay ? { startingCents: undefined } : {}),
        },
      });
      if (existing.startDate !== null && heldCents > 0) {
        const isRecorded = await recordHolding(
          uid,
          encryption,
          existing.startDate,
          {
            holding: 'goal',
            refId: goalId,
            amountCents: heldCents,
          },
        ).catch((error) => {
          console.error(error);
          return false;
        });
        if (!isRecorded) result.unrecordedHoldings.push(value.name);
      }
      result.added += 1;
      result.addedIds.push(id);
    }
  } catch (error) {
    if (result.added === 0) throw error;
    throw new DraftPartialWrite(result, error);
  }
  return result;
}

export const EMPTY_TIER_RANKS: Record<Priority, number> = Object.fromEntries(
  PRIORITIES.map((priority) => [priority, 0]),
) as Record<Priority, number>;

/** The highest rank used in each priority tier of a list of items, their extras' ranks included. */
export const toTopRanks = (
  list: {
    version: {
      payload: {
        priority: Priority;
        orderIndex: number;
        extras?: readonly { tier: Priority; orderIndex: number }[] | null;
      };
    };
  }[],
) =>
  list
    .flatMap(({ version }) => [
      {
        tier: version.payload.priority,
        orderIndex: version.payload.orderIndex,
      },
      ...(version.payload.extras ?? []),
    ])
    .reduce<Record<Priority, number>>(
      (acc, { tier, orderIndex }) => ({
        ...acc,
        [tier]: Math.max(acc[tier], orderIndex),
      }),
      { ...EMPTY_TIER_RANKS },
    );
