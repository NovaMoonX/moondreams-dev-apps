import { useState } from 'react';
import { ArrowLeftRight, BellRing, Check, Landmark } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import ActionRow from '@/components/ActionRow';
import BackHeading from '@/components/BackHeading';
import BackLink from '@/components/BackLink';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC, formatNearDayUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import BankBadge from '@apps/runway/components/BankBadge';
import { ActionTitle } from '@apps/runway/components/ActionSection';
import CardMoveAmountView from '@apps/runway/components/CardMoveAmountView';
import HopRoute from '@apps/runway/components/HopRoute';
import ItemRow from '@apps/runway/components/ItemRow';
import { CARD_MOVE_WORDS, joinNames } from '@apps/runway/constants';
import { useCardMoveWrites } from '@apps/runway/hooks/useCardMoveWrites';
import { useHoldsPrompt } from '@apps/runway/hooks/useHoldsPrompt';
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
  isStacked = false,
  isQuiet = false,
}: {
  fromId: string;
  toId: string;
  accounts: readonly OpenAccount[];
  isStacked?: boolean;
  isQuiet?: boolean;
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
      isStacked={isStacked}
      isQuiet={isQuiet}
    />
  );
}

function FromLogo({
  accountId,
  accounts,
}: {
  accountId: string;
  accounts: readonly OpenAccount[];
}) {
  const account = accounts.find((entry) => entry.id === accountId);
  return (
    <BankBadge
      name={account?.institution ?? ''}
      linkId={account?.linkId ?? null}
    />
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
}: CardMoveViewProps) {
  const { open, moved, isDone, landed } = useOpenCardMoves(cardId, dueOn);
  const accounts = useAppSelector(selectAccounts);
  const unheldIds = useAppSelector((state) => selectUnheldIds(state, today));
  const { mainName } = useHoldsPrompt();
  const mask = useMaskedText();
  const writes = useCardMoveWrites();
  const [step, setStep] = useState<Step>({ kind: 'list' });
  const [isChoosingKept, setIsChoosingKept] = useState(false);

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

  const unkept = [
    ...new Map(
      open
        .flatMap((row) => row.items)
        .filter((item) => unheldIds.has(item.id))
        .map((item) => [item.id, item.name]),
    ).values(),
  ];
  const nameOf = (id: string) => {
    const account = accounts.find((entry) => entry.id === id);
    return account ? getAccountMoveName(account, accounts) : '';
  };
  const movedByRoute = [
    ...moved
      .reduce((groups, record) => {
        const key = `${record.fromAccountId}>${record.toAccountId}`;
        const group = groups.get(key) ?? {
          key,
          fromAccountId: record.fromAccountId,
          toAccountId: record.toAccountId,
          records: [],
        };
        groups.set(key, { ...group, records: [...group.records, record] });
        return groups;
      }, new Map<string, { key: string; fromAccountId: string; toAccountId: string; records: typeof moved }>())
      .values(),
  ];
  const hasKeptChoice = unkept.length > 0 && accounts.length >= 2;
  return (
    <div className='space-y-4'>
      <BackHeading onBack={onBack} title={CARD_MOVE_WORDS.doorTitle} />
      <p className='text-muted-foreground text-sm'>
        {CARD_MOVE_WORDS.viewIntro}
      </p>
      {open.length === 0 ? (
        <p className='text-sm'>{CARD_MOVE_WORDS.nothingLeft}</p>
      ) : (
        <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
          {open.map((row) => {
            const amount = mask(formatCents(row.cents));
            return (
              <ItemRow
                key={row.fromAccountId + row.toAccountId}
                name={mask(CARD_MOVE_WORDS.toMove(formatCents(row.cents)))}
                leading={
                  <FromLogo accountId={row.fromAccountId} accounts={accounts} />
                }
                detailNode={
                  <span className='block min-w-0 space-y-0.5'>
                    <Route
                      fromId={row.fromAccountId}
                      toId={row.toAccountId}
                      accounts={accounts}
                      isStacked
                    />
                    <span className='text-muted-foreground block text-xs'>
                      <span className='line-clamp-2'>
                        {mask(describeFor(row))}
                      </span>
                    </span>
                  </span>
                }
                ariaLabel={`${amount}. ${mask(describeFor(row))}`}
                hiddenAriaLabel={describeFor(row)}
                onOpen={() =>
                  setStep({
                    kind: 'amount',
                    row,
                  })
                }
              />
            );
          })}
        </ul>
      )}
      {hasKeptChoice && (
        <div className='space-y-2'>
          <p className='text-muted-foreground text-sm'>
            {CARD_MOVE_WORDS.unkept(
              joinNames(unkept),
              unkept.length,
              mainName ?? CARD_MOVE_WORDS.unkeptMain,
            )}
          </p>
          <ActionRow
            icon={<Landmark />}
            label={CARD_MOVE_WORDS.unkeptDoor(unkept.length)}
            hasChevron
            onClick={() => setIsChoosingKept(true)}
          />
        </div>
      )}
      {moved.length > 0 && (
        <div className='space-y-3'>
          <h3 className='text-muted-foreground text-sm font-medium'>
            {CARD_MOVE_WORDS.movedHeading}
          </h3>
          {movedByRoute.map((group) => (
            <div key={group.key} className='space-y-1.5'>
              <Route
                fromId={group.fromAccountId}
                toId={group.toAccountId}
                accounts={accounts}
                isStacked
                isQuiet
              />
              <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                {group.records.map((record) => {
                  const amount = mask(formatCents(record.cents));
                  const line = CARD_MOVE_WORDS.movedRow(
                    amount,
                    capitalize(
                      formatNearDayUTC(
                        record.movedOn,
                        today,
                        formatDateOrdinalUTC,
                      ),
                    ),
                  );
                  return (
                    <ItemRow
                      key={record.id}
                      name={line}
                      leading={
                        <span className='bg-accent text-accent-foreground flex size-10 shrink-0 items-center justify-center rounded-xl'>
                          <ArrowLeftRight className='h-4 w-4' />
                        </span>
                      }
                      detail={
                        landed.has(record.id)
                          ? CARD_MOVE_WORDS.reached(nameOf(record.toAccountId))
                          : null
                      }
                      ariaLabel={line}
                      hiddenAriaLabel={CARD_MOVE_WORDS.movedHeading}
                      onOpen={
                        landed.has(record.id)
                          ? undefined
                          : () => setStep({ kind: 'taken', id: record.id })
                      }
                    />
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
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
