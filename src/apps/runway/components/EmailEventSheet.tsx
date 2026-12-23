import { useState } from 'react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import {
  CalendarCheck,
  Check,
  CircleSlash,
  Filter,
  Info,
  Landmark,
  Mail,
  LoaderCircle,
  MailCheck,
  PlusCircle,
  Receipt,
  ShoppingBag,
  PackageX,
  type LucideIcon,
  Undo2,
} from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import ActionTiles from '@/components/ActionTiles';
import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import InlineNotice from '@/components/InlineNotice';
import Subview from '@/components/Subview';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { useSteadyBusy } from '@/hooks/useSteadyBusy';
import { useCanSeeDebugDetails } from '@/lib/debugProfiles/useCanSeeDebugDetails';
import { useAppSelector } from '@/store';
import { formatDateOrdinal, formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import EmailRowBadge from '@apps/runway/components/EmailRowBadge';
import ItemRow from '@apps/runway/components/ItemRow';
import SheetHead from '@apps/runway/components/SheetHead';
import EmailFilterSheet from '@apps/runway/components/EmailFilterSheet';
import {
  EMAIL_WORDS,
  NOTICE_WORDS,
  describeEmailOutcome,
  stripForwardPrefix,
} from '@apps/runway/components/emailWords';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import {
  selectAllPurchases,
  selectPurchaseIds,
} from '@apps/runway/store/selectors/emailSelectors';
import {
  useEmailActions,
  type EmailEventRead,
} from '@apps/runway/hooks/useEmailPurchases';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import {
  useBillNotices,
  useNoticeMatch,
} from '@apps/runway/hooks/useBankNotices';
import { canAddNoticeAsBill } from '@apps/runway/engine/bankNotices';
import type { NoticeMatch } from '@apps/runway/engine/bankNotices';
import type { BankNotice, EmailOutcome } from '@apps/runway/types';
import { setBillPreset } from '@apps/runway/utils/billPreset';

const ADDABLE_OUTCOMES: EmailOutcome[] = ['notPurchase', 'unread'];

// These carry a sentence written for the person; anything else is a crash and gets the plain retry line.
const PLAIN_FAILURE_CODES = [
  'functions/failed-precondition',
  'functions/not-found',
  'functions/unavailable',
  'functions/permission-denied',
  'functions/resource-exhausted',
];

interface AddFailure {
  line: string;
  raw: string;
  code: string | null;
}

const readAddFailure = (error: unknown): AddFailure => {
  const code = (error as { code?: string })?.code ?? null;
  const raw = error instanceof Error ? error.message : String(error);
  return {
    line: PLAIN_FAILURE_CODES.includes(code ?? '')
      ? raw
      : EMAIL_WORDS.addAsPurchaseFailed,
    raw,
    code,
  };
};

const OUTCOME_ICONS: Record<EmailOutcome, LucideIcon> = {
  purchase: ShoppingBag,
  filtered: Filter,
  confirm: MailCheck,
  unread: Info,
  notPurchase: CircleSlash,
  notTracking: CircleSlash,
  refund: Undo2,
  cancel: PackageX,
  notice: Landmark,
};

/** Which payment a bank notice is about: the bill's and the day, else who it was to. */
function describeNoticeLine(
  notice: BankNotice | null,
  match: NoticeMatch | null,
) {
  if (!notice) return null;
  if (match?.dueOn != null) {
    return NOTICE_WORDS.aboutPayment(
      match.billName,
      formatDateOrdinalUTC(match.dueOn),
    );
  }
  return notice.payee === null ? null : NOTICE_WORDS.toPayee(notice.payee);
}

function EmailHeader({ event }: { event: EmailEventRead }) {
  const canSeeDebug = useCanSeeDebugDetails();
  const readMs =
    event.savedAt === null
      ? null
      : Math.max(0, event.savedAt - event.receivedAt);
  return (
    <dl className='border-border bg-card grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-2xl border p-4 text-sm'>
      <dt className='text-muted-foreground'>{EMAIL_WORDS.from}</dt>
      <dd className='min-w-0 break-words'>{event.from}</dd>
      <dt className='text-muted-foreground'>{EMAIL_WORDS.subject}</dt>
      <dd className='min-w-0 font-medium break-words'>
        <MaskedText>
          {stripForwardPrefix(event.subject) || EMAIL_WORDS.noSubject}
        </MaskedText>
      </dd>
      <dt className='text-muted-foreground'>{EMAIL_WORDS.received}</dt>
      <dd className='min-w-0 break-words'>
        {formatDateOrdinal(event.receivedAt)}
      </dd>
      {canSeeDebug && readMs !== null && (
        <>
          <dt className='text-muted-foreground'>{EMAIL_WORDS.readIn}</dt>
          <dd className='min-w-0'>
            {EMAIL_WORDS.readTook(Math.round(readMs / 1000))}
          </dd>
        </>
      )}
    </dl>
  );
}

interface EmailEventSheetProps {
  event: EmailEventRead;
  onClose: () => void;
}

/** One email that reached the address: what it said, what became of it and, unless it was already filtered out, a way to filter out more like it. */
function EmailEventSheet({ event, onClose }: EmailEventSheetProps) {
  const [isFiltering, setIsFiltering] = useState(false);
  const [isWholeShown, setIsWholeShown] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [addFailure, setAddFailure] = useState<AddFailure | null>(null);
  const [isAnswering, setIsAnswering] = useState(false);
  const actions = useEmailActions();
  const { closeMoreEntry, showPurchaseOnSpend, showAddOnTab, showOnPlan } =
    useRunwayUrlState();
  const match = useNoticeMatch(event.id);
  const billNotice = useBillNotices(match?.billId ?? '').find(
    (entry) => entry.eventId === event.id,
  );
  const purchaseIds = useAppSelector(selectPurchaseIds);
  const purchases = useAppSelector(selectAllPurchases);
  const canSeeDebug = useCanSeeDebugDetails();
  const mask = useMaskedText();
  const { addToast } = useToast();
  const isAddShown = useSteadyBusy(isAdding) || isAdding;

  if (isFiltering) {
    return (
      <EmailFilterSheet event={event} onClose={() => setIsFiltering(false)} />
    );
  }

  if (isWholeShown && event.bodyText !== null) {
    return (
      <Subview
        overlay
        title={EMAIL_WORDS.emailTitle}
        onClose={() => setIsWholeShown(false)}
        headerAction={<ValuesEyeButton />}
      >
        <div className='space-y-4'>
          <EmailHeader event={event} />
          <p className='text-sm break-words whitespace-pre-line'>
            <MaskedText>{event.bodyText}</MaskedText>
          </p>
        </div>
      </Subview>
    );
  }

  const OutcomeIcon = OUTCOME_ICONS[event.outcome];
  const hasWholeEmail =
    event.bodyText !== null &&
    (event.bodyText.replace(/\n\s*\n/g, '\n').trim() !== event.snippet.trim() ||
      event.snippet.length > 280);
  const hasPurchase =
    event.purchaseId !== null && purchaseIds.has(event.purchaseId);
  const isPurchaseRemoved =
    event.outcome === 'purchase' && event.purchaseRemovedAt !== null;
  const canAdd =
    (ADDABLE_OUTCOMES.includes(event.outcome) && event.purchaseId === null) ||
    isPurchaseRemoved;

  const { bankNotice } = event;
  const isProblemNotice =
    bankNotice?.kind === 'paymentFailed' ||
    bankNotice?.kind === 'paymentCancelled';
  const canGotIt =
    isProblemNotice && match === null && event.noticeAnswer === null;
  const canMakeBill =
    bankNotice != null && match === null && canAddNoticeAsBill(bankNotice);
  const noticeLine = describeNoticeLine(bankNotice ?? null, match);

  const answerNotice = () => {
    if (isAnswering) return;
    setIsAnswering(true);
    actions
      .answerNotice(event.id)
      .then(onClose)
      .catch((error: unknown) => {
        console.error('A bank notice was not answered', error);
        addToast({ title: NOTICE_WORDS.gotItFailed, type: 'error' });
      })
      .finally(() => setIsAnswering(false));
  };

  const addAsBill = async () => {
    if (!bankNotice) return;
    setBillPreset({
      name: bankNotice.payee ?? '',
      amountCents: bankNotice.amountCents,
      dueOn: isProblemNotice ? null : bankNotice.date,
    });
    onClose();
    closeMoreEntry();
    await showAddOnTab('bill', 'plan', 'bills');
  };

  const openBill = () => {
    if (match === null) return;
    const { billId } = match;
    onClose();
    closeMoreEntry();
    afterBackLayersClose(() => void showOnPlan('bills', { itemId: billId }));
  };

  const addAsPurchase = () => {
    if (isAdding) return;
    setIsAdding(true);
    setAddFailure(null);
    actions
      .addAsPurchase(event.id)
      .then(() =>
        addToast({ title: EMAIL_WORDS.addedAsPurchase, type: 'success' }),
      )
      .catch((error: unknown) => setAddFailure(readAddFailure(error)))
      .finally(() => setIsAdding(false));
  };

  const purchase = hasPurchase
    ? (purchases.find((entry) => entry.id === event.purchaseId) ?? null)
    : null;
  const outcomeWords = isPurchaseRemoved
    ? EMAIL_WORDS.purchaseRemoved
    : describeEmailOutcome(event.outcome, bankNotice ?? null);
  const receivedOn = formatDateOrdinal(event.receivedAt);
  const subject = stripForwardPrefix(event.subject) || EMAIL_WORDS.noSubject;
  const readMs =
    event.savedAt === null
      ? null
      : Math.max(0, event.savedAt - event.receivedAt);

  const tiles = [
    ...(hasPurchase
      ? [
          {
            key: 'purchase',
            icon: <Receipt />,
            label: EMAIL_WORDS.purchaseTile,
            onClick: async () => {
              const { purchaseId } = event;
              if (purchaseId === null) return;
              onClose();
              closeMoreEntry();
              await showPurchaseOnSpend(purchaseId);
            },
          },
        ]
      : []),
    ...(event.outcome !== 'filtered'
      ? [
          {
            key: 'filter',
            icon: <Filter />,
            label: EMAIL_WORDS.filterTile,
            onClick: () => setIsFiltering(true),
          },
        ]
      : []),
  ];

  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={onClose}
      title={purchase?.merchant ?? EMAIL_WORDS.emailTitle}
      actions={<ValuesEyeButton />}
    >
      <div className='space-y-4 pb-4'>
        <SheetHead
          label={EMAIL_WORDS.fromEmail}
          figure={
            purchase === null ? undefined : formatCents(purchase.amountCents)
          }
          fact={`${receivedOn} · ${outcomeWords}`}
        />
        <div className='space-y-1 empty:hidden'>
          {noticeLine !== null && (
            <p className='text-muted-foreground pl-6 text-sm'>{noticeLine}</p>
          )}
          {isProblemNotice && billNotice?.isPaid === false && (
            <p className='text-muted-foreground pl-6 text-sm'>
              {NOTICE_WORDS.failedUnpaid}
            </p>
          )}
          {(event.outcome === 'unread' ||
            event.outcome === 'notPurchase' ||
            isPurchaseRemoved) && (
            <p className='text-muted-foreground pl-6 text-sm'>
              {isPurchaseRemoved
                ? EMAIL_WORDS.purchaseRemovedLine
                : event.outcome === 'unread'
                  ? EMAIL_WORDS.unreadLine
                  : EMAIL_WORDS.notPurchaseLine}
            </p>
          )}
        </div>
        <ul className='border-border bg-card divide-border divide-y rounded-2xl border'>
          <ItemRow
            name={mask(subject)}
            nameNode={<MaskedText>{subject}</MaskedText>}
            nameLines={3}
            leading={
              <EmailRowBadge
                icon={event.outcome === 'notice' ? OutcomeIcon : Mail}
              />
            }
            detail={event.from}
            isPrivate={false}
            ariaLabel={
              hasWholeEmail
                ? `${EMAIL_WORDS.showWholeEmail}: ${mask(subject)}`
                : undefined
            }
            onOpen={hasWholeEmail ? () => setIsWholeShown(true) : undefined}
          />
        </ul>
        {event.snippet && (
          <blockquote className='border-border bg-muted/60 border-l-4 px-3 py-2 text-sm'>
            <p className='line-clamp-6 break-words whitespace-pre-line'>
              <MaskedText>{event.snippet}</MaskedText>
            </p>
          </blockquote>
        )}
        {addFailure !== null && canAdd && (
          <div role='alert'>
            <InlineNotice tone='warning'>{addFailure.line}</InlineNotice>
            <DebugDetails
              className='mt-2'
              message={addFailure.raw}
              facts={[
                `Code: ${addFailure.code ?? 'none'}`,
                `Outcome: ${event.outcome}`,
              ]}
            />
          </div>
        )}
        {(canGotIt || match !== null || canMakeBill || canAdd) && (
          <ActionGroup isRoomy>
            {canGotIt && (
              <ActionRow
                isGrouped
                isRoomy
                icon={<Check />}
                label={NOTICE_WORDS.gotIt}
                subtitle={NOTICE_WORDS.gotItSub}
                isDisabled={isAnswering}
                onClick={answerNotice}
              />
            )}
            {match !== null && (
              <ActionRow
                isGrouped
                isRoomy
                hasChevron
                icon={<CalendarCheck />}
                label={NOTICE_WORDS.openBill(match.billName)}
                onClick={openBill}
              />
            )}
            {canMakeBill && (
              <ActionRow
                isGrouped
                isRoomy
                hasChevron
                icon={<PlusCircle />}
                label={NOTICE_WORDS.addAsBill}
                subtitle={NOTICE_WORDS.addAsBillSub}
                onClick={() => void addAsBill()}
              />
            )}
            {canAdd && (
              <ActionRow
                isGrouped
                isRoomy
                icon={
                  isAddShown ? (
                    <LoaderCircle className='animate-spin motion-reduce:[animation-duration:2.5s]' />
                  ) : (
                    <PlusCircle />
                  )
                }
                label={EMAIL_WORDS.addAsPurchase}
                subtitle={
                  isAddShown
                    ? EMAIL_WORDS.addingAsPurchase
                    : EMAIL_WORDS.addAsPurchaseSub
                }
                isDisabled={isAddShown}
                onClick={addAsPurchase}
              />
            )}
          </ActionGroup>
        )}
        {tiles.length > 0 && <ActionTiles tiles={tiles} />}
        {canSeeDebug && readMs !== null && (
          <p className='text-muted-foreground text-xs'>
            {EMAIL_WORDS.readIn}:{' '}
            {EMAIL_WORDS.readTook(Math.round(readMs / 1000))}
          </p>
        )}
      </div>
    </FormSheet>
  );
}

export default EmailEventSheet;
