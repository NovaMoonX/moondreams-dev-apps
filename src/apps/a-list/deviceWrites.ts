export const DEVICE_WRITES: {
  file: string;
  hook: string;
  write: string;
  reason: string;
}[] = [
  {
    file: 'components/email/EmailTicketsSubview.tsx',
    hook: 'EmailTicketsBody',
    write: 'markEmailChangesSeen',
    reason: 'device fact: marks what this screen has shown this person',
  },
  {
    file: 'hooks/useRefreshUnreleasedMovies.ts',
    hook: 'useRefreshUnreleasedMovies',
    write: 'refreshWatchlistMovie',
    reason:
      'known gap: unreleased watchlist movies are only re-read from the movie service when the app is opened, so a changed release date shows late; the server re-reads them on Thursdays for members with the opening notification on',
  },
  {
    file: 'hooks/useOpeningAlertsZone.ts',
    hook: 'useOpeningAlertsZone',
    write: 'updateOpeningAlertsZone',
    reason: 'device fact: the time zone this device is in',
  },
];
