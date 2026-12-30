import { useRef, useState } from 'react';
import { Archive, History, Pencil } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import BackHeading from '@/components/BackHeading';
import BackLink from '@/components/BackLink';
import FormSheet from '@/components/FormSheet';
import ShowMoreButton from '@/components/ShowMoreButton';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAuth } from '@/hooks/useAuth';
import { store, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  formatDateOrdinal,
  formatDateOrdinalUTC,
  formatNearDayUTC,
} from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import {
  ActionSection,
  ActionTitle,
} from '@apps/runway/components/ActionSection';
import HeldChoiceList from '@apps/runway/components/HeldChoiceList';
import type { HeldChoice } from '@apps/runway/engine/endings';
import {
  getFeeHeldCents,
  getFeePlan,
  isFeeBillLive,
} from '@apps/runway/utils/cardFeePlan';
import ItemRow from '@apps/runway/components/ItemRow';
import LinkToBankRow from '@apps/runway/components/LinkToBankRow';
import CardStatementSection from '@apps/runway/components/CardStatementSection';
import { getBankDueDay, getMinimumDue } from '@apps/runway/engine/cards';
import { selectCardsWithBankDue } from '@apps/runway/store/selectors/cardStatementSelectors';
import { useLinkedFact } from '@apps/runway/hooks/useLinkedFact';
import { getCardOwnName } from '@apps/runway/utils/bankSharing';
import { useBankSharing } from '@apps/runway/hooks/useBankSharing';
import { BankDataDebug } from '@apps/runway/components/BankDebugSheets';
import NotSharedNotice from '@apps/runway/components/NotSharedNotice';
import { describeBankUpdated } from '@apps/runway/utils/bankFreshness';
import SheetHead from '@apps/runway/components/SheetHead';
import HeldInPromptScreen from '@apps/runway/screens/link/HeldInPromptScreen';
import LinkBankScreen from '@apps/runway/screens/link/LinkBankScreen';
import {
  AUTO_PAY_WORDS,
  CARD_FEE_WORDS,
  CARD_WORDS,
  STARTED_PAYMENT_WORDS,
  HELD_WORDS,
  LINK_WORDS,
} from '@apps/runway/constants';
import {
  getCardPendingCents,
  selectPendingByCard,
} from '@apps/runway/store/selectors/cardPendingSelectors';
import { useLiveEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { archiveCard } from '@apps/runway/store/actions/cardActions';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectAllCards,
  selectBillPayments,
  selectBills,
} from '@apps/runway/store/selectors/runwaySelectors';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import type { OpenCard } from '@apps/runway/types';
import HelpTip from '@/components/HelpTip';
import { useNow } from '@/hooks/useNow';
import CardHistoryView from '@apps/runway/components/CardHistoryView';
import CardMoveDoor from '@apps/runway/components/CardMoveDoor';
import CardMoveView from '@apps/runway/components/CardMoveView';
import StartedPaymentRows from '@apps/runway/components/StartedPaymentRows';
import { selectStartedOut } from '@apps/runway/store/selectors/balanceSelectors';
import { selectBankOwedByCard } from '@apps/runway/store/selectors/cardBankSelectors';
import { selectBankDueByCard } from '@apps/runway/store/selectors/cardStatementSelectors';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import PurchaseScreen from '@apps/runway/screens/spend/PurchaseScreen';
import {
  describeCardDue,
  isCardDueSoon,
  getCardDueNow,
  getMinimumDueOn,
  getCardName,
} from '@apps/runway/utils/cardText';
import { getLinkedStatement } from '@apps/runway/engine/moveTick';

interface CardSheetProps {
  card: OpenCard;
  onClose: () => void;
  onPay: () => void;
  onChange: () => void;
  /** The view it opens on: Home's card move row lands straight on the moves. */
  startView?: 'menu' | 'moves' | 'history';
}

/** Bills past this many sit behind a quiet "Show more" row. */
const SHOWN_BILLS = 3;

interface CardBillsProps {
  cardId: string;
  today: number;
  onClose: () => void;
}

