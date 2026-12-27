import type { DayTickLists } from '@apps/runway/engine/moveDone';

/** The three lists after `lineIds` are ticked or unticked by hand. */
export const getHandTicks = (
  lists: DayTickLists,
  lineIds: readonly string[],
  isDone: boolean,
) => {
  const chosen = new Set(lineIds);
  const add = (ids: readonly string[]) =>
    Array.from(new Set([...ids, ...lineIds]));
  const drop = (ids: readonly string[]) => ids.filter((id) => !chosen.has(id));
  return {
    doneLineIds: isDone ? add(lists.doneLineIds) : drop(lists.doneLineIds),
    handDoneLineIds: isDone
      ? add(lists.handDoneLineIds)
      : drop(lists.handDoneLineIds),
    handUndoneLineIds: isDone
      ? drop(lists.handUndoneLineIds)
      : add(lists.handUndoneLineIds),
  };
};

/** The three lists with `lineIds` put back in or out of each as `stood` had them. */
export const getRestoredTicks = (
  lists: DayTickLists,
  lineIds: readonly string[],
  stood: DayTickLists,
) => {
  const chosen = new Set(lineIds);
  const restore = (key: keyof DayTickLists) => [
    ...lists[key].filter((id) => !chosen.has(id)),
    ...stood[key].filter((id) => chosen.has(id)),
  ];
  return {
    doneLineIds: restore('doneLineIds'),
    handDoneLineIds: restore('handDoneLineIds'),
    handUndoneLineIds: restore('handUndoneLineIds'),
  };
};
