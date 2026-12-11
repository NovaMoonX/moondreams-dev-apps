import { useEffect, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { CircleCheck, Lock } from 'lucide-react';

import BatchReview, {
  type BatchReviewRow,
  type BatchReviewSection,
} from '@/components/BatchReview';
import AppCheckbox from '@/components/AppCheckbox';
import DebugDetails from '@/components/DebugDetails';
import LockedButton from '@/components/LockedButton';
import MoneyInput from '@/components/MoneyInput';
import Subview from '@/components/Subview';
import { deferAction, useHiddenDeferredKeys } from '@/lib/undo/deferredUndo';
import { useAppDispatch } from '@/store';
import { generateUuid } from '@/utils';
import { formatDateShortUTC } from '@/utils/formatUtils';
import { getDayDateLabel, getDayLabel } from '@/utils/dateRangeUtils';
import PayerChip, {
  PayerPills,
  type PayerMember,
} from '@apps/waypoint/components/PayerChip';
import {
  deleteClosedExpenses,
  deleteClosedPersonalExpenses,
  putBackClosedExpenses,
  putPersonalExpenseBack,
  settleClosedExpenses,
  settleClosedPersonalExpenses,
  type CloseOutWriteResult,
} from '@apps/waypoint/store/actions/expenseActions';
import type {
  PersonalExpense,
  TripExpense,
  TripSpace,
} from '@apps/waypoint/types';
import {
  describeBatchSave,
  EACH_OWN,
  getBasisLabel,
  type BatchPayerDraft,
  type PayerChoice,
} from '@apps/waypoint/utils/closeOutBatches';
import { formatCloseOutRange } from '@apps/waypoint/components/closeOutFormat';
import { readPersonalAmount } from '@apps/waypoint/utils/personalAmount';
import { getExpenseTotalAmount } from '@apps/waypoint/utils/splitCalculators';

const DAY_MS = 86_400_000;
const DONE_CLOSE_MS = 1500;
const MAX_NAMED = 3;
const FOLD_PAST_ROWS = 8;
const NO_PAYER_DRAFT: BatchPayerDraft = { batchPayer: null, rowPayers: {} };

interface SettleClosedSubviewProps {
  trip: TripSpace;
  currentUserId: string;
  currency: string;
  memberIds: string[];
  members: PayerMember[];
  exact: TripExpense[];
  estimates: TripExpense[];
  yours: PersonalExpense[];
  /** A Viewer or Commenter reads the shared rows and answers only their own. */
  canAnswerShared: boolean;
  getLinkedDay: (id: string) => number | null;
  onClose: () => void;
  onLeaveRest: (ids: string[]) => void;
}

const parseAmount = (text: string | undefined): number | null => {
  const value = Number((text ?? '').trim());
  return (text ?? '').trim() !== '' && Number.isFinite(value) && value > 0
    ? value
    : null;
};

const shownPriceOf = (expense: {
  amount: number | null;
  amountMin?: number | null;
  amountMax?: number | null;
}) => ({
  amount: expense.amount,
  amountMin: expense.amountMin ?? null,
  amountMax: expense.amountMax ?? null,
});

const toPayerUid = (choice: PayerChoice): string | null =>
  choice === EACH_OWN ? null : choice;

const nameList = (names: string[]): string =>
  names.length <= MAX_NAMED
    ? names.length > 1
      ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
      : (names[0] ?? '')
    : `${names.slice(0, MAX_NAMED).join(', ')} and ${names.length - MAX_NAMED} more`;

const toNumberHint = (value: number): string =>
  Number.isInteger(value) ? String(value) : value.toFixed(2);

const getAmountRange = (
  expense: Pick<TripExpense, 'amount' | 'amountMin' | 'amountMax'>,
) => ({
  min: expense.amount ?? expense.amountMin ?? 0,
  max: expense.amount ?? expense.amountMax ?? expense.amountMin ?? 0,
});

const byDay = <T extends { dayIndex: number | null }>(rows: T[]): T[] =>
  [...rows].sort((a, b) => (a.dayIndex ?? Infinity) - (b.dayIndex ?? Infinity));

function SettleClosedSubview({
  trip,
  currentUserId,
  currency,
  memberIds,
  members,
  exact,
  estimates,
  yours,
  canAnswerShared,
  getLinkedDay,
  onClose,
  onLeaveRest,
}: SettleClosedSubviewProps) {
  const dispatch = useAppDispatch();
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const hiddenKeys = useHiddenDeferredKeys();
  const dayCount = Math.max(
    1,
    Math.floor((trip.endDate - trip.startDate) / DAY_MS) + 1,
  );
  const [opening] = useState(() => {
    const days = [...exact, ...estimates, ...yours].flatMap((row) =>
      row.dayIndex === null ? [] : [row.dayIndex],
    );
    const total = exact.length + estimates.length + yours.length;
    const first = Math.min(...days);
    const last = Math.max(...days);
    const dayText = (dayIndex: number) =>
      formatDateShortUTC(trip.startDate + dayIndex * DAY_MS);
    const meta =
      days.length === 0
        ? `${total} closed`
        : first === last
          ? `${total} from ${dayText(first)}`
          : `${total} from ${dayText(first)} to ${dayText(last)}`;
    return { total, meta };
  });
  const [exactDraft, setExactDraft] = useState<BatchPayerDraft>(NO_PAYER_DRAFT);
  const [estimateDraft, setEstimateDraft] =
    useState<BatchPayerDraft>(NO_PAYER_DRAFT);
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [amounts, setAmounts] = useState<Readonly<Record<string, string>>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<
    Array<{ key: string; ids: string[] }>
  >([]);
  const [lastFailure, setLastFailure] = useState<{
    message: string;
    facts: string[];
  } | null>(null);
  const [paidCount, setPaidCount] = useState(0);
  const [savedCount, setSavedCount] = useState(0);
  const [putBackCount, setPutBackCount] = useState(0);

  const hiddenIds = new Set(
    deleting
      .filter((batch) => hiddenKeys.has(batch.key))
      .flatMap((batch) => batch.ids),
  );
  const isShown = (row: { id: string }) => !hiddenIds.has(row.id);
  const exactRows = byDay(exact.filter(isShown));
  const estimateRows = byDay(estimates.filter(isShown));
  const yourRows = byDay(yours.filter(isShown));
  const remaining = exactRows.length + estimateRows.length + yourRows.length;
  const answered = paidCount + savedCount;
  const deletedCount = deleting
    .flatMap((batch) => batch.ids)
    .filter(
      (id) =>
        hiddenIds.has(id) ||
        ![...exact, ...estimates, ...yours].some((row) => row.id === id),
    ).length;
  const outcomes = [
    paidCount > 0 ? `${paidCount} marked paid` : null,
    savedCount > 0 ? `${savedCount} saved` : null,
    putBackCount > 0 ? `${putBackCount} put back` : null,
    deletedCount > 0 ? `${deletedCount} deleted` : null,
  ].filter((part) => part !== null);
  const setAside = [
    putBackCount > 0 ? `${putBackCount} put back` : null,
    deletedCount > 0 ? `${deletedCount} deleted` : null,
  ].filter((part) => part !== null);
  const isAllDone = opening.total > 0 && remaining === 0;

  useEffect(() => {
    if (!isAllDone) {
      return undefined;
    }
    const timer = window.setTimeout(onClose, DONE_CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [isAllDone, onClose]);

  const memberName = (uid: string) => {
    const name =
      members.find((member) => member.uid === uid)?.name ?? 'Trip member';
    return name.trim().split(/\s+/)[0] ?? name;
  };
  const getDayText = (dayIndex: number | null) =>
    dayIndex === null ? 'No day' : getDayDateLabel(trip.startDate, dayIndex);
  const getGroup = (
    dayIndex: number | null,
    rows: Array<{ dayIndex: number | null }>,
  ) => {
    const count = rows.filter((row) => row.dayIndex === dayIndex).length;
    return {
      key: String(dayIndex),
      label: `${dayIndex === null ? 'No day' : getDayLabel(trip.startDate, dayIndex, dayCount)} · ${count}`,
    };
  };
  const formatSum = (rows: TripExpense[]) =>
    formatCloseOutRange(
      rows.reduce(
        (sum, row) => {
          const total =
            getExpenseTotalAmount(row, memberIds) ?? getAmountRange(row).min;
          return { min: sum.min + total, max: sum.max + total };
        },
        { min: 0, max: 0 },
      ),
      currency,
    );

  const announce = (
    result: CloseOutWriteResult,
    titles: Map<string, string>,
    verb: (count: number) => string,
  ) => {
    const titlesOf = (ids: string[]) =>
      nameList(ids.map((id) => titles.get(id) ?? 'an expense'));
    if (result.saved.length > 0 || result.skipped.length > 0) {
      addToast({
        title: verb(result.saved.length),
        description:
          result.skipped.length > 0
            ? `${result.skipped.length} ${result.skipped.length === 1 ? 'was' : 'were'} already paid or changed by someone else.`
            : undefined,
        type: 'success',
      });
    }
    if (result.failed.length > 0 || result.error !== null) {
      setLastFailure({
        message: result.rawError ?? result.error ?? 'A chunk of writes failed',
        facts: [
          `Failed: ${result.failed.join(', ') || 'none'}`,
          `Saved: ${result.saved.length} · Skipped: ${result.skipped.join(', ') || 'none'}`,
        ],
      });
      addToast({
        title: `Couldn't save ${result.failed.length} of these`,
        description: `${titlesOf(result.failed)}. ${result.error ?? ''}`.trim(),
        type: 'error',
      });
    }
  };

  const settleShared = async (
    sectionKey: string,
    rows: Array<{ id: string; amount: number; payerUid: string | null }>,
    sources: TripExpense[],
    verb: (count: number) => string,
  ) => {
    const titles = new Map(sources.map((row) => [row.id, row.title]));
    setSavingKey(sectionKey);
    try {
      const result = await dispatch(
        settleClosedExpenses({
          tripId: trip.id,
          trip,
          rows: rows.flatMap((row) => {
            const source = sources.find((item) => item.id === row.id);
            return source
              ? [
                  {
                    ...row,
                    linkedDayIndex: getLinkedDay(row.id),
                    shown: shownPriceOf(source),
                  },
                ]
              : [];
          }),
        }),
      ).unwrap();
      setPaidCount((current) => current + result.saved.length);
      announce(result, titles, verb);
    } catch (error) {
      console.error(error);
      setLastFailure({
        message: error instanceof Error ? error.message : String(error),
        facts: [],
      });
      addToast({
        title: "That didn't save",
        description: 'Nothing was changed. Try again in a moment.',
        type: 'error',
      });
    } finally {
      setSavingKey(null);
    }
  };

  const tickedExact = exactRows
    .filter((row) => !unticked.has(row.id))
    .map((row) => row.id);
  const exactSave = describeBatchSave(tickedExact, exactDraft, memberName);
  const getExactAmount = (id: string) => {
    const row = exactRows.find((item) => item.id === id);
    return row ? (row.amount ?? row.amountMin ?? 0) : 0;
  };
  const estimateSave = describeBatchSave(
    estimateRows.map((row) => row.id),
    estimateDraft,
    memberName,
    (id) => parseAmount(amounts[id]) !== null,
  );
  const needsWho = estimateRows.filter(
    (row) =>
      parseAmount(amounts[row.id]) !== null &&
      (estimateDraft.rowPayers[row.id] ?? estimateDraft.batchPayer) === null,
  ).length;
  const needsAmount = estimateRows.filter(
    (row) =>
      parseAmount(amounts[row.id]) === null &&
      (estimateDraft.rowPayers[row.id] ?? estimateDraft.batchPayer) !== null,
  ).length;
  const estimateNote = [
    estimateSave.splitLine,
    needsWho > 0
      ? `${needsWho} ${needsWho === 1 ? 'needs' : 'need'} who paid`
      : '',
    needsAmount > 0
      ? `${needsAmount} ${needsAmount === 1 ? 'needs' : 'need'} an amount`
      : '',
  ]
    .filter((part) => part !== '')
    .join(' · ');
  const yourReady = yourRows.flatMap((row) => {
    const amount = parseAmount(amounts[row.id]);
    return amount === null
      ? []
      : [{ id: row.id, amount, shown: shownPriceOf(row) }];
  });

  const saveYours = async () => {
    setSavingKey('yours');
    try {
      const result = await dispatch(
        settleClosedPersonalExpenses({
          uid: currentUserId,
          trip,
          rows: yourReady,
        }),
      ).unwrap();
      setSavedCount((current) => current + result.saved.length);
      announce(
        result,
        new Map(yourRows.map((row) => [row.id, row.title])),
        (count) => `Saved ${count}`,
      );
    } catch (error) {
      console.error(error);
      setLastFailure({
        message: error instanceof Error ? error.message : String(error),
        facts: [],
      });
      addToast({
        title: "That didn't save",
        description: 'Nothing was changed. Try again in a moment.',
        type: 'error',
      });
    } finally {
      setSavingKey(null);
    }
  };

  const putBack = async (ids: string[]) => {
    const sharedIds = ids.filter((id) =>
      [...exactRows, ...estimateRows].some((row) => row.id === id),
    );
    const personalIds = ids.filter((id) =>
      yourRows.some((row) => row.id === id),
    );
    const titles = new Map(
      [...exactRows, ...estimateRows, ...yourRows].map((row) => [
        row.id,
        row.title,
      ]),
    );
    try {
      const result =
        sharedIds.length > 0
          ? await dispatch(
              putBackClosedExpenses({
                tripId: trip.id,
                trip,
                rows: sharedIds.map((id) => ({
                  id,
                  linkedDayIndex: getLinkedDay(id),
                })),
              }),
            ).unwrap()
          : { saved: [], skipped: [], failed: [], error: null, rawError: null };
      await Promise.all(
        personalIds.map((expenseId) =>
          dispatch(
            putPersonalExpenseBack({ uid: currentUserId, expenseId }),
          ).unwrap(),
        ),
      );
      setPutBackCount(
        (current) => current + result.saved.length + personalIds.length,
      );
      announce(
        { ...result, saved: [...result.saved, ...personalIds] },
        titles,
        (count) =>
          `Put back ${count}. ${count === 1 ? 'It counts' : 'They count'} as expected again.`,
      );
    } catch (error) {
      console.error(error);
      setLastFailure({
        message: error instanceof Error ? error.message : String(error),
        facts: [],
      });
      addToast({
        title: "Couldn't put those back",
        description: 'Try again in a moment.',
        type: 'error',
      });
    }
  };

  const askToDelete = async (ids: string[]) => {
    const picked = [...exactRows, ...estimateRows, ...yourRows].filter((row) =>
      ids.includes(row.id),
    );
    const confirmed = await confirm({
      title:
        picked.length === 1
          ? 'Delete this expense'
          : `Delete ${picked.length} expenses`,
      message: `Delete ${nameList(picked.map((row) => row.title))}? Nobody owes anything for ${picked.length === 1 ? 'it' : 'them'}.`,
      confirmText: 'Delete',
      destructive: true,
    });
    if (!confirmed) {
      return false;
    }
    const personalIds = picked
      .filter((row) => yourRows.some((item) => item.id === row.id))
      .map((row) => row.id);
    const sharedIds = picked
      .map((row) => row.id)
      .filter((id) => !personalIds.includes(id));
    const key = `waypoint-close-out-delete:${trip.id}:${generateUuid()}`;
    setDeleting((current) => [
      ...current,
      { key, ids: picked.map((row) => row.id) },
    ]);
    deferAction(
      key,
      picked.length === 1
        ? `Deleted ${picked[0].title}`
        : `Deleted ${picked.length} expenses`,
      async () => {
        const sharedFailure =
          sharedIds.length > 0
            ? await deleteClosedExpenses(
                trip.id,
                trip,
                sharedIds.map((id) => ({
                  id,
                  linkedDayIndex: getLinkedDay(id),
                })),
              )
            : null;
        const personalFailure =
          personalIds.length > 0
            ? await deleteClosedPersonalExpenses(
                currentUserId,
                trip,
                personalIds,
              )
            : null;
        return sharedFailure ?? personalFailure;
      },
    );
    return true;
  };

  const getAmountMeta = (expense: TripExpense, isGrouped: boolean) =>
    `${formatCloseOutRange(getAmountRange(expense), expense.currency)} ${getBasisLabel(expense.isPerPerson)}${isGrouped ? '' : ` · ${getDayText(expense.dayIndex)}`}`;

  const renderReadOnlyRow =
    (rows: TripExpense[]) =>
    (expense: TripExpense): BatchReviewRow => ({
      key: expense.id,
      searchText: expense.title,
      group:
        rows.length > FOLD_PAST_ROWS
          ? getGroup(expense.dayIndex, rows)
          : undefined,
      render: () => (
        <div className='min-w-0'>
          <p className='line-clamp-2 font-medium text-pretty'>
            {expense.title}
          </p>
          <p className='text-muted-foreground line-clamp-2 text-sm text-pretty'>
            {getAmountMeta(expense, rows.length > FOLD_PAST_ROWS)}
          </p>
        </div>
      ),
    });

  const renderExactRow = (expense: TripExpense): BatchReviewRow => ({
    key: expense.id,
    searchText: expense.title,
    group:
      exactRows.length > FOLD_PAST_ROWS
        ? getGroup(expense.dayIndex, exactRows)
        : undefined,
    render: (isSelecting) => (
      <div className='flex items-center gap-2'>
        {!isSelecting && (
          <AppCheckbox
            checked={!unticked.has(expense.id)}
            aria-label={`Include ${expense.title}`}
            onCheckedChange={(isChecked) =>
              setUnticked((current) =>
                isChecked
                  ? new Set([...current].filter((id) => id !== expense.id))
                  : new Set([...current, expense.id]),
              )
            }
          />
        )}
        <div className='min-w-0 flex-1'>
          <p className='line-clamp-2 font-medium text-pretty'>
            {expense.title}
          </p>
          <p className='text-muted-foreground line-clamp-2 text-sm text-pretty'>
            {getAmountMeta(expense, exactRows.length > FOLD_PAST_ROWS)}
          </p>
        </div>
        <PayerChip
          payer={exactDraft.rowPayers[expense.id] ?? exactDraft.batchPayer}
          isOwnPick={exactDraft.rowPayers[expense.id] !== undefined}
          title={expense.title}
          members={members}
          onPick={(choice) =>
            setExactDraft((current) => ({
              ...current,
              rowPayers: { ...current.rowPayers, [expense.id]: choice },
            }))
          }
        />
      </div>
    ),
  });

  const renderAmountBox = (
    id: string,
    range: { min: number; max: number },
    basis: 'each' | 'total',
  ) => (
    <div className='relative min-w-0 flex-1'>
      <MoneyInput
        value={amounts[id] ?? ''}
        onChange={(value) =>
          setAmounts((current) => ({ ...current, [id]: value }))
        }
        placeholder={
          range.min === range.max
            ? toNumberHint(range.min)
            : `${toNumberHint(range.min)}–${toNumberHint(range.max)}`
        }
        ariaLabel={`What it cost, ${basis}`}
        className='pr-14!'
      />
      <span className='text-muted-foreground pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-sm'>
        {basis}
      </span>
    </div>
  );

  const renderEstimateRow = (expense: TripExpense): BatchReviewRow => ({
    key: expense.id,
    searchText: expense.title,
    group:
      estimateRows.length > FOLD_PAST_ROWS
        ? getGroup(expense.dayIndex, estimateRows)
        : undefined,
    render: () => (
      <div className='space-y-2'>
        <p className='line-clamp-2 font-medium text-pretty'>{expense.title}</p>
        <div className='flex items-center gap-2'>
          {renderAmountBox(
            expense.id,
            getAmountRange(expense),
            getBasisLabel(expense.isPerPerson),
          )}
          <PayerChip
            payer={
              estimateDraft.rowPayers[expense.id] ?? estimateDraft.batchPayer
            }
            isOwnPick={estimateDraft.rowPayers[expense.id] !== undefined}
            needsPayer={
              (estimateDraft.rowPayers[expense.id] ??
                estimateDraft.batchPayer) === null &&
              parseAmount(amounts[expense.id]) !== null
            }
            title={expense.title}
            members={members}
            onPick={(choice) =>
              setEstimateDraft((current) => ({
                ...current,
                rowPayers: { ...current.rowPayers, [expense.id]: choice },
              }))
            }
          />
        </div>
      </div>
    ),
  });

  const renderYourRow = (expense: PersonalExpense): BatchReviewRow => ({
    key: expense.id,
    searchText: expense.title,
    group:
      yourRows.length > FOLD_PAST_ROWS
        ? getGroup(expense.dayIndex, yourRows)
        : undefined,
    render: () => (
      <div className='space-y-2'>
        <div>
          <p className='line-clamp-2 font-medium text-pretty'>
            {expense.title}
          </p>
          {yourRows.length <= FOLD_PAST_ROWS && (
            <p className='text-muted-foreground text-sm'>
              {getDayText(expense.dayIndex)}
            </p>
          )}
        </div>
        {renderAmountBox(expense.id, readPersonalAmount(expense), 'total')}
      </div>
    ),
  });

  const payerHeader = (
    label: string,
    draft: BatchPayerDraft,
    set: (next: BatchPayerDraft) => void,
  ) => (
    <PayerPills
      label={label}
      members={members}
      value={draft.batchPayer}
      onPick={(choice) => set({ ...draft, batchPayer: choice })}
    />
  );

  const hasSharedAhead = exactRows.length > 0;
  const hasEstimatesAhead = hasSharedAhead || estimateRows.length > 0;
  const saveButton = (
    key: string,
    label: string,
    lockedLabel: string,
    count: number,
    isPrimary: boolean,
    lock: { title: string; reason: string },
    onSave: () => void,
  ) =>
    count === 0 ? (
      <LockedButton
        label={lockedLabel}
        title={lock.title}
        className='h-11 w-full'
      >
        <p>{lock.reason}</p>
      </LockedButton>
    ) : (
      <Button
        type='button'
        variant={isPrimary ? 'primary' : 'secondary'}
        className='h-11 w-full'
        loading={savingKey === key}
        onClick={onSave}
      >
        {label.replace('{count}', String(count))}
      </Button>
    );

  const sections: BatchReviewSection[] = [
    {
      key: 'exact',
      title: `Who paid these ${exactRows.length}?`,
      meta: `${exactRows.length} · ${formatSum(exactRows)} · exact amounts`,
      verdict: `${exactRows.length} with an exact amount · ${formatSum(exactRows)}`,
      header: canAnswerShared
        ? payerHeader('Who paid', exactDraft, setExactDraft)
        : undefined,
      rows: exactRows.map(
        canAnswerShared ? renderExactRow : renderReadOnlyRow(exactRows),
      ),
      isSelectable: canAnswerShared,
      footerNote: canAnswerShared ? exactSave.splitLine : undefined,
      footer: canAnswerShared
        ? saveButton(
            'exact',
            'Mark {count} paid',
            'Mark paid',
            exactSave.rows.length,
            true,
            {
              title: 'Pick who paid first',
              reason:
                'Choose who paid above, or set a payer on a row. Nothing is marked paid until someone is picked.',
            },
            () =>
              void settleShared(
                'exact',
                exactSave.rows.map((row) => ({
                  id: row.id,
                  amount: getExactAmount(row.id),
                  payerUid: toPayerUid(row.payer),
                })),
                exactRows,
                (count) => `Marked ${count} paid`,
              ),
          )
        : undefined,
    },
    {
      key: 'estimates',
      title:
        estimateRows.length === 1
          ? '1 was an estimate. What did it cost, and who paid?'
          : `${estimateRows.length} were estimates. What did each cost, and who paid?`,
      verdict: `${estimateRows.length} estimates`,
      header: canAnswerShared
        ? payerHeader('Who paid', estimateDraft, setEstimateDraft)
        : undefined,
      rows: estimateRows.map(
        canAnswerShared ? renderEstimateRow : renderReadOnlyRow(estimateRows),
      ),
      isSelectable: canAnswerShared,
      footerNote: canAnswerShared ? estimateNote : undefined,
      footer: canAnswerShared
        ? saveButton(
            'estimates',
            'Save {count}',
            'Save',
            estimateSave.rows.length,
            !hasSharedAhead,
            {
              title: 'Fill in a row first',
              reason:
                'A row needs an amount and who paid before it can be saved.',
            },
            () =>
              void settleShared(
                'estimates',
                estimateSave.rows.map((row) => ({
                  id: row.id,
                  amount: parseAmount(amounts[row.id]) ?? 0,
                  payerUid: toPayerUid(row.payer),
                })),
                estimateRows,
                (count) => `Saved ${count}`,
              ),
          )
        : undefined,
    },
    {
      key: 'yours',
      title: `Just yours · ${yourRows.length}`,
      verdict: `${yourRows.length} of your own`,
      header: (
        <p className='text-muted-foreground flex items-center gap-1.5 text-sm'>
          <Lock className='h-3.5 w-3.5 shrink-0' aria-hidden='true' />
          Only you can see these.
        </p>
      ),
      rows: yourRows.map(renderYourRow),
      footer: saveButton(
        'yours',
        'Save {count}',
        'Save',
        yourReady.length,
        !hasEstimatesAhead,
        {
          title: 'Fill in a row first',
          reason: 'Type what a row cost before saving it.',
        },
        () => void saveYours(),
      ),
    },
  ];

  return (
    <Subview overlay title='Settle what closed' onClose={onClose}>
      <div className='space-y-6 pb-6'>
        <div className='space-y-1'>
          <p className='text-muted-foreground text-sm'>{opening.meta}</p>
          <p className='text-pretty'>
            These days have passed. Answer what you can; anything you leave
            stays closed and out of the totals.
          </p>
        </div>
        {lastFailure && (
          <DebugDetails
            message={lastFailure.message}
            facts={lastFailure.facts}
          />
        )}
        <BatchReview
          progress={{
            answered: Math.max(0, opening.total - remaining),
            total: opening.total,
            text: [`${answered} of ${opening.total} settled`, ...setAside].join(
              ' · ',
            ),
          }}
          sections={sections}
          done={
            <div
              className='flex flex-col items-center gap-2 py-10 text-center'
              role='status'
            >
              <CircleCheck
                className='text-primary h-10 w-10'
                aria-hidden='true'
              />
              <p className='text-lg font-semibold'>
                {outcomes.length > 0
                  ? `Done: ${outcomes.join(', ')}`
                  : 'All done'}
              </p>
            </div>
          }
          getSelectionBar={({ ids, exit }) => ({
            note: `${ids.length} selected`,
            actions: [
              {
                key: 'delete',
                label: 'Delete',
                isDestructive: true,
                isDisabled: ids.length === 0,
                onClick: () =>
                  void askToDelete(ids).then((isDone) => isDone && exit()),
              },
            ],
            primary: {
              key: 'put-back',
              label: 'Put back',
              isDisabled: ids.length === 0,
              onClick: () => {
                void putBack(ids);
                exit();
              },
            },
          })}
          end={
            <div className='space-y-2 text-center'>
              <Button
                type='button'
                variant='secondary'
                className='h-11 w-full'
                onClick={() =>
                  onLeaveRest(
                    [...exactRows, ...estimateRows, ...yourRows].map(
                      (row) => row.id,
                    ),
                  )
                }
              >
                Leave the rest closed
              </Button>
              <p className='text-muted-foreground text-sm text-pretty'>
                They stay out of the totals. You can still enter them from
                Expenses.
              </p>
            </div>
          }
        />
      </div>
    </Subview>
  );
}

export default SettleClosedSubview;
