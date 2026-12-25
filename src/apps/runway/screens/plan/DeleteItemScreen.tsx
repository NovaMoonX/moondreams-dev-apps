import { useMemo, useState } from 'react';

import { Button, Textarea } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { ChevronRight, Info, NotebookPen } from 'lucide-react';

import InlineNotice from '@/components/InlineNotice';
import { useAuth } from '@/hooks/useAuth';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { store, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatCents } from '@/utils/moneyUtils';
import RevealChip from '@/components/RevealChip';
import ChoiceCard from '@apps/runway/components/ChoiceCard';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  DELETE_WORDS,
  MOVE_WORDS,
  PAIRING_STOP_WORDS,
} from '@apps/runway/constants';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useUndoTransfer } from '@apps/runway/hooks/useUndoTransfer';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  archiveItem,
  restoreArchivedItem,
} from '@apps/runway/store/actions/itemActions';
import {
  moveLeftover,
  newTransferMoveId,
} from '@apps/runway/store/actions/transferActions';
import {
  selectAccounts,
  selectDraftHeldByItem,
  selectEnvelopes,
  selectGoals,
  selectMainAccountId,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  previewChangeSteps,
  walkedInputSteps,
  type PreviewChange,
} from '@apps/runway/store/selectors/previewSelectors';
import {
  runSliced,
  useSettledReading,
} from '@apps/runway/hooks/useSettledReading';
import { getShareGoesTo } from '@apps/runway/utils/freedShare';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getHolderMoveRoute } from '@apps/runway/engine/holderMoves';
import { isTrackingLevel } from '@apps/runway/engine/level';
import type { HeldChoice } from '@apps/runway/engine/endings';
import type { ItemKind } from '@apps/runway/types';

const FREE = 'free';
const KEEP = 'keep';

const OTHERS_SHOWN = 3;

interface DeleteItemScreenProps {
  itemId: string;
  kind: ItemKind;
  name: string;
  heldCents: number;
  eachPay: string | null;
  pairedNames: string[];
  paidFirstNames: string[];
  onCancel: () => void;
  onPause: (() => void) | null;
  onDeleted: () => void;
}

