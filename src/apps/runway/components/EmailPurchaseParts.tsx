import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import {
  CalendarClock,
  Check,
  Filter,
  Hourglass,
  Mail,
  RotateCcw,
} from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import DetailSheet from '@/components/DetailSheet';
import InlineNotice from '@/components/InlineNotice';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { formatDateOrdinalUTC, formatDateShortUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import EmailFilterSheet from '@apps/runway/components/EmailFilterSheet';
import { EMAIL_WORDS } from '@apps/runway/components/emailWords';
import { EMAIL_KEEP_WAITING_DAYS } from '@apps/runway/constants';
import { DAY_MS, todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  isOverdueEmail,
  selectPostedOnlySides,
  selectTwinnedEmailIds,
} from '@apps/runway/store/selectors/emailSelectors';
import { useAppSelector } from '@/store';
import { useAuth } from '@/hooks/useAuth';
import { useMergeWithUndo } from '@apps/runway/hooks/useBankMatch';
import { getPurchaseTitle } from '@apps/runway/utils/purchaseText';
import { useEmailMatch } from '@apps/runway/hooks/useEmailMatch';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useReconnectLink } from '@apps/runway/hooks/useReconnectLink';
import { LINK_WORDS } from '@apps/runway/constants';
import { selectNotSharedSides } from '@apps/runway/store/selectors/bankSharingSelectors';
import {
  useEmailActions,
  useEmailEvents,
  useWaitingBank,
} from '@apps/runway/hooks/useEmailPurchases';
import type { DateOnly, OpenPurchase } from '@apps/runway/types';

interface EmailPurchaseProps {
  purchase: OpenPurchase;
}

const useIsAddedByPerson = (purchase: OpenPurchase) => {
  const events = useEmailEvents();
  return events.some(
    (entry) =>
      entry.id === purchase.emailEventId && entry.addedByPersonAt !== null,
  );
};

/** Why an emailed purchase still waits, in the person's words, when its bank charge has not arrived and none is clearly it; null otherwise. */
function useMatchReason(purchase: OpenPurchase) {
  const match = useEmailMatch(purchase);
  const mask = useMaskedText();
  if (match === null) return null;
  const bank = match.bankName || LINK_WORDS.yourBank;
  const side = match.sideName;
  if (match.reason === 'notShared' && side !== null) {
    return {
      kind: 'notShared' as const,
      text: EMAIL_WORDS.notSharedReason(bank, side),
      linkId: match.linkId,
      bank,
    };
  }
  if (match.reason === 'onlyHistory') {
    return {
      kind: 'onlyHistory' as const,
      text: EMAIL_WORDS.onlyHistoryReason(bank),
      linkId: null,
      bank,
    };
  }
  if (match.reason === 'close' && match.closeCharge !== null) {
    return {
      kind: 'close' as const,
      text: mask(
        EMAIL_WORDS.closeReason(
          getPurchaseTitle(match.closeCharge, () => ''),
          formatCents(match.closeCharge.amountCents),
          formatDateOrdinalUTC(match.closeCharge.date),
        ),
      ),
      charge: match.closeCharge,
      linkId: null,
      bank,
    };
  }
  if (match.reason === 'noCharge') {
    return {
      kind: 'noCharge' as const,
      text: mask(
        EMAIL_WORDS.noChargeReason(
          formatCents(purchase.amountCents),
          side,
          formatDateShortUTC(match.window.from),
          formatDateShortUTC(match.window.to),
        ),
      ),
      linkId: null,
      bank,
    };
  }
  return null;
}

/** "This is it" under a near-miss line: merges the emailed purchase into that charge by hand, with the usual Undo. */
function CloseMatchAction({
  email,
  charge,
  onDone,
}: {
  email: OpenPurchase;
  charge: OpenPurchase;
  onDone: () => void;
}) {
  const { user } = useAuth();
  const merge = useMergeWithUndo();
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (charge.status === 'pending') return null;
  const pick = async () => {
    if (!user || isBusy) return;
    setIsBusy(true);
    setError(null);
    try {
      await merge(user.uid, [{ bank: charge, typed: email }], true);
      onDone();
    } catch (pickError) {
      setError(getErrorMessage(pickError, EMAIL_WORDS.removeFailed));
      setIsBusy(false);
    }
  };
  return (
    <>
      <Button
        type='button'
        size='sm'
        variant='secondary'
        className="relative mt-3 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
        loading={isBusy}
        disabled={isBusy}
        onClick={() => void pick()}
      >
        {EMAIL_WORDS.closeAction}
      </Button>
      {error !== null && (
        <p className='text-destructive mt-1 text-xs'>{error}</p>
      )}
    </>
  );
}

