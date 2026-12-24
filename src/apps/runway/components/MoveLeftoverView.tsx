import { useStore } from 'react-redux';
import { useRef, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import AmountHero from '@/components/AmountHero';
import BackLink from '@/components/BackLink';
import ModalFooterActions from '@/components/ModalFooterActions';
import NoteTextField from '@/components/NoteTextField';
import { PillGroup, type PillOption } from '@/components/PillGroup';
import RevealChip from '@/components/RevealChip';
import SearchInput from '@/components/SearchInput';
import SectionDivider from '@/components/SectionDivider';
import { useAuth } from '@/hooks/useAuth';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useAppSelector, type RootState } from '@/store';
import { useLiveEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  centsToInputValue,
  formatCents,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import {
  ActionSection,
  ActionTitle,
} from '@apps/runway/components/ActionSection';
import AvailableChip from '@apps/runway/components/AvailableChip';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  LIFECYCLE_WORDS,
  MAX_NOTE_LENGTH,
  MAX_PURCHASE_CENTS,
  MOVE_TODO_WORDS,
  MOVE_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
  SET_HELD_WORDS,
} from '@apps/runway/constants';
import { getKeptInAccountId } from '@apps/runway/engine/accounts';
import { deriveBalances } from '@apps/runway/engine/balances';
import {
  getHolderMoveCode,
  getHolderMoveRoute,
} from '@apps/runway/engine/holderMoves';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useUndoTransfer } from '@apps/runway/hooks/useUndoTransfer';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  moveLeftover,
  newTransferMoveId,
} from '@apps/runway/store/actions/transferActions';
import { selectBalanceInputs } from '@apps/runway/store/selectors/balanceSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectAccountSharesWaiting } from '@apps/runway/store/selectors/waitingMoveSelectors';
import {
  selectAccounts,
  selectEnvelopes,
  selectGoals,
  selectMainAccountId,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { Cents, OpenMove } from '@apps/runway/types';
import { describeEnvelopeFigure } from '@apps/runway/utils/purchaseText';
import { isOfflineFailure } from '@apps/runway/utils/offlineText';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import {
  describeShort,
  previewFreeMove,
} from '@apps/runway/utils/savedPreview';

const FREE = 'free';

interface MoveLeftoverViewProps {
  itemId: string;
  kind: 'envelope' | 'goal';
  name: string;
  /** What the envelope has left, or what the goal holds. */
  leftCents: Cents;
  /** Envelopes are places only where they track what is left in them. */
  hasEnvelopes: boolean;
  today: number;
  onBack: () => void;
}

interface Place {
  id: string;
  name: string;
  emoji: string | null;
}

/** The view an envelope's or goal's sheet swaps in to move its money to Free to Spend, an envelope or another goal. Nothing is picked until the person picks it. */
function MoveLeftoverView({
  itemId: envelopeId,
  kind,
  name,
  leftCents,
  hasEnvelopes,
  today,
  onBack,
}: MoveLeftoverViewProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const mask = useMaskedText();
  const { isHidden } = useValuesHidden();
  const store = useStore<RootState>();
  const undoMove = useUndoTransfer();
  const inputs = useAppSelector(selectBalanceInputs);
  const level = useAppSelector(selectLevel);
  const accounts = useAppSelector(selectAccounts);
  const mainAccountId = useAppSelector(selectMainAccountId);
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const emojiOf = useLiveEmojiResolver();
  const [moveId] = useState(newTransferMoveId);
  const [openingAmount] = useState(() =>
    isHidden ? '' : centsToInputValue(leftCents),
  );
  const [amount, setAmount] = useState(openingAmount);
  const [pick, setPick] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [isNoting, setIsNoting] = useState(false);
  const [note, setNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const requestBack = useDiscardGuard({
    isDirty: amount !== openingAmount || pick !== null || note.trim() !== '',
    isBusy: isSaving,
    onClose: onBack,
  });

  const isSavingRef = useRef(false);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  const envelopePlaces: Place[] = hasEnvelopes
    ? envelopes
        .filter(({ item }) => item.id !== envelopeId)
        .map(({ item, version }) => ({
          id: item.id,
          name: version.payload.name,
          emoji: emojiOf(version.payload.emoji, version.payload.groupId),
        }))
    : [];
  const goalPlaces: Place[] = goals
    .filter(
      ({ item, version }) =>
        item.id !== envelopeId && version.payload.state !== 'paused',
    )
    .map(({ item, version }) => ({
      id: item.id,
      name: version.payload.name,
      emoji: emojiOf(version.payload.emoji, version.payload.groupId),
    }));
  const places = [...envelopePlaces, ...goalPlaces];
  const shares = useAppSelector((state) =>
    selectAccountSharesWaiting(state, today),
  );
  const ownAccountId = getKeptInAccountId(envelopeId, accounts, mainAccountId);
  const ownAccount =
    accounts.find((account) => account.id === ownAccountId) ?? null;
  const ownShare = shares.accounts.find(
    (entry) => entry.accountId === ownAccountId,
  );
  const hasSearch = places.length >= RUNWAY_SEARCH_THRESHOLD;
  const trimmedQuery = hasSearch ? query.trim().toLowerCase() : '';
  const toOptions = (list: Place[]): PillOption<string>[] =>
    list
      .filter(
        ({ name: placeName }) =>
          trimmedQuery === '' || placeName.toLowerCase().includes(trimmedQuery),
      )
      .map(({ id, name: placeName, emoji }) => ({
        value: id,
        label: placeName,
        emoji: emoji ?? undefined,
      }));
  const sections = [
    { label: MOVE_WORDS.envelopes, options: toOptions(envelopePlaces) },
    { label: MOVE_WORDS.goals, options: toOptions(goalPlaces) },
  ].filter((section) => section.options.length > 0);
  const search = (text: string) => {
    setQuery(text);
    requestAnimationFrame(() =>
      resultsRef.current?.scrollIntoView({ block: 'nearest' }),
    );
  };
  const choose = (value: string) => {
    setPick(value);
    setQuery('');
  };

  const parsed = parseMoneyToCents(amount);
  const cents =
    parsed !== null && parsed > 0 && parsed <= MAX_PURCHASE_CENTS
      ? parsed
      : null;
  const toName =
    pick === FREE
      ? MOVE_WORDS.freeToSpend
      : (places.find(({ id }) => id === pick)?.name ?? null);
  const getNote = () => {
    if (cents === null) return null;
    if (cents > leftCents) {
      return kind === 'goal' ? MOVE_WORDS.tooMuchSaved : MOVE_WORDS.tooMuch;
    }
    return toName === null ? MOVE_WORDS.needsPlace : null;
  };

  const toId = pick === FREE ? null : pick;
  const route = getHolderMoveRoute({
    level,
    fromId: envelopeId,
    toId,
    isOutside: false,
    accounts,
    mainAccountId,
  });
  const isReady = cents !== null && cents <= leftCents && toName !== null;
  const before = deriveBalances(inputs);
  const transfer: OpenMove | null = isReady
    ? {
        id: moveId,
        kind: 'transfer',
        date: today,
        refId: envelopeId,
        reversesMoveId: null,
        createdAt: today,
        payload: {
          fromId: envelopeId,
          toId,
          cents,
          note: null,
          isOutside: false,
          route,
        },
      }
    : null;
  const after =
    transfer === null
      ? before
      : deriveBalances({ ...inputs, moves: [...inputs.moves, transfer] });
  const freePreview =
    transfer === null
      ? null
      : previewFreeMove(store.getState(), [transfer], today);
  const shortNote = describeShort(freePreview?.short ?? [], isHidden);
  const figure = (value: Cents) => describeEnvelopeFigure('track', value).value;
  const change = (from: Cents, to: Cents) => `${figure(from)} → ${figure(to)}`;
  const freeRow = {
    name: MOVE_WORDS.freeToSpendNow,
    text: change(
      freePreview?.freeBeforeCents ?? 0,
      freePreview?.freeAfterCents ?? 0,
    ),
  };
  const isFreeChanging =
    before.hasMoney &&
    freePreview !== null &&
    freePreview.freeAfterCents !== freePreview.freeBeforeCents;
  const rows = !isReady
    ? []
    : [
        {
          name,
          text: change(leftCents, leftCents - cents),
        },
        pick === FREE
          ? {
              ...freeRow,
              text: before.hasMoney ? freeRow.text : `+${formatCents(cents)}`,
            }
          : {
              name: toName,
              text: change(
                before.assignedByItem[pick ?? ''] ?? 0,
                after.assignedByItem[pick ?? ''] ?? 0,
              ),
            },
        ...(pick !== FREE && isFreeChanging ? [freeRow] : []),
        ...(pick === FREE && ownShare?.freeCents != null && ownAccount !== null
          ? [
              {
                name: SET_HELD_WORDS.freeInAccount(ownAccount.name),
                text: `${formatCents(ownShare.freeCents)} → ${formatCents(ownShare.freeCents + cents)}`,
              },
            ]
          : []),
      ];

  // The figure the tap changes most sits over the buttons, where the pills can't push it off screen.
  const footRow =
    rows.find((row) => row.name === MOVE_WORDS.freeToSpendNow) ?? rows.at(0);
  const listRows = rows.filter((row) => row !== footRow);

  const move = async () => {
    if (isSavingRef.current || !user || cents === null || toName === null) {
      return;
    }
    if (!navigator.onLine) {
      setError(MOVE_WORDS.offline);
      return;
    }
    const why = note.trim() === '' ? null : note.trim();
    const money = formatCents(cents);
    isSavingRef.current = true;
    setError(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const date = await moveLeftover(user.uid, encryption, {
        moveId,
        fromId: envelopeId,
        toId,
        cents,
        isOutside: false,
        route,
        leftCents,
        note: why,
        summary: MOVE_WORDS.summary(money, name, toName),
        undoText: MOVE_WORDS.undone(money, name, toName),
      });
      const code =
        route === null ? null : getHolderMoveCode(moveId, route, accounts);
      addToast({
        title: mask(
          code === null
            ? MOVE_WORDS.moved(money, toName)
            : MOVE_TODO_WORDS.movedWithCode(money, toName, code),
        ),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: MOVE_WORDS.undo,
          onClick: () =>
            void undoMove({
              moveId,
              bill: null,
              cost: null,
              date,
              fromId: envelopeId,
              toId,
              cents,
              note: why,
              isOutside: false,
              route,
              undoText: MOVE_WORDS.undone(money, name, toName),
            }),
        },
      });
      onBack();
    } catch (saveError) {
      setError(
        isOfflineFailure(saveError)
          ? MOVE_WORDS.offline
          : getErrorMessage(saveError, MOVE_WORDS.failed),
      );
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <div className='flex flex-1 flex-col gap-3 [&_.form-footer]:mt-auto'>
      <BackLink onBack={requestBack} />
      <ActionTitle>{MOVE_WORDS.title(name)}</ActionTitle>
      <AmountHero
        label={MOVE_WORDS.amount}
        value={amount}
        onChange={setAmount}
        disabled={isSaving}
      />
      {leftCents > 0 && !isSaving && (
        <div className='flex justify-center'>
          <AvailableChip cents={leftCents} onUse={setAmount} current={amount} />
        </div>
      )}
      <ActionSection caption={MOVE_WORDS.moveTo}>
        <div className='space-y-3'>
          <PillGroup
            label={MOVE_WORDS.freeToSpend}
            options={[{ value: FREE, label: MOVE_WORDS.freeToSpend }]}
            value={pick}
            onChange={choose}
          />
          {hasSearch && (
            <div
              onKeyDown={(event) =>
                event.key === 'Enter' && event.preventDefault()
              }
            >
              <SearchInput
                value={query}
                onChange={search}
                placeholder={
                  hasEnvelopes ? MOVE_WORDS.search : MOVE_WORDS.searchGoals
                }
              />
            </div>
          )}
          <div ref={resultsRef} className='space-y-3'>
            {sections.map((section) => (
              <div key={section.label} className='space-y-2'>
                <SectionDivider label={section.label} />
                <PillGroup
                  label={section.label}
                  options={section.options}
                  value={pick}
                  onChange={choose}
                  isSearchable={false}
                />
              </div>
            ))}
            {trimmedQuery !== '' && sections.length === 0 && (
              <p className='text-muted-foreground text-sm'>
                {MOVE_WORDS.noMatch(query.trim())}
              </p>
            )}
          </div>
        </div>
      </ActionSection>
      {listRows.length > 0 && (
        <ul
          aria-label='What changes'
          className='border-border divide-border bg-card divide-y rounded-2xl border'
        >
          {listRows.map((row) => (
            <li key={row.name} className='px-3 py-2 text-sm'>
              <p className='flex items-baseline justify-between gap-3'>
                <span className='min-w-0 break-words'>{row.name}</span>
                <span className='shrink-0 font-medium whitespace-nowrap tabular-nums'>
                  <MaskedText>{row.text}</MaskedText>
                </span>
              </p>
            </li>
          ))}
        </ul>
      )}
      {shortNote !== null && (
        <p role='status' className='text-destructive text-sm'>
          {shortNote}
        </p>
      )}
      {isNoting && (
        <NoteTextField
          label='Note'
          value={note}
          onChange={setNote}
          placeholder='Why you are moving it'
          maxLength={MAX_NOTE_LENGTH}
          rows={1}
        />
      )}
      <div>
        <RevealChip
          onClick={() => {
            if (isNoting) setNote('');
            setIsNoting(!isNoting);
          }}
        >
          {isNoting ? LIFECYCLE_WORDS.removeReason : LIFECYCLE_WORDS.addReason}
        </RevealChip>
      </div>
      <ModalFooterActions
        top={
          footRow && (
            <p className='mb-2 flex items-baseline justify-between gap-3 text-sm'>
              <span className='min-w-0'>{footRow.name}</span>
              <span className='shrink-0 font-medium whitespace-nowrap tabular-nums'>
                <MaskedText>{footRow.text}</MaskedText>
              </span>
            </p>
          )
        }
        note={error ?? getNote()}
        cancelAction={
          <Button
            type='button'
            variant='secondary'
            onClick={requestBack}
            disabled={isSaving}
          >
            Cancel
          </Button>
        }
        rightActions={
          <Button
            type='button'
            className='whitespace-nowrap max-sm:px-3'
            loading={isSaving}
            disabled={isSaving || !isReady}
            onClick={() => void move()}
          >
            {cents === null
              ? MOVE_WORDS.open
              : mask(MOVE_WORDS.action(formatCents(cents)))}
          </Button>
        }
      />
    </div>
  );
}

export default MoveLeftoverView;
