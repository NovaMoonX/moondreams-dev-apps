import { useState } from 'react';
import { ArrowLeftRight, CreditCard, Undo2 } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import CodeChip from '@/components/CodeChip';
import FloatingAction from '@/components/FloatingAction';
import SectionDivider from '@/components/SectionDivider';
import ActionRow from '@/components/ActionRow';
import FormSheet from '@/components/FormSheet';
import Subview from '@/components/Subview';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAuth } from '@/hooks/useAuth';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import BankBadge from '@apps/runway/components/BankBadge';
import HopRoute from '@apps/runway/components/HopRoute';
import MoveMoneySheet from '@apps/runway/components/MoveMoneySheet';
import ItemRow from '@apps/runway/components/ItemRow';
import LeaveOutRow from '@apps/runway/components/LeaveOutRow';
import PairOffer from '@apps/runway/components/PairOffer';
import SheetHead from '@apps/runway/components/SheetHead';
import {
  MOVE_MONEY_WORDS,
  MOVE_TODO_WORDS,
  NEEDS_HOME_WORDS,
  PAIR_WORDS,
} from '@apps/runway/constants';
import type { HolderMoveTodo } from '@apps/runway/engine/holderMoves';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useUndoTransfer } from '@apps/runway/hooks/useUndoTransfer';
import { getAccountMoveName } from '@apps/runway/utils/accountText';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectHolderMoveTodos } from '@apps/runway/store/selectors/holderMoveSelectors';
import { useUnpairAccounts } from '@apps/runway/hooks/useBankMatch';
import {
  selectAccountPairs,
  selectAllCards,
  selectWaitingBankMoves,
  type AccountPairEntry,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenAccount, OpenPurchase } from '@apps/runway/types';
import { getCardNamer, getPairSideName } from '@apps/runway/engine/pairing';

interface AccountMovesScreenProps {
  onClose: () => void;
}

const useNames = () => {
  const accounts = useAppSelector((state) => state.runway.accounts);
  const cardNameOf = getCardNamer(useAppSelector(selectAllCards));
  return ({ out, into, kind }: AccountPairEntry) => {
    const from = getPairSideName(out, accounts, cardNameOf);
    const to = getPairSideName(into, accounts, cardNameOf);
    return {
      from,
      to,
      title:
        kind === 'cardPayment'
          ? PAIR_WORDS.cardPaymentRow(to)
          : PAIR_WORDS.rowName(from, to),
      text:
        kind === 'cardPayment'
          ? PAIR_WORDS.sheetCardPayment(from, to)
          : PAIR_WORDS.sheetTransfer(from, to),
    };
  };
};

function PairSheet({
  pair,
  onClose,
}: {
  pair: AccountPairEntry;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const namesOf = useNames();
  const unpairPair = useUnpairAccounts();
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { title, text } = namesOf(pair);

  const unpair = async () => {
    if (!user || isBusy) return;
    setIsBusy(true);
    setError(null);
    try {
      await unpairPair(user.uid, pair);
      onClose();
    } catch (unpairError) {
      setError(getErrorMessage(unpairError, PAIR_WORDS.unpairFailed));
      setIsBusy(false);
    }
  };

  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={onClose}
      title={title}
      actions={<ValuesEyeButton />}
    >
      <div className='space-y-4 pb-4'>
        <SheetHead
          label={PAIR_WORDS.screenTitle}
          figure={formatCents(pair.out.amountCents)}
          fact={formatDateOrdinalUTC(pair.out.date)}
        />
        <p className='text-muted-foreground text-sm'>{text}</p>
        <ActionGroup isRoomy>
          <ActionRow
            isGrouped
            isRoomy
            icon={<Undo2 />}
            label={PAIR_WORDS.unpair}
            subtitle={error ?? PAIR_WORDS.unpairSub}
            isDisabled={isBusy}
            onClick={() => void unpair()}
          />
        </ActionGroup>
      </div>
    </FormSheet>
  );
}

const useTodoNames = () => {
  const accounts = useAppSelector((state) => state.runway.accounts);
  const nameOf = (id: string) => {
    const account = accounts.find((entry) => entry.id === id);
    return account ? getAccountMoveName(account, accounts) : '';
  };
  return { accounts: accounts as readonly OpenAccount[], nameOf };
};

