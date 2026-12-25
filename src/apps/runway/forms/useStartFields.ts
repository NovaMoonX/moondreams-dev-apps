import { useState, type SetStateAction } from 'react';

import { useAppSelector } from '@/store';
import { resolveVersion } from '@apps/runway/engine/resolve';
import {
  getPlanAheadFrom,
  type FromWhenValue,
} from '@apps/runway/utils/fromWhen';
import {
  editFields,
  openFields,
  showFields,
  type FollowedState,
} from '@apps/runway/utils/startFields';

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

/**
 * Form state whose groups of fields show `inForce` until the person changes that group. `stored`
 * keeps the opening values until then.
 */
export function useFollowingData<T extends object>({
  restored,
  startData,
  inForce,
  groups,
  typedFromStart = [],
}: {
  restored: T | undefined;
  startData: T;
  inForce: T;
  groups: readonly (readonly (keyof T)[])[];
  /** Groups the form opened already filled with a figure of its own. */
  typedFromStart?: readonly boolean[];
}) {
  const [state, setState] = useState<FollowedState<T>>(() => {
    const opened = openFields(restored, startData, groups);
    return {
      ...opened,
      typed: opened.typed.map(
        (isTyped, index) => isTyped || !!typedFromStart[index],
      ),
    };
  });
  const setData = (update: SetStateAction<T>) =>
    setState((current) =>
      editFields(current, update, { startData, inForce, groups }),
    );
  return [
    showFields(state, inForce, groups),
    setData,
    state.data,
    state.typed,
  ] as const;
}
