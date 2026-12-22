import { useEffect } from 'react';

import { useAppDispatch } from '@/store';
import { getDeviceTimeZone } from '@/utils/timezoneUtils';
import { updateOpeningAlertsZone } from '@apps/a-list/store/actions/membershipActions';
import type { MembershipProfile } from '@apps/a-list/types';

const getStorageKey = (uid: string) => `a-list:openings-zone:${uid}`;

const readLastZone = (uid: string) => {
  try {
    return localStorage.getItem(getStorageKey(uid));
  } catch {
    return null;
  }
};

const keepLastZone = (uid: string, timeZone: string) => {
  try {
    localStorage.setItem(getStorageKey(uid), timeZone);
  } catch {
    // Without storage this device never counts as moved, so it never writes.
  }
};

/** Keeps Thursday morning on the clock where the member is: a device that moves to another time zone takes it along. */
export function useOpeningAlertsZone(membership: MembershipProfile | null) {
  const dispatch = useAppDispatch();
  const uid = membership?.uid ?? null;
  const isOn = membership?.openingAlerts?.isOn === true;
  const storedZone = membership?.openingAlerts?.timeZone ?? null;

  useEffect(() => {
    const timeZone = getDeviceTimeZone();
    if (uid === null || !isOn || timeZone === null) return;
    const lastZone = readLastZone(uid);
    if (lastZone === timeZone) return;
    // A stored zone that merely differs belongs to another device; two devices that both corrected it would never stop.
    const hasMoved = lastZone !== null || storedZone === null;
    if (!hasMoved || storedZone === timeZone) {
      keepLastZone(uid, timeZone);
      return;
    }
    void dispatch(updateOpeningAlertsZone({ uid, timeZone }))
      .unwrap()
      .then(() => keepLastZone(uid, timeZone))
      .catch((error) =>
        console.error('Openings time zone was not saved', error),
      );
  }, [dispatch, uid, isOn, storedZone]);
}
