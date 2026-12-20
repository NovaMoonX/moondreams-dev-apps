import { useState } from 'react';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAuth } from '@/hooks/useAuth';
import { store } from '@/store';
import { GROUP_MEMBERS_WORDS, GROUP_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { readStretches, usePlanBulk } from '@apps/runway/hooks/usePlanBulk';
import type { SelectView } from '@apps/runway/hooks/usePlanSelection';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  archiveItem,
  createGroup,
} from '@apps/runway/store/actions/itemActions';

export interface MoveItem {
  itemId: string;
  name: string;
  kind?: 'bill' | 'envelope' | 'goal';
}

export type MoveTarget = { groupId: string | null } | { newName: string };

/** Puts items into a group (an existing one, none, or one made in the same go) through the Plan views' bulk write, so one toast carries one Undo that also stops using a group the move made. */
export function useMoveIntoGroup(view: SelectView | 'mixed') {
  const { user } = useAuth();
  const { addToast } = useToast();
  const bulk = usePlanBulk(view);
  const [isMaking, setIsMaking] = useState(false);

  const isInUse = (groupId: string) => {
    const today = todayAsUtcDate();
    const owners = new Map(
      store
        .getState()
        .runway.versions.flatMap((version) =>
          (version.kind === 'bill' ||
            version.kind === 'envelope' ||
            version.kind === 'goal') &&
          version.payload.groupId === groupId
            ? [[version.itemId, version.kind] as const]
            : [],
        ),
    );
    return [...owners].some(([itemId, kind]) =>
      readStretches(kind, itemId, today).some(
        (stretch) => stretch.payload.groupId === groupId,
      ),
    );
  };

  const stopUsing = async (groupId: string, name: string) => {
    if (!user || isInUse(groupId)) return;
    try {
      const encryption = await getRunwayEncryption(user.uid);
      await archiveItem(
        user.uid,
        encryption,
        {
          itemId: groupId,
          summary: GROUP_WORDS.archived(name, 0, 0, 0),
          note: null,
          heldChoice: null,
        },
        todayAsUtcDate(),
      );
    } catch {
      addToast({
        title: GROUP_MEMBERS_WORDS.leftEmpty(name),
        type: 'warning',
      });
    }
  };

  /** The ids that did not save and whether the move changed nothing (all already there), or null when it did not run. */
  const move = async (
    items: readonly MoveItem[],
    target: MoveTarget,
    title: (count: number) => string,
  ): Promise<{
    failed: string[];
    isNothing: boolean;
    isAllFailed: boolean;
  } | null> => {
    if (!user || isMaking) return null;
    setIsMaking(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const made =
        'newName' in target
          ? {
              name: target.newName,
              id: await createGroup(user.uid, encryption, {
                group: {
                  name: target.newName,
                  startingPriority: null,
                  envelopePriority: null,
                  goalPriority: null,
                  emoji: null,
                },
                startDate: todayAsUtcDate(),
              }),
            }
          : null;
      const groupId = made?.id ?? ('groupId' in target ? target.groupId : null);
      const plans = bulk.plan(items, (payload) => ({ ...payload, groupId }));
      if (plans.length === 0) {
        if (made) await stopUsing(made.id, made.name);
        return { failed: [], isNothing: true, isAllFailed: false };
      }
      const failed = await bulk.run(plans, {
        title,
        onUndone: made ? () => stopUsing(made.id, made.name) : undefined,
      });
      if (made && (failed === null || failed.length === plans.length))
        await stopUsing(made.id, made.name);
      return failed === null
        ? null
        : {
            failed,
            isNothing: false,
            isAllFailed: failed.length === plans.length,
          };
    } finally {
      setIsMaking(false);
    }
  };

  return {
    move,
    plan: bulk.plan,
    isBusy: isMaking || bulk.isWriting,
    noun: bulk.noun,
  };
}
