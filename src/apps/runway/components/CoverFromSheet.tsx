import { useState, type RefObject } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import BackLink from '@/components/BackLink';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import CoverFromPlaces, {
  CoverSetAmounts,
} from '@apps/runway/components/CoverFromPlaces';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  COVER_FROM_WORDS,
  MOVE_WORDS,
  SET_AMOUNTS_WORDS,
} from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  useCoverMoves,
  useCoverPlaces,
  type CoverTarget,
} from '@apps/runway/hooks/useCoverMoves';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import {
  selectBillPayments,
  selectBills,
} from '@apps/runway/store/selectors/runwaySelectors';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import {
  getCoverState,
  getTakes,
  NO_COVER_CHOICE,
  type CoverChoice,
} from '@apps/runway/utils/coverChoice';
import { isOfflineFailure } from '@apps/runway/utils/offlineText';

interface CoverFromSheetProps {
  /** What is short and by how much. */
  target: CoverTarget;
  onClose: () => void;
  /** The door already said "Set the amounts yourself", so that page is shown first. */
  isSettingFirst?: boolean;
  /** Something the person asked for, rather than what the thing is short. */
  isAsked?: boolean;
  /** Where leaving that first page goes; closes everything otherwise. */
  onBack?: () => void;
  onCovered?: () => void;
  /** Closes everything on the way to the bill, where `onClose` would reopen what is behind. */
  onLeave?: () => void;
  /** Replaces the usual way to the bill, for a page Back should return to. */
  onOpenBill?: (itemId: string) => void;
  /** Set when an open sheet swaps this in as its own view: `closeRef` is filled with the guarded close while it shows, which also asks for what the view behind it holds (`isDirty`). */
  host?: {
    onClose: () => void;
    closeRef?: RefObject<(() => void) | null>;
    isDirty?: boolean;
  };
}

/** Covers what one thing is short from wherever the person picks, written once with an Undo. */
function CoverFromSheet({
  target,
  onClose,
  isSettingFirst = false,
  isAsked = false,
  onBack = onClose,
  onCovered,
  onLeave = onClose,
  onOpenBill,
  host,
}: CoverFromSheetProps) {
  const today = todayAsUtcDate();
  const { addToast } = useToast();
  const mask = useMaskedText();
  // A late bill's shortfall has Free to Spend counted in it already, so moving it in would change nothing.
  const isFreeCounted = useAppSelector((state) =>
    (selectBillPayments(state, today)[target.id] ?? []).some(
      (payment) =>
        payment.paid === null &&
        payment.dueOn < today &&
        payment.heldNowCents < payment.totalCents,
    ),
  );
  const places = useCoverPlaces(
    today,
    [target.id],
    isFreeCounted ? 0 : undefined,
  );
  const isBill = useAppSelector((state) =>
    selectBills(state, today).some(({ item }) => item.id === target.id),
  );
  const { showOnPlan } = useRunwayUrlState();
  const cover = useCoverMoves();
  const [choice, setChoice] = useState<CoverChoice>(NO_COVER_CHOICE);
  const [need] = useState(target.cents);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSetting, setIsSetting] = useState(isSettingFirst);
  const {
    amounts,
    isReady,
    toGo,
    isShort,
    target: canFind,
  } = getCoverState(places, need, choice);
  const takes = choice.isOther ? [] : getTakes(places, amounts);

  const guard = {
    isDirty: choice.custom !== null || choice.picked.length > 0,
    isBusy: isSaving,
  };
  const requestClose = useDiscardGuard({ ...guard, onClose });
  useDiscardGuard({
    ...guard,
    isDirty: guard.isDirty || !!host?.isDirty,
    onClose: host?.onClose ?? onClose,
    closeRef: host?.closeRef,
  });

  const handleCover = async () => {
    setError(null);
    setIsSaving(true);
    try {
      const undo = await cover(
        takes,
        [{ ...target, cents: need }],
        Object.fromEntries(places.map((place) => [place.id, place.name])),
      );
      addToast({
        title: COVER_FROM_WORDS.set,
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: COVER_FROM_WORDS.undo,
          onClick: () =>
            void undo()
              .then(() => addToast({ title: COVER_FROM_WORDS.undone }))
              .catch(() =>
                addToast({ title: MOVE_WORDS.undoFailed, type: 'error' }),
              ),
        },
      });
      onClose();
      onCovered?.();
    } catch (saveError) {
      setError(
        isOfflineFailure(saveError)
          ? MOVE_WORDS.offline
          : getErrorMessage(saveError, COVER_FROM_WORDS.failed),
      );
      setIsSaving(false);
    }
  };

  const getNote = () => {
    if (error) return error;
    if (isReady) return undefined;
    if (isShort) {
      return mask(
        SET_AMOUNTS_WORDS.short(
          formatCentsShort(canFind),
          formatCentsShort(need - canFind),
        ),
      );
    }
    return mask(COVER_FROM_WORDS.toGo(formatCentsShort(toGo)));
  };

  const openBill = () => {
    if (onOpenBill) {
      onClose();
      afterBackLayersClose(() => onOpenBill(target.id), { keepsPage: true });
      return;
    }
    onLeave();
    afterBackLayersClose(
      () => void showOnPlan('bills', { itemId: target.id, step: 'moveDue' }),
    );
  };

  const body = (
    <>
      <div className='space-y-4'>
        <div className='flex items-start justify-between gap-3'>
          <h3 className='text-2xl font-semibold break-words'>
            <MaskedText>
              {(isAsked ? COVER_FROM_WORDS.asked : COVER_FROM_WORDS.heading)(
                formatCentsShort(need),
              )}
            </MaskedText>
          </h3>
          {!host && <ValuesEyeButton />}
        </div>
        <CoverFromPlaces
          need={need}
          places={places}
          choice={choice}
          onChange={setChoice}
          onSet={() => setIsSetting(true)}
          disabled={isSaving}
          isToGoInFooter
          nothing={{
            kind: isBill ? 'bill' : 'other',
            door:
              isBill && !host
                ? { name: target.name, onOpen: openBill }
                : undefined,
          }}
        />
      </div>
      <ModalFooterActions
        note={getNote()}
        rightActions={
          takes.length === 0 ? (
            <Button variant='secondary' onClick={onClose}>
              {COVER_FROM_WORDS.leave}
            </Button>
          ) : (
            <Button
              disabled={!isReady || isSaving}
              loading={isSaving}
              onClick={() => void handleCover()}
            >
              {COVER_FROM_WORDS.cover}
            </Button>
          )
        }
      />
    </>
  );

  return (
    <>
      {host ? (
        <div className='flex flex-1 flex-col gap-3 [&_.form-footer]:mt-auto'>
          <BackLink onBack={requestClose} />
          {body}
        </div>
      ) : (
        <FormSheet
          isOpen={!isSetting}
          onClose={requestClose}
          title={COVER_FROM_WORDS.title(target.name)}
        >
          {body}
        </FormSheet>
      )}
      {isSetting && (
        <CoverSetAmounts
          need={need}
          places={places}
          choice={choice}
          onChange={setChoice}
          onClose={() =>
            isSettingFirst && choice.custom === null
              ? onBack()
              : setIsSetting(false)
          }
          onUsed={() => setIsSetting(false)}
        />
      )}
    </>
  );
}

export default CoverFromSheet;
