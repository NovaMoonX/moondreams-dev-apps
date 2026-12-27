import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useAppDispatch, useAppSelector } from '@/store';
import { generateUuid } from '@/utils';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  CONTAINER_PLACE_LABELS,
  SOFT_MAX_CONTAINERS,
} from '@apps/pinch/constants';
import {
  changeContainerEatBy,
  changeContainersEatBy,
  changeContainersInPlace,
  correctContainerCount,
  eatContainer,
  endContainers,
  moveContainer,
  removeContainer,
  removeContainers,
  tossContainer,
  undoClearOut,
  undoContainerBatch,
  undoContainerEnd,
  writeContainers,
  type ClearedContainer,
} from '@apps/pinch/store/actions/containerActions';
import {
  selectContainersLoadError,
  selectIsContainersReady,
} from '@apps/pinch/store/selectors';
import type { Container, ContainerPlace } from '@apps/pinch/types';
import {
  buildContainer,
  canPutBack,
  getBulkToast,
  getEatByPhrase,
  getNewContainersProblem,
  getSkippedText,
  getPutBackText,
  getSavedText,
  isContainerListFull,
  type BulkAction,
  type NewContainerInput,
} from '@apps/pinch/utils/containers';
import { UNDO_WINDOW_MS } from '@/lib/undo';

interface PutAwayOptions {
  /** False when the caller's own screen confirms the save and offers its Undo (`undoSaved`). */
  withToast?: boolean;
  /** Takes a rejected write's message instead of an error toast. */
  onWriteFailed?: (message: string) => void;
}

const inFlight = new Set<string>();
const undone = new Set<string>();

/** Ignores a second tap on the same container while its first change is still being written. */
const once = async <T>(key: string, run: () => Promise<T>) => {
  if (inFlight.has(key)) return undefined;

  inFlight.add(key);
  try {
    return await run();
  } finally {
    inFlight.delete(key);
  }
};

