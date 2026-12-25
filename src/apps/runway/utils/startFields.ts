import { getChangedKeys, isSameValue } from '@apps/runway/engine/resolve';

/** A form's money fields that follow the start day, each group touched or not on its own. */
export const DATA_GROUPS = {
  pay: [['amount', 'isByHour', 'hours']],
  bill: [['amount']],
  envelope: [
    ['often', 'amount', 'mode', 'cadence', 'dayKeys', 'sourceId', 'pay'],
    ['max'],
    ['refill', 'refillMode'],
  ],
  goal: [
    ['often', 'amount', 'mode', 'cadence', 'dayKeys', 'sourceId', 'pay'],
    ['target'],
  ],
} as const;

export type FollowedKind = keyof typeof DATA_GROUPS;

/** Each payload field with the data groups that all have to be untouched for it to be held. */
const PAYLOAD_FIELDS: Record<FollowedKind, [string, number[]][]> = {
  pay: [
    ['amount', [0]],
    ['stanceOverride', [0]],
    ['hourly', [0]],
  ],
  bill: [
    ['amount', [0]],
    ['stanceOverride', [0]],
  ],
  envelope: [
    ['funding', [0]],
    ['maxCents', [1]],
    ['refillBelow', [1, 2]],
  ],
  goal: [
    ['funding', [0]],
    ['targetCents', [1]],
  ],
};

export const getPayloadKeys = <P>(kind: FollowedKind) =>
  PAYLOAD_FIELDS[kind].map(([key]) => key as keyof P);

/** A copy of `target` with the listed fields taken from `source`. */
export const withFields = <T extends object>(
  target: T,
  source: T,
  keys: readonly (keyof T)[],
): T => ({
  ...target,
  ...Object.fromEntries(keys.map((key) => [key, source[key]])),
});

/** What a form built, with every field the person left alone as it stands on the start day, so saving writes none of them. */
export const holdUntouched = <P extends object>(
  kind: FollowedKind,
  built: P,
  inForce: P,
  typed: readonly boolean[],
): P =>
  withFields(
    built,
    inForce,
    PAYLOAD_FIELDS[kind]
      .filter(([, groups]) => groups.every((group) => !typed[group]))
      .map(([key]) => key as keyof P),
  );

export interface FollowedState<T> {
  data: T;
  /** One per group: whether the person has changed it. */
  typed: readonly boolean[];
}

type Groups<T> = readonly (readonly (keyof T)[])[];

const getFollowing = <T>(groups: Groups<T>, typed: readonly boolean[]) =>
  groups.flatMap((keys, index) => (typed[index] ? [] : keys));

/** A kept draft typed the groups that differ from what the form opened with. */
export const openFields = <T extends object>(
  restored: T | undefined,
  startData: T,
  groups: Groups<T>,
): FollowedState<T> => ({
  data: restored ?? startData,
  typed: groups.map(
    (keys) =>
      restored !== undefined &&
      keys.some(
        (key) =>
          JSON.stringify(restored[key]) !== JSON.stringify(startData[key]),
      ),
  ),
});

export const showFields = <T extends object>(
  { data, typed }: FollowedState<T>,
  inForce: T,
  groups: Groups<T>,
): T => withFields(data, inForce, getFollowing(groups, typed));

/** Applies an edit to what is shown; a group left alone keeps its opening value in `data`, so it is neither dirty nor a typed draft. */
export const editFields = <T extends object>(
  state: FollowedState<T>,
  update: T | ((shown: T) => T),
  {
    startData,
    inForce,
    groups,
  }: { startData: T; inForce: T; groups: Groups<T> },
): FollowedState<T> => {
  const before = showFields(state, inForce, groups);
  const next =
    typeof update === 'function' ? (update as (shown: T) => T)(before) : update;
  const typed = groups.map(
    (keys, index) =>
      state.typed[index] ||
      keys.some((key) => !Object.is(next[key], before[key])),
  );
  return {
    data: withFields(next, startData, getFollowing(groups, typed)),
    typed,
  };
};

/**
 * What the person changed between `current` and `candidate`, put onto `base`, so every field
 * they left alone stays as `base` has it. Funding is taken part by part: how often is not how much.
 */
export function rebaseChange<P extends object>(
  base: P,
  current: P,
  candidate: P,
): { current: P; candidate: P } {
  const apply = <T extends object>(onto: T, from: T, to: T): T => ({
    ...onto,
    ...Object.fromEntries(
      getChangedKeys(from, to).map((key) => [
        key,
        key === 'funding' && onto[key] && from[key] && to[key]
          ? apply(onto[key] as object, from[key] as object, to[key] as object)
          : to[key],
      ]),
    ),
  });
  return { current: base, candidate: apply(base, current, candidate) };
}

/**
 * A day's own payload once a change from that day on is saved: the changed fields take the new
 * value and the day's other own values stay. Null when that leaves it as `planned`, the plan.
 */
export function takeOnDay<P extends object>(
  own: P,
  current: P,
  candidate: P,
  planned: P,
): P | null {
  const next = rebaseChange(own, current, candidate).candidate;
  return isSameValue(next, planned) ? null : next;
}

/** The day's own payloads with one item's set, or removed when it has none left. */
export const withDayPayload = <P>(
  payloads: Record<string, P>,
  itemId: string,
  payload: P | null,
): Record<string, P> =>
  payload === null
    ? Object.fromEntries(
        Object.entries<P>(payloads).filter(([id]) => id !== itemId),
      )
    : { ...payloads, [itemId]: payload };

/** The day's payloads with a cancelled change's edit taken back, unless the day has been changed since. */
export const restoreDay = <P>(
  payloads: Record<string, P>,
  { itemId, before, after }: { itemId: string; before: P; after: P | null },
): Record<string, P> =>
  isSameValue(payloads[itemId] ?? null, after)
    ? { ...payloads, [itemId]: before }
    : payloads;
