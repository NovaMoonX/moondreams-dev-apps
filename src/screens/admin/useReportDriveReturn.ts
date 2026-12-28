import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import {
  handOffGoogleAuthReturn,
  readGoogleAuthReturn,
  takeGoogleAuthState,
} from '@/lib/google/requestGoogleAuthCode';
import {
  finishReportDrive,
  REPORT_DRIVE_KEY,
  reportDriveFailureOptions,
} from '@lib/admin/reportDriveQueries';

/** Google sends the owner back to the dashboard: a popup hands its answer to the page that opened it, and a tab that went there itself ends the trip here. */
export function useReportDriveReturn(isAdmin: boolean, onDone: () => void) {
  const queryClient = useQueryClient();
  const [returned] = useState(() =>
    readGoogleAuthReturn(window.location.search),
  );
  useQuery({
    // Outside the dashboard's own key, so its refresh button never sends a used code again.
    queryKey: [
      'reportDriveReturn',
      returned && 'code' in returned ? returned.state : null,
    ],
    enabled: returned !== null && isAdmin,
    retry: false,
    staleTime: Infinity,
    queryFn: async () => {
      if (!returned || handOffGoogleAuthReturn()) return true;
      const kept = takeGoogleAuthState();
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname,
      );
      onDone();
      // Pressing Cancel on Google's page comes back as an error, and there is nothing to say about it.
      if ('error' in returned) return true;
      try {
        if (kept !== null && kept !== returned.state)
          throw new Error('Google sign-in state did not match');
        const status = await finishReportDrive(returned);
        await queryClient.cancelQueries({ queryKey: REPORT_DRIVE_KEY });
        queryClient.setQueryData(REPORT_DRIVE_KEY, status);
      } catch (error) {
        queryClient.setQueryData(reportDriveFailureOptions().queryKey, error);
      }
      return true;
    },
  });
}
