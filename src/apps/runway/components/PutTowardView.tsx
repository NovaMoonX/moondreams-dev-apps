import { useEffect, useRef, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import AmountHero from '@/components/AmountHero';
import BackLink from '@/components/BackLink';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup, type PillOption } from '@/components/PillGroup';
import { useAuth } from '@/hooks/useAuth';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  centsToInputValue,
  formatCents,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import HorizonFromPayView from '@apps/runway/components/HorizonFromPayView';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  ActionSection,
  ActionTitle,
} from '@apps/runway/components/ActionSection';
import {
  HORIZON_WORDS,
  MAX_PURCHASE_CENTS,
  MOVE_TODO_WORDS,
  MOVE_WORDS,
} from '@apps/runway/constants';
import { useLiveEmojiResolver } from '@apps/runway/hooks/useItemEmoji';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useUndoTransfer } from '@apps/runway/hooks/useUndoTransfer';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  moveLeftover,
  newTransferMoveId,
} from '@apps/runway/store/actions/transferActions';
import {
  getHolderMoveCode,
  getHolderMoveRoute,
} from '@apps/runway/engine/holderMoves';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectAccounts,
  selectComingDays,
  selectEnvelopes,
  selectGoals,
  selectMainAccountId,
} from '@apps/runway/store/selectors/runwaySelectors';
import { isOfflineFailure } from '@apps/runway/utils/offlineText';
import { UNDO_WINDOW_MS } from '@/lib/undo';

const FREE = 'free';
const OUTSIDE = 'outside';
const PAY = 'pay';

interface PutTowardViewProps {
  itemId: string;
  name: string;
  today: number;
  /** An amount to start the field on; the person can change it. */
  initialCents?: number | null;
  onBack: () => void;
  /** Hears whether an amount or a source was typed or picked, so the sheet's own close asks first. */
  onDirtyChange?: (isDirty: boolean) => void;
}

