import { useEffect } from 'react';

import { store, useAppDispatch, useAppSelector } from '@/store';
import {
  selectIsGateOpen,
  setFeatureGatesDoc,
} from '@store/slices/featureGatesSlice';
import { readFeatureGates } from '@store/listeners/featureGatesListener';
import { getAppFeatureGates } from '@lib/gates/gates.registry';

/**
 * Reads an app's feature switches once per page load (and again after an account switch); call it in the app's shell.
 * A change the admin makes reaches someone only when they refresh, never mid-session.
 */
export function useLoadFeatureGates(appId: string, uid: string | null) {
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (uid === null) return;
    if (store.getState().featureGates.byApp[appId] !== undefined) return;
    void readFeatureGates(appId).then((gatesDoc) => {
      if (store.getState().user.currentUser?.uid !== uid) return;
      dispatch(
        setFeatureGatesDoc({
          appId,
          gatesDoc: gatesDoc ?? null,
          hasFailed: gatesDoc === undefined,
        }),
      );
    });
  }, [appId, uid, dispatch]);
}

export function useIsGateOpen(appId: string, gateId: string) {
  return useAppSelector((state) => selectIsGateOpen(state, appId, gateId));
}

/** Whether any of the app's switches is off for the signed-in person. */
export function useHasGatesClosed(appId: string) {
  return useAppSelector((state) =>
    getAppFeatureGates(appId).some(
      (gate) => !selectIsGateOpen(state, appId, gate.id),
    ),
  );
}
