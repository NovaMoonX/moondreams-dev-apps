import { useMemo, useRef, useState } from 'react';

import {
  Button,
  Form,
  FormFactories,
  Input,
  Label,
  Textarea,
} from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import DeleteIconButton from '@/components/DeleteIconButton';
import { COMPACT_INPUT_CLASS } from '@/components/forms/Field';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import ShowMoreButton from '@/components/ShowMoreButton';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useGrowingTextarea } from '@/hooks/useGrowingTextarea';
import { useAppDispatch, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import UnitSelect from '@apps/pinch/components/shared/UnitSelect';
import { MAX_SHOPPING_NOTE_LENGTH } from '@apps/pinch/constants';
import {
  setShoppingItemNote,
  updateShoppingItem,
} from '@apps/pinch/store/actions/shoppingActions';
import {
  selectPinchSettings,
  selectShoppingById,
  selectShoppingItems,
  selectShoppingPlannedParts,
  selectShoppingSourceContext,
  selectShoppingSourceLabels,
} from '@apps/pinch/store/selectors';
import type { ShoppingItem, Unit } from '@apps/pinch/types';
import {
  formatShopAmount,
  getRowSourceShares,
  getShoppingNotesText,
  getShoppingItemId,
  isValidAmount,
  joinWords,
  roundAmount,
  sumShopAmounts,
} from '@apps/pinch/utils/shopping';
import { formatSize } from '@apps/pinch/utils/productFormat';

const SHARES_SHOWN = 5;
const SHARES_FOLD_MIN_HIDDEN = 4;
const NOTE_MAX_LINES = 4;

const { custom } = FormFactories;

interface ShoppingItemSheetProps {
  uid: string;
  name: string;
  /** The day the screen opened on, for naming planned meals. */
  todayKey: string;
  /** The stored items one row of the list stands for, largest first. */
  items: (ShoppingItem & { ingredientId: string })[];
  onClose: () => void;
  /** Takes the row off at once; the list offers an Undo. */
  onRemove: () => void;
}

function ShoppingItemSheet({
  uid,
  name,
  todayKey,
  items,
  onClose,
  onRemove,
}: ShoppingItemSheetProps) {
  const dispatch = useAppDispatch();
  const itemsById = useAppSelector(selectShoppingById);
  const { units } = useAppSelector(selectPinchSettings);
  const allItems = useAppSelector(selectShoppingItems);
  const labels = useAppSelector(selectShoppingSourceLabels);
  const context = useAppSelector(selectShoppingSourceContext);
  const parts = useAppSelector(selectShoppingPlannedParts);
  const [isAllShown, setIsAllShown] = useState(false);
  const shares = useMemo(
    () => getRowSourceShares(items, allItems, labels, context, todayKey, parts),
    [items, allItems, labels, context, todayKey, parts],
  );
  const isFolded =
    !isAllShown && shares.length - SHARES_SHOWN >= SHARES_FOLD_MIN_HIDDEN;
  const shownShares = isFolded ? shares.slice(0, SHARES_SHOWN) : shares;
  const [item] = items;
  const [savedNote] = useState(
    () =>
      joinWords([
        ...items.map((rowItem) => rowItem.note),
        getShoppingNotesText(
          item.ingredientId,
          items.flatMap((rowItem) =>
            rowItem.note === undefined ? (rowItem.sources ?? []) : [],
          ),
          context,
        ),
      ]) ?? '',
  );
  const [noteText, setNoteText] = useState(savedNote);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  useGrowingTextarea(noteRef, noteText, NOTE_MAX_LINES);
  const noteValue = noteText.trim() === '' ? null : noteText.trim();
  const isNoteChanged = noteText.trim() !== savedNote;
  const [shown] = useState(
    () => sumShopAmounts(items) ?? { amount: item.amount, unit: item.unit },
  );
  const [amountText, setAmountText] = useState(
    shown.amount === null ? '' : String(shown.amount),
  );
  const [unit, setUnit] = useState<Unit>(shown.unit);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rowIds = items.map((rowItem) => rowItem.id);
  const amount =
    amountText.trim() === '' ? null : roundAmount(Number(amountText));
  const isValid = amount !== null && isValidAmount(amount);
  const isChanged = amount !== shown.amount || unit !== shown.unit;
  const canSave = isChanged ? isValid : isNoteChanged;
  const requestClose = useDiscardGuard({
    isDirty: isChanged || isNoteChanged,
    isBusy: isSubmitting,
    onClose,
  });
  const newUnitId = getShoppingItemId(item.ingredientId, unit);
  const inNewUnit = rowIds.includes(newUnitId)
    ? undefined
    : itemsById.get(newUnitId);

  const getNote = () => {
    if (!inNewUnit) {
      if (isNoteChanged && !isChanged) return null;
      if (!isValid) return 'Add an amount to save.';

      const amounts = items.flatMap((rowItem) =>
        rowItem.amount === null
          ? []
          : [
              formatShopAmount(
                { amount: rowItem.amount, unit: rowItem.unit },
                units,
              ),
            ],
      );
      if (amounts.length > 1) {
        return `On your list as ${amounts.join(' and ')}. Saving keeps one amount.`;
      }
      const readable = formatShopAmount({ amount, unit }, units);
      const isStepped =
        readable !== null && readable !== formatSize(amount, unit);
      if (isChanged) return isStepped ? `On your list as ${readable}.` : null;
      return isStepped
        ? `That's ${readable} on your list.`
        : 'Change the amount or unit to save.';
    }
    const there =
      inNewUnit.amount === null
        ? name
        : formatShopAmount(
            { amount: inNewUnit.amount, unit: inNewUnit.unit },
            units,
          );
    if (!inNewUnit.isChecked) {
      return `You already have ${there} on your list. This adds to it.`;
    }
    return isValid
      ? `You already got ${there}. This puts it back on your list at ${formatShopAmount({ amount, unit }, units)}.`
      : `You already got ${there}. This puts it back on your list.`;
  };

  const fields = useMemo(
    () => [
      custom({
        name: 'amount',
        label: '',
        renderComponent: () => (
          <div className='space-y-1'>
            <Label className='text-muted-foreground text-xs'>How much</Label>
            <div className='flex items-center gap-2'>
              <Input
                type='number'
                inputMode='decimal'
                min={0}
                step='any'
                variant='outline'
                aria-label={`Amount of ${name}`}
                className={join(COMPACT_INPUT_CLASS, 'min-w-0')}
                value={amountText}
                onChange={(event) => setAmountText(event.target.value)}
              />
              <UnitSelect
                value={unit}
                className='w-24 shrink-0'
                triggerClassName='h-10! py-0!'
                onChange={setUnit}
              />
            </div>
          </div>
        ),
      }),
    ],
    [name, amountText, unit],
  );

  const handleSubmit = async () => {
    if (!canSave) {
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      if (isChanged && amount !== null) {
        await dispatch(
          updateShoppingItem({
            uid,
            item,
            mergedIds: rowIds.slice(1),
            amount,
            unit,
            ...(isNoteChanged ? { note: noteValue } : {}),
          }),
        ).unwrap();
      } else {
        await dispatch(
          setShoppingItemNote({ uid, ids: rowIds, note: noteValue }),
        ).unwrap();
      }
      onClose();
    } catch (submitError) {
      setError(getErrorMessage(submitError, 'Unable to save this change.'));
      setIsSubmitting(false);
    }
  };

  return (
    <FormSheet isOpen onClose={requestClose} title={name}>
      <div className='mb-4 space-y-1'>
        <Label
          htmlFor='pinch-shopping-note'
          className='text-muted-foreground text-xs'
        >
          Note
        </Label>
        <Textarea
          id='pinch-shopping-note'
          ref={noteRef}
          rows={1}
          variant='outline'
          placeholder='finely chopped, the brand you like…'
          maxLength={MAX_SHOPPING_NOTE_LENGTH}
          value={noteText}
          onChange={(event) => setNoteText(event.target.value)}
        />
      </div>
      {shares.length > 0 && (
        <div className='mb-4'>
          <p className='text-muted-foreground mb-1.5 text-xs'>For</p>
          <ul className='border-border divide-border divide-y rounded-2xl border px-3'>
            {shownShares.map((share) => {
              const amountText = formatShopAmount(share.amount, units);
              return (
                <li
                  key={share.source}
                  className='flex items-start justify-between gap-3 py-2 text-sm'
                >
                  <span className='min-w-0'>
                    <span className='block wrap-break-word'>{share.name}</span>
                    {share.dish && (
                      <span className='text-muted-foreground block text-xs wrap-break-word'>
                        {share.dish}
                      </span>
                    )}
                    {share.words && (
                      <span className='text-muted-foreground block text-xs wrap-break-word'>
                        {share.words}
                      </span>
                    )}
                  </span>
                  {amountText && (
                    <span className='text-muted-foreground shrink-0 whitespace-nowrap'>
                      {amountText}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {isFolded && (
            <ShowMoreButton onClick={() => setIsAllShown(true)}>
              Show {shares.length - SHARES_SHOWN} more
            </ShowMoreButton>
          )}
        </div>
      )}
      <Form
        id='pinch-shopping-item'
        form={fields}
        initialData={{ amount: '' }}
        columns={1}
        onSubmit={() => {
          void handleSubmit();
        }}
        submitButton={
          <ModalFooterActions
            note={getNote()}
            leftActions={
              <DeleteIconButton
                label='Remove'
                onClick={onRemove}
                disabled={isSubmitting}
              />
            }
            cancelAction={
              <Button
                type='button'
                variant='secondary'
                onClick={requestClose}

                disabled={isSubmitting}
              >
                Cancel
              </Button>
            }
            rightActions={
              <Button
                type='submit'
                loading={isSubmitting}
                disabled={isSubmitting || !canSave}
              >
                Save
              </Button>
            }
          />
        }
      />
      {error && <p className='text-destructive mt-3 text-sm'>{error}</p>}
    </FormSheet>
  );
}

export default ShoppingItemSheet;