/** The one quiet line on an emailed purchase's sheet: where it came from and, while it waits, that it merges on its own. */
export function EmailPurchaseNotice({
  purchase,
  onDone,
}: EmailPurchaseProps & { onDone: () => void }) {
  const today = todayAsUtcDate();
  const twinned = useAppSelector(selectTwinnedEmailIds);
  const postedOnly = useAppSelector(selectPostedOnlySides);
  const notShared = useAppSelector(selectNotSharedSides);
  const bank = useWaitingBank(purchase);
  const isAddedByPerson = useIsAddedByPerson(purchase);
  const reason = useMatchReason(purchase);
  const { reconnect, busyId } = useReconnectLink();
  if (purchase.source !== 'email') return null;
  if (reason?.kind === 'notShared' || reason?.kind === 'onlyHistory') {
    const linkId = reason.linkId;
    return (
      <InlineNotice tone={reason.kind === 'notShared' ? 'warning' : 'info'}>
        <p>{reason.text}</p>
        {linkId !== null && (
          <Button
            type='button'
            size='sm'
            className='mt-3'
            loading={busyId === linkId}
            disabled={busyId !== null}
            onClick={() => void reconnect(linkId, reason.bank)}
          >
            {LINK_WORDS.shareAgain}
          </Button>
        )}
      </InlineNotice>
    );
  }
  if (isOverdueEmail(purchase, twinned, postedOnly, today, notShared)) {
    const days = Math.floor((today - purchase.date) / DAY_MS);
    return (
      <InlineNotice tone='warning'>
        <p>
          {purchase.storeEmail?.kind === 'order'
            ? EMAIL_WORDS.overdueOrderNotice(days)
            : EMAIL_WORDS.overdueNotice(days)}
        </p>
        {reason !== null && (
          <p
            className={
              reason.kind === 'close'
                ? 'mt-2 text-sm font-medium'
                : 'mt-1 text-xs'
            }
          >
            {reason.text}
          </p>
        )}
        {reason?.kind === 'close' && (
          <CloseMatchAction
            email={purchase}
            charge={reason.charge}
            onDone={onDone}
          />
        )}
        {isAddedByPerson && (
          <p className='mt-1 text-xs'>{EMAIL_WORDS.drawerAddedByYou}</p>
        )}
      </InlineNotice>
    );
  }
  const isStore = purchase.storeEmail != null;
  const getText = () => {
    if (
      purchase.emailWaiting === true &&
      purchase.emailWaitUntil !== null &&
      purchase.emailWaitUntil >= today
    ) {
      return EMAIL_WORDS.drawerWaitingUntil(
        formatDateOrdinalUTC(purchase.emailWaitUntil),
        isStore,
      );
    }
    if (purchase.emailWaiting !== true) {
      return isStore
        ? EMAIL_WORDS.drawerFromStore
        : EMAIL_WORDS.drawerFromEmail;
    }
    if (bank.name === null) {
      return isStore
        ? EMAIL_WORDS.drawerStoreWaiting
        : EMAIL_WORDS.drawerWaiting;
    }
    if (bank.isPostedOnly)
      return EMAIL_WORDS.drawerPostedOnly(bank.name, isStore);
    return isStore
      ? EMAIL_WORDS.drawerStoreWaitingNamed(bank.name)
      : EMAIL_WORDS.drawerWaitingNamed(bank.name);
  };
  return (
    <InlineNotice tone='info' icon={Mail}>
      <p>{getText()}</p>
      {reason !== null && (
        <p
          className={
            reason.kind === 'close'
              ? 'mt-2 text-sm font-medium'
              : 'mt-1 text-xs'
          }
        >
          {reason.text}
        </p>
      )}
      {reason?.kind === 'close' && (
        <CloseMatchAction
          email={purchase}
          charge={reason.charge}
          onDone={onDone}
        />
      )}
      {isAddedByPerson && (
        <p className='mt-1 text-xs'>{EMAIL_WORDS.drawerAddedByYou}</p>
      )}
    </InlineNotice>
  );
}

interface EmailPurchaseRowsProps extends EmailPurchaseProps {
  /** Shows a failure in the sheet that holds the rows. */
  onFailed: (message: string) => void;
}

