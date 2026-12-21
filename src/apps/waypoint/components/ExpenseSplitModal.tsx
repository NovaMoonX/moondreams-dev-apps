import { useMemo, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check, Equal, SlidersHorizontal } from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import DebugDetails from '@/components/DebugDetails';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import MoneyInput from '@/components/MoneyInput';
import { PillGroup } from '@/components/PillGroup';
import SuggestionChips from '@/components/SuggestionChips';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useUserInfo } from '@/hooks/useUserInfo';
import UserAvatar from '@/ui/UserAvatar';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  computeEvenSplit,
  getActiveSplitAmounts,
  getPerPersonMultiplier,
  getResolvedExpenseAmount,
  scaleAmount,
} from '@apps/waypoint/utils/splitCalculators';
import { fillRestEvenly, getSplitLine } from '@apps/waypoint/utils/splitLine';
import type {
  ExpenseTargetType,
  TripExpense,
  TripSpace,
} from '@apps/waypoint/types';

export interface ExpenseSplitSubmitValues {
  targetType: ExpenseTargetType;
  targetMemberIds: string[];
  splitAmounts: Record<string, number> | null;
}

interface ExpenseSplitModalProps {
  isOpen: boolean;
  trip: TripSpace;
  expense: TripExpense | null;
  isSubmitting?: boolean;
  onSubmit: (values: ExpenseSplitSubmitValues) => Promise<void> | void;
  onClose: () => void;
}

type SplitWay = 'EVENLY' | 'SET';

const EVERYONE_PRESET = 'Everyone';

const wayOptions = [
  {
    value: 'EVENLY' as const,
    label: 'Evenly',
    icon: <Equal className='h-4 w-4' aria-hidden='true' />,
  },
  {
    value: 'SET' as const,
    label: 'Set amounts',
    icon: <SlidersHorizontal className='h-4 w-4' aria-hidden='true' />,
  },
];

// Older expenses may still say "just the payer"; the editor shows them as that person picked.
function getInitialTargetType(expense: TripExpense | null): ExpenseTargetType {
  if (!expense || expense.targetType === 'EVERYONE_INCLUDING_FUTURE') {
    return 'EVERYONE_CURRENT';
  }
  return expense.targetType === 'JUST_ME'
    ? 'SPECIFIC_MEMBERS'
    : expense.targetType;
}

function getInitialSpecificMemberIds(expense: TripExpense | null): string[] {
  if (expense?.targetType === 'JUST_ME') {
    return expense.payerUid === null ? [] : [expense.payerUid];
  }
  return expense?.targetType === 'SPECIFIC_MEMBERS'
    ? expense.targetMemberIds
    : [];
}

