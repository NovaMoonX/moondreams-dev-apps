import { ROOM_CHANGE_PREFIX } from '@apps/runway/constants';
import {
  getVersionStretches,
  resolveVersion,
  type VersionStretch,
} from '@apps/runway/engine/resolve';
import type { RoomOption } from '@apps/runway/store/selectors/planRoomSelectors';
import type {
  BillSealed,
  BillVersion,
  EnvelopeSealed,
  EnvelopeVersion,
  GoalSealed,
  GoalVersion,
  OpenVersion,
  PlanItemDoc,
} from '@apps/runway/types';
import type { ItemPayload } from '@apps/runway/utils/changeText';

export interface RoomWrite {
  itemId: string;
  kind: RoomOption['kind'];
  /** What was there from `today` on, for the Undo. */
  back: VersionStretch<ItemPayload>[];
  stretches: VersionStretch<ItemPayload>[];
}

export const readRoomStretches = (
  versions: readonly OpenVersion[],
  kind: RoomOption['kind'],
  itemId: string,
  today: number,
): VersionStretch<ItemPayload>[] => {
  if (kind === 'bill') {
    return getVersionStretches<BillVersion, BillSealed>(
      versions.filter((v): v is BillVersion => v.kind === 'bill'),
      itemId,
      today,
    );
  }
  if (kind === 'envelope') {
    return getVersionStretches<EnvelopeVersion, EnvelopeSealed>(
      versions.filter((v): v is EnvelopeVersion => v.kind === 'envelope'),
      itemId,
      today,
    );
  }
  return getVersionStretches<GoalVersion, GoalSealed>(
    versions.filter((v): v is GoalVersion => v.kind === 'goal'),
    itemId,
    today,
  );
};

/** The same stretches asking nothing: a bill at zero, an envelope nothing goes into, a paused goal. */
const toPaused = (
  kind: RoomOption['kind'],
  back: VersionStretch<ItemPayload>[],
): VersionStretch<ItemPayload>[] => {
  // Every stretch is written, changed or not today, so an amount scheduled for later is paused too.
  const fields = {
    goal: { state: 'paused' as const },
    bill: { amount: { lowCents: 0, highCents: 0 } },
    envelope: {
      funding: {
        amount: { kind: 'exact' as const, cents: 0 },
        cadence: { kind: 'none' as const },
      },
    },
  }[kind];
  return back.map((stretch) => ({
    ...stretch,
    payload: { ...stretch.payload, ...fields } as ItemPayload,
  }));
};

export const getRoomWrites = (
  versions: readonly OpenVersion[],
  picks: readonly Pick<RoomOption, 'id' | 'kind'>[],
  today: number,
): RoomWrite[] =>
  picks.flatMap(({ id, kind }) => {
    const back = readRoomStretches(versions, kind, id, today);
    return back.length === 0
      ? []
      : [{ itemId: id, kind, back, stretches: toPaused(kind, back) }];
  });

const isAskingNothing = (kind: OpenVersion['kind'], payload: ItemPayload) => {
  const { amount, funding, state } = payload as {
    amount?: { highCents: number };
    funding?: { cadence: { kind: string } };
    state?: string;
  };
  if (kind === 'bill') return amount?.highCents === 0;
  if (kind === 'envelope') return funding?.cadence.kind === 'none';
  return kind === 'goal' && state === 'paused';
};

/** Something paused now, from here or from its own page, with the stretches that put back what the pause took and nothing else. */
export interface PlanPause {
  itemId: string;
  kind: RoomOption['kind'];
  name: string;
  isFromRoom: boolean;
  stretches: VersionStretch<ItemPayload>[];
}

const RESTORED_FIELDS = {
  bill: ['amount'],
  envelope: ['funding'],
} as const;

const isRoomKind = (kind: string): kind is RoomOption['kind'] =>
  kind === 'bill' || kind === 'envelope' || kind === 'goal';

