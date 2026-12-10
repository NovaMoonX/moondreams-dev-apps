import { useState } from 'react';

import {
  Calendar,
  CircleDollarSign,
  Image,
  Images,
  MapPin,
  Milestone,
  Pencil,
  Route,
  Tag,
  Utensils,
} from 'lucide-react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import AppToggle from '@/components/AppToggle';
import FallbackImage from '@/components/FallbackImage';
import SegmentedControl from '@/components/SegmentedControl';
import SettingsGroup from '@/components/SettingsGroup';
import SettingsRow from '@/components/SettingsRow';
import Subview from '@/components/Subview';
import { useAppDispatch } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateShortUTC } from '@/utils/formatUtils';
import AlbumSheet from '@apps/waypoint/components/AlbumSheet';
import TripTagsSheet from '@apps/waypoint/components/TripTagsSheet';
import { MEAL_TYPE_LABELS, WATCHABLE_MEALS } from '@apps/waypoint/constants';
import { setTripRouteSettings } from '@apps/waypoint/store/actions/tripActions';
import type { RouteSettings, TripSpace } from '@apps/waypoint/types';
import { getWatchedMeals } from '@apps/waypoint/utils/missingMeals';
import { isTripAdmin } from '@apps/waypoint/utils/roleGuards';

export type TripSettingsField = 'title' | 'dates' | 'city' | 'meals' | 'cover';

interface TripSettingsProps {
  trip: TripSpace;
  currentUserId: string;
  canEditDates: boolean;
  onEdit: (field: TripSettingsField) => void;
  onClose: () => void;
}

const USUAL_MODE_OPTIONS = [
  { value: 'DRIVE', label: 'Drive' },
  { value: 'TRANSIT', label: 'Transit' },
] as const;

const DEFAULT_ROUTE_SETTINGS: RouteSettings = {
  usualMode: 'DRIVE',
  avoidTolls: false,
  avoidHighways: false,
};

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
  const [isTagsOpen, setIsTagsOpen] = useState(false);
  const isAdmin = isTripAdmin(trip, currentUserId);
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const routeSettings = trip.routeSettings ?? DEFAULT_ROUTE_SETTINGS;
  const saveRouteSettings = (change: Partial<RouteSettings>) => {
    dispatch(
      setTripRouteSettings({
        tripId: trip.id,
        routeSettings: { ...routeSettings, ...change },
      }),
    )
      .unwrap()
      .catch((error: unknown) =>
        addToast({
          title: getErrorMessage(error, "We couldn't save that."),
          type: 'error',
        }),
      );
  };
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
        <p className='text-muted-foreground px-1 text-sm'>
          Admins and Editors can change these for everyone.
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
          {isAdmin && (
            <SettingsRow
              icon={<Tag className='size-5' />}
              title='Tags'
              description={
                trip.tags.length > 0 ? trip.tags.join(', ') : 'None yet'
              }
              onClick={() => setIsTagsOpen(true)}
              hasChevron
            />
          )}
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
        <SettingsGroup title='Getting around'>
          <SettingsRow
            icon={<Route className='size-5' />}
            title='Usually we'
            description='Used for stops farther than a short walk'
          >
            <SegmentedControl
              label='Usually we'
              options={USUAL_MODE_OPTIONS}
              value={routeSettings.usualMode}
              onChange={(usualMode) => saveRouteSettings({ usualMode })}
            />
          </SettingsRow>
          <SettingsRow
            icon={<CircleDollarSign className='size-5' />}
            title='Avoid tolls'
            description='Drive times steer clear of toll roads'
            control={
              <AppToggle
                aria-label='Avoid tolls'
                checked={routeSettings.avoidTolls}
                onCheckedChange={(avoidTolls) =>
                  saveRouteSettings({ avoidTolls })
                }
              />
            }
          />
          <SettingsRow
            icon={<Milestone className='size-5' />}
            title='Avoid highways'
            description='Drive times keep to local roads'
            control={
              <AppToggle
                aria-label='Avoid highways'
                checked={routeSettings.avoidHighways}
                onCheckedChange={(avoidHighways) =>
                  saveRouteSettings({ avoidHighways })
                }
              />
            }
          />
        </SettingsGroup>
      </div>
      <AlbumSheet
        trip={trip}
        currentUserId={currentUserId}
        isOpen={isAlbumOpen}
        onClose={() => setIsAlbumOpen(false)}
      />
      {isAdmin && (
        <TripTagsSheet
          key={isTagsOpen ? 'open' : 'closed'}
          trip={trip}
          currentUserId={currentUserId}
          isOpen={isTagsOpen}
          onClose={() => setIsTagsOpen(false)}
        />
      )}
    </Subview>
  );
}

export default TripSettings;
