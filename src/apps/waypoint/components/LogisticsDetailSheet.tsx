import { Button } from '@moondreamsdev/dreamer-ui/components';

import DetailSheet from '@/components/DetailSheet';
import ExternalLinkText from '@/components/ExternalLinkText';
import { getDayDateLabel } from '@/utils/dateRangeUtils';
import { formatClockTime } from '@/utils/formatUtils';
import CarPhoto from '@apps/waypoint/components/CarPhoto';
import LocationLink from '@apps/waypoint/components/LocationLink';
import NoExpenseBadge from '@apps/waypoint/components/NoExpenseBadge';
import {
  getRentalSubject,
  getStaySubject,
} from '@apps/waypoint/utils/relatedSubjects';
import { RENTAL_TYPE_LABELS, STAY_TYPE_LABELS } from '@apps/waypoint/constants';
import type { Rental, Stay, TripSpace } from '@apps/waypoint/types';
import {
  FUEL_POLICY_LABELS,
  formatCarLine,
  formatMileage,
} from '@apps/waypoint/utils/rentalCar';
import {
  getRentalTimezoneLabel,
  getStayTime,
  getStayTimezoneLabel,
} from '@apps/waypoint/utils/tripTime';
import { useOpenInMaps } from '@apps/waypoint/hooks/useOpenInMaps';
import { useWaypointOwnEmoji } from '@apps/waypoint/hooks/useWaypointOwnEmoji';
import { getMarkParts, toMark } from '@apps/waypoint/marks';

interface LogisticsDetailSheetProps {
  trip: TripSpace;
  /** What the tapped row is for; the sheet shows all of that stay's or rental's information. */
  subject: { stay: Stay } | { rental: Rental } | null;
  onClose: () => void;
}

interface Line {
  label: string;
  value: string;
}

const formatPoint = (
  trip: TripSpace,
  dayIndex: number | null,
  time: string | null,
) =>
  dayIndex === null
    ? null
    : `${getDayDateLabel(trip.startDate, dayIndex)}${time ? `, ${formatClockTime(time)}` : ''}`;

const isSamePoint = (
  first: { dayIndex: number | null; time: string | null },
  second: { dayIndex: number | null; time: string | null },
) => first.dayIndex === second.dayIndex && first.time === second.time;

const toLines = (entries: { label: string; value: string | null }[]): Line[] =>
  entries.flatMap(({ label, value }) => (value ? [{ label, value }] : []));

function getStayLines(trip: TripSpace, stay: Stay): Line[] {
  const { checkIn, checkOut, plannedArrival, plannedDeparture } = getStayTime(
    trip,
    stay,
  );
  return toLines([
    {
      label: 'Check in',
      value: formatPoint(trip, checkIn.dayIndex, checkIn.time),
    },
    {
      label: 'Check out',
      value: formatPoint(trip, checkOut.dayIndex, checkOut.time),
    },
    {
      label: 'Arriving',
      value: isSamePoint(plannedArrival, checkIn)
        ? null
        : formatPoint(trip, plannedArrival.dayIndex, plannedArrival.time),
    },
    {
      label: 'Leaving',
      value: isSamePoint(plannedDeparture, checkOut)
        ? null
        : formatPoint(trip, plannedDeparture.dayIndex, plannedDeparture.time),
    },
    { label: 'Time zone', value: getStayTimezoneLabel(trip, stay, 'long') },
    { label: 'Confirmation', value: stay.confirmationCode },
  ]);
}

function getRentalLines(trip: TripSpace, rental: Rental): Line[] {
  return toLines([
    {
      label: 'Pick up',
      value: formatPoint(trip, rental.pickupDayIndex, rental.pickupTime),
    },
    {
      label: 'Return',
      value: formatPoint(trip, rental.returnDayIndex, rental.returnTime),
    },
    { label: 'Car', value: formatCarLine(rental) },
    { label: 'Mileage', value: formatMileage(rental) },
    {
      label: 'Gas',
      value: rental.fuelPolicy ? FUEL_POLICY_LABELS[rental.fuelPolicy] : null,
    },
    { label: 'Time zone', value: getRentalTimezoneLabel(trip, rental, 'long') },
    { label: 'Confirmation', value: rental.confirmationCode },
  ]);
}

