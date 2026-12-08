import { useState } from 'react';

import {
  Calendar,
  Image,
  Images,
  MapPin,
  Pencil,
  Utensils,
} from 'lucide-react';

import FallbackImage from '@/components/FallbackImage';
import SettingsGroup from '@/components/SettingsGroup';
import SettingsRow from '@/components/SettingsRow';
import Subview from '@/components/Subview';
import { formatDateShortUTC } from '@/utils/formatUtils';
import AlbumSheet from '@apps/waypoint/components/AlbumSheet';
import { MEAL_TYPE_LABELS, WATCHABLE_MEALS } from '@apps/waypoint/constants';
import type { TripSpace } from '@apps/waypoint/types';
import { getWatchedMeals } from '@apps/waypoint/utils/missingMeals';

export type TripSettingsField = 'title' | 'dates' | 'city' | 'meals' | 'cover';

interface TripSettingsProps {
  trip: TripSpace;
  currentUserId: string;
  canEditDates: boolean;
  onEdit: (field: TripSettingsField) => void;
  onClose: () => void;
}

const formatMeals = (trip: TripSpace) => {
  const watched = getWatchedMeals(trip);
  const names = WATCHABLE_MEALS.filter((meal) => watched.includes(meal)).map(
    (meal) => MEAL_TYPE_LABELS[meal],
  );
  return names.length > 0 ? names.join(', ') : 'Off';
};

const formatDates = (trip: TripSpace) => {
  const range = `${formatDateShortUTC(trip.startDate)} to ${formatDateShortUTC(trip.endDate)}`;
  return trip.areDatesTentative === true ? `${range} · not final` : range;
};

const formatCity = (trip: TripSpace) =>
  trip.city
    ? [trip.city.name, trip.city.region ?? trip.city.country]
        .filter(Boolean)
        .join(', ')
    : 'Not set';

function TripSettings({
  trip,
  currentUserId,
  canEditDates,
  onEdit,
  onClose,
}: TripSettingsProps) {
  const [isAlbumOpen, setIsAlbumOpen] = useState(false);
  const coverIcon = trip.coverImageUrl ? (
    <FallbackImage
      src={trip.coverImageUrl}
      alt=''
      className='size-10 object-cover'
    />
  ) : (
    <Image className='size-5' />
  );

  return (
    <Subview overlay title='Trip settings' onClose={onClose}>
      <div className='space-y-6 pb-6'>
        <p className='text-muted-foreground text-sm'>
          Admins and Editors can change these. Everyone on the trip sees the
          result.
        </p>
        <SettingsGroup title='The trip'>
          <SettingsRow
            icon={<Pencil className='size-5' />}
            title='Name'
            description={trip.title}
            onClick={() => onEdit('title')}
            hasChevron
          />
          {canEditDates && (
            <SettingsRow
              icon={<Calendar className='size-5' />}
              title='Dates and time zone'
              description={formatDates(trip)}
              onClick={() => onEdit('dates')}
              hasChevron
            />
          )}
          <SettingsRow
            icon={<MapPin className='size-5' />}
            title='City'
            description={formatCity(trip)}
            onClick={() => onEdit('city')}
            hasChevron
          />
          <SettingsRow
            icon={coverIcon}
            title='Cover photo'
            description={
              trip.coverImageUrl ? 'Change or remove it' : 'None yet'
            }
            onClick={() => onEdit('cover')}
            hasChevron
          />
        </SettingsGroup>
        <SettingsGroup title='Planning'>
          <SettingsRow
            icon={<Utensils className='size-5' />}
            title='Meals to watch'
            description={formatMeals(trip)}
            onClick={() => onEdit('meals')}
            hasChevron
          />
          <SettingsRow
            icon={<Images className='size-5' />}
            title='Shared album'
            description={trip.sharedAlbumUrl ? 'Linked' : 'Not set up yet'}
            onClick={() => setIsAlbumOpen(true)}
            hasChevron
          />
        </SettingsGroup>
      </div>
      <AlbumSheet
        trip={trip}
        currentUserId={currentUserId}
        isOpen={isAlbumOpen}
        onClose={() => setIsAlbumOpen(false)}
      />
    </Subview>
  );
}

export default TripSettings;