/** The view a Horizon item's sheet swaps in to put more money toward it from Free to Spend, an envelope or goal, or from outside the plan. */
function PutTowardView({
  itemId,
  name,
  today,
  initialCents = null,
  onBack,
  onDirtyChange,
}: PutTowardViewProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const mask = useMaskedText();
  const { isHidden } = useValuesHidden();
  const undoMove = useUndoTransfer();
  const level = useAppSelector(selectLevel);
  const isLink = level === 'link';
  const accounts = useAppSelector(selectAccounts);
  const mainAccountId = useAppSelector(selectMainAccountId);
  const balances = useAppSelector(selectBalances);
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const emojiOf = useLiveEmojiResolver();
  const [moveId] = useState(newTransferMoveId);
  const [openingAmount] = useState(() =>
    initialCents === null || isHidden ? '' : centsToInputValue(initialCents),
  );
  const [amount, setAmount] = useState(openingAmount);
  const [pick, setPick] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [isPayDirty, setIsPayDirty] = useState(false);
  const isOwnDirty = amount !== openingAmount || pick !== null;
  const isDirty = pick === PAY ? isPayDirty : isOwnDirty;
  const requestBack = useDiscardGuard({
    isDirty: isOwnDirty,
    isBusy: isSaving,
    onClose: onBack,
  });

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  const places = [
    ...envelopes.map(({ item, version }) => ({
      id: item.id,
      name: version.payload.name,
      emoji: emojiOf(version.payload.emoji, version.payload.groupId),
    })),
    ...goals
      .filter(({ version }) => version.payload.state !== 'paused')
      .map(({ item, version }) => ({
        id: item.id,
        name: version.payload.name,
        emoji: version.payload.emoji,
      })),
  ];
  const options: PillOption<string>[] = [
    { value: FREE, label: MOVE_WORDS.freeToSpend },
    ...(isLink
      ? []
      : [{ value: OUTSIDE, label: HORIZON_WORDS.putMoreOutside }]),
    ...(comingDays.length > 0
      ? [{ value: PAY, label: HORIZON_WORDS.putMoreFromPay }]
      : []),
    ...places.map(({ id, name: placeName, emoji }) => ({
      value: id,
      label: placeName,
      emoji: emoji ?? undefined,
    })),
  ];

  const parsed = parseMoneyToCents(amount);
  const cents =
    parsed !== null && parsed > 0 && parsed <= MAX_PURCHASE_CENTS
      ? parsed
      : null;
  const getFromName = () => {
    if (pick === FREE) return MOVE_WORDS.freeToSpend;
    if (pick === OUTSIDE) return HORIZON_WORDS.putOutsideName;
    return places.find(({ id }) => id === pick)?.name ?? null;
  };
  const fromName = getFromName();
  const getLeftCents = () => {
    if (pick === OUTSIDE) return Infinity;
    if (pick === FREE) {
      return balances.hasMoney
        ? Math.max(0, balances.freeToSpendCents)
        : Infinity;
    }
    return Math.max(0, balances.assignedByItem[pick ?? ''] ?? 0);
  };
  const leftCents = getLeftCents();
  const getBlocker = () => {
    if (cents === null) return HORIZON_WORDS.needsPutAmount;
    if (fromName === null) return HORIZON_WORDS.needsPutMoreFrom;
    if (cents > leftCents) {
      return isHidden
        ? HORIZON_WORDS.putShowToCheck(fromName)
        : HORIZON_WORDS.putTooMuch(fromName);
    }
    return null;
  };
  const blocker = getBlocker();

  if (pick === PAY) {
    return (
      <HorizonFromPayView
        itemId={itemId}
        name={name}
        days={comingDays}
        initialCents={cents}
        onBack={() => {
          setIsPayDirty(false);
          setPick(null);
        }}
        onDone={onBack}
        onDirtyChange={setIsPayDirty}
      />
    );
  }

  const put = async () => {
    if (
      isSavingRef.current ||
      !user ||
      cents === null ||
      fromName === null ||
      blocker !== null
    ) {
      return;
    }
    if (!navigator.onLine) {
      setError(MOVE_WORDS.offline);
      return;
    }
    const money = formatCents(cents);
    const fromId = pick === FREE || pick === OUTSIDE ? null : pick;
    const isOutside = pick === OUTSIDE;
    const route = getHolderMoveRoute({
      level,
      fromId,
      toId: itemId,
      isOutside,
      accounts,
      mainAccountId,
    });
    const undoText = HORIZON_WORDS.putUndone(money, name, fromName);
    isSavingRef.current = true;
    setError(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const date = await moveLeftover(user.uid, encryption, {
        moveId,
        fromId,
        toId: itemId,
        cents,
        isOutside,
        route,
        leftCents: leftCents === Infinity ? 0 : leftCents,
        note: null,
        summary: HORIZON_WORDS.putAdded(money, fromName, name),
        undoText,
      });
      const code =
        route === null ? null : getHolderMoveCode(moveId, route, accounts);
      addToast({
        title: mask(
          code === null
            ? HORIZON_WORDS.putMoreDone(money, name)
            : MOVE_TODO_WORDS.putMoreDoneWithCode(money, name, code),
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
              fromId,
              toId: itemId,
              cents,
              note: null,
              isOutside,
              route,
              undoText,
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
      <ActionTitle>{HORIZON_WORDS.putMoreTitle}</ActionTitle>
      <AmountHero
        label={HORIZON_WORDS.putMoreAmount}
        value={amount}
        onChange={setAmount}
        disabled={isSaving}
      />
      <ActionSection caption={HORIZON_WORDS.putMoreFrom}>
        {/* Holds the search, two rows of places and Show all, so a narrowing search never pulls the sheet under the finger. */}
        <div className='min-h-45'>
          <PillGroup
            label={HORIZON_WORDS.putMorePlaces}
            options={options}
            value={pick}
            onChange={setPick}
          />
        </div>
        <p className='text-muted-foreground mt-2 min-h-5 text-sm'>
          {fromName !== null && leftCents !== Infinity && (
            <MaskedText>
              {HORIZON_WORDS.putHolds(fromName, formatCents(leftCents))}
            </MaskedText>
          )}
        </p>
      </ActionSection>
      <ModalFooterActions
        note={error ?? blocker ?? '\u00A0'}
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
            disabled={isSaving || blocker !== null}
            onClick={() => void put()}
          >
            {cents === null
              ? HORIZON_WORDS.putMoreEmpty
              : mask(HORIZON_WORDS.putMoreAction(formatCents(cents)))}
          </Button>
        }
      />
    </div>
  );
}

export default PutTowardView;
