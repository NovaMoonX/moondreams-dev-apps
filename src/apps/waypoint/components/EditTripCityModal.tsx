import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import CitySelect from '@/components/forms/CitySelect';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import type { City } from '@/lib/cities/types';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatTimezoneLabel } from '@/utils/timezoneUtils';
import type { TripCity, TripSpace } from '@apps/waypoint/types';

interface EditTripCityModalProps {
  isOpen: boolean;
  trip: TripSpace;
  isSubmitting?: boolean;
  onSubmit: (city: TripCity | null) => Promise<void> | void;
  onClose: () => void;
  /** Opens the dates sheet, where the trip's time zone is set; absent when the dates are fixed. */
  onChangeTimezone?: () => void;
}

const toCity = (city: TripCity | null): City | null =>
  city && { ...city, timezone: null };

function EditTripCityModal({
  isOpen,
  trip,
  isSubmitting = false,
  onSubmit,
  onClose,
  onChangeTimezone,
}: EditTripCityModalProps) {
  const [city, setCity] = useState<City | null>(toCity(trip.city ?? null));
  const [error, setError] = useState<string | null>(null);
  const hasChanged =
    (city?.name ?? null) !== (trip.city?.name ?? null) ||
    (city?.latitude ?? null) !== (trip.city?.latitude ?? null);

  const handleSubmit = async () => {
    setError(null);
    try {
      await onSubmit(
        city && {
          name: city.name,
          region: city.region,
          country: city.country,
          latitude: city.latitude,
          longitude: city.longitude,
        },
      );
    } catch (submitError) {
      setError(getErrorMessage(submitError, 'Unable to update the city.'));
    }
  };

  return (
    <FormSheet isOpen={isOpen} onClose={onClose} title='City'>
      <div className='space-y-3'>
        <CitySelect value={city} onChange={setCity} disabled={isSubmitting} />
        <p className='text-muted-foreground text-sm'>
          {city ? (
            <>
              We&apos;ll show the weather for{' '}
              <strong className='text-foreground'>{city.name}</strong> on days
              with no plans somewhere else. A day whose plans are in another
              place shows that place&apos;s weather.
            </>
          ) : (
            <>
              <strong className='text-foreground'>
                Pick the city you&apos;ll be in
              </strong>{' '}
              to see its weather on days with no located plans. Any day with an
              event that has a place shows that place&apos;s weather.
            </>
          )}
        </p>
        {trip.timezone && (
          <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-1'>
            <p className='text-muted-foreground text-sm'>
              Times in{' '}
              <strong className='text-foreground'>
                {formatTimezoneLabel(trip.timezone)}
              </strong>
            </p>
            {onChangeTimezone && (
              <Button
                type='button'
                variant='tertiary'
                size='sm'
                className='px-0!'
                onClick={onChangeTimezone}
              >
                Change time zone
              </Button>
            )}
          </div>
        )}
        {error && <p className='text-destructive text-sm'>{error}</p>}
        <ModalFooterActions
          cancelAction={
            <Button type='button' variant='secondary' onClick={onClose}>
              Cancel
            </Button>
          }
          rightActions={
            <Button
              type='button'
              loading={isSubmitting}
              disabled={isSubmitting || !hasChanged}
              onClick={() => void handleSubmit()}
            >
              {isSubmitting ? 'Saving…' : 'Save'}
            </Button>
          }
        />
      </div>
    </FormSheet>
  );
}

export default EditTripCityModal;
