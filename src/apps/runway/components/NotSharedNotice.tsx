import { Button } from '@moondreamsdev/dreamer-ui/components';

import InlineNotice from '@/components/InlineNotice';
import {
  NOTICE_ACTION_CLASSES,
  NOTICE_QUIET_CLASSES,
} from '@/components/noticeActionClasses';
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

const ACTION_CLASS =
  "relative max-sm:h-10! max-sm:w-full before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-['']";
const PRIMARY_CLASS = `${ACTION_CLASS} ${NOTICE_ACTION_CLASSES.warning}`;
const QUIET_CLASS = `${ACTION_CLASS} ${NOTICE_QUIET_CLASSES.warning} no-underline! border! border-current/40! px-3!`;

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
      <div className='mt-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:gap-2'>
        <Button
          type='button'
          size='sm'
          className={PRIMARY_CLASS}
          loading={busyId === linkId}
          disabled={busyId !== null}
          onClick={() => void reconnect(linkId, bankName)}
        >
          {LINK_WORDS.shareAgain}
        </Button>
        <Button
          type='button'
          size='sm'
          variant='tertiary'
          className={QUIET_CLASS}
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
