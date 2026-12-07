import { Button } from '@moondreamsdev/dreamer-ui/components';

import InlineNotice from '@/components/InlineNotice';
import { formatDateOrdinal } from '@/utils/formatUtils';
import { LINK_WORDS } from '@apps/runway/constants';
import { useReconnectLink } from '@apps/runway/hooks/useReconnectLink';

interface NotSharedNoticeProps {
  kind: 'card' | 'account';
  /** The card's or account's name as the person knows it. */
  name: string;
  linkId: string;
  bank: string;
  stoppedAt: number | null;
  isBusy?: boolean;
  onClosed: () => void;
}

/** The bank stopped sharing a linked card or account: says so, and offers to share it again or to close it. */
function NotSharedNotice({
  kind,
  name,
  linkId,
  bank,
  stoppedAt,
  isBusy = false,
  onClosed,
}: NotSharedNoticeProps) {
  const { reconnect, busyId } = useReconnectLink();
  const bankName = bank || LINK_WORDS.yourBank;

  return (
    <InlineNotice
      tone='warning'
      title={LINK_WORDS.notSharedTitle(bankName, name)}
    >
      <p>
        {LINK_WORDS.notSharedBody(
          stoppedAt === null ? null : formatDateOrdinal(stoppedAt),
        )}
      </p>
      <div className='mt-3 flex flex-wrap gap-2'>
        <Button
          type='button'
          size='sm'
          loading={busyId === linkId}
          disabled={busyId !== null}
          onClick={() => void reconnect(linkId, bankName)}
        >
          {LINK_WORDS.shareAgain}
        </Button>
        <Button
          type='button'
          size='sm'
          variant='secondary'
          disabled={isBusy}
          onClick={onClosed}
        >
          {kind === 'card' ? LINK_WORDS.closedCard : LINK_WORDS.closedAccount}
        </Button>
      </div>
    </InlineNotice>
  );
}

export default NotSharedNotice;