/** The live bills charged to a card, so a card's sheet says what will land on it; each opens the bill. Draws nothing when none is. */
function CardBills({ cardId, today, onClose }: CardBillsProps) {
  const { showOnPlan } = useRunwayUrlState();
  const emojiOf = useLiveEmojiResolver();
  const bills = useAppSelector((state) => selectBills(state, today));
  const payments = useAppSelector((state) => selectBillPayments(state, today));
  const [isAll, setIsAll] = useState(false);
  const onCard = bills.filter(
    ({ version }) => (version.payload.paidByCardId ?? null) === cardId,
  );
  if (onCard.length === 0) return null;
  const shown = isAll ? onCard : onCard.slice(0, SHOWN_BILLS);

  return (
    <ActionSection caption={AUTO_PAY_WORDS.cardBills}>
      <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
        {shown.map(({ item, version }) => {
          const payment =
            (payments[item.id] ?? []).find((entry) => entry.payOn >= today) ??
            null;
          const due =
            payment === null
              ? AUTO_PAY_WORDS.cardBillNoDue
              : AUTO_PAY_WORDS.cardBillLine(
                  formatNearDayUTC(payment.dueOn, today, formatDateOrdinalUTC),
                );
          return (
            <ItemRow
              key={item.id}
              logoItemId={item.id}
              name={version.payload.name}
              emoji={emojiOf(version.payload.emoji, version.payload.groupId)}
              detail={due}
              figure={payment === null ? null : formatCents(payment.totalCents)}
              ariaLabel={`${version.payload.name}. ${due}. Open`}
              onOpen={() => {
                onClose();
                void showOnPlan('bills', { itemId: item.id });
              }}
            />
          );
        })}
      </ul>
      {onCard.length > SHOWN_BILLS && (
        <ShowMoreButton isOpen={isAll} onClick={() => setIsAll(!isAll)}>
          {isAll
            ? AUTO_PAY_WORDS.cardBillsFewer
            : AUTO_PAY_WORDS.cardBillsMore(onCard.length)}
        </ShowMoreButton>
      )}
    </ActionSection>
  );
}

