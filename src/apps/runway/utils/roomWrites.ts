import { ROOM_CHANGE_PREFIX } from '@apps/runway/constants';
import {
  getVersionStretches,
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

const isAskingNothing = ({ kind, payload }: OpenVersion) => {
  if (kind === 'bill') return payload.amount.highCents === 0;
  if (kind === 'envelope') return payload.funding.cadence.kind === 'none';
  return kind === 'goal' && payload.state === 'paused';
};

/** A room save's pause still in force, with the stretches that put back what it took and nothing else. Pauses made on an item's own page are not listed. */
export interface RoomPause {
  itemId: string;
  kind: RoomOption['kind'];
  name: string;
  stretches: VersionStretch<ItemPayload>[];
}

const RESTORED_FIELDS = {
  bill: ['amount'],
  envelope: ['funding'],
  goal: ['state'],
} as const;

export const getRoomPauses = (
  versions: readonly OpenVersion[],
  today: number,
): RoomPause[] => {
  const paused = versions.filter(({ changeId }) =>
    changeId.startsWith(ROOM_CHANGE_PREFIX),
  );
  return [...new Set(paused.map(({ itemId }) => itemId))].flatMap((itemId) => {
    const room = paused
      .filter((version) => version.itemId === itemId)
      .reduce((a, b) => (b.createdAt > a.createdAt ? b : a));
    const kind = room.kind as RoomOption['kind'];
    const own = versions.filter((version) => version.itemId === itemId);
    // A rename keeps the pause; anything that gave it an amount since then ends it.
    const isStillPaused = own
      .filter(({ createdAt }) => createdAt >= room.createdAt)
      .every(isAskingNothing);
    const current = readRoomStretches(versions, kind, itemId, today);
    const before = readRoomStretches(
      own.filter(({ createdAt }) => createdAt < room.createdAt),
      kind,
      itemId,
      today,
    );
    if (!isStillPaused || current.length === 0 || before.length === 0)
      return [];
    const stretches = before.map((stretch) => {
      const started = current.filter(
        ({ effectiveFrom }) => effectiveFrom <= stretch.effectiveFrom,
      );
      const now = started[started.length - 1] ?? current[0];
      const back = stretch.payload as unknown as Record<string, unknown>;
      return {
        ...stretch,
        payload: {
          ...now.payload,
          ...Object.fromEntries(
            RESTORED_FIELDS[kind].map((field) => [field, back[field]]),
          ),
        } as ItemPayload,
      };
    });
    return [{ itemId, kind, name: current[0].payload.name, stretches }];
  });
};