function DeleteItemScreen({
  itemId,
  kind,
  name,
  heldCents,
  eachPay,
  pairedNames,
  paidFirstNames,
  onCancel,
  onPause,
  onDeleted,
}: DeleteItemScreenProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const mask = useMaskedText();
  const undoMove = useUndoTransfer();
  const level = useAppSelector(selectLevel);
  const accounts = useAppSelector(selectAccounts);
  const mainAccountId = useAppSelector(selectMainAccountId);
  const today = todayAsUtcDate();
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const header = useAppSelector(
    (state) => state.runway.items.find((item) => item.id === itemId) ?? null,
  );
  const { isHidden } = useValuesHidden();
  // While amounts are hidden, holding money and holding none read the same.
  const hasMoney = heldCents > 0 || isHidden;
  const isWaiting = kind === 'goal' && hasMoney;
  const [picked, setPick] = useState<string | null>(null);
  const pick = picked ?? (isWaiting ? null : FREE);
  const [isElsewhere, setIsElsewhere] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isAllShown, setIsAllShown] = useState(false);
  const heldByItem = useAppSelector(selectDraftHeldByItem);
  const [error, setError] = useState<string | null>(null);
  const amount = formatCents(heldCents);
  const ledger = useAppSelector((state) => state.runway);
  const readShare = useMemo(
    () =>
      eachPay === null
        ? null
        : async (pause: () => Promise<void>) => {
            const state = { ...store.getState(), runway: ledger };
            const change: PreviewChange = {
              kind: 'archive',
              itemId,
              archivedAt: today,
            };
            const inputs = await runSliced(
              walkedInputSteps(state, today, change),
              pause,
            );
            const days = await runSliced(
              previewChangeSteps(inputs, change),
              pause,
            );
            return getShareGoesTo(days, itemId);
          },
    [eachPay, ledger, itemId, today],
  );
  const goesTo = useSettledReading(readShare).last ?? [];
  // Said only once the preview has read where the share lands.
  const shareLine =
    eachPay && goesTo.length > 0 ? DELETE_WORDS.goes(eachPay, goesTo) : null;

  const others =
    kind === 'bill'
      ? []
      : [
          ...(isTrackingLevel(level) ? envelopes : []),
          ...goals.filter(({ version }) => version.payload.state !== 'paused'),
        ].filter(({ item }) => item.id !== itemId);
  const options = [
    { value: FREE, label: DELETE_WORDS.free },
    ...others.map(({ item, version }) => ({
      value: item.id,
      label: version.payload.name,
    })),
    { value: KEEP, label: DELETE_WORDS.keep },
  ];

  const shownOptions = isAllShown
    ? options
    : options.filter(
        (option, index) =>
          index <= OTHERS_SHOWN ||
          option.value === KEEP ||
          option.value === pick,
      );
  const getDetail = (value: string) => {
    if (value === FREE) return DELETE_WORDS.freeDetail;
    if (value === KEEP) return DELETE_WORDS.keepDetail;
    const held = heldByItem[value] ?? 0;
    return mask(DELETE_WORDS.otherHolds(formatCents(held)));
  };

  const remove = async () => {
    if (!user || isSaving || pick === null) return;
    setIsSaving(true);
    setError(null);
    const toId = pick === FREE || pick === KEEP ? null : pick;
    const heldReleasedOn = header?.heldReleasedOn ?? null;
    const isMoving = heldCents > 0 && toId !== null;
    const moveId = newTransferMoveId();
    const route = getHolderMoveRoute({
      level,
      fromId: itemId,
      toId,
      isOutside: false,
      accounts,
      mainAccountId,
    });
    const toName =
      options.find(({ value }) => value === toId)?.label ??
      MOVE_WORDS.freeToSpend;
    const undoText = MOVE_WORDS.undone(amount, name, toName);
    const getChoice = (): HeldChoice | null => {
      if (heldCents <= 0 || isMoving) return null;
      return pick === KEEP ? 'keep' : 'free';
    };
    try {
      if (!navigator.onLine) throw new Error(MOVE_WORDS.offline);
      const encryption = await getRunwayEncryption(user.uid);
      const movedOn = isMoving
        ? await moveLeftover(user.uid, encryption, {
            moveId,
            fromId: itemId,
            toId,
            cents: heldCents,
            isOutside: false,
            route,
            leftCents: heldCents,
            note: null,
            summary: MOVE_WORDS.summary(amount, name, toName),
            undoText,
          })
        : null;
      const takeBack = async () => {
        if (movedOn === null) return true;
        return undoMove({
          moveId,
          bill: null,
          cost: null,
          date: movedOn,
          fromId: itemId,
          toId,
          cents: heldCents,
          note: null,
          isOutside: false,
          route,
          undoText,
        });
      };
      const isWritten = await archiveItem(
        user.uid,
        encryption,
        {
          itemId,
          summary: DELETE_WORDS.summary(name),
          note: note?.trim() || null,
          heldChoice: getChoice(),
        },
        today,
      ).catch(async (archiveError: unknown) => {
        await takeBack();
        throw archiveError;
      });
      if (!isWritten) {
        await takeBack();
        setError(DELETE_WORDS.changed);
        return;
      }
      const restore = async () => {
        const isRestored = await restoreArchivedItem(user.uid, encryption, {
          itemId,
          archivedAt: today,
          heldReleasedOn,
          summary: DELETE_WORDS.restoredLine(name),
        });
        if (!isRestored) {
          addToast({ title: DELETE_WORDS.changed, type: 'info' });
          return;
        }
        await finishRestore();
      };
      const finishRestore = async () => {
        if (await takeBack()) {
          addToast({ title: DELETE_WORDS.restored(name), type: 'success' });
          return;
        }
        addToast({
          title: DELETE_WORDS.restoredNotMoved(name, toName),
          type: 'info',
          duration: UNDO_WINDOW_MS,
          action: {
            label: DELETE_WORDS.moveBack,
            onClick: () => void finishRestore(),
          },
        });
      };
      addToast({
        title: DELETE_WORDS.deleted(name),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: DELETE_WORDS.undo,
          onClick: () =>
            void restore().catch((restoreError: unknown) =>
              addToast({
                title: getErrorMessage(restoreError, DELETE_WORDS.failed),
                type: 'error',
              }),
            ),
        },
      });
      onDeleted();
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, DELETE_WORDS.failed));
    } finally {
      setIsSaving(false);
    }
  };

  const getSentence = () => {
    if (!hasMoney)
      return [DELETE_WORDS.nothing(name), shareLine].filter(Boolean).join(' ');
    const holds = DELETE_WORDS.holds(name, amount);
    if (isWaiting) return `${holds} ${DELETE_WORDS.where}`;
    return [holds, DELETE_WORDS.toFree, shareLine].filter(Boolean).join(' ');
  };
  const isChoosing = hasMoney && (isWaiting || isElsewhere);
  const moveRows = [
    [DELETE_WORDS.moves, amount],
    [DELETE_WORDS.from, name],
    [DELETE_WORDS.to, DELETE_WORDS.free],
  ];

  return (
    <div data-delete-item='' className='space-y-4'>
      <p className='text-pretty'>
        <MaskedText>{getSentence()}</MaskedText>
      </p>
      {hasMoney && !isChoosing && (
        <dl className='border-border space-y-1 rounded-2xl border bg-(--color-card) p-3 text-sm'>
          {moveRows.map(([label, value]) => (
            <div key={label} className='flex justify-between gap-3'>
              <dt className='text-muted-foreground'>{label}</dt>
              <dd className='min-w-0 text-right font-medium wrap-break-word tabular-nums'>
                <MaskedText>{value}</MaskedText>
              </dd>
            </div>
          ))}
        </dl>
      )}
      {isChoosing && (
        <div className='border-border space-y-2 rounded-2xl border bg-(--color-card) p-3'>
          <div
            role='radiogroup'
            aria-label={DELETE_WORDS.where}
            className='space-y-2'
          >
            {shownOptions.map(({ value, label }) => (
              <ChoiceCard
                key={value}
                isMarked
                label={label}
                meaning={getDetail(value)}
                isChosen={pick === value}
                onPick={() => setPick(value)}
              />
            ))}
          </div>
          {options.length > shownOptions.length && (
            <Button
              type='button'
              variant='tertiary'
              size='sm'
              className='min-h-10 w-full'
              onClick={() => setIsAllShown(true)}
            >
              {DELETE_WORDS.showAll(options.length)}
            </Button>
          )}
        </div>
      )}
      {onPause && (
        <Button
          type='button'
          variant='tertiary'
          className='text-foreground! min-h-11 w-full justify-between! gap-2 px-0! font-medium'
          disabled={isSaving}
          onClick={onPause}
        >
          {DELETE_WORDS.pause}
          <ChevronRight className='size-4 shrink-0' aria-hidden='true' />
        </Button>
      )}
      <p className='text-muted-foreground flex items-start gap-2 text-sm'>
        <Info className='mt-0.5 size-4 shrink-0' aria-hidden='true' />
        {kind === 'envelope' && isTrackingLevel(level)
          ? DELETE_WORDS.purchases(name)
          : DELETE_WORDS.history}
      </p>
      {hasMoney && !isChoosing && (
        <Button
          type='button'
          variant='link'
          className='min-h-10 px-0 font-semibold no-underline!'
          onClick={() => setIsElsewhere(true)}
        >
          {DELETE_WORDS.elsewhere}
          <ChevronRight className='ml-1 size-4' aria-hidden='true' />
        </Button>
      )}
      {pairedNames.length > 0 && (
        <InlineNotice tone='info'>
          {PAIRING_STOP_WORDS.stops(pairedNames)}
        </InlineNotice>
      )}
      {paidFirstNames.length > 0 && (
        <InlineNotice tone='info'>
          {PAIRING_STOP_WORDS.payStops(paidFirstNames)}
        </InlineNotice>
      )}
      {note === null ? (
        <div>
          <RevealChip
            icon={<NotebookPen className='size-4' aria-hidden='true' />}
            onClick={() => setNote('')}
          >
            {DELETE_WORDS.addNote}
          </RevealChip>
        </div>
      ) : (
        <Textarea
          aria-label={DELETE_WORDS.note}
          rows={2}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      )}
      {error !== null && <InlineNotice tone='warning'>{error}</InlineNotice>}
      <div className='form-footer space-y-2'>
        <Button
          type='button'
          variant='destructive'
          className='min-h-11 w-full'
          loading={isSaving}
          disabled={isSaving || pick === null}
          onClick={() => void remove()}
        >
          {pick === null
            ? mask(DELETE_WORDS.pick(amount))
            : DELETE_WORDS.title(name)}
        </Button>
        <Button
          type='button'
          variant='outline'
          className='min-h-11 w-full'
          disabled={isSaving}
          onClick={onCancel}
        >
          {DELETE_WORDS.cancel}
        </Button>
      </div>
    </div>
  );
}

export default DeleteItemScreen;
