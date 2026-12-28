import { queryOptions } from '@tanstack/react-query';
import { httpsCallable } from 'firebase/functions';

import { requestGoogleAuthCode } from '@/lib/google/requestGoogleAuthCode';
import { functions } from '@lib/firebase/config';

import { ADMIN_QUERY_KEY } from './adminQueries';

export interface ReportDriveStatus {
  state: 'off' | 'on' | 'needsReconnect' | 'missing';
  folderUrl: string | null;
  /** One made before a sign-in was cancelled at Google, which only the owner can delete. */
  oldFolderUrl: string | null;
}

const readDrive = httpsCallable<
  { isOldFolderDeleted?: boolean },
  ReportDriveStatus
>(functions, 'readWaybiReportDrive');
const startDrive = httpsCallable<
  { origin: string },
  { authUrl: string; state: string }
>(functions, 'startWaybiReportDrive');
const finishDrive = httpsCallable<
  { code: string; state: string; zone: string },
  ReportDriveStatus
>(functions, 'finishWaybiReportDrive', { timeout: 120_000 });

export const REPORT_DRIVE_KEY = [...ADMIN_QUERY_KEY, 'report-drive'] as const;

/** Why the last trip to Google didn't connect, when this tab went there itself and came back. */
export const reportDriveFailureOptions = () =>
  queryOptions<unknown>({
    queryKey: [...ADMIN_QUERY_KEY, 'report-drive-failure'],
    queryFn: () => null,
    enabled: false,
    initialData: null,
  });

/** Whether Waybi's problem reports reach the owner's Drive. */
export const reportDriveQueryOptions = () =>
  queryOptions({
    queryKey: REPORT_DRIVE_KEY,
    queryFn: async () => (await readDrive({})).data,
    retry: false,
  });

export const forgetOldReportFolder = async () =>
  (await readDrive({ isOldFolderDeleted: true })).data;

export const finishReportDrive = async (returned: {
  code: string;
  state: string;
}) =>
  (
    await finishDrive({
      ...returned,
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
  ).data;

/** The whole trip to Google and back. Null when she closed Google's page, or this tab has gone there itself. */
export async function connectReportDrive(): Promise<ReportDriveStatus | null> {
  const { data } = await startDrive({ origin: window.location.origin });
  const result = await requestGoogleAuthCode(data);
  if (result === 'cancelled' || result === 'redirected') return null;
  return finishReportDrive(result);
}
