import { Fragment, useState } from 'react';
import { ArrowLeftRight, Undo2 } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import CodeChip from '@/components/CodeChip';
import SectionDivider from '@/components/SectionDivider';
import { useNow } from '@/hooks/useNow';
import ActionRow from '@/components/ActionRow';
import FormSheet from '@/components/FormSheet';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import HopRoute from '@apps/runway/components/HopRoute';
import CountAgainRow from '@apps/runway/components/CountAgainRow';
import ItemRow from '@apps/runway/components/ItemRow';
import LeaveOutRow from '@apps/runway/components/LeaveOutRow';
import PairOffer from '@apps/runway/components/PairOffer';
import PairSheet, { MoveMark } from '@apps/runway/components/PairSheet';
import SheetHead from '@apps/runway/components/SheetHead';
import {
  MOVE_MONEY_WORDS,
  MOVE_TODO_WORDS,
  NEEDS_HOME_WORDS,
  PAIR_WORDS,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import type { HolderMoveTodo } from '@apps/runway/engine/holderMoves';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useAccountMoveEntries } from '@apps/runway/hooks/useAccountMoveEntries';
import { useUndoTransfer } from '@apps/runway/hooks/useUndoTransfer';
import { getAccountMoveName } from '@apps/runway/utils/accountText';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { usePairNames } from '@apps/runway/hooks/usePairNames';
import {
  isLongUnmatched,
  selectAllCards,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { OpenAccount, OpenPurchase } from '@apps/runway/types';
import { getCardNamer, getPairSideName } from '@apps/runway/engine/pairing';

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
            {MOVE_MONEY_WORDS.noCode}
          </p>
        ) : (
          <>
            <div className='border-border bg-card space-y-2 rounded-2xl border p-3'>
              <span className='text-muted-foreground block text-sm'>
                {MOVE_MONEY_WORDS.codeHelp}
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
                      {MOVE_MONEY_WORDS.noCode}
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

const getMoveTitle = (purchase: OpenPurchase) => {
  const own = purchase.label?.trim();
  if (own) return own;
  if (isCardPaymentKind(purchase)) return PAIR_WORDS.cardPayment;
  const merchant = purchase.merchant?.trim();
  if (merchant) return merchant;
  return purchase.amountCents > 0 ? PAIR_WORDS.moneyOut : PAIR_WORDS.moneyIn;
};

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
  const bankText = purchase.bankName?.trim() || purchase.merchant?.trim();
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
          secondFact={bankText ?? null}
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

function MarkedMoveSheet({
  purchase,
  onClose,
}: {
  purchase: OpenPurchase;
  onClose: () => void;
}) {
  const sideName = useSideName();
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
          label={PAIR_WORDS.markedTitle}
          figure={formatSigned(purchase.amountCents)}
          fact={`${formatDateOrdinalUTC(purchase.date)} · ${sideName(purchase)}`}
          secondFact={purchase.bankName?.trim() || purchase.merchant || null}
        />
        <ActionGroup isRoomy>
          <CountAgainRow purchase={purchase} onDone={onClose} />
        </ActionGroup>
      </div>
    </FormSheet>
  );
}

/** The accounts' moves: transfers still to make, sides waiting to pair, pairs and charges marked as a move, for every account or only one. */
export function AccountMoveList({ accountId }: { accountId?: string }) {
  const { todos, waiting, pairs, marked } = useAccountMoveEntries(accountId);
  const namesOf = usePairNames();
  const sideName = useSideName();
  const [openId, setOpenId] = useState<string | null>(null);
  const [waitingId, setWaitingId] = useState<string | null>(null);
  const opened = pairs.find((pair) => pair.out.id === openId) ?? null;
  const [markedId, setMarkedId] = useState<string | null>(null);
  const openedMarked =
    marked.find((purchase) => purchase.id === markedId) ?? null;
  const openedWaiting =
    waiting.find((purchase) => purchase.id === waitingId) ?? null;
  const today = todayAsUtcDate(useNow(60_000));
  const waitingGroups = [
    {
      label: PAIR_WORDS.longWaitingTitle,
      rows: waiting.filter((purchase) => isLongUnmatched(purchase, today)),
      isAfterTodos: false,
    },
    {
      label: PAIR_WORDS.waitingTitle,
      rows: waiting.filter((purchase) => !isLongUnmatched(purchase, today)),
      isAfterTodos: true,
    },
  ];

  return (
    <>
      <div className='space-y-4'>
        {waitingGroups.map((group) => (
          <Fragment key={group.label}>
            {group.isAfterTodos && todos.length > 0 && (
              <TodoList todos={todos} />
            )}
            {group.rows.length > 0 && (
              <div className='space-y-2'>
                <SectionDivider label={group.label} />
                <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                  {group.rows.map((purchase) => {
                    const title = getMoveTitle(purchase);
                    const detail = `${formatDateOrdinalUTC(purchase.date)} · ${sideName(purchase)}`;
                    const figure = formatSigned(purchase.amountCents);
                    return (
                      <ItemRow
                        key={purchase.id}
                        name={title}
                        nameLines={3}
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
          </Fragment>
        ))}
        {waiting.length > 0 && pairs.length > 0 && (
          <SectionDivider label={PAIR_WORDS.pairedTitle} />
        )}
        {pairs.length === 0 ? (
          waiting.length === 0 &&
          marked.length === 0 &&
          todos.length === 0 && (
            <p className='text-muted-foreground text-sm'>{PAIR_WORDS.empty}</p>
          )
        ) : (
          <>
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
                    nameLines={3}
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
        {marked.length > 0 && (
          <div className='space-y-2'>
            <SectionDivider label={PAIR_WORDS.markedTitle} />
            <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
              {marked.map((purchase) => {
                const title = getMoveTitle(purchase);
                const detail = `${formatDateOrdinalUTC(purchase.date)} · ${sideName(purchase)}`;
                const figure = formatSigned(purchase.amountCents);
                return (
                  <ItemRow
                    key={purchase.id}
                    name={title}
                    nameLines={3}
                    leading={
                      <MoveMark
                        purchases={[purchase]}
                        isCardPayment={isCardPaymentKind(purchase)}
                      />
                    }
                    detail={detail}
                    figure={figure}
                    ariaLabel={`${title}, ${figure}, ${detail}. Open`}
                    onOpen={() => setMarkedId(purchase.id)}
                  />
                );
              })}
            </ul>
          </div>
        )}
      </div>
      {openedMarked !== null && (
        <MarkedMoveSheet
          key={openedMarked.id}
          purchase={openedMarked}
          onClose={() => setMarkedId(null)}
        />
      )}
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
    </>
  );
}
