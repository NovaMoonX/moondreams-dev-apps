import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ReceiptText } from 'lucide-react';

import SensitiveValue from '@/components/SensitiveValue';
import { useAppSelector } from '@/store';
import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import PurchaseForm from '@apps/runway/forms/PurchaseForm';
import SetupPage from '@apps/runway/screens/start/SetupPage';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectEnvelopes } from '@apps/runway/store/selectors/runwaySelectors';
import { formatCents } from '@/utils/moneyUtils';

interface TrackPageProps {
  /** Null in the walk-through, which adds nothing. */
  onPreview: (() => void) | null;
  onHome: () => void;
}

function TrackPage({ onPreview, onHome }: TrackPageProps) {
  const [isAdding, setIsAdding] = useState(false);
  const [addedId, setAddedId] = useState<string | null>(null);
  const today = todayAsUtcDate();
  const purchase = useAppSelector((state) =>
    state.runway.purchases.find(({ id }) => id === addedId),
  );
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const balances = useAppSelector(selectBalances);
  const left = (purchase?.lines ?? []).flatMap(({ envelopeId }) => {
    const found = envelopes.find(({ item }) => item.id === envelopeId);
    return found
      ? [
          {
            id: found.item.id,
            name: found.version.payload.name,
            cents: balances.assignedByItem[found.item.id] ?? 0,
          },
        ]
      : [];
  });
  const open = () => (onPreview ? onPreview() : setIsAdding(true));

  return (
    <SetupPage
      title={
        addedId === null ? SETUP_FLOW_WORDS.trackTitle : SETUP_FLOW_WORDS.added
      }
      footer={
        <>
          <Button type='button' size='lg' onClick={open}>
            {addedId === null
              ? SETUP_FLOW_WORDS.addToday
              : SETUP_FLOW_WORDS.addAnother}
          </Button>
          <Button type='button' size='lg' variant='secondary' onClick={onHome}>
            {addedId === null
              ? SETUP_FLOW_WORDS.later
              : SETUP_FLOW_WORDS.goHome}
          </Button>
        </>
      }
    >
      {addedId === null ? (
        <div className='flex flex-1 flex-col items-center justify-center gap-4 text-center'>
          <ReceiptText
            className='text-primary size-16'
            strokeWidth={1.25}
            aria-hidden='true'
          />
          <p className='text-muted-foreground text-pretty'>
            {SETUP_FLOW_WORDS.trackBody}
          </p>
        </div>
      ) : left.length === 0 ? (
        <p className='text-muted-foreground'>{SETUP_FLOW_WORDS.addedFree}</p>
      ) : (
        <ul className='border-border divide-border divide-y overflow-hidden rounded-2xl border'>
          {left.map((entry) => (
            <li
              key={entry.id}
              className='flex items-center justify-between gap-3 p-4'
            >
              <span className='min-w-0 wrap-anywhere'>
                {SETUP_FLOW_WORDS.left(entry.name)}
              </span>
              <SensitiveValue className='shrink-0 text-xl font-semibold'>
                {formatCents(entry.cents)}
              </SensitiveValue>
            </li>
          ))}
        </ul>
      )}
      {isAdding && (
        <PurchaseForm
          isOpen
          onClose={(savedId) => {
            setIsAdding(false);
            if (savedId) setAddedId(savedId);
          }}
        />
      )}
    </SetupPage>
  );
}

export default TrackPage;
