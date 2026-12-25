import { useDeferredValue, useState, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronDown } from 'lucide-react';

import AmountSlider from '@/components/AmountSlider';
import DebugDetails from '@/components/DebugDetails';
import FormScreen from '@/components/FormScreen';
import InlineNotice from '@/components/InlineNotice';
import ModalFooterActions from '@/components/ModalFooterActions';
import MoneyInput from '@/components/MoneyInput';
import RevealChip from '@/components/RevealChip';
import SensitiveValue from '@/components/SensitiveValue';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import {
  centsToInputValue,
  formatCents,
  formatCentsShort,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { SET_AMOUNTS_WORDS } from '@apps/runway/constants';
import type { Cents } from '@apps/runway/types';
import {
  getLimit,
  getRoom,
  getStatus,
  getSuggested,
  getTotal,
  setAmount,
  slideTo,
  type AmountPlace,
  type Amounts,
} from '@apps/runway/utils/setAmounts';

export interface SetAmountsPlace extends AmountPlace {
  name: string;
  mark: ReactNode;
  /** A Must or a bill: starts folded away unless money is already suggested from it. */
  isEssential?: boolean;
}

interface SetAmountsViewProps {
  /** What has to be found. */
  need: Cents;
  places: readonly SetAmountsPlace[];
  /** The split the person already set, when changing it. */
  initial?: Amounts | null;
  isPerPay?: boolean;
  forName?: string;
  /** The figure the title says, when what each pay has to find is a share of it. */
  titleCents?: Cents;
  lead?: string | null;
  note?: string | null;
  /** Lets a split that covers only part of the need be used. */
  isPartialAllowed?: boolean;
  /** Replaces the line under a place's name, for one whose figure the split alone doesn't say. */
  getDetail?: (placeId: string, amounts: Amounts) => string | null;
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
  isPerPay = false,
  forName,
  titleCents,
  lead = null,
  note = null,
  isPartialAllowed = false,
  getDetail,
  onUse,
  onClose,
}: SetAmountsViewProps) {
  const { isHidden, isScrambled, toggle } = useValuesHidden();
  const mask = useMaskedText();
  const suggested = getSuggested(places, need);
  const [start] = useState<Amounts>(() => initial ?? suggested);
  const [amounts, setAmounts] = useState<Amounts>(start);
  const [typing, setTyping] = useState<{ id: string; text: string } | null>(
    null,
  );
  const [isUnfolded, setIsUnfolded] = useState(false);
  const [stuckId, setStuckId] = useState<string | null>(null);
  // A detail can be slow to work out, so a drag never waits for it.
  const detailAmounts = useDeferredValue(amounts);
  const status = getStatus(places, amounts, need);
  const isPartial = isPartialAllowed && status.found > 0 && status.found < need;
  const isShare = titleCents !== undefined && titleCents !== need;
  const getPerPayLine = () =>
    isShare
      ? SET_AMOUNTS_WORDS.eachPayTakes(formatCentsShort(need))
      : SET_AMOUNTS_WORDS.fromEachPay;
  // The title says the whole figure, so a per-pay share below it is named as one.
  const asNeed = (cents: Cents) =>
    isShare
      ? SET_AMOUNTS_WORDS.aPay(formatCentsShort(cents))
      : formatCentsShort(cents);
  const requestClose = useDiscardGuard({
    isDirty: !isSame(places, amounts, start),
    onClose,
  });

  const change = (id: string, cents: Cents) =>
    setAmounts((current) => setAmount(places, current, id, cents, need));

  // Held back by what the others already give, not by what this place holds or the need alone.
  const isHeldBack = (place: SetAmountsPlace, cents: Cents) => {
    const limit = getLimit(places, amounts, place.id, need);
    const others = getTotal(places, amounts) - (amounts[place.id] ?? 0);
    return others > 0 && cents > limit && limit < getRoom(place);
  };

  const type = (place: SetAmountsPlace, text: string) => {
    const cents = parseMoneyToCents(text) ?? 0;
    setTyping({ id: place.id, text });
    setStuckId(isHeldBack(place, cents) ? place.id : null);
    change(place.id, cents);
  };

  const getStatusLine = () => {
    if (!status.canUse)
      return SET_AMOUNTS_WORDS.found(
        formatCentsShort(status.found),
        asNeed(status.target),
        formatCentsShort(status.toGo),
      );
    return status.found < need
      ? SET_AMOUNTS_WORDS.partly(
          formatCentsShort(status.found),
          asNeed(need),
          formatCentsShort(need - status.found),
        )
      : SET_AMOUNTS_WORDS.covered(formatCentsShort(status.found), asNeed(need));
  };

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
    const detail = getDetail?.(place.id, detailAmounts) ?? null;
    const getHeld = () => {
      if (cents === 0)
        return (isPerPay ? SET_AMOUNTS_WORDS.hasPerPay : SET_AMOUNTS_WORDS.has)(
          formatCentsShort(place.hasCents),
        );
      return (
        isPerPay ? SET_AMOUNTS_WORDS.wasNowPerPay : SET_AMOUNTS_WORDS.wasNow
      )(
        formatCentsShort(place.hasCents),
        formatCentsShort(place.hasCents - cents),
      );
    };
    return (
      <li key={place.id} className='space-y-1 px-3 py-2'>
        <div className='flex items-center gap-3'>
          {place.mark}
          <span className='min-w-0 flex-1'>
            <span className='block font-medium wrap-break-word'>
              {place.name}
            </span>
            <span className='text-muted-foreground block text-xs tabular-nums'>
              <SensitiveValue>{detail ?? getHeld()}</SensitiveValue>
            </span>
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
                onChange={(text) => type(place, text)}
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
          snap={(raw) => {
            if (isHeldBack(place, raw)) setStuckId(place.id);
            return slideTo(raw, limit);
          }}
          onChange={(next) => {
            setTyping(null);
            // A push against the limit changes nothing, which is when to say why.
            if (next === cents && isHeldBack(place, next + 1))
              setStuckId(place.id);
            if (next < cents) setStuckId(null);
            change(place.id, next);
          }}
          formatValue={(value) => formatCentsShort(value)}
          disabled={room === 0}
        />
        {stuckId === place.id && (
          <p role='status' className='text-muted-foreground text-xs'>
            {SET_AMOUNTS_WORDS.lowerFirst}
          </p>
        )}
      </li>
    );
  };

  const folded =
    isUnfolded || places.every((place) => place.isEssential)
      ? []
      : places.filter(
          (place) => place.isEssential && (start[place.id] ?? 0) === 0,
        );

  const getBody = () => (
    <div className='space-y-4'>
      {(isPerPay || lead !== null) && (
        <p className='text-muted-foreground text-sm text-pretty'>
          <MaskedText>
            {[isPerPay ? getPerPayLine() : null, lead]
              .filter(Boolean)
              .join(' ')}
          </MaskedText>
        </p>
      )}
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
        {places.filter((place) => !folded.includes(place)).map(getRow)}
        {folded.length > 0 && (
          <li>
            <Button
              variant='tertiary'
              aria-expanded={false}
              className='text-foreground! min-h-12 w-full justify-between rounded-none px-3 font-medium'
              onClick={() => setIsUnfolded(true)}
            >
              {SET_AMOUNTS_WORDS.essentials(folded.length)}
              <ChevronDown className='size-4' aria-hidden='true' />
            </Button>
          </li>
        )}
      </ul>
      {note !== null && (
        <p className='text-muted-foreground text-sm text-pretty'>
          <MaskedText>{note}</MaskedText>
        </p>
      )}
      {!isSame(places, amounts, suggested) && (
        <Button
          variant='tertiary'
          className='w-full'
          onClick={() => {
            setTyping(null);
            setStuckId(null);
            setAmounts(suggested);
          }}
        >
          {SET_AMOUNTS_WORDS.reset}
        </Button>
      )}
      <DebugDetails
        title='Behind the scenes'
        message={`Find ${formatCents(need)}.`}
        facts={places.map(
          (place) =>
            `${place.name}: suggested ${formatCents(suggested[place.id] ?? 0)}, chosen ${formatCents(amounts[place.id] ?? 0)}, holds ${formatCents(place.hasCents)}, floor ${formatCents(place.floor)}`,
        )}
      />
    </div>
  );

  return (
    <FormScreen
      isOpen
      onClose={requestClose}
      title={mask(
        SET_AMOUNTS_WORDS.title(formatCentsShort(titleCents ?? need), forName),
      )}
      backLabel='Back'
      isTitleWrapped
    >
      <div
        data-set-amounts=''
        className='sm:[&_.form-footer]:bg-popover sm:[&_.form-footer]:sticky sm:[&_.form-footer]:bottom-0 sm:[&_.form-footer]:z-10'
      >
        {isHidden ? getHiddenBody() : getBody()}
        {!isHidden && (
          <ModalFooterActions
            note={getNote()}
            rightActions={
              <Button
                disabled={!status.canUse && !isPartial}
                onClick={() => onUse({ ...amounts })}
              >
                <span>
                  <MaskedText>
                    {isPartial
                      ? SET_AMOUNTS_WORDS.coverShort(
                          formatCentsShort(status.found),
                          formatCentsShort(need - status.found),
                        )
                      : SET_AMOUNTS_WORDS.use}
                  </MaskedText>
                </span>
              </Button>
            }
          />
        )}
      </div>
    </FormScreen>
  );
}

export default SetAmountsView;