/** The action rows an emailed purchase adds: filter out emails like it, keep waiting longer once it is overdue, and stop waiting for its bank's charge. */
export function EmailPurchaseRows({
  purchase,
  onFailed,
}: EmailPurchaseRowsProps) {
  const events = useEmailEvents();
  const actions = useEmailActions();
  const { addToast } = useToast();
  const twinned = useAppSelector(selectTwinnedEmailIds);
  const postedOnly = useAppSelector(selectPostedOnlySides);
  const notShared = useAppSelector(selectNotSharedSides);
  const [isFiltering, setIsFiltering] = useState(false);
  const [isPickingWait, setIsPickingWait] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const today = todayAsUtcDate();
  const isOverdue = isOverdueEmail(
    purchase,
    twinned,
    postedOnly,
    today,
    notShared,
  );
  const event =
    purchase.emailEventId === null
      ? null
      : (events.find((entry) => entry.id === purchase.emailEventId) ?? null);

  if (purchase.source !== 'email') return null;
  const waitUntil =
    purchase.emailWaiting === true &&
    purchase.emailWaitUntil !== null &&
    purchase.emailWaitUntil >= today
      ? purchase.emailWaitUntil
      : null;

  const stopWaiting = async () => {
    setIsBusy(true);
    try {
      await actions.stopWaiting(purchase.id);
      addToast({
        title: EMAIL_WORDS.stoppedWaiting,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: EMAIL_WORDS.undo,
          onClick: () =>
            void actions.resumeWaiting(purchase.id).catch((error) =>
              addToast({
                title: getErrorMessage(error, EMAIL_WORDS.removeFailed),
                type: 'error',
              }),
            ),
        },
      });
    } catch (error) {
      onFailed(getErrorMessage(error, EMAIL_WORDS.removeFailed));
    } finally {
      setIsBusy(false);
    }
  };

  const keepWaiting = async (until: DateOnly | null) => {
    const before = purchase.emailWaitUntil;
    setIsPickingWait(false);
    try {
      await actions.setWaitUntil(purchase.id, until);
      addToast({
        title:
          until === null
            ? EMAIL_WORDS.usualWaitDone
            : EMAIL_WORDS.waitingUntil(formatDateOrdinalUTC(until)),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: EMAIL_WORDS.undo,
          onClick: () =>
            void actions
              .setWaitUntil(purchase.id, before, until)
              .catch((error) =>
                addToast({
                  title: getErrorMessage(error, EMAIL_WORDS.keepWaitingFailed),
                  type: 'error',
                }),
              ),
        },
      });
    } catch (error) {
      onFailed(getErrorMessage(error, EMAIL_WORDS.keepWaitingFailed));
    }
  };

  return (
    <>
      {event !== null && event.addedByPersonAt === null && (
        <ActionRow
          isGrouped
          isRoomy
          hasChevron
          icon={<Filter />}
          label={EMAIL_WORDS.filterOut}
          subtitle={EMAIL_WORDS.filterOutRowSub}
          onClick={() => setIsFiltering(true)}
        />
      )}
      {(isOverdue || waitUntil !== null) && (
        <ActionRow
          isGrouped
          isRoomy
          hasChevron
          icon={<CalendarClock />}
          label={EMAIL_WORDS.keepWaiting}
          subtitle={
            waitUntil === null
              ? EMAIL_WORDS.keepWaitingSub
              : EMAIL_WORDS.keepWaitingSetSub(formatDateOrdinalUTC(waitUntil))
          }
          onClick={() => setIsPickingWait(true)}
        />
      )}
      {purchase.emailWaiting === true && (
        <ActionRow
          isGrouped
          isRoomy
          icon={<Hourglass />}
          label={EMAIL_WORDS.stopWaiting}
          subtitle={EMAIL_WORDS.stopWaitingSub}
          isDisabled={isBusy}
          onClick={() => void stopWaiting()}
        />
      )}
      <DetailSheet
        isOpen={isPickingWait}
        onClose={() => setIsPickingWait(false)}
        title={EMAIL_WORDS.keepWaitingTitle}
      >
        <ActionGroup isRoomy>
          {EMAIL_KEEP_WAITING_DAYS.map((days) => (
            <ActionRow
              key={days}
              isGrouped
              isRoomy
              icon={<CalendarClock />}
              label={EMAIL_WORDS.keepWaitingFor(days)}
              subtitle={EMAIL_WORDS.keepWaitingUntil(
                formatDateOrdinalUTC(today + days * DAY_MS),
              )}
              trailing={
                today + days * DAY_MS === waitUntil ? (
                  <Check
                    className='text-primary h-4 w-4'
                    aria-label={EMAIL_WORDS.chosenWait}
                  />
                ) : null
              }
              onClick={() => void keepWaiting(today + days * DAY_MS)}
            />
          ))}
          {waitUntil !== null && (
            <ActionRow
              isGrouped
              isRoomy
              icon={<RotateCcw />}
              label={EMAIL_WORDS.usualWait}
              subtitle={EMAIL_WORDS.usualWaitSub}
              onClick={() => void keepWaiting(null)}
            />
          )}
        </ActionGroup>
      </DetailSheet>
      {isFiltering && event !== null && (
        <EmailFilterSheet event={event} onClose={() => setIsFiltering(false)} />
      )}
    </>
  );
}
