import {
  applyFieldChanges,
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
  if (kind === 'goal') {
    return back.map((stretch) => ({
      ...stretch,
      payload: { ...(stretch.payload as GoalSealed), state: 'paused' },
    }));
  }
  const current = back[0].payload;
  const paused =
    kind === 'bill'
      ? {
          ...(current as BillSealed),
          amount: { lowCents: 0, highCents: 0 },
        }
      : {
          ...(current as EnvelopeSealed),
          funding: {
            amount: { kind: 'exact' as const, cents: 0 },
            cadence: { kind: 'none' as const },
          },
          extras: null,
        };
  return applyFieldChanges(back, current, paused);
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
