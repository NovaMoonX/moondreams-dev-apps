import { Input, Label, Textarea } from '@moondreamsdev/dreamer-ui/components';

import { useIsGateOpen } from '@/hooks/useFeatureGates';
import MoneyInput from '@/components/MoneyInput';
import { PillGroup } from '@/components/PillGroup';
import SegmentedControl from '@/components/SegmentedControl';
import PlaceAutocompleteInput from '@/components/forms/PlaceAutocompleteInput';
import type { StayIdeaDraft } from '@apps/waypoint/hooks/useStayIdeaDraft';
import type { TripSpace } from '@apps/waypoint/types';
import {
  FACT_PATTERN,
  getAllNightsLabel,
  getNightOptionLabel,
  getTripNightCount,
  STAY_FACT_KEYS,
  STAY_FACT_LABELS,
} from '@apps/waypoint/utils/stayCandidate';

const PERIOD_OPTIONS = [
  { value: 'TOTAL', label: 'Total' },
  { value: 'PER_UNIT', label: 'A night' },
] as const;

interface StayIdeaFieldsProps {
  trip: TripSpace;
  draft: StayIdeaDraft;
}

function StayIdeaFields({ trip, draft }: StayIdeaFieldsProps) {
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const { values, patch, priceRows } = draft;
  const nightCount = getTripNightCount(trip);
  const nightOptions = Array.from({ length: nightCount }, (_, index) => ({
    value: String(index),
    label: getNightOptionLabel(trip, index),
  }));

  return (
    <>
      <div className='space-y-2'>
        <Label>Which nights?</Label>
        {nightCount > 1 ? (
          <PillGroup
            label='Which nights'
            options={[
              { value: 'ALL', label: getAllNightsLabel(nightCount) },
              { value: 'SOME', label: 'Just some nights' },
            ]}
            value={values.nights}
            onChange={(nights) => patch({ nights })}
          />
        ) : (
          <p className='text-muted-foreground text-sm'>
            The trip is one night, so this stay covers it.
          </p>
        )}
        {values.nights === 'SOME' && nightCount > 1 && (
          <div className='space-y-3'>
            <p className='text-muted-foreground text-sm'>First night</p>
            <PillGroup
              label='First night'
              options={nightOptions}
              value={String(values.firstNight)}
              onChange={(value) =>
                patch({
                  firstNight: Number(value),
                  lastNight: Math.max(values.lastNight, Number(value)),
                })
              }
            />
            <p className='text-muted-foreground pt-1 text-sm'>Last night</p>
            <PillGroup
              label='Last night'
              options={nightOptions.filter(
                (option) => Number(option.value) >= values.firstNight,
              )}
              value={String(values.lastNight)}
              onChange={(value) => patch({ lastNight: Number(value) })}
            />
          </div>
        )}
      </div>
      <div className='space-y-2'>
        <Label>Price</Label>
        <SegmentedControl
          label='What the price covers'
          options={PERIOD_OPTIONS}
          value={values.period}
          onChange={(period) => patch({ period })}
        />
        <MoneyInput
          variant='outline'
          ariaLabel={values.period === 'TOTAL' ? 'Total price' : 'Price a night'}
          placeholder='0.00'
          value={values.price}
          onChange={(price) => patch({ price })}
        />
        {priceRows.length > 0 && (
          <dl className='text-muted-foreground space-y-1 pt-1 text-sm'>
            {priceRows.map((row) => (
              <div key={row.label} className='flex items-baseline justify-between gap-3'>
                <dt className='min-w-0'>{row.label}</dt>
                <dd className='text-foreground shrink-0 tabular-nums'>{row.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {isEasierPlanning && (
        <PlaceAutocompleteInput
          label='Area'
          placeholder='Neighbourhood or address'
          value={values.area}
          bias={
            trip.city === null
              ? undefined
              : {
                  latitude: trip.city.latitude,
                  longitude: trip.city.longitude,
                }
          }
          onChange={(area) =>
            patch({
              area,
              location:
                area === values.location?.label ? values.location : null,
            })
          }
          onSelect={(result) =>
            patch({
              area: result.name,
              location: {
                label: result.name,
                placeId: result.place.placeId,
                latitude: result.latitude,
                longitude: result.longitude,
              },
            })
          }
        />
      )}
      <div className='space-y-2'>
        <Label>What the listing says (all optional)</Label>
        <div className='grid grid-cols-2 gap-3'>
          {STAY_FACT_KEYS.map((key) => (
            <div key={key} className='space-y-1'>
              <p className='text-muted-foreground text-xs'>
                {STAY_FACT_LABELS[key]}
              </p>
              <Input
                variant='outline'
                type='text'
                inputMode='numeric'
                aria-label={STAY_FACT_LABELS[key]}
                value={values.facts[key]}
                errorMessage={
                  values.facts[key] === '' ||
                  FACT_PATTERN.test(values.facts[key])
                    ? undefined
                    : 'Use a whole number'
                }
                onChange={(changeEvent) =>
                  patch({
                    facts: {
                      ...values.facts,
                      [key]: changeEvent.target.value.trim(),
                    },
                  })
                }
              />
            </div>
          ))}
        </div>
      </div>
      <div className='space-y-2'>
        <Label>Note</Label>
        <Textarea
          rows={2}
          variant='outline'
          value={values.notes}
          onChange={(changeEvent) => patch({ notes: changeEvent.target.value })}
        />
      </div>
    </>
  );
}

export default StayIdeaFields;
