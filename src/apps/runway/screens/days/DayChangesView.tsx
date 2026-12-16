import { Button } from '@moondreamsdev/dreamer-ui/components';

import BackLink from '@/components/BackLink';
import ModalFooterActions from '@/components/ModalFooterActions';
import { formatCents } from '@/utils/moneyUtils';
import ItemRow from '@apps/runway/components/ItemRow';
import { DAY_CHANGES_WORDS } from '@apps/runway/constants';
import type { DayChange } from '@apps/runway/utils/dayChanges';

const describe = (change: DayChange) => {
  if (change.cents === null) return change.text ?? '';
  if (change.cents.now === change.cents.plan)
    return DAY_CHANGES_WORDS.amountSame;
  return DAY_CHANGES_WORDS.amount(
    formatCents(change.cents.now),
    formatCents(change.cents.plan),
  );
};

interface DayChangesViewProps {
  changes: readonly DayChange[];
  isSaving: boolean;
  error: string | null;
  onBack: () => void;
  onConfirm: () => void;
}

/** What undoing a day's changes takes back, one row per change, then the one confirm. */
export function DayChangesView({
  changes,
  isSaving,
  error,
  onBack,
  onConfirm,
}: DayChangesViewProps) {
  return (
    <div className='space-y-4'>
      <BackLink onBack={onBack} />
      <div className='space-y-1'>
        <h2 className='text-2xl leading-tight font-semibold'>
          {DAY_CHANGES_WORDS.title}
        </h2>
        <p className='text-muted-foreground text-sm'>
          {DAY_CHANGES_WORDS.intro}
        </p>
      </div>
      <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
        {changes.map((change) => {
          const detail = describe(change);
          return (
            <ItemRow
              key={change.key}
              name={change.name}
              emoji={change.emoji}
              detail={detail}
              isPrivate={change.cents !== null}
              ariaLabel={`${change.name}. ${detail}`}
              hiddenAriaLabel={`${change.name}. ${DAY_CHANGES_WORDS.amountHidden}`}
            />
          );
        })}
      </ul>
      <div className='bg-background border-border sticky bottom-0 z-10 -mx-(--subview-pad) -mb-(--subview-pad) border-t px-(--subview-pad) pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]'>
        <ModalFooterActions
          note={error ?? undefined}
          cancelAction={
            <Button
              type='button'
              variant='secondary'
              disabled={isSaving}
              onClick={onBack}
            >
              {DAY_CHANGES_WORDS.cancel}
            </Button>
          }
          rightActions={
            <Button
              type='button'
              variant='destructive'
              loading={isSaving}
              disabled={isSaving}
              onClick={onConfirm}
            >
              {DAY_CHANGES_WORDS.confirm(changes.length)}
            </Button>
          }
        />
      </div>
    </div>
  );
}
