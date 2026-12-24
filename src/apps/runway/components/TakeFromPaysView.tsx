import { useMemo, useState, type RefObject } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import BackLink from '@/components/BackLink';
import ModalFooterActions from '@/components/ModalFooterActions';
import { useAuth } from '@/hooks/useAuth';
import { store, useAppSelector } from '@/store';
import { formatCents } from '@/utils/moneyUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { ActionTitle } from '@apps/runway/components/ActionSection';
import EffectPreview from '@apps/runway/components/EffectPreview';
import {
  HORIZON_WORDS,
  PAY_SHARE_WORDS,
  SET_AMOUNTS_WORDS,
} from '@apps/runway/constants';
import CoverFromSheet from '@apps/runway/components/CoverFromSheet';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { changeItem } from '@apps/runway/store/actions/itemActions';
import {
  previewItemShorts,
  type ItemShortsReading,
  type PreviewChange,
} from '@apps/runway/store/selectors/previewSelectors';
import {
  selectBillProgress,
  selectDraftHeldByItem,
  selectHorizonItems,
  selectHorizonVersionId,
  selectRefillWaitingIds,
  selectSettledKey,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { HorizonSealed } from '@apps/runway/types';
import { UNDO_WINDOW_MS } from '@/lib/undo';

interface TakeFromPaysViewProps {
  itemId: string;
  horizon: HorizonSealed;
  today: number;
  /** What the item is short now, offered to be covered from money already held. */
  shortCents?: number | null;
  onBack: () => void;
  onClose: () => void;
  /** Filled with the cover view's guarded close while it is open, for the sheet's own close. */
  closeRef?: RefObject<(() => void) | null>;
}

/** The view a Horizon item's sheet swaps in to take the rest from the person's pays: what that moves on each pay comes first, then the choice. */
function TakeFromPaysView({
  itemId,
  horizon,
  today,
  shortCents = null,
  onBack,
  onClose,
  closeRef,
}: TakeFromPaysViewProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [covering, setCovering] = useState<number | null>(null);
  const changeJson = JSON.stringify({
    kind: 'version',
    version: {
      itemId,
      kind: 'horizon',
      effectiveFrom: today,
      effectiveUntil: null,
      changeId: 'what-if',
      payload: { ...horizon, rest: { kind: 'pays' } },
    },
  } satisfies PreviewChange);

  // False when no coming pay asks anything for it, so taking from pays would move nothing.
  const canTake = useAppSelector(
    (state) =>
      previewItemShorts(
        {
          items: state.runway.items,
          versions: state.runway.versions,
          openDays: state.runway.days,
          stance: selectStance(state),
          today,
          heldByItem: selectDraftHeldByItem(state),
          waitingIds: selectRefillWaitingIds(state),
          settledKey: selectSettledKey(state),
          billProgress: selectBillProgress(state),
        },
        JSON.parse(changeJson) as PreviewChange,
        itemId,
      ).askedCents > 0,
  );

  const getLive = () =>
    selectHorizonItems(store.getState(), today).find(
      ({ item }) => item.id === itemId,
    )?.version.payload ?? null;

  const write = (payload: HorizonSealed, summary: string) =>
    user
      ? getRunwayEncryption(user.uid).then((encryption) =>
          changeItem(user.uid, encryption, {
            itemId,
            kind: 'horizon',
            payload,
            summary,
            note: null,
            effectiveFrom: today,
            baseVersionId: selectHorizonVersionId(
              store.getState(),
              itemId,
              today,
            ),
          }),
        )
      : Promise.resolve();

  const save = async () => {
    if (isSaving) return;
    const live = getLive();
    if (!live || live.rest.kind !== 'later') {
      setError(HORIZON_WORDS.takeFromPaysMoved);
      return;
    }
    const before = live.rest;
    setError(null);
    setIsSaving(true);
    try {
      await write(
        { ...live, rest: { kind: 'pays' } },
        HORIZON_WORDS.takeFromPaysSummary(live.name),
      );
      addToast({
        title: HORIZON_WORDS.takeFromPaysDone(live.name),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: PAY_SHARE_WORDS.undo,
          onClick: () => {
            const now = getLive();
            if (!now || now.rest.kind !== 'pays') {
              addToast({
                title: PAY_SHARE_WORDS.undoFailed,
                description: HORIZON_WORDS.takeFromPaysUndoMoved,
                type: 'error',
              });
              return;
            }
            void write(
              { ...now, rest: before },
              HORIZON_WORDS.takeFromPaysBackSummary(now.name),
            ).catch((undoError: unknown) =>
              addToast({
                title: PAY_SHARE_WORDS.undoFailed,
                description: getErrorMessage(undoError, ''),
                type: 'error',
              }),
            );
          },
        },
      });
      onBack();
    } catch (saveError) {
      setError(getErrorMessage(saveError, PAY_SHARE_WORDS.saveFailed));
    } finally {
      setIsSaving(false);
    }
  };

  const shortNote = useMemo(
    () => ({
      itemId,
      describe: ({
        carriedCents,
        askedCents,
        payCount,
        roomCount,
      }: ItemShortsReading) => {
        const left = Math.max(0, askedCents - carriedCents);
        return left === 0
          ? null
          : HORIZON_WORDS.takeFromPaysShort(
              formatCents(carriedCents),
              formatCents(askedCents),
              formatCents(left),
              roomCount,
              payCount,
            );
      },
    }),
    [itemId],
  );

  if (covering !== null) {
    return (
      <CoverFromSheet
        host={{ onClose, closeRef }}
        target={{ id: itemId, name: horizon.name, cents: covering }}
        onClose={() => setCovering(null)}
        onCovered={onBack}
      />
    );
  }

  return (
    <div className='flex flex-1 flex-col gap-3 [&_.form-footer]:mt-auto'>
      <BackLink onBack={onBack} />
      <ActionTitle>{HORIZON_WORDS.takeFromPaysTitle}</ActionTitle>
      {canTake ? (
        <EffectPreview
          changeJson={changeJson}
          emptyText={HORIZON_WORDS.effectNone}
          shortNote={shortNote}
        />
      ) : (
        <p className='text-muted-foreground text-sm'>
          {HORIZON_WORDS.takeFromPaysNone}
        </p>
      )}
      {shortCents !== null && shortCents > 0 && (
        <Button
          type='button'
          variant='tertiary'
          className='min-h-10 w-full'
          disabled={isSaving}
          onClick={() => setCovering(shortCents)}
        >
          {SET_AMOUNTS_WORDS.fromNow}
        </Button>
      )}
      <ModalFooterActions
        note={error}
        cancelAction={
          <Button
            type='button'
            variant='secondary'
            onClick={onBack}
            disabled={isSaving}
          >
            Cancel
          </Button>
        }
        rightActions={
          canTake && (
            <Button
              type='button'
              loading={isSaving}
              disabled={isSaving}
              onClick={() => void save()}
            >
              {HORIZON_WORDS.takeFromPaysConfirm}
            </Button>
          )
        }
      />
    </div>
  );
}

export default TakeFromPaysView;