export function useContainerActions(uid: string) {
  const dispatch = useAppDispatch();
  const { addToast, removeToast } = useToast();
  const isReady = useAppSelector(selectIsContainersReady);
  const loadError = useAppSelector(selectContainersLoadError);
  const inStockCount = useAppSelector(
    (state) => state.pinch.containers.items.length,
  );

  const showUndoFailed = (description: string) =>
    addToast({ title: "Couldn't undo that", description, type: 'error' });

  const addUndoToast = (
    title: string,
    description: string | undefined,
    undo: () => Promise<void>,
  ) => {
    const id = generateUuid();
    addToast({
      id,
      title,
      description,
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: 'Undo',
        onClick: () => {
          removeToast(id);
          if (undone.has(id)) return;

          undone.add(id);
          void undo();
        },
      },
    });
  };

  const undoPutAway = async (ids: string[]) => {
    try {
      await dispatch(undoContainerBatch({ uid, ids })).unwrap();
    } catch (error) {
      showUndoFailed(
        getErrorMessage(error, 'You can change it from Fridge & freezer.'),
      );
    }
  };

  const undoEnd = async (id: string, at: number) => {
    try {
      await dispatch(undoContainerEnd({ uid, id, at })).unwrap();
    } catch {
      showUndoFailed('You can change it from Fridge & freezer.');
    }
  };

  const getProblem = (inputs: Omit<NewContainerInput, 'id'>[]) => {
    if (loadError !== null) {
      return "Your fridge and freezer couldn't load, so adding is paused.";
    }
    if (!isReady) {
      return 'Your fridge and freezer are still loading. Try again in a moment.';
    }
    return getNewContainersProblem(inputs, inStockCount);
  };

  const putAway = async (
    inputs: Omit<NewContainerInput, 'id'>[],
    { withToast = true, onWriteFailed }: PutAwayOptions = {},
  ) => {
    const problem = getProblem(inputs);
    if (problem !== null) throw new Error(problem);

    const now = Date.now();
    const created = inputs.map((input) =>
      buildContainer({ ...input, id: generateUuid() }, now),
    );
    dispatch(writeContainers({ uid, containers: created }))
      .unwrap()
      .catch((error: string) =>
        onWriteFailed
          ? onWriteFailed(error)
          : addToast({
              title: "That didn't save",
              description: error,
              type: 'error',
            }),
      );

    if (withToast) {
      addUndoToast(
        getSavedText(created),
        navigator.onLine
          ? created[0].title
          : `${created[0].title} · Saved on this phone, it will sync when you're online`,
        () => undoPutAway(created.map(({ id }) => id)),
      );
    }
    return created;
  };

  const undoSaved = (ids: string[]) =>
    once(`batch:${ids[0]}`, () =>
      dispatch(undoContainerBatch({ uid, ids })).unwrap(),
    );

  /** `toastTitle` replaces the toast's own words, for a box eaten whole out of a batch. */
  const eat = (
    container: Container,
    count: number | 'ALL',
    toastTitle?: string,
  ) =>
    once(container.id, async () => {
      const { at, isFinished, servingsLeft } = await dispatch(
        eatContainer({ uid, id: container.id, count }),
      ).unwrap();
      const eaten = count === 'ALL' ? container.servings : count;
      const ownTitle = isFinished
        ? `Finished ${container.title}`
        : `Ate ${eaten} · ${servingsLeft} left`;
      addUndoToast(
        toastTitle ?? ownTitle,
        isFinished && toastTitle === undefined ? undefined : container.title,
        () => undoEnd(container.id, at),
      );
      return isFinished;
    });

  const toss = (container: Container) =>
    once(container.id, async () => {
      const { at } = await dispatch(
        tossContainer({ uid, id: container.id }),
      ).unwrap();
      addUndoToast(`Tossed ${container.title}`, undefined, () =>
        undoEnd(container.id, at),
      );
      return true;
    });

  const move = (container: Container, to: ContainerPlace, eatBy: number) =>
    once(container.id, async () => {
      await dispatch(
        moveContainer({ uid, id: container.id, to, eatBy }),
      ).unwrap();
      addToast({
        title:
          to === 'FREEZER'
            ? `Put ${container.title} in the freezer`
            : `Thawed ${container.title} in the fridge`,
        description: `Eat by ${getEatByPhrase(eatBy)}`,
        type: 'success',
      });
      return true;
    });

  const changeEatBy = (container: Container, eatBy: number) =>
    once(container.id, () =>
      dispatch(changeContainerEatBy({ uid, id: container.id, eatBy })).unwrap(),
    );

  const correctCount = (container: Container, count: number) =>
    once(container.id, () =>
      dispatch(
        correctContainerCount({ uid, id: container.id, count }),
      ).unwrap(),
    );

  const remove = (container: Container) =>
    once(container.id, () =>
      dispatch(removeContainer({ uid, id: container.id })).unwrap(),
    );

  const undoClear = async (cleared: ClearedContainer[]) => {
    try {
      const { restored, error } = await dispatch(
        undoClearOut({ uid, cleared }),
      ).unwrap();
      if (restored === 0) {
        showUndoFailed('They changed since, so they were left as they are.');
        return;
      }
      addToast({
        title: getPutBackText(restored, cleared.length),
        description: error ?? undefined,
        type: restored === cleared.length ? 'success' : 'info',
      });
    } catch (error) {
      showUndoFailed(getErrorMessage(error, "Couldn't undo that."));
    }
  };

  /** Eats or tosses every box of a batch at once, with one Undo for all of them. */
  const endBatch = (
    boxes: Container[],
    kind: 'EAT' | 'TOSS',
    toastTitle: string,
  ) =>
    once(`batch:${boxes.map(({ id }) => id).join(',')}`, async () => {
      const ended = await dispatch(
        endContainers({ uid, ids: boxes.map(({ id }) => id), kind }),
      ).unwrap();
      addUndoToast(toastTitle, boxes[0].title, () => undoClear(ended));
      return true;
    });

  const changeBatchEatBy = (boxes: Container[], eatBy: number) =>
    once(`batch:${boxes.map(({ id }) => id).join(',')}`, () =>
      dispatch(
        changeContainersEatBy({ uid, ids: boxes.map(({ id }) => id), eatBy }),
      ).unwrap(),
    );

  const removeBatch = (boxes: Container[]) =>
    once(`batch:${boxes.map(({ id }) => id).join(',')}`, () =>
      dispatch(
        removeContainers({ uid, ids: boxes.map(({ id }) => id) }),
      ).unwrap(),
    );

  /** One act on many boxes: resolves to how many it really changed, a sentence when it stopped partway, and one on why it left some alone. */
  const changeInPlace = (
    action: BulkAction,
    ids: string[],
    getNames: (changedIds: string[]) => string | null,
    getPoorFreezers: (changedIds: string[]) => string | null = () => null,
  ) =>
    once(`bulk:${action.from}`, async () => {
      const { changed, skipped, error } = await dispatch(
        changeContainersInPlace({ uid, ids, action }),
      ).unwrap();
      const skippedText = getSkippedText(skipped);
      if (changed.length === 0) return { count: 0, error, skippedText };

      const { title, description } = getBulkToast({
        action,
        requested: ids.length,
        changed: changed.length,
        skipped,
        eatBys: changed.flatMap((entry) => entry.eatBy ?? []),
        poorFreezers: getPoorFreezers(changed.map((entry) => entry.id)),
        names: getNames(changed.map((entry) => entry.id)),
      });
      addUndoToast(title, description, () => undoClear(changed));
      return { count: changed.length, error, skippedText };
    });

  /** Resolves to how many it really cleared, and a sentence when it stopped partway. */
  const clearOut = (place: ContainerPlace, ids: string[]) =>
    changeInPlace({ kind: 'CLEAR', from: place }, ids, () => null);

  /** A finished box back in stock as it was before what ended it, for a mis-tap the toast's Undo no longer covers. */
  const putBack = (container: Container) =>
    once(container.id, async () => {
      const last = container.history.at(-1);
      if (!canPutBack(container) || last === undefined) {
        throw new Error('That has changed since, so it could not be undone.');
      }
      if (isReady && isContainerListFull(inStockCount)) {
        throw new Error(
          `You have ${SOFT_MAX_CONTAINERS} boxes in your fridge and freezer. Finish or delete one to put this back.`,
        );
      }
      await dispatch(
        undoContainerEnd({ uid, id: container.id, at: last.at }),
      ).unwrap();
      addToast({
        title: `Put ${container.title} back in the ${CONTAINER_PLACE_LABELS[container.place].toLowerCase()}`,
        type: 'success',
      });
      return true;
    });

  return {
    isReady,
    loadError,
    putAway,
    undoSaved,
    eat,
    toss,
    move,
    changeEatBy,
    correctCount,
    remove,
    endBatch,
    changeBatchEatBy,
    removeBatch,
    clearOut,
    changeInPlace,
    putBack,
  };
}