/** What a card row opens: what it waits for as the figure, then paying it off, changing it, archiving it and its history. */
function CardSheet({
  card: typedCard,
  onClose,
  onPay,
  onChange,
  startView = 'menu',
}: CardSheetProps) {
  const { user } = useAuth();
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const mask = useMaskedText();
  const cards = useAppSelector(selectAllCards);
  const card =
    useAppSelector(selectCardsWithBankDue).find(
      (entry) => entry.id === typedCard.id,
    ) ?? typedCard;
  const balances = useAppSelector(selectBalances);
  const [isArchiving, setIsArchiving] = useState(false);
  const [isLinking, setIsLinking] = useState(false);
  const [isChoosingKept, setIsChoosingKept] = useState(false);
  const reserveCents = balances.reserveByCard[card.id] ?? 0;
  const now = useNow(60_000);
  const today = todayAsUtcDate(now);
  const [view, setView] = useState<
    'menu' | 'history' | 'purchase' | 'archive' | 'moves'
  >(startView);
  const [heldChoice, setHeldChoice] = useState<HeldChoice | null>(null);
  const moveCloseRef = useRef<(() => void) | null>(null);
  const requestClose = () => (moveCloseRef.current ?? onClose)();
  const fee = card.annualFee ?? null;
  const isFeeOpen = useAppSelector((state) =>
    fee === null ? false : isFeeBillLive(state, fee.billId),
  );
  const feeHeldCents = isFeeOpen
    ? getFeeHeldCents(balances.assignedByItem, fee)
    : 0;
  const [purchaseId, setPurchaseId] = useState<string | null>(null);
  const name = getCardName(card, cards);
  const moves = useAppSelector((state) => state.runway.moves);
  const startDate = useAppSelector(
    (state) => state.runway.plan?.startDate ?? 0,
  );
  const bankDue = useAppSelector(selectBankDueByCard);
  const due = getCardDueNow(
    card,
    { [card.id]: reserveCents },
    moves,
    today,
    startDate,
    bankDue,
  );

  const linkedFact = useLinkedFact(card.linkId);
  const pendingCents = getCardPendingCents(
    useAppSelector(selectPendingByCard),
    card.id,
    reserveCents,
  );
  const bank = useAppSelector((state) =>
    card.linkId === null
      ? null
      : (state.runway.accountBalances.find((entry) => entry.id === card.id) ??
        null),
  );
  const bankName = useAppSelector((state) =>
    card.linkId === null
      ? null
      : (state.runway.links.find((link) => link.id === card.linkId)
          ?.institutionName ?? null),
  );
  const link = useAppSelector((state) =>
    card.linkId === null
      ? null
      : (state.runway.links.find((entry) => entry.id === card.linkId) ?? null),
  );
  const statement = useAppSelector((state) =>
    getLinkedStatement(state.runway, card),
  );
  const isDueFromBank = getBankDueDay(statement) !== null;
  const bankOwed = useAppSelector(selectBankOwedByCard)[card.id] ?? null;
  const isHeldForPayment = useAppSelector(selectStartedOut).some(
    (entry) => entry.cardId === card.id,
  );
  const isDueShown = bankOwed === null || reserveCents > 0;
  const sharing = useBankSharing(card.id, card.linkId);
  const bankUpdated =
    bank === null || sharing.isNotShared
      ? null
      : describeBankUpdated(bank.asOf, now);
  const fromAt = bank?.asOf ?? sharing.sharing?.seenAt ?? null;
  const isDueWarning =
    reserveCents >= 0 &&
    isDueShown &&
    isCardDueSoon(card, reserveCents, today, due);
  const dueSourceHelp =
    isDueFromBank && isDueShown && reserveCents >= 0
      ? {
          title: CARD_WORDS.dueFromBankTitle,
          body: (
            <p>
              {CARD_WORDS.dueFromBankBody(bankName || LINK_WORDS.fallbackBank)}
            </p>
          ),
        }
      : null;
  const notSharedFact =
    sharing.isNotShared && fromAt !== null
      ? LINK_WORDS.lastUpdated(formatDateOrdinal(fromAt))
      : null;

  const archive = async (choice: HeldChoice | null) => {
    if (!user || isArchiving) return;
    const feeResult = getFeePlan(store.getState(), {
      cardId: card.id,
      cardName: name,
      before: fee,
      after: null,
      heldChoice: choice,
      today,
    });
    if (feeResult.kind === 'loading') {
      addToast({ title: CARD_FEE_WORDS.loading, type: 'error' });
      return;
    }
    setIsArchiving(true);
    try {
      await archiveCard(
        user.uid,
        await getRunwayEncryption(user.uid),
        card.id,
        CARD_WORDS.changeArchived(name),
        feeResult.plan,
      );
      addToast({ title: CARD_WORDS.archived(name), type: 'success' });
      onClose();
    } catch (error) {
      addToast({
        title: CARD_WORDS.archiveFailed,
        description: getErrorMessage(error, CARD_WORDS.failed),
        type: 'error',
      });
      setIsArchiving(false);
    }
  };

  const handleArchive = async () => {
    if (!user || isArchiving) return;
    if (feeHeldCents > 0) {
      setHeldChoice(null);
      setView('archive');
      return;
    }
    const isConfirmed = await confirm({
      title: CARD_WORDS.archiveConfirmTitle(name),
      message:
        reserveCents > 0
          ? mask(CARD_WORDS.archiveWaitingText(formatCents(reserveCents)))
          : CARD_WORDS.archiveSub,
      confirmText: CARD_WORDS.archiveConfirmText,
    });
    if (!isConfirmed) return;
    await archive(null);
  };

  if (isLinking) {
    return (
      <LinkBankScreen
        startedFrom={{ target: 'card', id: card.id }}
        onClose={() => setIsLinking(false)}
      />
    );
  }

  if (isChoosingKept) {
    return <HeldInPromptScreen onClose={() => setIsChoosingKept(false)} />;
  }

  if (view === 'purchase' && purchaseId !== null) {
    return (
      <PurchaseScreen
        key={purchaseId}
        purchaseId={purchaseId}
        onOpen={setPurchaseId}
        onClose={() => setView('history')}
      />
    );
  }

  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={requestClose}
      title={name}
      actions={<ValuesEyeButton />}
    >
      {view === 'moves' && due !== null ? (
        <CardMoveView
          cardId={card.id}
          dueOn={due.dueOn}
          today={today}
          minimumCents={getMinimumDue(
            statement,
            getMinimumDueOn(card, due, today),
          )}
          statementCents={
            statement?.dueOn === due.dueOn &&
            (statement.statementCents ?? 0) > 0
              ? statement.statementCents
              : null
          }
          onBack={startView === 'moves' ? onClose : () => setView('menu')}
          onClose={onClose}
          onChooseKept={() => setIsChoosingKept(true)}
          closeRef={moveCloseRef}
        />
      ) : view === 'archive' ? (
        <div className='space-y-4'>
          <BackLink onBack={() => setView('menu')} />
          <ActionTitle>{CARD_FEE_WORDS.archiveTitle(name)}</ActionTitle>
          {reserveCents > 0 && (
            <p className='text-muted-foreground text-sm'>
              {mask(CARD_WORDS.archiveWaitingText(formatCents(reserveCents)))}
            </p>
          )}
          <ActionSection
            caption={mask(
              CARD_FEE_WORDS.heldCaption(formatCents(feeHeldCents)),
            )}
          >
            <HeldChoiceList
              value={heldChoice}
              onChange={setHeldChoice}
              freeBody={CARD_FEE_WORDS.heldFreeBody}
              keepBody={HELD_WORDS.keepBody}
            />
          </ActionSection>
          <Button
            type='button'
            className='w-full'
            loading={isArchiving}
            disabled={heldChoice === null || isArchiving}
            onClick={() => void archive(heldChoice)}
          >
            {CARD_FEE_WORDS.archiveDo}
          </Button>
          {heldChoice === null && (
            <p className='text-muted-foreground text-center text-xs'>
              {CARD_FEE_WORDS.needsHeld}
            </p>
          )}
        </div>
      ) : view === 'history' ? (
        <div className='space-y-4'>
          <BackHeading
            onBack={startView === 'history' ? onClose : () => setView('menu')}
            title={CARD_WORDS.historyTitle}
          />
          <CardHistoryView
            cardId={card.id}
            cardName={name}
            onOpenPurchase={(id) => {
              setPurchaseId(id);
              setView('purchase');
            }}
          />
        </div>
      ) : (
        <div className='space-y-4 [@media(max-height:599px)]:space-y-2.5'>
          <SheetHead
            label={
              reserveCents > 0 ? CARD_WORDS.reserveLabel : CARD_WORDS.allPaid
            }
            figure={formatCents(Math.max(0, reserveCents - pendingCents))}
            fact={[
              reserveCents < 0
                ? mask(CARD_WORDS.paidAhead(formatCents(-reserveCents)))
                : isDueShown && !isDueWarning
                  ? describeCardDue(card, today, due)
                  : null,
              pendingCents > 0
                ? CARD_WORDS.pendingAmount(formatCents(pendingCents))
                : null,
              notSharedFact ??
                bankUpdated?.text.replace(/ /g, '\u00a0') ??
                linkedFact,
            ]
              .filter(Boolean)
              .join(' \u00b7 ')}
            isFactFresh={bankUpdated?.isFresh ?? false}
            factHelp={isDueWarning ? null : dueSourceHelp}
            warning={isDueWarning ? describeCardDue(card, today, due) : null}
            warningHelp={dueSourceHelp}
          />
          {due !== null && (
            <CardMoveDoor
              cardId={card.id}
              dueOn={due.dueOn}
              onOpen={() => setView('moves')}
            />
          )}
          {card.linkId !== null && sharing.isNotShared && (
            <NotSharedNotice
              kind='card'
              name={getCardOwnName(card, cards)}
              linkId={card.linkId}
              bank={bankName ?? ''}
              stoppedAt={sharing.sharing?.stoppedAt ?? null}
              isBusy={isArchiving}
              onClosed={() => void handleArchive()}
            />
          )}
          {bank?.hasInstantBalance === true && !sharing.isNotShared && (
            <HelpTip
              title={CARD_WORDS.autoCheckTitle}
              badgeLabel={CARD_WORDS.autoCheckChip}
            >
              <p>{CARD_WORDS.autoCheck(bankName ?? LINK_WORDS.fallbackBank)}</p>
            </HelpTip>
          )}
          <Button
            type='button'
            variant={reserveCents > 0 ? 'primary' : 'secondary'}
            className='w-full'
            onClick={onPay}
          >
            {bankOwed === null
              ? CARD_WORDS.payOffShort
              : STARTED_PAYMENT_WORDS.action}
          </Button>
          {bankOwed !== null && (
            <StartedPaymentRows
              waiting={bankOwed.waiting}
              landed={isHeldForPayment ? bankOwed.landedNotLeft : []}
              today={today}
            />
          )}
          <ActionGroup>
            <LinkToBankRow
              linkId={card.linkId}
              isNotShared={sharing.isNotShared}
              onOpen={() => setIsLinking(true)}
            />
            <ActionRow
              isGrouped
              hasChevron
              icon={<Pencil />}
              label={CARD_WORDS.change}
              onClick={onChange}
            />
            {card.archivedAt === null && (
              <ActionRow
                isGrouped
                icon={<Archive />}
                label={CARD_WORDS.archive}
                isDisabled={isArchiving}
                onClick={() => void handleArchive()}
              />
            )}
            <ActionRow
              isGrouped
              hasChevron
              icon={<History />}
              label={CARD_WORDS.historyTitle}
              onClick={() => setView('history')}
            />
          </ActionGroup>
          <BankDataDebug
            targetId={card.id}
            name={getCardOwnName(card, cards)}
            linkId={card.linkId}
          />
          <CardStatementSection
            card={card}
            link={link}
            statement={statement}
            today={today}
          />
          <CardBills cardId={card.id} today={today} onClose={onClose} />
        </div>
      )}
    </FormSheet>
  );
}

export default CardSheet;