/** A bank transfer a move between two accounts still needs: its code, the two accounts, and taking the move back. */
function TodoSheet({
  todo,
  onClose,
}: {
  todo: HolderMoveTodo;
  onClose: () => void;
}) {
  const { accounts, nameOf } = useTodoNames();
  const undoMove = useUndoTransfer();
  const mask = useMaskedText();
  const isLink = useAppSelector(selectLevel) === 'link';
  const [isBusy, setIsBusy] = useState(false);
  // Built from the move itself: the change log is read only while it is open, and only for its window.
  const undoInput = useAppSelector((state) => {
    const move = state.runway.moves.find((entry) => entry.id === todo.moveId);
    const isTakenBack = state.runway.moves.some(
      (entry) => entry.reversesMoveId === todo.moveId,
    );
    if (move?.kind !== 'transfer' || move.reversesMoveId || isTakenBack) {
      return null;
    }
    return move;
  });
  const amount = formatCents(todo.cents);
  const undo = async () => {
    if (undoInput === null || isBusy) return;
    setIsBusy(true);
    const { payload } = undoInput;
    const isUndone = await undoMove({
      moveId: undoInput.id,
      date: undoInput.date,
      fromId: payload.fromId,
      toId: payload.toId,
      cents: payload.cents,
      note: payload.note,
      isOutside: payload.isOutside,
      route: payload.route ?? null,
      undoText: MOVE_MONEY_WORDS.takenBack(
        amount,
        nameOf(todo.route.fromAccountId),
        nameOf(todo.route.toAccountId),
      ),
      bill: null,
      cost: null,
    });
    if (isUndone) onClose();
    else setIsBusy(false);
  };
  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={onClose}
      title={mask(MOVE_MONEY_WORDS.todoSheetTitle(amount))}
      actions={<ValuesEyeButton />}
    >
      <div className='space-y-4 pb-4'>
        <HopRoute
          isStrong
          fromAccountId={todo.route.fromAccountId}
          fromName={nameOf(todo.route.fromAccountId)}
          toAccountId={todo.route.toAccountId}
          toName={nameOf(todo.route.toAccountId)}
          accounts={accounts}
        />
        <p className='text-muted-foreground text-sm'>
          {formatDateOrdinalUTC(todo.date)}
          {todo.reached !== null &&
            ` · ${MOVE_MONEY_WORDS.reached(nameOf(todo.route.toAccountId))}`}
        </p>
        {todo.code === null ? (
          <p className='text-muted-foreground text-sm'>
            {MOVE_MONEY_WORDS.todoNoCodeHelp}
          </p>
        ) : (
          <>
            <div className='border-border bg-card space-y-2 rounded-2xl border p-3'>
              <span className='text-muted-foreground block text-sm'>
                {MOVE_MONEY_WORDS.todoCodeHelp}
              </span>
              <CodeChip code={todo.code} isLarge />
            </div>
            <p className='text-muted-foreground text-sm'>
              {isLink
                ? MOVE_TODO_WORDS.todoClearsLink
                : MOVE_TODO_WORDS.todoClears}
            </p>
          </>
        )}
        {undoInput !== null && (
          <ActionGroup isRoomy>
            <ActionRow
              isGrouped
              isRoomy
              icon={<Undo2 />}
              label={MOVE_MONEY_WORDS.todoUndo}
              subtitle={
                todo.reached === null
                  ? MOVE_MONEY_WORDS.todoUndoSub
                  : MOVE_MONEY_WORDS.todoUndoReachedSub
              }
              isDisabled={isBusy}
              onClick={() => void undo()}
            />
          </ActionGroup>
        )}
      </div>
    </FormSheet>
  );
}

