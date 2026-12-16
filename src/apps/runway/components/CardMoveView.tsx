import { useState } from 'react';
import { Landmark, ArrowRightLeft } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import ActionRow from '@/components/ActionRow';
import BackHeading from '@/components/BackHeading';
import BackLink from '@/components/BackLink';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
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
  | { kind: 'amount'; fromAccountId: string; toAccountId: string }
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
    : CARD_MOVE_WORDS.forEnvelopes(describeMoveEnvelopes(row.envelopes));

function Route({
  fromId,
  toId,
  accounts,
}: {
  fromId: string;
  toId: string;
  accounts: readonly OpenAccount[];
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
    />
  );
}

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
  const [isSaving, setIsSaving] = useState(false);

  const amountRow =
    step.kind === 'amount'
      ? open.find(
          (row) =>
            row.fromAccountId === step.fromAccountId &&
            row.toAccountId === step.toAccountId,
        )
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
            <Button
              type='button'
              variant='secondary'
              onClick={toList}
              disabled={isSaving}
            >
              {CARD_MOVE_WORDS.cancel}
            </Button>
          }
          rightActions={
            <Button
              type='button'
              className='whitespace-nowrap max-sm:px-3'
              loading={isSaving}
              disabled={isSaving}
              onClick={() => {
                setIsSaving(true);
                void writes.takeBack(takenRecord, amount).then((isTaken) => {
                  setIsSaving(false);
                  if (isTaken) toList();
                });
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
                  <span
                    className='bg-accent text-accent-foreground grid size-10 shrink-0 place-items-center rounded-xl [&_svg]:size-5'
                    aria-hidden='true'
                  >
                    <ArrowRightLeft />
                  </span>
                }
                detailNode={
                  <span className='block min-w-0 space-y-0.5'>
                    <Route
                      fromId={row.fromAccountId}
                      toId={row.toAccountId}
                      accounts={accounts}
                    />
                    <span className='text-muted-foreground block truncate text-xs'>
                      {mask(describeFor(row))}
                    </span>
                  </span>
                }
                ariaLabel={`${amount}. ${mask(describeFor(row))}`}
                hiddenAriaLabel={describeFor(row)}
                onOpen={() =>
                  setStep({
                    kind: 'amount',
                    fromAccountId: row.fromAccountId,
                    toAccountId: row.toAccountId,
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
        <div className='space-y-2'>
          <h3 className='text-muted-foreground text-sm font-medium'>
            {CARD_MOVE_WORDS.movedHeading}
          </h3>
          <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
            {moved.map((record) => {
              const amount = mask(formatCents(record.cents));
              const day = formatDateOrdinalUTC(record.movedOn);
              return (
                <ItemRow
                  key={record.id}
                  name={CARD_MOVE_WORDS.movedLine(amount, day)}
                  detailNode={
                    <span className='block min-w-0 space-y-0.5'>
                      <Route
                        fromId={record.fromAccountId}
                        toId={record.toAccountId}
                        accounts={accounts}
                      />
                      {landed.has(record.id) && (
                        <span className='text-muted-foreground block truncate text-xs'>
                          {CARD_MOVE_WORDS.reached(
                            accounts.find(
                              (account) => account.id === record.toAccountId,
                            )
                              ? getAccountMoveName(
                                  accounts.find(
                                    (account) =>
                                      account.id === record.toAccountId,
                                  )!,
                                  accounts,
                                )
                              : '',
                          )}
                        </span>
                      )}
                    </span>
                  }
                  ariaLabel={CARD_MOVE_WORDS.movedLine(amount, day)}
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
      )}
      {open.length > 0 &&
        (isDone ? (
          <p className='text-muted-foreground text-center text-xs'>
            {CARD_MOVE_WORDS.allForNowOn}
          </p>
        ) : (
          <div className='space-y-1 text-center'>
            <Button
              type='button'
              variant='tertiary'
              className='w-full'
              onClick={() => void writes.setDone(cardId, dueOn, true)}
            >
              {CARD_MOVE_WORDS.allForNow}
            </Button>
            <p className='text-muted-foreground text-xs'>
              {CARD_MOVE_WORDS.allForNowHelp}
            </p>
          </div>
        ))}
      {isChoosingKept && (
        <HeldInPromptScreen onClose={() => setIsChoosingKept(false)} />
      )}
    </div>
  );
}

export default CardMoveView;
