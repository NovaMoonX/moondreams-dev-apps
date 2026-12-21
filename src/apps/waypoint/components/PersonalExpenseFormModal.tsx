import { useMemo, useState } from 'react';

import {
  Button,
  Form,
  FormFactories,
  Textarea,
} from '@moondreamsdev/dreamer-ui/components';
import AppSelect from '@/components/AppSelect';
import type { FormField } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';
import { Lock, StickyNote } from 'lucide-react';

import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useFormDraft, useKeepFormDraft } from '@/hooks/useFormDraft';
import { useUnsavedWork } from '@/hooks/useUnsavedWork';
import DebugDetails from '@/components/DebugDetails';
import DeleteIconButton from '@/components/DeleteIconButton';
import DraftRestoredNotice from '@/components/DraftRestoredNotice';
import AddFieldChips, {
  RemovableField,
} from '@/components/forms/AddFieldChips';
import PickOrCreate, { NEW_CHOICE } from '@/components/forms/PickOrCreate';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { getDayOptions } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { MAX_DAYS_OUTSIDE_TRIP } from '@apps/waypoint/constants';
import type {
  ExpenseCategory,
  ExpenseStatus,
  PersonalExpense,
  TripSpace,
} from '@apps/waypoint/types';
import {
  getExpenseCategoryKey,
  getExpenseCategoryKeyLabel,
  parseExpenseCategoryKey,
  toCustomCategoryKey,
} from '@apps/waypoint/utils/expenseCategories';

interface CategoryValue {
  choice: string;
  newLabel: string;
}

interface PersonalExpenseFormData {
  title: string;
  category: CategoryValue;
  amount: string;
  status: ExpenseStatus;
  dayIndex: string;
  note: string;
}

export interface PersonalExpenseSubmitValues {
  title: string;
  amount: number;
  status: ExpenseStatus;
  dayIndex: number | null;
  category: ExpenseCategory;
  customCategoryLabel: string | null;
  note: string | null;
}

interface PersonalExpenseFormModalProps {
  isOpen: boolean;
  trip: TripSpace;
  initialExpense: PersonalExpense;
  categoryKeys: string[];
  isSubmitting?: boolean;
  onSubmit: (values: PersonalExpenseSubmitValues) => Promise<void> | void;
  onDelete: () => Promise<void> | void;
  /** Flips paid and still-to-pay on its own, apart from saving the details. */
  onToggleStatus: () => Promise<void> | void;
  /** Its day passed without a final amount; it can be marked paid or put back. */
  isClosed?: boolean;
  onPutBack?: () => Promise<void> | void;
  onClose: () => void;
}

const { custom, input } = FormFactories;

const parseAmount = (value: string) => {
  const parsed = Number(value);
  return value.trim() === '' || !Number.isFinite(parsed) || parsed < 0
    ? null
    : parsed;
};

interface PersonalExpenseDraft {
  formData: PersonalExpenseFormData;
  showNoteField: boolean;
}

const TEXT_KEYS = ['title', 'amount', 'status', 'dayIndex', 'note'] as const;

function parsePersonalExpenseDraft(
  stored: unknown,
): PersonalExpenseDraft | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const { formData, showNoteField } = stored as Partial<PersonalExpenseDraft>;
  if (
    typeof showNoteField !== 'boolean' ||
    typeof formData !== 'object' ||
    formData === null
  )
    return null;
  const isShaped =
    TEXT_KEYS.every((key) => typeof formData[key] === 'string') &&
    typeof formData.category?.choice === 'string' &&
    typeof formData.category?.newLabel === 'string';
  return isShaped ? { formData, showNoteField } : null;
}

const resolveCategory = ({ choice, newLabel }: CategoryValue) =>
  choice === NEW_CHOICE || choice === '' ? newLabel.trim() || null : choice;