/** The bank transfers this account's moves still need, newest first; a reached one says where it landed. */
function TodoList({ todos }: { todos: readonly HolderMoveTodo[] }) {
  const { accounts, nameOf } = useTodoNames();
  const mask = useMaskedText();
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = todos.find((todo) => todo.moveId === openId) ?? null;
  return (
    <div className='space-y-2'>
      <SectionDivider label={MOVE_MONEY_WORDS.todoTitle} />
      <p className='text-muted-foreground text-sm'>
        {MOVE_MONEY_WORDS.todoIntro}
      </p>
      <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
        {todos.map((todo) => {
          const amount = formatCents(todo.cents);
          const from = nameOf(todo.route.fromAccountId);
          const to = nameOf(todo.route.toAccountId);
          const day = formatDateOrdinalUTC(todo.date);
          return (
            <li key={todo.moveId}>
              <ul>
                <ItemRow
                  name={mask(amount)}
                  leading={
                    <span
                      className='border-border bg-accent text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl border'
                      aria-hidden='true'
                    >
                      <ArrowLeftRight className='h-4 w-4' />
                    </span>
                  }
                  detailNode={
                    <span className='block space-y-0.5'>
                      <HopRoute
                        isOneLine
                        fromAccountId={todo.route.fromAccountId}
                        fromName={from}
                        toAccountId={todo.route.toAccountId}
                        toName={to}
                        accounts={accounts}
                      />
                      <span className='text-muted-foreground block text-sm'>
                        {todo.reached === null
                          ? day
                          : `${day} · ${MOVE_MONEY_WORDS.reached(to)}`}
                      </span>
                    </span>
                  }
                  ariaLabel={mask(
                    MOVE_MONEY_WORDS.todoRowAria(
                      amount,
                      `${from} to ${to}`,
                      todo.code,
                    ),
                  )}
                  onOpen={() => setOpenId(todo.moveId)}
                />
                <li className='pr-3 pb-2.5 pl-15'>
                  {todo.code === null ? (
                    <span className='text-muted-foreground block text-[13px] leading-4'>
                      {MOVE_MONEY_WORDS.todoNoCodeRow}
                    </span>
                  ) : (
                    <CodeChip code={todo.code} />
                  )}
                </li>
              </ul>
            </li>
          );
        })}
      </ul>
      {opened !== null && (
        <TodoSheet
          key={opened.moveId}
          todo={opened}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}

const isCardPaymentKind = (purchase: OpenPurchase) =>
  purchase.category === 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT';

const formatSigned = (cents: number) =>
  cents < 0 ? `+${formatCents(-cents)}` : formatCents(cents);

const useSideName = () => {
  const accounts = useAppSelector((state) => state.runway.accounts);
  const cardNameOf = getCardNamer(useAppSelector(selectAllCards));
  return (purchase: OpenPurchase) =>
    getPairSideName(purchase, accounts, cardNameOf);
};

/** A move's mark: the card it pays (a card payment) or the account it leaves, as that bank's logo; an icon when neither is known. */
function MoveMark({
  purchases,
  isCardPayment,
}: {
  purchases: readonly OpenPurchase[];
  isCardPayment: boolean;
}) {
  const cards = useAppSelector((state) => state.runway.cards);
  const accounts = useAppSelector((state) => state.runway.accounts);
  const card = isCardPayment
    ? cards.find((entry) =>
        purchases.some((purchase) => purchase.paidByCardId === entry.id),
      )
    : undefined;
  const account = accounts.find((entry) => entry.id === purchases[0].accountId);
  if (card) return <BankBadge name={card.issuer} linkId={card.linkId} />;
  if (account)
    return <BankBadge name={account.institution} linkId={account.linkId} />;
  return (
    <span
      className='border-border bg-accent text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl border'
      aria-hidden='true'
    >
      {isCardPayment ? (
        <CreditCard className='h-4 w-4' />
      ) : (
        <ArrowLeftRight className='h-4 w-4' />
      )}
    </span>
  );
}

const getMoveTitle = (purchase: OpenPurchase) =>
  purchase.label?.trim() ||
  purchase.merchant?.trim() ||
  purchase.bankName?.trim() ||
  PAIR_WORDS.screenTitle;

/** A card payment or move the bank flagged that is not paired yet: pair it with its other side, say it is spending, or say the other side is an account Runway doesn't see. */
function WaitingMoveSheet({
  purchase,
  onClose,
}: {
  purchase: OpenPurchase;
  onClose: () => void;
}) {
  const sideName = useSideName();
  const isOut = purchase.amountCents > 0;
  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={onClose}
      title={getMoveTitle(purchase)}
      actions={<ValuesEyeButton />}
    >
      <div className='space-y-4 pb-4'>
        <SheetHead
          label={
            isCardPaymentKind(purchase)
              ? PAIR_WORDS.waitingCardPayment
              : PAIR_WORDS.waitingTransfer
          }
          figure={formatSigned(purchase.amountCents)}
          fact={`${formatDateOrdinalUTC(purchase.date)} · ${sideName(purchase)}`}
        />
        <PairOffer purchase={purchase} onDone={onClose}>
          <ActionGroup isRoomy>
            {isOut && (
              <LeaveOutRow
                purchase={purchase}
                onDone={onClose}
                isKeepFree
                label={PAIR_WORDS.isSpending}
                subtitle={PAIR_WORDS.isSpendingSub}
              />
            )}
            <LeaveOutRow
              purchase={purchase}
              onDone={onClose}
              label={isOut ? undefined : NEEDS_HOME_WORDS.unseenIn}
            />
          </ActionGroup>
        </PairOffer>
      </div>
    </FormSheet>
  );
}

/** Every pair of purchases Runway recorded as a move between the person's own accounts, newest first, each opening a sheet where it can be sent back to Needs a home. */
function AccountMovesScreen({ onClose }: AccountMovesScreenProps) {
  const pairs = useAppSelector(selectAccountPairs);
  const waiting = useAppSelector(selectWaitingBankMoves);
  const todos = useAppSelector(selectHolderMoveTodos);
  const [isMoving, setIsMoving] = useState(false);
  const namesOf = useNames();
  const sideName = useSideName();
  const [openId, setOpenId] = useState<string | null>(null);
  const [waitingId, setWaitingId] = useState<string | null>(null);
  const opened = pairs.find((pair) => pair.out.id === openId) ?? null;
  const openedWaiting =
    waiting.find((purchase) => purchase.id === waitingId) ?? null;

  return (
    <Subview
      title={PAIR_WORDS.screenTitle}
      onClose={onClose}
      headerAction={<ValuesEyeButton />}
    >
      <div className='space-y-4'>
        {todos.length > 0 && <TodoList todos={todos} />}
        {waiting.length > 0 && (
          <div className='space-y-2'>
            <SectionDivider label={PAIR_WORDS.waitingTitle} />
            <p className='text-muted-foreground text-sm'>
              {PAIR_WORDS.waitingIntro}
            </p>
            <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
              {waiting.map((purchase) => {
                const title = getMoveTitle(purchase);
                const detail = `${formatDateOrdinalUTC(purchase.date)} · ${sideName(purchase)}`;
                const figure = formatSigned(purchase.amountCents);
                return (
                  <ItemRow
                    key={purchase.id}
                    name={title}
                    leading={
                      <MoveMark
                        purchases={[purchase]}
                        isCardPayment={isCardPaymentKind(purchase)}
                      />
                    }
                    detail={detail}
                    figure={figure}
                    ariaLabel={`${title}, ${figure}, ${detail}. Open`}
                    onOpen={() => setWaitingId(purchase.id)}
                  />
                );
              })}
            </ul>
          </div>
        )}
        {waiting.length > 0 && pairs.length > 0 && (
          <SectionDivider label={PAIR_WORDS.pairedTitle} />
        )}
        {pairs.length === 0 ? (
          waiting.length === 0 &&
          todos.length === 0 && (
            <p className='text-muted-foreground text-sm'>{PAIR_WORDS.empty}</p>
          )
        ) : (
          <>
            <p className='text-muted-foreground text-sm'>
              {PAIR_WORDS.screenIntro}
            </p>
            <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
              {pairs.map((pair) => {
                const { from, title } = namesOf(pair);
                const detail = [
                  formatDateOrdinalUTC(pair.out.date),
                  ...(pair.kind === 'cardPayment' ? [from] : []),
                ].join(' · ');
                const figure = formatCents(pair.out.amountCents);
                return (
                  <ItemRow
                    key={pair.out.id}
                    name={title}
                    leading={
                      <MoveMark
                        purchases={[pair.out, pair.into]}
                        isCardPayment={pair.kind === 'cardPayment'}
                      />
                    }
                    detail={detail}
                    figure={figure}
                    ariaLabel={`${title}, ${figure}, ${detail}. Open`}
                    onOpen={() => setOpenId(pair.out.id)}
                  />
                );
              })}
            </ul>
          </>
        )}
      </div>
      <FloatingAction
        isInSubview
        label={MOVE_MONEY_WORDS.title}
        icon={<ArrowLeftRight className='h-5 w-5' aria-hidden='true' />}
        onClick={() => setIsMoving(true)}
      />
      {isMoving && <MoveMoneySheet onClose={() => setIsMoving(false)} />}
      {openedWaiting !== null && (
        <WaitingMoveSheet
          key={openedWaiting.id}
          purchase={openedWaiting}
          onClose={() => setWaitingId(null)}
        />
      )}
      {opened !== null && (
        <PairSheet
          key={opened.out.id}
          pair={opened}
          onClose={() => setOpenId(null)}
        />
      )}
    </Subview>
  );
}

export default AccountMovesScreen;
