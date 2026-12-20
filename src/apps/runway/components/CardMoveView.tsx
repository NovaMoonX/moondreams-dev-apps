import { useState, type RefObject } from 'react';
import { BellRing, Check, ChevronRight, Landmark } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import ActionRow from '@/components/ActionRow';
import BackHeading from '@/components/BackHeading';
import BackLink from '@/components/BackLink';
import CodeChip from '@/components/CodeChip';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useAppSelector } from '@/store';
import useNow from '@/hooks/useNow';
import {
  formatDateOrdinalUTC,
  formatNearDayUTC,
  formatTimeAgo,
} from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { ActionTitle } from '@apps/runway/components/ActionSection';
import CardMoveAmountView from '@apps/runway/components/CardMoveAmountView';
import HopRoute from '@apps/runway/components/HopRoute';
import { getCardMoveCode } from '@apps/runway/engine/cardMoveCodes';
import {
  ACCOUNT_MOVE_WORDS,
  CARD_MOVE_WORDS,
  MOVE_MONEY_WORDS,
} from '@apps/runway/constants';
import { useCardMoveWrites } from '@apps/runway/hooks/useCardMoveWrites';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useOpenCardMoves } from '@apps/runway/hooks/useOpenCardMoves';
import HeldInPromptScreen from '@apps/runway/screens/link/HeldInPromptScreen';
import type { CardMoveRow } from '@apps/runway/store/selectors/cardMoveSelectors';
import {
  selectAccounts,
  selectUnheldIds,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { Cents, DateOnly, OpenAccount } from '@apps/runway/types';
import { getAccountMoveName } from '@apps/runway/utils/accountText';
import { describeMoveEnvelopes } from '@apps/runway/utils/cardMoveText';

type Step =
  | { kind: 'list' }
  | { kind: 'amount'; row: CardMoveRow }
  | { kind: 'taken'; id: string };

interface CardMoveViewProps {
  cardId: string;
  dueOn: DateOnly;
  today: DateOnly;
  minimumCents: Cents | null;
  statementCents: Cents | null;
  onBack: () => void;
  onClose: () => void;
  /** Filled with the amount step's guarded close while it is open, for the sheet's own close. */
  closeRef: RefObject<(() => void) | null>;
}

const describeFor = (row: CardMoveRow) =>
  row.envelopes.length === 0
    ? CARD_MOVE_WORDS.forCard
    : CARD_MOVE_WORDS.forEnvelopes(
        describeMoveEnvelopes(row.envelopes, row.hasOther),
      );

function Route({
  fromId,
  toId,
  accounts,
  isStrong = false,
}: {
  fromId: string;
  toId: string;
  accounts: readonly OpenAccount[];
  isStrong?: boolean;
}) {
  const nameOf = (id: string) => {
    const account = accounts.find((entry) => entry.id === id);
    return account ? getAccountMoveName(account, accounts) : '';
  };
  return (
    <HopRoute
      fromAccountId={fromId}
      fromName={nameOf(fromId)}
      toAccountId={toId}
      toName={nameOf(toId)}
      accounts={accounts}
      isStrong={isStrong}
    />
  );
}

const MOVED_SHOWN = 3;

/** One line inside a route's card: what is left to move, or one recorded move; a line with nothing behind it draws no chevron. */
function MoveLine({
  title,
  detail,
  isStrong = false,
  onOpen,
}: {
  title: string;
  detail: string;
  isStrong?: boolean;
  onOpen?: () => void;
}) {
  const words = (
    <span className='min-w-0 flex-1 text-left'>
      <span
        className={join(
          'text-foreground block text-[15px] leading-5',
          isStrong && 'font-medium',
        )}
      >
        {title}
      </span>
      <span className='text-muted-foreground block text-[13px] leading-4'>
        <span className='line-clamp-2'>{detail}</span>
      </span>
    </span>
  );
  if (!onOpen) {
    return <div className='flex min-h-11 items-center px-3 py-2'>{words}</div>;
  }
  return (
    <Button
      type='button'
      variant='tertiary'
      className='hover:bg-muted/60 h-auto min-h-11 w-full justify-start gap-3 rounded-none px-3! py-2 font-normal whitespace-normal'
      onClick={onOpen}
    >
      {words}
      <ChevronRight
        className='text-muted-foreground size-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

/** A card's payment moves, swapped into its sheet: each move still open, what was recorded so far, and the way to say that is enough for now. Runway moves nothing: the person moves the money and records it here, in as many goes as they like. */
function CardMoveView({
  cardId,
  dueOn,
  today,
  minimumCents,
  statementCents,
  onBack,
  onClose,
  closeRef,
}: CardMoveViewProps) {
  const { open, moved, isDone, landed } = useOpenCardMoves(cardId, dueOn);
  const accounts = useAppSelector(selectAccounts);
  const unheldIds = useAppSelector((state) => selectUnheldIds(state, today));
  const now = useNow();
  const mask = useMaskedText();
  const writes = useCardMoveWrites();
  const [step, setStep] = useState<Step>({ kind: 'list' });
  const [isChoosingKept, setIsChoosingKept] = useState(false);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  const amountRow =
    step.kind === 'amount'
      ? (open.find(
          (row) =>
            row.fromAccountId === step.row.fromAccountId &&
            row.toAccountId === step.row.toAccountId,
        ) ?? step.row)
      : undefined;
  const takenRecord =
    step.kind === 'taken'
      ? moved.find((record) => record.id === step.id)
      : undefined;
  const toList = () => setStep({ kind: 'list' });

  if (amountRow) {
    return (
      <CardMoveAmountView
        row={amountRow}
        dueOn={dueOn}
        today={today}
        accounts={accounts}
        minimumCents={minimumCents}
        statementCents={statementCents}
        onBack={toList}
        onClose={onClose}
        closeRef={closeRef}
      />
    );
  }
  if (takenRecord) {
    const amount = mask(formatCents(takenRecord.cents));
    return (
      <div className='flex flex-1 flex-col gap-3 [&_.form-footer]:mt-auto'>
        <BackLink onBack={toList} />
        <ActionTitle>{CARD_MOVE_WORDS.takeBackTitle}</ActionTitle>
        <Route
          fromId={takenRecord.fromAccountId}
          toId={takenRecord.toAccountId}
          accounts={accounts}
        />
        <p className='text-sm'>
          {CARD_MOVE_WORDS.movedLine(
            amount,
            formatDateOrdinalUTC(takenRecord.movedOn),
          )}
        </p>
        <p className='text-muted-foreground text-sm'>
          {CARD_MOVE_WORDS.takeBackBody}
        </p>
        <ModalFooterActions
          cancelAction={
            <Button type='button' variant='secondary' onClick={toList}>
              {CARD_MOVE_WORDS.cancel}
            </Button>
          }
          rightActions={
            <Button
              type='button'
              className='whitespace-nowrap max-sm:px-3'
              onClick={() => {
                if (writes.takeBack(takenRecord, amount)) toList();
              }}
            >
              {CARD_MOVE_WORDS.takeBackAction}
            </Button>
          }
        />
      </div>
    );
  }

  const unkeptCount = new Set(
    open
      .flatMap((row) => row.items)
      .filter((item) => unheldIds.has(item.id))
      .map((item) => item.id),
  ).size;
  const nameOf = (id: string) => {
    const account = accounts.find((entry) => entry.id === id);
    return account ? getAccountMoveName(account, accounts) : '';
  };
  const routeKey = (from: string, to: string) => `${from}>${to}`;
  const routes = [
    ...[...open, ...moved]
      .reduce((keys, entry) => {
        const key = routeKey(entry.fromAccountId, entry.toAccountId);
        return keys.has(key)
          ? keys
          : keys.set(key, {
              key,
              fromAccountId: entry.fromAccountId,
              toAccountId: entry.toAccountId,
            });
      }, new Map<string, { key: string; fromAccountId: string; toAccountId: string }>())
      .values(),
  ].map((route) => ({
    ...route,
    row:
      open.find(
        (row) => routeKey(row.fromAccountId, row.toAccountId) === route.key,
      ) ?? null,
    records: moved
      .filter(
        (record) =>
          routeKey(record.fromAccountId, record.toAccountId) === route.key,
      )
      .sort((a, b) => b.movedOn - a.movedOn || b.createdAt - a.createdAt),
  }));
  const hasKeptChoice = unkeptCount > 0 && accounts.length >= 2;
  return (
    <div className='space-y-4'>
      <BackHeading onBack={onBack} title={CARD_MOVE_WORDS.doorTitle} />
      <p className='text-muted-foreground text-sm'>
        {CARD_MOVE_WORDS.viewIntro}
      </p>
      {open.length === 0 && (
        <p className='text-sm'>{CARD_MOVE_WORDS.nothingLeft}</p>
      )}
      {routes.map((route) => {
        const isExpanded = expanded.has(route.key);
        const shownRecords = isExpanded
          ? route.records
          : route.records.slice(0, MOVED_SHOWN);
        const hiddenCount = route.records.length - shownRecords.length;
        const routeName = `${nameOf(route.fromAccountId)} to ${nameOf(route.toAccountId)}`;
        const code = getCardMoveCode(cardId, dueOn, route, accounts);
        return (
          <section
            key={route.key}
            aria-label={routeName}
            className='border-border bg-card overflow-hidden rounded-2xl border'
          >
            <div className='px-3 pt-3 pb-2.5'>
              <Route
                fromId={route.fromAccountId}
                toId={route.toAccountId}
                accounts={accounts}
                isStrong
              />
              <div className='mt-2 space-y-1.5'>
                {code === null ? (
                  <p className='text-muted-foreground text-[13px] leading-4'>
                    {MOVE_MONEY_WORDS.noCode}
                  </p>
                ) : (
                  <>
                    <CodeChip code={code} label={ACCOUNT_MOVE_WORDS.copyCode} />
                    <p className='text-muted-foreground text-[13px] leading-4'>
                      {MOVE_MONEY_WORDS.codeHelp}
                    </p>
                  </>
                )}
              </div>
            </div>
            <ul className='divide-border border-border divide-y border-t'>
              {route.row && (
                <li>
                  <MoveLine
                    title={mask(
                      CARD_MOVE_WORDS.toMove(formatCents(route.row.cents)),
                    )}
                    detail={mask(describeFor(route.row))}
                    isStrong
                    onOpen={() =>
                      route.row && setStep({ kind: 'amount', row: route.row })
                    }
                  />
                </li>
              )}
              {shownRecords.map((record) => {
                const day =
                  record.movedOn === today
                    ? formatTimeAgo(record.createdAt, now)
                    : capitalize(
                        formatNearDayUTC(
                          record.movedOn,
                          today,
                          formatDateOrdinalUTC,
                        ),
                      );
                const isLanded = landed.has(record.id);
                return (
                  <li key={record.id}>
                    <MoveLine
                      title={CARD_MOVE_WORDS.movedTitle(
                        mask(formatCents(record.cents)),
                      )}
                      detail={
                        isLanded
                          ? CARD_MOVE_WORDS.movedDetail(
                              day,
                              CARD_MOVE_WORDS.reached(
                                nameOf(record.toAccountId),
                              ),
                            )
                          : day
                      }
                      onOpen={
                        isLanded
                          ? undefined
                          : () => setStep({ kind: 'taken', id: record.id })
                      }
                    />
                  </li>
                );
              })}
              {(hiddenCount > 0 || isExpanded) &&
                route.records.length > MOVED_SHOWN && (
                  <li>
                    <Button
                      type='button'
                      variant='tertiary'
                      className='text-muted-foreground h-auto min-h-11 w-full justify-start rounded-none px-3! text-sm font-normal'
                      onClick={() =>
                        setExpanded((keys) => {
                          const next = new Set(keys);
                          if (isExpanded) next.delete(route.key);
                          else next.add(route.key);
                          return next;
                        })
                      }
                    >
                      {isExpanded
                        ? CARD_MOVE_WORDS.showFewer
                        : CARD_MOVE_WORDS.showMore(hiddenCount)}
                    </Button>
                  </li>
                )}
            </ul>
          </section>
        );
      })}
      {hasKeptChoice && (
        <ActionRow
          icon={<Landmark />}
          label={CARD_MOVE_WORDS.unkeptDoor(unkeptCount)}
          subtitle={CARD_MOVE_WORDS.unkeptSub(unkeptCount)}
          hasChevron
          onClick={() => setIsChoosingKept(true)}
        />
      )}
      {open.length > 0 &&
        (isDone ? (
          <ActionRow
            icon={<BellRing />}
            label={CARD_MOVE_WORDS.askAgain}
            subtitle={CARD_MOVE_WORDS.allForNowOn}
            onClick={() => writes.setDone(cardId, dueOn, false)}
          />
        ) : (
          <ActionRow
            icon={<Check />}
            label={CARD_MOVE_WORDS.allForNow}
            subtitle={CARD_MOVE_WORDS.allForNowHelp}
            onClick={() => writes.setDone(cardId, dueOn, true)}
          />
        ))}
      {isChoosingKept && (
        <HeldInPromptScreen onClose={() => setIsChoosingKept(false)} />
      )}
    </div>
  );
}

export default CardMoveView;
