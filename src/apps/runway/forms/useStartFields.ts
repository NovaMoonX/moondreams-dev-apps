import { useState, type SetStateAction } from 'react';

import { useAppSelector } from '@/store';
import { resolveVersion } from '@apps/runway/engine/resolve';
import {
  getPlanAheadFrom,
  type FromWhenValue,
} from '@apps/runway/utils/fromWhen';

/** When a change starts, held by a form whose fields depend on it. */
export function useChangeStart(
  initialFrom: FromWhenValue | undefined,
  planAhead: 'date' | 'stretch' | null = null,
) {
  const [startFrom] = useState(
    () => initialFrom ?? getPlanAheadFrom(planAhead),
  );
  const [from, setFrom] = useState(startFrom);
  // A kept draft that already chose a start keeps it chosen.
  const [hasPickedWhen, setHasPickedWhen] = useState(
    initialFrom !== undefined && initialFrom.choice !== 'now',
  );
  return {
    startFrom: initialFrom ?? startFrom,
    from,
    setFrom,
    hasPickedWhen,
    setHasPickedWhen,
  };
}

export type ChangeStart = ReturnType<typeof useChangeStart>;

/** The payload in force on `on`, else the given one. */
export function usePayloadOn<P>(
  itemId: string | undefined,
  payload: P,
  on: number,
): P {
  const versions = useAppSelector((state) => state.runway.versions);
  const version =
    itemId === undefined ? null : resolveVersion(versions, itemId, on);
  return (version?.payload as P | undefined) ?? payload;
}

/** A copy of `target` with the listed fields taken from `source`. */
export const withFields = <T extends object>(
  target: T,
  source: T,
  keys: readonly (keyof T)[],
): T => ({
  ...target,
  ...Object.fromEntries(keys.map((key) => [key, source[key]])),
});

/**
 * Form state whose listed fields show `inForce` until the person changes one of them. `stored`
 * keeps the opening values until then, so an untouched form is neither dirty nor a typed draft.
 */
export function useFollowingData<T extends object>({
  restored,
  startData,
  inForce,
  keys,
}: {
  restored: T | undefined;
  startData: T;
  inForce: T;
  keys: readonly (keyof T)[];
}) {
  const [state, setState] = useState(() => ({
    data: restored ?? startData,
    isTyped:
      restored !== undefined &&
      keys.some(
        (key) =>
          JSON.stringify(restored[key]) !== JSON.stringify(startData[key]),
      ),
  }));
  const data = state.isTyped
    ? state.data
    : withFields(state.data, inForce, keys);
  const setData = (update: SetStateAction<T>) =>
    setState((current) => {
      const before = current.isTyped
        ? current.data
        : withFields(current.data, inForce, keys);
      const next = typeof update === 'function' ? update(before) : update;
      const isTyped =
        current.isTyped ||
        keys.some((key) => !Object.is(next[key], before[key]));
      return {
        data: isTyped ? next : withFields(next, startData, keys),
        isTyped,
      };
    });
  return [data, setData, state.data] as const;
}
