import {
  useInsertionEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import {
  RunwayActiveTabContext,
  RunwayUrlStateContext,
  useRunwayUrlSource,
  type RunwayUrlState,
} from '@apps/runway/useRunwayUrlState';

type Action = (...args: never[]) => unknown;

const isAction = (value: unknown): value is Action =>
  typeof value === 'function';

const getActionKeys = (source: RunwayUrlState) =>
  Object.keys(source).filter((key) =>
    isAction(source[key as keyof RunwayUrlState]),
  );

const toValuesKey = (source: RunwayUrlState) =>
  JSON.stringify(
    Object.fromEntries(
      Object.entries(source).filter(([, value]) => !isAction(value)),
    ),
  );

/** Reads the address once for all of Runway, and hands screens a value that changes only when an address value changes (never on a tab tap), with actions that never change. */
function RunwayUrlStateProvider({ children }: { children: ReactNode }) {
  const { activeTab, ...source } = useRunwayUrlSource();
  const latestRef = useRef<RunwayUrlState>(source);
  useInsertionEffect(() => {
    latestRef.current = source;
  });
  const [actionKeys] = useState(() => getActionKeys(source));
  // Each action calls the latest one, so a screen holding it never re-renders to stay current.
  const actions = useMemo(
    () =>
      Object.fromEntries(
        actionKeys.map((key) => [
          key,
          (...args: never[]) =>
            (latestRef.current[key as keyof RunwayUrlState] as Action)(...args),
        ]),
      ),
    [actionKeys],
  );
  const valuesKey = toValuesKey(source);
  const value = useMemo(
    () => ({ ...JSON.parse(valuesKey), ...actions }) as RunwayUrlState,
    [valuesKey, actions],
  );
  return (
    <RunwayActiveTabContext.Provider value={activeTab}>
      <RunwayUrlStateContext.Provider value={value}>
        {children}
      </RunwayUrlStateContext.Provider>
    </RunwayActiveTabContext.Provider>
  );
}

export default RunwayUrlStateProvider;
