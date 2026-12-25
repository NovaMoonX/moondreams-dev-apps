import { DAY_MS } from '@apps/runway/engine/dates';
import {
  resolveCurrentOrNext,
  resolveVersion,
} from '@apps/runway/engine/resolve';
import type { PreviewChange } from '@apps/runway/store/selectors/previewSelectors';
import type {
  BillSealed,
  EnvelopeSealed,
  GoalSealed,
  OpenVersion,
  PayLineSealed,
} from '@apps/runway/types';
import type { ItemPayload } from '@apps/runway/utils/changeText';
import {
  describeGives,
  getFundedEvery,
  type ChangedItem,
  type ChangeScope,
} from '@apps/runway/utils/describeChange';

const isTaking = (
  payload: ItemPayload,
): payload is BillSealed | EnvelopeSealed | GoalSealed =>
  'funding' in payload || 'timing' in payload;

/** The item a change is about, when it is about one item. */
export const getSubjectId = (change: PreviewChange) => {
  if (change.kind === 'version') return change.version.itemId;
  if (change.kind === 'versions') return change.versions[0]?.itemId ?? null;
  if (change.kind === 'addItem') return change.item.id;
  if (change.kind === 'dayBill') return change.billId;
  if (change.kind === 'dayPairings') return null;
  return change.itemId;
};

export const getScope = (change: PreviewChange): ChangeScope => {
  if (
    change.kind === 'day' ||
    change.kind === 'dayBill' ||
    change.kind === 'dayHorizon' ||
    change.kind === 'dayPairings'
  )
    return { kind: 'onePay' };
  const versions =
    change.kind === 'versions'
      ? change.versions
      : change.kind === 'version'
        ? [change.version]
        : [];
  const ends = versions.map((version) => version.effectiveUntil);
  return ends.length > 0 && ends.every((end) => end !== null)
    ? { kind: 'until', lastOn: Math.max(...(ends as number[])) - DAY_MS }
    : { kind: 'onward' };
};

/** The amount an item is set to take, when it is one plain figure; a group, source or event has none. */
const getSetCents = (payload: ItemPayload) => {
  if ('funding' in payload)
    return payload.funding.amount.kind === 'exact'
      ? payload.funding.amount.cents
      : null;
  if (!('amount' in payload)) return null;
  return payload.amount.lowCents === payload.amount.highCents
    ? payload.amount.highCents
    : null;
};

export const getAskedCents = (
  change: PreviewChange,
  itemId: string | null,
  versions: readonly OpenVersion[],
) => {
  const next =
    change.kind === 'versions'
      ? change.versions.find((version) => version.itemId === itemId)
      : change.kind === 'version'
        ? change.version
        : undefined;
  if (!next || itemId === null) return null;
  const current = resolveVersion(versions, itemId, next.effectiveFrom);
  if (!current) return null;
  const beforeCents = getSetCents(current.payload);
  const afterCents = getSetCents(next.payload);
  return beforeCents === null || afterCents === null
    ? null
    : { beforeCents, afterCents };
};

interface ReadChangeInput extends Pick<
  Parameters<typeof describeGives>[0],
  'pays' | 'isHidden' | 'standing' | 'freeNowCents' | 'isNewlyShort' | 'leadIds'
> {
  change: PreviewChange;
  versions: readonly OpenVersion[];
  changedItems: Record<string, ChangedItem>;
  today: number;
}

/** What the preview says a change does, from the days it moves. */
export const readChangeWords = ({
  change,
  versions,
  changedItems,
  today,
  ...input
}: ReadChangeInput) => {
  const subjectId = getSubjectId(change);
  const subjectName =
    input.pays
      .flatMap((day) => Object.entries(day.names))
      .find(([id]) => id === subjectId)?.[1].name ?? null;
  // An item being added isn't among the saved ones yet, so it is described from its own draft.
  const added =
    change.kind === 'addItem' && isTaking(change.version.payload)
      ? change.version.payload
      : null;
  const items =
    added === null || subjectId === null
      ? changedItems
      : {
          ...changedItems,
          [subjectId]: {
            priority: added.priority,
            every: getFundedEvery(added),
            isBill: 'timing' in added,
            isGoal: change.kind === 'addItem' && change.item.kind === 'goal',
            isLast: false,
          },
        };
  const line =
    subjectId === null
      ? null
      : resolveCurrentOrNext(versions, subjectId, today)?.payload;
  return describeGives({
    ...input,
    isOncePay:
      !!line &&
      'schedule' in line &&
      (line as PayLineSealed).schedule.kind === 'once',
    asked: getAskedCents(change, subjectId, versions),
    items,
    subject:
      subjectId !== null && subjectName !== null && subjectId in items
        ? { itemId: subjectId, name: subjectName }
        : null,
    scope: getScope(change),
  });
};
