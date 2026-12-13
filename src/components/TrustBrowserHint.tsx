interface TrustBrowserHintProps {
  isShown: boolean;
  /** Where the switch lives, when it is not simply "Settings". */
  where?: string;
}

/** A quiet line under a loading spinner that points to the Trust this browser switch; `useTrustBrowserHint` decides when it shows. */
function TrustBrowserHint({
  isShown,
  where = 'Settings',
}: TrustBrowserHintProps) {
  if (!isShown) return null;
  return (
    <p className='text-muted-foreground text-center text-[13px] text-pretty'>
      Tired of waiting? Once you’re in, turn on Trust this browser in {where}{' '}
      and next time it opens right away.
    </p>
  );
}

export default TrustBrowserHint;