/** The latest change that left something asking nothing: today if any did, else on a day still ahead. */
const findPauseStart = (
  own: readonly OpenVersion[],
  itemId: string,
  today: number,
) => {
  const made = [...new Set(own.map(({ createdAt }) => createdAt))].sort(
    (a, b) => a - b,
  );
  const getIsIdle = (at: number, day: number) => {
    const found = resolveVersion(
      own.filter(({ createdAt }) => createdAt <= at),
      itemId,
      day,
    );
    return found === null ? null : isAskingNothing(found.kind, found.payload);
  };
  const findOn = (days: readonly number[]) => {
    const turned = made.filter(
      (at, index) =>
        index > 0 &&
        days.some(
          (day) =>
            getIsIdle(made[index - 1], day) === false &&
            getIsIdle(at, day) === true,
        ),
    );
    return turned[turned.length - 1];
  };
  const ahead = own.flatMap(({ effectiveFrom }) =>
    effectiveFrom > today ? [effectiveFrom] : [],
  );
  return findOn([today]) ?? findOn(ahead) ?? null;
};

/** What was there before the pause, laid over every date break of then and now: only the amount comes back, and only where nothing gives one now. */
const toRestored = (
  kind: 'bill' | 'envelope',
  current: VersionStretch<ItemPayload>[],
  before: VersionStretch<ItemPayload>[],
): VersionStretch<ItemPayload>[] => {
  const breaks = [
    ...new Set([...current, ...before].map((each) => each.effectiveFrom)),
  ].sort((a, b) => a - b);
  const at = (list: VersionStretch<ItemPayload>[], day: number) =>
    list.find(
      ({ effectiveFrom, effectiveUntil }) =>
        effectiveFrom <= day &&
        (effectiveUntil === null || day < effectiveUntil),
    );
  const laid = breaks.flatMap((from, index) => {
    const now = at(current, from);
    if (!now) return [];
    const was = at(before, from);
    const isTaken =
      was !== undefined &&
      isAskingNothing(kind, now.payload) &&
      !isAskingNothing(kind, was.payload);
    const given = was?.payload as unknown as Record<string, unknown>;
    return [
      {
        isTaken,
        effectiveFrom: from,
        effectiveUntil: breaks[index + 1] ?? now.effectiveUntil,
        payload: {
          ...now.payload,
          ...(isTaken
            ? Object.fromEntries(
                RESTORED_FIELDS[kind].map((field) => [field, given[field]]),
              )
            : {}),
        } as ItemPayload,
      },
    ];
  });
  // Nothing to give back means nothing is paused.
  if (!laid.some(({ isTaken }) => isTaken)) return [];
  return laid.map(({ effectiveFrom, effectiveUntil, payload }) => ({
    effectiveFrom,
    effectiveUntil,
    payload,
  }));
};

export const getPlanPauses = (
  items: readonly PlanItemDoc[],
  versions: readonly OpenVersion[],
  today: number,
): PlanPause[] =>
  items.flatMap(({ id: itemId, kind, endedAt, archivedAt }) => {
    if (!isRoomKind(kind) || archivedAt !== null || endedAt !== null) return [];
    const own = versions.filter((version) => version.itemId === itemId);
    const now = resolveVersion(own, itemId, today);
    if (now === null || !isAskingNothing(now.kind, now.payload)) return [];
    const pausedAt = findPauseStart(own, itemId, today);
    const current = readRoomStretches(versions, kind, itemId, today);
    const getStretches = () => {
      // A goal's pause is only its state, so starting it again keeps everything else as it is now.
      if (kind === 'goal') {
        return current.map((stretch) => ({
          ...stretch,
          payload: { ...stretch.payload, state: 'active' } as ItemPayload,
        }));
      }
      // Something that never had an amount is waiting to start, not paused.
      if (pausedAt === null) return [];
      const older = own.filter(({ createdAt }) => createdAt < pausedAt);
      return toRestored(
        kind,
        current,
        readRoomStretches(older, kind, itemId, today),
      );
    };
    const stretches = getStretches();
    if (stretches.length === 0) return [];
    return [
      {
        itemId,
        kind,
        name: (now.payload as { name: string }).name,
        isFromRoom: own.some(
          ({ createdAt, changeId }) =>
            createdAt === pausedAt && changeId.startsWith(ROOM_CHANGE_PREFIX),
        ),
        stretches,
      },
    ];
  });

/** The write that starts one item again, read from the versions as they are now; null once it is not paused. */
export const getStartWrite = (
  items: readonly PlanItemDoc[],
  versions: readonly OpenVersion[],
  itemId: string,
  today: number,
) => {
  const pause = getPlanPauses(items, versions, today).find(
    (found) => found.itemId === itemId,
  );
  if (!pause) return null;
  const { kind, name, isFromRoom, stretches } = pause;
  const back = readRoomStretches(versions, kind, itemId, today);
  return { itemId, kind, name, isFromRoom, back, stretches };
};
