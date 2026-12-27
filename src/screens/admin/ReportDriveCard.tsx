import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  connectReportDrive,
  forgetOldReportFolder,
  REPORT_DRIVE_KEY,
  reportDriveFailureOptions,
  reportDriveQueryOptions,
  type ReportDriveStatus,
} from '@lib/admin/reportDriveQueries';

import { CARD_CLASS, DISABLED_CLASS } from './constants';

const WORDS: Record<ReportDriveStatus['state'], string> = {
  off: 'Connect your Google Drive to get each problem report as a file, with a sheet that lists them. Only you can open them, and Waybi can reach only the files it makes.',
  on: 'Each problem report goes to a private folder in your Drive.',
  needsReconnect:
    'Google signed Waybi out, so new reports are waiting on the server. Connect again and they catch up by the next morning.',
  missing:
    'The folder or its sheet is no longer in your Drive. Connect again and Waybi makes new ones, with every report it still has.',
};

const getFailureText = (error: unknown) => {
  const { code = '', details } = (error ?? {}) as {
    code?: string;
    details?: { reason?: string };
  };
  if (details?.reason === 'other-account')
    return 'That was a different Google account. Pick the one this dashboard uses.';
  if (code === 'functions/permission-denied')
    return "Nothing was connected, because Google's page wasn't given the permission.";
  return "That didn't connect. Try again in a moment.";
};

/** Where Waybi's problem reports go: the owner's Drive, connected once from here. */
function ReportDriveCard() {
  const queryClient = useQueryClient();
  const status = useQuery(reportDriveQueryOptions());
  const returnFailure = useQuery(reportDriveFailureOptions()).data;
  const connect = useMutation({
    mutationFn: connectReportDrive,
    onMutate: () => {
      queryClient.setQueryData(reportDriveFailureOptions().queryKey, null);
    },
    onSuccess: (next) => {
      if (next !== null) queryClient.setQueryData(REPORT_DRIVE_KEY, next);
    },
  });
  const forgetOld = useMutation({
    mutationFn: forgetOldReportFolder,
    onSuccess: (next) => queryClient.setQueryData(REPORT_DRIVE_KEY, next),
  });
  if (status.isPending) return null;
  // Only when nothing is known: a refresh that failed leaves what was read before on the page.
  if (!status.data) {
    return (
      <p className='text-muted-foreground text-sm'>
        Problem reports couldn&apos;t be checked just now. Refresh in a moment.
      </p>
    );
  }
  const { state, folderUrl, oldFolderUrl } = status.data;
  const failure = connect.error ?? returnFailure;
  return (
    <section className='space-y-3'>
      <h3 className='text-foreground text-base font-semibold'>
        Problem reports
      </h3>
      <div className={join(CARD_CLASS, 'space-y-4')}>
        <p className='text-foreground text-sm'>{WORDS[state]}</p>
        <div className='flex flex-wrap items-center gap-3'>
          {state === 'on' ? null : (
            <Button
              type='button'
              disabled={connect.isPending}
              className={DISABLED_CLASS}
              onClick={() => connect.mutate()}
            >
              {connect.isPending ? 'Connecting…' : 'Connect Google Drive'}
            </Button>
          )}
          {folderUrl === null ? null : (
            <a
              href={folderUrl}
              target='_blank'
              rel='noreferrer'
              className='text-foreground text-sm font-medium underline underline-offset-4'
            >
              Open the folder
            </a>
          )}
        </div>
        {oldFolderUrl === null ? null : (
          <div className='space-y-2'>
            <p className='text-foreground text-sm'>
              An older{' '}
              <a
                href={oldFolderUrl}
                target='_blank'
                rel='noreferrer'
                className='font-medium underline underline-offset-4'
              >
                Waybi reports folder
              </a>{' '}
              may still be in your Drive. Waybi can&apos;t reach it any more, so
              delete it there to keep old reports from staying.
            </p>
            <Button
              type='button'
              variant='secondary'
              disabled={forgetOld.isPending}
              className={DISABLED_CLASS}
              onClick={() => forgetOld.mutate()}
            >
              I&apos;ve deleted it
            </Button>
          </div>
        )}
        {failure !== null && state !== 'on' ? (
          <p role='alert' className='text-destructive text-sm'>
            {getFailureText(failure)}
          </p>
        ) : null}
      </div>
    </section>
  );
}

export default ReportDriveCard;
