import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ReceiptText } from 'lucide-react';

import SensitiveValue from '@/components/SensitiveValue';
import { useAppSelector } from '@/store';
import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import {
  getFreeToSpendFigure,
  type Balances,
} from '@apps/runway/engine/balances';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import PurchaseForm from '@apps/runway/forms/PurchaseForm';
import SetupPage from '@apps/runway/screens/start/SetupPage';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectEnvelopes } from '@apps/runway/store/selectors/runwaySelectors';
import { describeFreeToSpend } from '@apps/runway/utils/balanceText';
import { formatCents } from '@/utils/moneyUtils';

interface TrackPageProps {
  /** Null in the walk-through, which adds nothing. */
  onPreview: (() => void) | null;
  onHome: () => void;
}

function TrackPage({ onPreview, onHome }: TrackPageProps) {
  const [isAdding, setIsAdding] = useState(false);
  const [addedId, setAddedId] = useState<string | null>(null);
  const [before, setBefore] = useState<Balances | null>(null);
  const [pending, setPending] = useState<Balances | null>(null);
  const today = todayAsUtcDate();
  const purchase = useAppSelector((state) =>
    state.runway.purchases.find(({ id }) => id === addedId),
  );
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const balances = useAppSelector(selectBalances);
  const isEveryEnvelopeEmpty = envelopes.every(
    ({ item }) => (balances.assignedByItem[item.id] ?? 0) <= 0,
  );
  const isFreeKnown = getFreeToSpendFigure(balances).kind !== 'unknown';
  const places = [
    ...new Set((purchase?.lines ?? []).map(({ envelopeId }) => envelopeId)),
  ];
  const figures = places.flatMap((id) => {
    if (id === null) {
      const now = describeFreeToSpend(getFreeToSpendFigure(balances));
      return isFreeKnown && before
        ? [
            {
              key: 'free',
              label: now.label,
              value: now.value,
              was: describeFreeToSpend(getFreeToSpendFigure(before)).value,
            },
          ]
        : [];
    }
    const found = envelopes.find(({ item }) => item.id === id);
    return found && before
      ? [
          {
            key: id,
            label: SETUP_FLOW_WORDS.left(found.version.payload.name),
            value: formatCents(balances.assignedByItem[id] ?? 0),
            was: formatCents(before.assignedByItem[id] ?? 0),
          },
        ]
      : [];
  });
  const open = () => {
    if (onPreview) return onPreview();
    setPending(balances);
    setIsAdding(true);
  };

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
      ) : figures.length === 0 ? (
        <p className='text-muted-foreground'>{SETUP_FLOW_WORDS.addedFree}</p>
      ) : (
        <ul className='space-y-6'>
          {figures.map((figure) => (
            <li key={figure.key} className='space-y-1'>
              <p className='text-muted-foreground wrap-anywhere'>
                {figure.label}
              </p>
              <p className='text-5xl font-semibold tracking-tight tabular-nums'>
                <SensitiveValue>{figure.value}</SensitiveValue>
              </p>
              <p className='text-muted-foreground text-sm'>
                <SensitiveValue>
                  {SETUP_FLOW_WORDS.wasBefore(figure.was)}
                </SensitiveValue>
              </p>
              {figure.key === 'free' && (
                <p className='text-muted-foreground text-sm text-pretty'>
                  {SETUP_FLOW_WORDS.freeIsToday}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {isAdding && (
        <PurchaseForm
          isOpen
          startsFromFree={isEveryEnvelopeEmpty}
          hasSavedView={false}
          onClose={(savedId) => {
            setIsAdding(false);
            if (!savedId) return;
            setBefore(pending);
            setAddedId(savedId);
          }}
        />
      )}
    </SetupPage>
  );
}

export default TrackPage;