function PersonalExpenseFormModal({
  isOpen,
  trip,
  initialExpense,
  categoryKeys,
  isSubmitting = false,
  onSubmit,
  onDelete,
  onToggleStatus,
  isClosed = false,
  onPutBack,
  onClose,
}: PersonalExpenseFormModalProps) {
  const { confirm } = useActionModal();
  const [error, setError] = useState<string | null>(null);
  const [isToggling, setIsToggling] = useState(false);
  const [putBackError, setPutBackError] = useState<string | null>(null);
  const expectedLabel = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: initialExpense.currency,
  }).format(initialExpense.amount);
  const startData: PersonalExpenseFormData = {
    title: initialExpense.title,
    category: { choice: getExpenseCategoryKey(initialExpense), newLabel: '' },
    amount: isClosed ? '' : String(initialExpense.amount),
    status: initialExpense.status,
    dayIndex:
      initialExpense.dayIndex === null ? '' : String(initialExpense.dayIndex),
    note: initialExpense.note ?? '',
  };
  const draftKey = `waypoint:personal-expense:${initialExpense.id}`;
  const draft = useFormDraft({
    key: draftKey,
    base: startData,
    parse: parsePersonalExpenseDraft,
  });
  const [showNoteField, setShowNoteField] = useState(
    draft.restored?.showNoteField ?? Boolean(initialExpense.note),
  );
  const [formData, setFormData] = useState<PersonalExpenseFormData>(() => {
    const restored = draft.restored?.formData;
    if (!restored) return startData;
    const { choice } = restored.category;
    const isCategoryKnown =
      choice === '' || choice === NEW_CHOICE || categoryKeys.includes(choice);
    return isCategoryKnown
      ? restored
      : { ...restored, category: startData.category };
  });
  const [formKey, setFormKey] = useState(0);
  const isDirty =
    formData.title !== initialExpense.title ||
    formData.amount !== startData.amount ||
    formData.dayIndex !==
      (initialExpense.dayIndex === null
        ? ''
        : String(initialExpense.dayIndex)) ||
    formData.note !== (initialExpense.note ?? '') ||
    showNoteField !== Boolean(initialExpense.note) ||
    formData.category.choice !== getExpenseCategoryKey(initialExpense);
  useUnsavedWork(() => isDirty);
  const requestClose = useDiscardGuard({
    isDirty,
    onClose,
    isBusy: isSubmitting,
  });
  const draftValue = useMemo(
    () => ({ formData, showNoteField }),
    [formData, showNoteField],
  );
  useKeepFormDraft({
    isRestored: draft.restored !== null,
    key: draftKey,
    base: startData,
    value: draftValue,
    isDirty,
  });

  const startOver = () => {
    setFormData(startData);
    setShowNoteField(Boolean(initialExpense.note));
    setFormKey((current) => current + 1);
    draft.hideNotice();
  };
  const isFormComplete =
    formData.title.trim() !== '' &&
    resolveCategory(formData.category) !== null &&
    parseAmount(formData.amount) !== null;
  const dayOptions = useMemo(
    () => [
      { value: '', text: 'No specific day' },
      ...getDayOptions(
        trip.startDate,
        trip.endDate,
        initialExpense.dayIndex,
        MAX_DAYS_OUTSIDE_TRIP,
      ).map(({ value, label }) => ({ value, text: label })),
    ],
    [trip.startDate, trip.endDate, initialExpense.dayIndex],
  );
  const categoryOptions = useMemo(
    () =>
      categoryKeys.map((key) => ({
        value: key,
        label: getExpenseCategoryKeyLabel(key),
      })),
    [categoryKeys],
  );

  const fields = useMemo(() => {
    const nextFields: FormField[] = [
      input({
        name: 'title',
        label: 'Expense title',
        placeholder: 'Dinner reservation',
        variant: 'outline',
      }),
      input({
        name: 'amount',
        label: 'How much is it?',
        type: 'number',
        placeholder: isClosed ? `${expectedLabel} expected` : '0.00',
        variant: 'outline',
      }),
      custom({
        name: 'category',
        label: 'Category',
        renderComponent: (props) => {
          const value = props.value as CategoryValue;
          return (
            <PickOrCreate
              label='Category'
              options={categoryOptions}
              choice={value.choice}
              newText={value.newLabel}
              newPillLabel='New category'
              newPlaceholder='Souvenirs'
              showAll
              onChange={(choice, newLabel) =>
                props.onValueChange({ choice, newLabel })
              }
            />
          );
        },
      }),
      custom({
        name: 'dayIndex',
        label: 'Trip day',
        renderComponent: (props) => (
          <AppSelect
            options={dayOptions}
            value={props.value as string}
            onChange={(value) => props.onValueChange(value)}
          />
        ),
      }),
    ];

    if (showNoteField) {
      nextFields.push(
        custom({
          name: 'note',
          label: '',
          renderComponent: (props) => (
            <RemovableField
              label='Note'
              removeLabel='Remove note'
              onRemove={() => setShowNoteField(false)}
            >
              <Textarea
                rows={2}
                value={props.value as string}
                onChange={(event) => props.onValueChange(event.target.value)}
                variant='outline'
                placeholder='Anything worth remembering'
              />
            </RemovableField>
          ),
        }),
      );
    }

    return nextFields;
  }, [categoryOptions, dayOptions, expectedLabel, isClosed, showNoteField]);

  const handleSubmit = async (data: PersonalExpenseFormData) => {
    const amount = parseAmount(data.amount);
    const categoryChoice = resolveCategory(data.category);
    if (!data.title.trim() || amount === null || categoryChoice === null) {
      setError('Enter a title, a category and an amount.');
      return;
    }

    const { category, customCategoryLabel } = parseExpenseCategoryKey(
      data.category.choice === NEW_CHOICE
        ? toCustomCategoryKey(categoryChoice)
        : categoryChoice,
    );
    setError(null);
    try {
      await onSubmit({
        title: data.title,
        amount,
        status: isClosed ? 'PAID' : data.status,
        dayIndex: data.dayIndex === '' ? null : Number(data.dayIndex),
        category,
        customCategoryLabel,
        note: showNoteField ? data.note.trim() || null : null,
      });
    } catch (submitError) {
      setError(getErrorMessage(submitError, 'Unable to save this expense.'));
    }
  };

  const handleToggleStatus = async () => {
    setIsToggling(true);
    try {
      await onToggleStatus();
    } catch (toggleError) {
      setError(getErrorMessage(toggleError, 'Unable to update this expense.'));
    } finally {
      setIsToggling(false);
    }
  };

  const handlePutBack = async () => {
    setIsToggling(true);
    setPutBackError(null);
    try {
      await onPutBack?.();
    } catch (caught) {
      setPutBackError(getErrorMessage(caught, 'Unable to put this back.'));
    } finally {
      setIsToggling(false);
    }
  };

  const handleDelete = async () => {
    const confirmed = await confirm({
      title: 'Delete expense',
      message: `Delete "${initialExpense.title}"? This action cannot be undone.`,
      destructive: true,
    });
    if (!confirmed) {
      return;
    }
    try {
      await onDelete();
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, 'Unable to delete this expense.'));
    }
  };

  return (
    <FormSheet isOpen={isOpen} onClose={requestClose} title='Personal expense'>
      <p className='text-muted-foreground mb-4 flex items-start gap-2 text-sm'>
        <Lock className='mt-0.5 h-4 w-4 shrink-0' aria-hidden='true' />
        <span>
          Only you can see this. It stays out of everyone’s list, totals and
          dues.
        </span>
      </p>
      {isClosed && initialExpense.status === 'EXPECTED' ? (
        <div className='bg-muted/50 mb-4 space-y-1 rounded-xl px-3 py-2'>
          <p className='text-sm font-medium text-pretty'>
            Closed · its day passed without a final amount. You expected{' '}
            {expectedLabel}.
          </p>
          {onPutBack && isDirty && (
            <p className='text-muted-foreground text-xs'>
              Save your changes first
            </p>
          )}
          {onPutBack && !isDirty && (
            <Button
              type='button'
              variant='tertiary'
              size='sm'
              className='min-h-10 px-0!'
              loading={isToggling}
              disabled={isToggling}
              onClick={() => void handlePutBack()}
            >
              Put it back
            </Button>
          )}
          {putBackError && (
            <>
              <p role='alert' className='text-destructive text-sm'>
                {putBackError}
              </p>
              <DebugDetails message={putBackError} />
            </>
          )}
        </div>
      ) : (
        <div className='bg-muted/50 mb-4 flex items-center justify-between gap-3 rounded-xl px-3'>
          <p className='text-sm font-medium'>
            {initialExpense.status === 'PAID' ? '💸 Paid' : '⏳ Still to pay'}
          </p>
          {isDirty ? (
            <p className='text-muted-foreground text-xs'>
              Save your changes first
            </p>
          ) : (
            <Button
              type='button'
              variant='link'
              size='sm'
              className='min-h-10 px-0!'
              loading={isToggling}
              disabled={isToggling}
              onClick={() => void handleToggleStatus()}
            >
              {initialExpense.status === 'PAID'
                ? 'Mark as unpaid'
                : 'Mark paid'}
            </Button>
          )}
        </div>
      )}
      {draft.isNoticeShown && (
        <div className='mb-4'>
          <DraftRestoredNotice
            onStartOver={startOver}
            onDismiss={draft.hideNotice}
          />
        </div>
      )}
      <Form
        key={formKey}
        id='waypoint-personal-expense'
        form={fields}
        initialData={formData}
        columns={1}
        spacing='normal'
        onDataChange={(data) => setFormData(data as PersonalExpenseFormData)}
        onSubmit={(data) => void handleSubmit(data as PersonalExpenseFormData)}
        submitButton={
          <div className='contents'>
            {!showNoteField && (
              <div className='col-span-full mb-4'>
                <AddFieldChips
                  heading='Add to this expense'
                  chips={[
                    {
                      key: 'note',
                      label: 'Note',
                      icon: <StickyNote className='h-4 w-4' />,
                    },
                  ]}
                  onAdd={() => setShowNoteField(true)}
                />
              </div>
            )}
            {error && (
              <p
                key={error}
                role='alert'
                ref={(node) => node?.scrollIntoView({ block: 'center' })}
                className='text-destructive col-span-full mb-3 text-sm'
              >
                {error}
              </p>
            )}
            <ModalFooterActions
              leftActions={
                <DeleteIconButton
                  onClick={() => void handleDelete()}
                  disabled={isSubmitting}
                />
              }
              cancelAction={
                <Button
                  type='button'
                  variant='secondary'
                  onClick={requestClose}
                >
                  Cancel
                </Button>
              }
              rightActions={
                <Button
                  type='submit'
                  loading={isSubmitting}
                  disabled={isSubmitting || !isFormComplete}
                >
                  {isSubmitting
                    ? 'Saving…'
                    : isClosed
                      ? 'Save what it cost'
                      : 'Save'}
                </Button>
              }
            />
          </div>
        }
      />
    </FormSheet>
  );
}

export default PersonalExpenseFormModal;