function ExpenseSplitModal({
  isOpen,
  trip,
  expense,
  isSubmitting = false,
  onSubmit,
  onClose,
}: ExpenseSplitModalProps) {
  const [error, setError] = useState<{ plain: string; raw: string } | null>(
    null,
  );
  const memberIds = useMemo(() => Object.keys(trip.members), [trip.members]);
  const activeSplitAmounts = expense
    ? getActiveSplitAmounts(expense, memberIds)
    : null;
  const memberInfo = useUserInfo(memberIds);
  const memberLabel = (uid: string) =>
    memberInfo?.map[uid]?.displayName || 'Trip member';

  const [targetType, setTargetType] = useState<ExpenseTargetType>(() =>
    getInitialTargetType(expense),
  );
  const [specificMemberIds, setSpecificMemberIds] = useState<string[]>(() =>
    getInitialSpecificMemberIds(expense),
  );
  const [customSplitAmounts, setCustomSplitAmounts] = useState<Record<
    string,
    string
  > | null>(
    activeSplitAmounts
      ? Object.fromEntries(
          Object.entries(activeSplitAmounts).map(([uid, amount]) => [
            uid,
            String(amount),
          ]),
        )
      : null,
  );
  const [opened] = useState(() => ({
    targetType,
    specificMemberIds,
    customSplitAmounts,
  }));
  const requestClose = useDiscardGuard({
    isDirty:
      targetType !== opened.targetType ||
      specificMemberIds.length !== opened.specificMemberIds.length ||
      specificMemberIds.some(
        (uid) => !opened.specificMemberIds.includes(uid),
      ) ||
      JSON.stringify(customSplitAmounts) !==
        JSON.stringify(opened.customSplitAmounts),
    onClose,
    isBusy: isSubmitting,
  });

  const splitMemberIds =
    targetType === 'EVERYONE_CURRENT' ? memberIds : specificMemberIds;

  const resolvedAmount = expense ? getResolvedExpenseAmount(expense) : null;
  const multiplier = expense
    ? getPerPersonMultiplier(expense, splitMemberIds)
    : 1;
  const amount = scaleAmount(resolvedAmount ?? 0, multiplier);
  const formatAmount = (value: number) =>
    new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: expense?.currency ?? 'USD',
    }).format(value);
  const evenSplit = computeEvenSplit(splitMemberIds, amount);
  const way: SplitWay = customSplitAmounts === null ? 'EVENLY' : 'SET';
  const amounts = customSplitAmounts ?? {};
  const line = getSplitLine(amount, amounts, splitMemberIds);
  const hasMembers = splitMemberIds.length > 0;
  const isEveryoneIn = memberIds.every((uid) => splitMemberIds.includes(uid));
  const isAmountsValid = way === 'EVENLY' || line.status === 'placed';

  const handleWayChange = (next: SplitWay) => {
    setCustomSplitAmounts(
      next === 'EVENLY'
        ? null
        : (customSplitAmounts ??
            Object.fromEntries(
              splitMemberIds.map((uid) => [
                uid,
                (evenSplit[uid] ?? 0).toFixed(2),
              ]),
            )),
    );
  };

  const handleToggle = (uid: string, isChecked: boolean) => {
    const next = isChecked
      ? [...splitMemberIds, uid]
      : splitMemberIds.filter((id) => id !== uid);
    const isAll = memberIds.every((id) => next.includes(id));
    setTargetType(isAll ? 'EVERYONE_CURRENT' : 'SPECIFIC_MEMBERS');
    setSpecificMemberIds(next);
  };

  const handleSubmit = async () => {
    if (!expense || !hasMembers || !isAmountsValid) {
      return;
    }

    setError(null);
    const splitAmounts =
      way === 'SET'
        ? Object.fromEntries(
            splitMemberIds.map((uid) => [uid, Number(amounts[uid]) || 0]),
          )
        : null;

    try {
      await onSubmit({
        targetType,
        targetMemberIds: splitMemberIds,
        splitAmounts,
      });
    } catch (submitError) {
      setError({
        plain: getErrorMessage(submitError, 'Unable to update this split.'),
        raw:
          submitError instanceof Error
            ? submitError.message
            : String(submitError),
      });
    }
  };

  if (!expense) {
    return null;
  }

  const getMetaStatus = () => {
    if (expense.status !== 'PAID') {
      return 'not paid yet';
    }
    return expense.payerUid === null
      ? 'each paid their own'
      : `paid by ${memberLabel(expense.payerUid)}`;
  };
  const metaAmount =
    resolvedAmount === null &&
    expense.amountMin !== null &&
    expense.amountMax !== null
      ? `${formatAmount(expense.amountMin)}–${formatAmount(expense.amountMax)}`
      : formatAmount(amount);
  const getFooterNote = () => {
    if (!hasMembers) {
      return 'Pick at least one person to share it.';
    }
    if (way === 'SET' && line.status === 'short') {
      return `Place the last ${formatAmount(line.remainingCents / 100)} to save.`;
    }
    if (way === 'SET' && line.status === 'over') {
      return `Take off ${formatAmount(Math.abs(line.remainingCents) / 100)} to save.`;
    }
    return null;
  };
  const getRunningText = () => {
    if (line.status === 'placed') {
      return `${formatAmount(amount)} of ${formatAmount(amount)}`;
    }
    return line.status === 'short'
      ? `${formatAmount(line.remainingCents / 100)} still to place`
      : `${formatAmount(Math.abs(line.remainingCents) / 100)} over`;
  };

  return (
    <FormSheet
      isOpen={isOpen}
      onClose={requestClose}
      title={`Who’s sharing ${expense.title}?`}
    >
      <div className='space-y-5'>
        <p className='text-muted-foreground text-sm'>
          {metaAmount} · {getMetaStatus()}
          {expense.isPerPerson &&
            hasMembers &&
            ` · ${formatAmount(resolvedAmount ?? 0)} each × ${multiplier}`}
        </p>
        {!isEveryoneIn && (
          <SuggestionChips
            label='Starting points'
            suggestions={[EVERYONE_PRESET]}
            onPick={() => setTargetType('EVERYONE_CURRENT')}
          />
        )}
        {resolvedAmount !== null && (
          <PillGroup
            label='How to split'
            isThin
            options={wayOptions}
            value={way}
            onChange={handleWayChange}
          />
        )}
        <ul className='border-border divide-border divide-y overflow-hidden rounded-2xl border'>
          {memberIds.map((uid) => {
            const isIn = splitMemberIds.includes(uid);
            return (
              <li key={uid} className='flex min-h-16 items-center gap-3 px-3'>
                <label className='flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2'>
                  <AppCheckbox
                    checked={isIn}
                    onCheckedChange={(isChecked) =>
                      handleToggle(uid, isChecked)
                    }
                    aria-label={memberLabel(uid)}
                  />
                  <span className='shrink-0 max-[360px]:hidden'>
                    <UserAvatar
                      user={{
                        uid,
                        displayName: memberInfo?.map[uid]?.displayName,
                        photoURL: memberInfo?.map[uid]?.photoURL,
                      }}
                      size='sm'
                    />
                  </span>
                  <span className='line-clamp-2 min-w-0 flex-1 text-sm font-medium break-words'>
                    {memberLabel(uid)}
                  </span>
                </label>
                {way === 'SET' && isIn && (
                  <MoneyInput
                    variant='outline'
                    wrapperClassName='w-24 shrink-0 sm:w-32'
                    ariaLabel={`${memberLabel(uid)}’s amount`}
                    placeholder='0.00'
                    value={amounts[uid] ?? ''}
                    onChange={(value) =>
                      setCustomSplitAmounts({ ...amounts, [uid]: value })
                    }
                  />
                )}
              </li>
            );
          })}
        </ul>
        {way === 'SET' && hasMembers && (
          <div className='space-y-1.5'>
            <p
              className={join(
                'flex items-center gap-1.5 text-base tabular-nums',
                line.status === 'placed'
                  ? 'dark:text-success text-emerald-700'
                  : 'dark:text-warning text-amber-800',
              )}
              role='status'
            >
              {line.status === 'placed' && (
                <Check className='text-success h-4 w-4' aria-hidden='true' />
              )}
              {getRunningText()}
            </p>
            {line.status !== 'placed' && (
              <Button
                type='button'
                variant='secondary'
                size='sm'
                rounded='full'
                className='h-10 gap-1.5 px-3 font-normal'
                onClick={() =>
                  setCustomSplitAmounts(
                    line.status === 'short'
                      ? fillRestEvenly(amount, amounts, splitMemberIds)
                      : Object.fromEntries(
                          splitMemberIds.map((uid) => [
                            uid,
                            (evenSplit[uid] ?? 0).toFixed(2),
                          ]),
                        ),
                  )
                }
              >
                <Equal className='h-4 w-4' aria-hidden='true' />
                {line.status === 'short'
                  ? 'Split the rest evenly'
                  : 'Split it evenly again'}
              </Button>
            )}
          </div>
        )}
        <ModalFooterActions
          top={
            error && (
              <div className='mb-2 space-y-1'>
                <p className='text-destructive text-sm' role='alert'>
                  {error.plain}
                </p>
                <DebugDetails message={error.raw} />
              </div>
            )
          }
          note={getFooterNote()}
          cancelAction={
            <Button type='button' variant='secondary' onClick={requestClose}>
              Cancel
            </Button>
          }
          rightActions={
            <Button
              type='button'
              loading={isSubmitting}
              disabled={isSubmitting || !hasMembers || !isAmountsValid}
              onClick={() => void handleSubmit()}
            >
              {isSubmitting ? 'Saving…' : 'Save split'}
            </Button>
          }
        />
      </div>
    </FormSheet>
  );
}

export default ExpenseSplitModal;
