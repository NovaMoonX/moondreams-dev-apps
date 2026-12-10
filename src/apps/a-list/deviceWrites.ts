// Every automatic write this app's pages and hooks start (an effect, a listener, a timer): see docs/conventions/cloud-functions.md.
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
      'known gap: unreleased watchlist movies are only re-read from the movie service when the app is opened, so a changed release date shows late',
  },
];
