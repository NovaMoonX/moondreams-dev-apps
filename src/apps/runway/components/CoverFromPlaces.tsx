import { Button } from '@moondreamsdev/dreamer-ui/components';
import { CalendarClock, ChevronRight } from 'lucide-react';

import ActionRow from '@/components/ActionRow';
import AppCheckbox from '@/components/AppCheckbox';
import SensitiveValue from '@/components/SensitiveValue';
import SkipQuestionButton from '@/components/SkipQuestionButton';
import { formatCentsShort } from '@/utils/moneyUtils';
import { ActionSection } from '@apps/runway/components/ActionSection';
import { MaskedText } from '@apps/runway/components/MaskedText';
import SetAmountsView, {
  type SetAmountsPlace,
} from '@apps/runway/components/SetAmountsView';
import { COVER_FROM_WORDS, SET_AMOUNTS_WORDS } from '@apps/runway/constants';
import { FREE_PLACE_ID } from '@apps/runway/hooks/useCoverMoves';
import type { Cents } from '@apps/runway/types';
import {
  getCoverState,
  type CoverChoice,
} from '@apps/runway/utils/coverChoice';

interface CoverFromPlacesProps {
  need: Cents;
  places: readonly SetAmountsPlace[];
  choice: CoverChoice;
  onChange: (choice: CoverChoice) => void;
  /** The host draws `CoverSetAmounts`, since a sheet has to step aside for it. */
  onSet: () => void;
  disabled?: boolean;
  nothing?: {
    kind: Parameters<typeof COVER_FROM_WORDS.nothing>[0];
    door?: { name: string; onOpen: () => void };
  };
  isToGoInFooter?: boolean;
}

export function CoverSetAmounts({
  need,
  places,
  choice,
  onChange,
  onClose,
  onUsed = onClose,
  forName,
}: Pick<CoverFromPlacesProps, 'need' | 'places' | 'choice' | 'onChange'> & {
  forName?: string;
  onClose: () => void;
  onUsed?: () => void;
}) {
  const { amounts, found } = getCoverState(places, need, choice);
  return (
    <SetAmountsView
      need={need}
      forName={forName}
      places={places}
      initial={found === 0 ? null : amounts}
      onClose={onClose}
      onUse={(next) => {
        onChange({ picked: [], custom: next, isOther: false });
        onUsed();
      }}
    />
  );
}

/** Where a shortfall is covered from: nothing ticked until the person ticks it, their own amounts on a second page, and a way to say they will sort it elsewhere. */
function CoverFromPlaces({
  need,
  places,
  choice,
  onChange,
  onSet,
  disabled = false,
  nothing = { kind: 'other' },
  isToGoInFooter = false,
}: CoverFromPlacesProps) {
  const { amounts, found, canUse, isShort, target, hasNothing } = getCoverState(
    places,
    need,
    choice,
  );
  const { picked, custom, isOther } = choice;

  const toggle = (id: string) =>
    onChange({
      picked: picked.includes(id)
        ? picked.filter((entry) => entry !== id)
        : [...picked, id],
      custom: null,
      isOther: false,
    });

  const getRow = (place: SetAmountsPlace, detail: string) => {
    const isTicked = picked.includes(place.id);
    return (
      <li key={place.id}>
        <Button
          variant='base'
          aria-pressed={isTicked}
          aria-label={place.name}
          disabled={disabled}
          onClick={() => toggle(place.id)}
          className='flex h-auto min-h-14 w-full items-center gap-3 rounded-none px-3 py-2 text-left max-[359px]:gap-2'
        >
          <AppCheckbox
            isDisplayOnly
            checked={isTicked}
            className='opacity-100'
          />
          {place.mark}
          <span className='min-w-0 flex-1'>
            <span className='block font-medium wrap-break-word'>
              {place.name}
            </span>
            <span className='text-muted-foreground block text-sm font-normal'>
              <MaskedText>{detail}</MaskedText>
            </span>
          </span>
          {(amounts[place.id] ?? 0) > 0 && (
            <span className='shrink-0 font-medium tabular-nums'>
              <SensitiveValue>
                {`-${formatCentsShort(amounts[place.id])}`}
              </SensitiveValue>
            </span>
          )}
        </Button>
      </li>
    );
  };

  const getPicks = () => (
    <ul className='border-border divide-border divide-y overflow-hidden rounded-2xl border bg-(--color-card)'>
      {places.map((place) =>
        getRow(
          place,
          place.id === FREE_PLACE_ID
            ? COVER_FROM_WORDS.has(formatCentsShort(place.hasCents))
            : COVER_FROM_WORDS.holds(formatCentsShort(place.hasCents)),
        ),
      )}
    </ul>
  );

  const getYours = () => (
    <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
      {places
        .filter((place) => (amounts[place.id] ?? 0) > 0)
        .map((place) => (
          <li
            key={place.id}
            className='flex min-h-14 items-center gap-3 px-3 py-2'
          >
            {place.mark}
            <span className='min-w-0 flex-1 font-medium wrap-break-word'>
              {place.name}
            </span>
            <span className='shrink-0 font-medium tabular-nums'>
              <SensitiveValue>
                {`-${formatCentsShort(amounts[place.id])}`}
              </SensitiveValue>
            </span>
          </li>
        ))}
    </ul>
  );

  const getStatusLine = () => {
    if (canUse && !isShort) {
      return SET_AMOUNTS_WORDS.covered(
        formatCentsShort(found),
        formatCentsShort(need),
      );
    }
    if (canUse) {
      return SET_AMOUNTS_WORDS.short(
        formatCentsShort(target),
        formatCentsShort(need - target),
      );
    }
    return SET_AMOUNTS_WORDS.found(
      formatCentsShort(found),
      formatCentsShort(need),
      formatCentsShort(need - found),
    );
  };

  if (hasNothing) {
    return (
      <div className='space-y-2'>
        <p className='text-muted-foreground text-sm'>
          {COVER_FROM_WORDS.nothing(nothing.kind)}
        </p>
        {nothing.door && (
          <ActionRow
            hasChevron
            icon={<CalendarClock />}
            label={COVER_FROM_WORDS.openBill(nothing.door.name)}
            subtitle={COVER_FROM_WORDS.openBillSub}
            onClick={nothing.door.onOpen}
          />
        )}
      </div>
    );
  }

  return (
    <ActionSection
      caption={custom ? SET_AMOUNTS_WORDS.yours : COVER_FROM_WORDS.pick}
    >
      {custom ? getYours() : getPicks()}
      {found > 0 && !(isToGoInFooter && !canUse) && (
        <p
          role='status'
          className={
            canUse && !isShort
              ? 'text-success pt-1 text-center text-sm font-medium'
              : 'pt-1 text-center text-sm font-medium'
          }
        >
          <MaskedText>{getStatusLine()}</MaskedText>
        </p>
      )}
      <Button
        variant='tertiary'
        className='min-h-10 w-full gap-1'
        disabled={disabled}
        onClick={onSet}
      >
        {custom ? SET_AMOUNTS_WORDS.change : SET_AMOUNTS_WORDS.door}
        <ChevronRight className='size-4' aria-hidden='true' />
      </Button>
      {!custom && (
        <SkipQuestionButton
          label={COVER_FROM_WORDS.other}
          skippedLabel={COVER_FROM_WORDS.other}
          note={COVER_FROM_WORDS.otherDetail}
          isSkipped={isOther}
          onSkip={() => {
            if (disabled) return;
            onChange({ picked: [], custom: null, isOther: !isOther });
          }}
        />
      )}
    </ActionSection>
  );
}

export default CoverFromPlaces;