function LogisticsDetailSheet({
  trip,
  subject,
  onClose,
}: LogisticsDetailSheetProps) {
  const { navigate } = useOpenInMaps();
  const hasEmoji = useWaypointOwnEmoji();
  const stay = subject && 'stay' in subject ? subject.stay : null;
  const rental = subject && 'rental' in subject ? subject.rental : null;
  const getTitle = () => {
    const subjectName = stay?.name ?? rental?.name ?? '';
    const mark = stay
      ? toMark('stay', stay.stayType)
      : toMark('misc', 'RENTAL');
    return hasEmoji && (stay || rental)
      ? `${getMarkParts(mark).emoji} ${subjectName}`
      : subjectName;
  };
  const title = getTitle();
  const kindLabel = stay
    ? STAY_TYPE_LABELS[stay.stayType]
    : rental
      ? RENTAL_TYPE_LABELS[rental.rentalType]
      : '';
  const lines = stay
    ? getStayLines(trip, stay)
    : rental
      ? getRentalLines(trip, rental)
      : [];
  const places = stay
    ? [
        {
          label: null,
          name: stay.stayType === 'HOTEL' ? stay.name : null,
          address: stay.address,
          latitude: stay.latitude,
          longitude: stay.longitude,
        },
      ]
    : rental
      ? [
          {
            label: 'Pick up at',
            name: null,
            address: rental.pickupAddress,
            latitude: rental.pickupLatitude,
            longitude: rental.pickupLongitude,
          },
          ...(rental.returnAddress
            ? [
                {
                  label: 'Return to',
                  name: null,
                  address: rental.returnAddress,
                  latitude: rental.returnLatitude,
                  longitude: rental.returnLongitude,
                },
              ]
            : []),
        ]
      : [];
  const navigablePlaces = places.filter(
    ({ name, address, latitude, longitude }) =>
      Boolean(name || address) || (latitude !== null && longitude !== null),
  );
  const linkUrl = stay?.linkUrl ?? rental?.linkUrl ?? null;
  const notes = stay?.notes ?? rental?.notes ?? null;

  return (
    <DetailSheet
      isOpen={subject !== null}
      onClose={onClose}
      title={title}
      footer={
        navigablePlaces.length > 0 ? (
          <div className='flex flex-col gap-2'>
            {navigablePlaces.map((place) => (
              <Button
                key={place.label ?? 'place'}
                type='button'
                size='lg'
                className='w-full'
                onClick={() =>
                  navigate({
                    locationName: place.name,
                    address: place.address,
                    latitude: place.latitude,
                    longitude: place.longitude,
                  })
                }
              >
                {navigablePlaces.length > 1
                  ? `Navigate to ${place.label?.replace(/ (at|to)$/, '').toLowerCase()}`
                  : 'Navigate'}
              </Button>
            ))}
          </div>
        ) : undefined
      }
    >
      <div className='space-y-4'>
        <div className='flex items-start justify-between gap-3'>
          <div className='flex flex-wrap items-center gap-2'>
            <p className='text-muted-foreground text-sm'>{kindLabel}</p>
            {stay && (
              <NoExpenseBadge
                getSubject={() => getStaySubject(trip, stay)}
                isStatic
              />
            )}
            {rental && (
              <NoExpenseBadge
                getSubject={() => getRentalSubject(rental)}
                isStatic
              />
            )}
          </div>
          {rental?.carSize && (
            <figure className='flex shrink-0 flex-col items-center gap-1'>
              <CarPhoto size={rental.carSize} />
              <figcaption className='text-muted-foreground text-xs'>
                Looks like this
              </figcaption>
            </figure>
          )}
        </div>
        {lines.length > 0 && (
          <dl className='text-muted-foreground grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm'>
            {lines.map(({ label, value }) => (
              <div key={label} className='contents'>
                <dt>{label}</dt>
                <dd className='text-foreground'>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {places.map(({ label, name, address, latitude, longitude }) => (
          <div key={label ?? 'place'} className='space-y-1'>
            {label && (
              <p className='text-muted-foreground text-xs font-semibold tracking-wide uppercase'>
                {label}
              </p>
            )}
            <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
              {address ? (
                <LocationLink
                  showCopy
                  locationName={name}
                  address={address}
                  latitude={latitude}
                  longitude={longitude}
                  label={address}
                />
              ) : null}
            </div>
          </div>
        ))}
        {linkUrl && <ExternalLinkText href={linkUrl} />}
        {notes && <p className='text-sm whitespace-pre-wrap'>{notes}</p>}
      </div>
    </DetailSheet>
  );
}

export default LogisticsDetailSheet;
