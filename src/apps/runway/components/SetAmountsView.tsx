import { useState, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import AmountSlider from '@/components/AmountSlider';
import FormScreen from '@/components/FormScreen';
import InlineNotice from '@/components/InlineNotice';
import ModalFooterActions from '@/components/ModalFooterActions';
import MoneyInput from '@/components/MoneyInput';
import RevealChip from '@/components/RevealChip';
import SensitiveValue from '@/components/SensitiveValue';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useCanSeeDebugDetails } from '@lib/debugProfiles/useCanSeeDebugDetails';
import {
  centsToInputValue,
  formatCents,
  formatCentsShort,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import WhyList from '@/components/debug/WhyList';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { SET_AMOUNTS_WORDS } from '@apps/runway/constants';
import type { Cents } from '@apps/runway/types';
import {
  getLimit,
  getRoom,
  getStatus,
  getSuggested,
  setAmount,
  slideTo,
  type AmountPlace,
  type Amounts,
} from '@apps/runway/utils/setAmounts';

export interface SetAmountsPlace extends AmountPlace {
  name: string;
  mark: ReactNode;
}

interface SetAmountsViewProps {
  /** What has to be found. */
  need: Cents;
  places: readonly SetAmountsPlace[];
  /** The split the person already set, when changing it. */
  initial?: Amounts | null;
  onUse: (amounts: Record<string, Cents>) => void;
  onClose: () => void;
}

const isSame = (places: readonly AmountPlace[], a: Amounts, b: Amounts) =>
  places.every(({ id }) => (a[id] ?? 0) === (b[id] ?? 0));

/** One page for saying how much each place gives toward a need: a slider or a typed amount each, and nothing is written here. */
function SetAmountsView({
  need,
  places,
  initial = null,
  onUse,
  onClose,
}: SetAmountsViewProps) {
  const { isHidden, isScrambled, toggle } = useValuesHidden();
  const canSeeDebug = useCanSeeDebugDetails();
  const suggested = getSuggested(places, need);
  const [start] = useState<Amounts>(() => initial ?? suggested);
  const [amounts, setAmounts] = useState<Amounts>(start);
  const [typing, setTyping] = useState<{ id: string; text: string } | null>(
    null,
  );
  const status = getStatus(places, amounts, need);
  const requestClose = useDiscardGuard({
    isDirty: !isSame(places, amounts, start),
    onClose,
  });

  const change = (id: string, cents: Cents) =>
    setAmounts((current) => setAmount(places, current, id, cents, need));

  const type = (id: string, text: string) => {
    setTyping({ id, text });
    change(id, parseMoneyToCents(text) ?? 0);
  };

  const getStatusLine = () =>
    status.canUse
      ? SET_AMOUNTS_WORDS.covered(
          formatCentsShort(status.found),
          formatCentsShort(need),
        )
      : SET_AMOUNTS_WORDS.found(
          formatCentsShort(status.found),
          formatCentsShort(need),
          formatCentsShort(status.toGo),
        );

  const getNote = () => {
    if (status.target === 0) return SET_AMOUNTS_WORDS.nothingToUse;
    return (
      <span
        role='status'
        className={join(
          'block text-base font-medium tabular-nums',
          status.canUse ? 'text-success' : 'text-foreground',
        )}
      >
        <MaskedText>{getStatusLine()}</MaskedText>
      </span>
    );
  };

  const getHiddenBody = () => (
    <div className='space-y-3 text-center'>
      <p className='text-muted-foreground text-sm'>
        {SET_AMOUNTS_WORDS.hidden}
      </p>
      <RevealChip onClick={toggle}>{SET_AMOUNTS_WORDS.show}</RevealChip>
    </div>
  );

  const getRow = (place: SetAmountsPlace) => {
    const cents = amounts[place.id] ?? 0;
    const room = getRoom(place);
    const limit = getLimit(places, amounts, place.id, need);
    const isTyping = typing?.id === place.id;
    return (
      <li key={place.id} className='space-y-1 px-3 py-3'>
        <div className='flex items-center gap-3'>
          {place.mark}
          <span className='min-w-0 flex-1 font-medium wrap-break-word'>
            {place.name}
          </span>
          {isTyping ? (
            <div
              className='w-32 shrink-0'
              onFocus={(event) => {
                if (event.target instanceof HTMLInputElement)
                  event.target.select();
              }}
              onBlur={() => setTyping(null)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') setTyping(null);
              }}
            >
              <MoneyInput
                value={typing.text}
                onChange={(text) => type(place.id, text)}
                ariaLabel={SET_AMOUNTS_WORDS.amountFor(place.name)}
                autoFocus
              />
            </div>
          ) : (
            <Button
              variant='outline'
              size='sm'
              className='relative min-h-10 shrink-0 tabular-nums'
              disabled={room === 0}
              aria-label={SET_AMOUNTS_WORDS.typeFor(place.name)}
              onClick={() =>
                setTyping({
                  id: place.id,
                  text:
                    cents === 0 || isScrambled ? '' : centsToInputValue(cents),
                })
              }
            >
              <SensitiveValue>
                {cents === 0
                  ? formatCentsShort(0)
                  : `-${formatCentsShort(cents)}`}
              </SensitiveValue>
            </Button>
          )}
        </div>
        <AmountSlider
          label={SET_AMOUNTS_WORDS.amountFor(place.name)}
          value={cents}
          max={room}
          limit={limit}
          step={100}
          snap={(raw) => slideTo(raw, limit)}
          onChange={(next) => {
            setTyping(null);
            change(place.id, next);
          }}
          formatValue={(value) => formatCentsShort(value)}
          disabled={room === 0}
        />
        <p className='text-muted-foreground text-xs tabular-nums'>
          <SensitiveValue>
            {SET_AMOUNTS_WORDS.wasNow(
              formatCentsShort(place.hasCents),
              formatCentsShort(place.hasCents - cents),
            )}
          </SensitiveValue>
        </p>
      </li>
    );
  };

  const getBody = () => (
    <div className='space-y-4'>
      <p className='text-muted-foreground text-sm'>
        <MaskedText>
          {SET_AMOUNTS_WORDS.lead(formatCentsShort(need))}
        </MaskedText>
      </p>
      {status.isShort && status.target > 0 && (
        <InlineNotice tone='info'>
          <MaskedText>
            {SET_AMOUNTS_WORDS.short(
              formatCentsShort(status.target),
              formatCentsShort(need - status.target),
            )}
          </MaskedText>
        </InlineNotice>
      )}
      <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
        {places.map(getRow)}
      </ul>
      {!isSame(places, amounts, suggested) && (
        <Button
          variant='tertiary'
          className='w-full'
          onClick={() => {
            setTyping(null);
            setAmounts(suggested);
          }}
        >
          {SET_AMOUNTS_WORDS.reset}
        </Button>
      )}
      {canSeeDebug && (
        <details>
          <summary className='text-muted-foreground min-h-10 cursor-pointer py-2.5 text-xs font-medium'>
            Behind the scenes
          </summary>
          <WhyList
            rule={`Find ${formatCents(need)}. Suggested beside chosen.`}
            items={places.map((place) => ({
              id: place.id,
              label: place.name,
              detail: `Holds ${formatCents(place.hasCents)}, floor ${formatCents(place.floor)}`,
              verdict: `${formatCents(suggested[place.id] ?? 0)} / ${formatCents(amounts[place.id] ?? 0)}`,
              isChosen: (amounts[place.id] ?? 0) > 0,
            }))}
          />
        </details>
      )}
    </div>
  );

  return (
    <FormScreen isOpen onClose={requestClose} title={SET_AMOUNTS_WORDS.title}>
      {isHidden ? getHiddenBody() : getBody()}
      {!isHidden && (
        <ModalFooterActions
          note={getNote()}
          rightActions={
            <Button
              disabled={!status.canUse}
              onClick={() => onUse({ ...amounts })}
            >
              {SET_AMOUNTS_WORDS.use}
            </Button>
          }
        />
      )}
    </FormScreen>
  );
}

export default SetAmountsView;
