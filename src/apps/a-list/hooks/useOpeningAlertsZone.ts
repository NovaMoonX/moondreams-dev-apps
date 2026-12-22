import { useEffect } from 'react';

import { useAppDispatch } from '@/store';
import { getDeviceTimeZone } from '@/utils/timezoneUtils';
import { updateMembership } from '@apps/a-list/store/actions/membershipActions';
import type { MembershipProfile } from '@apps/a-list/types';

/** Keeps Thursday morning on the clock where the member is: a device opened in another time zone moves it there. */
export function useOpeningAlertsZone(membership: MembershipProfile | null) {
  const dispatch = useAppDispatch();
  const uid = membership?.uid ?? null;
  const isOn = membership?.openingAlerts?.isOn === true;
  const storedZone = membership?.openingAlerts?.timeZone ?? null;

  useEffect(() => {
    const timeZone = getDeviceTimeZone();
    if (uid === null || !isOn || timeZone === null || timeZone === storedZone)
      return;
    void dispatch(
      updateMembership({
        uid,
        fields: { openingAlerts: { isOn: true, timeZone } },
      }),
    );
  }, [dispatch, uid, isOn, storedZone]);
}
