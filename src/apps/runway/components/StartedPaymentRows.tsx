import { useState } from 'react';
import { Send } from 'lucide-react';

import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import { useAuth } from '@/hooks/useAuth';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { CARD_WORDS, STARTED_PAYMENT_WORDS } from '@apps/runway/constants';
import {
  STARTED_PAYMENT_WINDOW_DAYS,
  type StartedPaymentState,
} from '@apps/runway/engine/cards';
import { DAY_MS } from '@apps/runway/engine/dates';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  removeStartedPayment,
  restoreStartedPayment,
} from '@apps/runway/store/actions/cardActions';
import type { DateOnly, OpenStartedPayment } from '@apps/runway/types';
import { isOfflineFailure } from '@apps/runway/utils/offlineText';

/** Halfway through the wait, a payment the bank hasn't shown says when Runway stops waiting for it. */
const LATE_AFTER_DAYS = STARTED_PAYMENT_WINDOW_DAYS / 2;

interface StartedPaymentRowsProps {
  waiting: readonly StartedPaymentState[];
  /** Payments the card shows whose money hasn't been seen leaving an account, so it is still held. */
  landed: readonly OpenStartedPayment[];
  today: DateOnly;
}

interface Entry {
  payment: OpenStartedPayment;
  hasLeft: boolean;
  hasLanded: boolean;
}

/** A card's payments started at the bank that haven't shown on both sides yet, one row each; a tap offers to remove one the person didn't send, or to stop holding one that left some other way. */
function StartedPaymentRows({
  waiting,
  landed,
  today,
}: StartedPaymentRowsProps) {
  const { user } = useAuth();
  const { confirm } = useActionModal();
  const { addToast, removeToast } = useToast();
  const mask = useMaskedText();
  const [removingId, setRemovingId] = useState<string | null>(null);

  const entries: Entry[] = [
    ...waiting.map((entry) => ({ ...entry, hasLanded: false })),
    ...landed.map((payment) => ({ payment, hasLeft: false, hasLanded: true })),
  ];
  if (entries.length === 0) return null;

  const describe = ({ payment, hasLeft, hasLanded }: Entry) => {
    const day = formatDateOrdinalUTC(payment.startedOn);
    if (hasLanded) return STARTED_PAYMENT_WORDS.rowLanded(day);
    if (hasLeft) return STARTED_PAYMENT_WORDS.rowLeft(day);
    return today - payment.startedOn > LATE_AFTER_DAYS * DAY_MS
      ? STARTED_PAYMENT_WORDS.rowLate(day)
      : STARTED_PAYMENT_WORDS.rowStarted(day);
  };

  const undo = async (payment: OpenStartedPayment) => {
    if (!user) return;
    try {
      const encryption = await getRunwayEncryption(user.uid);
      await restoreStartedPayment(user.uid, encryption, payment);
    } catch (error) {
      addToast({
        title: STARTED_PAYMENT_WORDS.failed,
        description: isOfflineFailure(error)
          ? CARD_WORDS.offline
          : getErrorMessage(error, CARD_WORDS.failed),
        type: 'error',
      });
    }
  };

  const remove = async ({ payment, hasLanded }: Entry) => {
    if (!user) return;
    const amount = formatCents(payment.amountCents);
    const isConfirmed = await confirm({
      title: hasLanded
        ? STARTED_PAYMENT_WORDS.letGoTitle
        : STARTED_PAYMENT_WORDS.removeTitle,
      message: mask(
        hasLanded
          ? STARTED_PAYMENT_WORDS.letGoText(amount)
          : STARTED_PAYMENT_WORDS.removeText(amount),
      ),
      confirmText: hasLanded
        ? STARTED_PAYMENT_WORDS.letGoConfirm
        : STARTED_PAYMENT_WORDS.removeConfirm,
      destructive: !hasLanded,
    });
    if (!isConfirmed) return;
    setRemovingId(payment.id);
    try {
      await removeStartedPayment(user.uid, payment.id);
      const toastId = `started-payment-${payment.id}`;
      addToast({
        id: toastId,
        title: hasLanded
          ? STARTED_PAYMENT_WORDS.letGone
          : STARTED_PAYMENT_WORDS.removed,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: CARD_WORDS.undo,
          // The toast stays up after a tap, and writing the note a second time is refused.
          onClick: () => {
            removeToast(toastId);
            void undo(payment);
          },
        },
      });
    } catch (error) {
      addToast({
        title: STARTED_PAYMENT_WORDS.removeFailed,
        description: getErrorMessage(error, CARD_WORDS.failed),
        type: 'error',
      });
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <ActionGroup>
      {entries.map((entry) => (
        <ActionRow
          key={entry.payment.id}
          isGrouped
          hasChevron
          icon={<Send />}
          label={mask(
            STARTED_PAYMENT_WORDS.rowTitle(
              formatCents(entry.payment.amountCents),
            ),
          )}
          subtitle={describe(entry)}
          isDisabled={removingId === entry.payment.id}
          onClick={() => void remove(entry)}
        />
      ))}
    </ActionGroup>
  );
}

export default StartedPaymentRows;
