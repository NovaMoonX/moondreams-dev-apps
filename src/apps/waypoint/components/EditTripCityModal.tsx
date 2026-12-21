import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { Clock } from 'lucide-react';

import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import CitySelect from '@/components/forms/CitySelect';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import SettingsGroup from '@/components/SettingsGroup';
import SettingsRow from '@/components/SettingsRow';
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
  const [openedCity] = useState(() => toCity(trip.city ?? null));
  const [city, setCity] = useState<City | null>(openedCity);
  const [error, setError] = useState<string | null>(null);
  const hasChanged =
    (city?.name ?? null) !== (trip.city?.name ?? null) ||
    (city?.latitude ?? null) !== (trip.city?.latitude ?? null);
  const requestClose = useDiscardGuard({
    isDirty:
      (city?.name ?? null) !== (openedCity?.name ?? null) ||
      (city?.latitude ?? null) !== (openedCity?.latitude ?? null),
    onClose,
    isBusy: isSubmitting,
    title: 'Discard your changes?',
  });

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
    <FormSheet isOpen={isOpen} onClose={requestClose} title='City'>
      <div className='space-y-3'>
        <CitySelect value={city} onChange={setCity} disabled={isSubmitting} />
        <p className='text-muted-foreground text-sm'>
          Its weather shows on days with no plans somewhere else.
        </p>
        {trip.timezone && (
          <SettingsGroup title='Times'>
            <SettingsRow
              icon={<Clock className='size-5' />}
              title='Time zone'
              description={
                onChangeTimezone && hasChanged
                  ? 'Save the city first to change it'
                  : formatTimezoneLabel(trip.timezone)
              }
              {...(onChangeTimezone && !hasChanged
                ? { onClick: onChangeTimezone, hasChevron: true as const }
                : {})}
            />
          </SettingsGroup>
        )}
        {error && <p className='text-destructive text-sm'>{error}</p>}
        <ModalFooterActions
          cancelAction={
            <Button type='button' variant='secondary' onClick={requestClose}>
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
