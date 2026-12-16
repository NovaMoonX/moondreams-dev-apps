import { EMAIL_FORWARDING_WORDS } from '@/components/emailForwarding/emailForwardingWords';
import { useNow } from '@/hooks/useNow';
import { formatTimeAgo } from '@/utils/formatUtils';

interface EmailForwardingStatusLineProps {
  /** When any email last reached the address (`EmailIntakeState.lastReceivedAt`); null until one does. */
  lastReceivedAt: number | null;
  /** Emails the app couldn't act on that the person should open; named after the status when above zero. */
  needsALookCount?: number;
}

/** "Working · last email 2 hours ago", or "No emails yet" while nothing has arrived. */
function EmailForwardingStatusLine({
  lastReceivedAt,
  needsALookCount = 0,
}: EmailForwardingStatusLineProps) {
  const now = useNow(60_000);
  return (
    <p className='text-sm font-medium' role='status'>
      {lastReceivedAt === null
        ? EMAIL_FORWARDING_WORDS.noEmailsYet
        : EMAIL_FORWARDING_WORDS.workingSince(
            formatTimeAgo(lastReceivedAt, now, true),
          )}
      {needsALookCount > 0 && (
        <span className='dark:text-warning text-amber-800'>
          {' · '}
          {EMAIL_FORWARDING_WORDS.needsALook(needsALookCount)}
        </span>
      )}
    </p>
  );
}

export default EmailForwardingStatusLine;
