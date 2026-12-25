import { getChangedKeys } from '@apps/runway/engine/resolve';
import { MONEY_SIZES } from '@apps/runway/utils/changeText';
import type { DateOnly, OpenChange, OpenVersion } from '@apps/runway/types';

import type { RecapPlanChange } from './types';

type Payload = Record<string, unknown>;

const SPENDING_KINDS = ['bill', 'envelope', 'goal', 'horizon'];

// Null is a share or "the rest": it asks for money, in no fixed amount.
const getSize = (payload: Payload) => {
  const field = ['amount', 'funding', 'costs', 'targetCents'].find(
    (key) => key in payload,
  );
  return field ? MONEY_SIZES[field](payload) : 0;
};

const getLatest = (versions: readonly OpenVersion[]) =>
  [...versions].sort(
    (a, b) => b.effectiveFrom - a.effectiveFrom || b.createdAt - a.createdAt,
  )[0];

/** The changes that moved money by `today`, each with which way Free to Spend went; an entry that moved none is dropped. */
export function toRecapPlanChanges(
  changes: readonly OpenChange[],
  versions: readonly OpenVersion[],
  items: readonly {
    id: string;
    archivedAt?: DateOnly | null;
    endedAt?: DateOnly | null;
  }[],
  today: DateOnly,
): RecapPlanChange[] {
  const ofItem = (itemId: string) =>
    versions.filter((version) => version.itemId === itemId);
  const toName = (itemId: string | null) => {
    const latest = itemId === null ? undefined : getLatest(ofItem(itemId));
    return latest ? latest.payload.name : null;
  };

  const readMove = (change: OpenChange): RecapPlanChange | null => {
    const { move, createdAt } = change;
    // Only money that crosses between Free to Spend and an item moves the figure.
    if (!move || move.bill || move.cost || move.isOutside) return null;
    if ((move.fromId === null) === (move.toId === null)) return null;
    const isUp = move.toId === null;
    const name = toName(isUp ? move.fromId : move.toId);
    if (name === null) return null;
    const effect = isUp ? 'takenBack' : 'setAside';
    return { createdAt, effect, name, isUp, cents: move.cents };
  };

  const readRemoval = (change: OpenChange): RecapPlanChange | null => {
    const [itemId] = change.itemIds;
    const item = items.find((entry) => entry.id === itemId);
    const isRemoved =
      change.kind === 'ended' ||
      (item?.archivedAt === change.effectiveFrom && !item?.endedAt);
    const latest = getLatest(ofItem(itemId));
    if (!isRemoved || !latest) return null;
    const isSpending = SPENDING_KINDS.includes(latest.kind);
    if (!isSpending && latest.kind !== 'payLine') return null;
    const payload = latest.payload as unknown as Payload;
    return {
      createdAt: change.createdAt,
      effect: 'removed',
      name: latest.payload.name,
      isUp: isSpending,
      cents: getSize(payload) ?? 0,
    };
  };

  const readVersion = (
    change: OpenChange,
    version: OpenVersion,
  ): RecapPlanChange | null => {
    const isSpending = SPENDING_KINDS.includes(version.kind);
    if (!isSpending && version.kind !== 'payLine') return null;
    const after = version.payload as unknown as Payload;
    const before = getLatest(
      ofItem(version.itemId).filter(
        (entry) =>
          entry.createdAt < version.createdAt &&
          entry.effectiveFrom <= version.effectiveFrom,
      ),
    )?.payload as unknown as Payload | undefined;
    const base = { createdAt: change.createdAt, name: version.payload.name };
    if (!before) {
      const cents = getSize(after);
      return cents === 0
        ? null
        : { ...base, effect: 'added', isUp: !isSpending, cents: cents ?? 0 };
    }
    const [moved] = (getChangedKeys(before, after) as string[]).flatMap(
      (key) => {
        const read = MONEY_SIZES[key];
        if (!read) return [];
        const from = read(before);
        const to = read(after);
        return from === null || to === null || from === to
          ? []
          : [{ key, from, to }];
      },
    );
    if (!moved) return null;
    const { key, from, to } = moved;
    const isUp = to > from !== isSpending;
    if (key === 'state' || (key === 'funding' && (from === 0 || to === 0))) {
      const effect = to > from ? 'resumed' : 'paused';
      return { ...base, effect, isUp, cents: 0 };
    }
    return { ...base, effect: 'resized', isUp, cents: to - from };
  };

  return changes.flatMap((change) => {
    if (change.isUnreadable) return [];
    if (change.effectiveFrom !== null && change.effectiveFrom > today)
      return [];
    const [version] = versions
      .filter((entry) => entry.changeId === change.id)
      .sort((a, b) => a.effectiveFrom - b.effectiveFrom);
    const read = change.move
      ? readMove(change)
      : version
        ? readVersion(change, version)
        : readRemoval(change);
    return read ? [read] : [];
  });
}
