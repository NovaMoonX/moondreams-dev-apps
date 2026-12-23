import BackLink from '@/components/BackLink';
import PlanChangeRow from '@apps/runway/components/PlanChangeRow';
import { PLAN_CHANGE_WORDS } from '@apps/runway/constants';
import type { PlanChange } from '@apps/runway/engine/planChanges';

interface PlanChangesViewProps {
  changes: readonly PlanChange[];
  today: number;
  onBack: () => void;
}

/** Each change since the last pay of this income, as a row that opens its item. */
export function PlanChangesView({
  changes,
  today,
  onBack,
}: PlanChangesViewProps) {
  return (
    <div className='space-y-4'>
      <BackLink onBack={onBack} />
      <h2 className='text-2xl leading-tight font-semibold'>
        {PLAN_CHANGE_WORDS.viewTitle}
      </h2>
      <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
        {changes.map((change) => (
          <PlanChangeRow key={change.itemId} change={change} today={today} />
        ))}
      </ul>
    </div>
  );
}
