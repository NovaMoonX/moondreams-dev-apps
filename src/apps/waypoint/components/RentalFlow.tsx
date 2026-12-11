import { useState } from 'react';

import { Button, Input, Label } from '@moondreamsdev/dreamer-ui/components';
import { Car, ChevronLeft, Globe, Link2, MapPin } from 'lucide-react';

import AppSelect from '@/components/AppSelect';
import DebugDetails from '@/components/DebugDetails';
import DeleteIconButton from '@/components/DeleteIconButton';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import QuestionFlow from '@/components/QuestionFlow';
import AddFieldChips from '@/components/forms/AddFieldChips';
import LinkAttachField from '@/components/forms/LinkAttachField';
import OptionalDetailRows, {
  type OptionalDetail,
} from '@/components/forms/OptionalDetailRows';
import PlaceAutocompleteInput from '@/components/forms/PlaceAutocompleteInput';
import TimezoneSelect from '@/components/forms/TimezoneSelect';
import { useBackStep } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useQuestionFlow, type QuestionStep } from '@/hooks/useQuestionFlow';
import type { LinkPreview } from '@/lib/linkMetadata/types';
import { UNLINKED_PLACE } from '@/lib/places/placesApi';
import type {
  PlaceRef,
  PlaceSelectionBias,
  PlaceSelectionResult,
} from '@/lib/places/types';
import {
  getDayCount,
  getDayDateLabel,
  getDayOptions,
} from '@/utils/dateRangeUtils';
import { compareDayTime, shiftRangeEnd } from '@/utils/dayTimeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatClockTime } from '@/utils/formatUtils';
import UploadAutofill from '@apps/waypoint/components/UploadAutofill';
import { MAX_DAYS_OUTSIDE_TRIP } from '@apps/waypoint/constants';
import type { RentalFormFields } from '@apps/waypoint/store/actions/rentalActions';
import type { Rental, TripSpace } from '@apps/waypoint/types';
import { rentalToFields } from '@apps/waypoint/utils/bookingImport';
import { toTripDayTime } from '@apps/waypoint/utils/tripTime';

type ExtraKey = 'vehicle' | 'timezone' | 'link';

interface RentalFlowProps {
  isOpen: boolean;
  trip: TripSpace;
  rental?: Rental;
  /** Some of the trip runs in another zone, so a rental's own zone is worth offering. */
  hasOtherZones?: boolean;
  placeBias?: PlaceSelectionBias;
  isSubmitting?: boolean;
  onSubmit: (rental: RentalFormFields) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
  onClose: () => void;
}

interface DayTime {
  day: number;
  time: string;
}

interface Location {
  address: string;
  latitude: number | null;
  longitude: number | null;
  place: PlaceRef | null;
}

interface RentalDraft {
  name: string;
  vehicle: string;
  pickup: Location;
  isReturnElsewhere: boolean;
  returnLocation: Location;
  pickupAt: DayTime;
  returnAt: DayTime;
  isBooked: boolean | null;
  confirmationCode: string;
  linkUrl: string;
  linkPreview: LinkPreview | null;
  timezone: string;
}

const EMPTY_LOCATION: Location = {
  address: '',
  latitude: null,
  longitude: null,
  place: null,
};
const MAX_DAY_PILLS = 6;
const OTHER_DAY = 'OTHER';
const WEEKDAY = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});

const formatPoint = (trip: TripSpace, point: DayTime) =>
  `${getDayDateLabel(trip.startDate, point.day)} · ${point.time ? formatClockTime(point.time) : '—'}`;

function toDraft(trip: TripSpace, rental?: Rental): RentalDraft {
  const lastDay = getDayCount(trip.startDate, trip.endDate) - 1;
  return {
    name: rental?.name ?? '',
    vehicle: rental?.vehicle ?? '',
    pickup: {
      address: rental?.pickupAddress ?? '',
      latitude: rental?.pickupLatitude ?? null,
      longitude: rental?.pickupLongitude ?? null,
      place: rental?.pickupPlace ?? null,
    },
    isReturnElsewhere: Boolean(rental?.returnAddress),
    returnLocation: {
      address: rental?.returnAddress ?? '',
      latitude: rental?.returnLatitude ?? null,
      longitude: rental?.returnLongitude ?? null,
      place: rental?.returnPlace ?? null,
    },
    pickupAt: {
      day:
        rental?.pickupDayIndex ??
        Math.min(
          Math.max(toTripDayTime(trip, Date.now()).dayIndex, 0),
          lastDay,
        ),
      time: rental?.pickupTime ?? '10:00',
    },
    returnAt: {
      day: rental?.returnDayIndex ?? lastDay,
      time: rental?.returnTime ?? (lastDay === 0 ? '18:00' : '10:00'),
    },
    isBooked: rental === undefined ? null : Boolean(rental.confirmationCode),
    confirmationCode: rental?.confirmationCode ?? '',
    linkUrl: rental?.linkUrl ?? '',
    linkPreview: rental?.linkPreview ?? null,
    timezone: rental?.timezone ?? '',
  };
}

const toLocation = (result: PlaceSelectionResult): Location => ({
  address: result.address,
  latitude: result.latitude,
  longitude: result.longitude,
  place: result.place,
});

interface DayTimePickProps {
  trip: TripSpace;
  label: string;
  point: DayTime;
  onChange: (point: DayTime) => void;
}

function DayTimePick({ trip, label, point, onChange }: DayTimePickProps) {
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const tripDays = Array.from({ length: dayCount }, (_, index) => index);
  const pillDays =
    dayCount > MAX_DAY_PILLS + 1 ? tripDays.slice(0, MAX_DAY_PILLS) : tripDays;
  const [isOtherPicked, setIsOtherPicked] = useState(false);
  const isOtherDay = isOtherPicked || !pillDays.includes(point.day);

  return (
    <div className='space-y-2'>
      <p className='text-sm font-medium'>
        {label}{' '}
        <span className='text-muted-foreground font-normal'>
          · {formatPoint(trip, point)}
        </span>
      </p>
      <div className='[&_[aria-pressed]]:min-w-11'>
        <PillGroup
          label={`${label} day`}
          isThin
          wrapsNarrow
          options={[
            ...pillDays.map((day) => ({
              value: String(day),
              label: WEEKDAY.format(trip.startDate + day * 86_400_000),
              ariaLabel: getDayDateLabel(trip.startDate, day),
            })),
            { value: OTHER_DAY, label: 'Another day…' },
          ]}
          value={isOtherDay ? OTHER_DAY : String(point.day)}
          onChange={(value) => {
            setIsOtherPicked(value === OTHER_DAY);
            if (value !== OTHER_DAY) onChange({ ...point, day: Number(value) });
          }}
        />
      </div>
      {isOtherDay && (
        <AppSelect
          aria-label={`${label} day`}
          options={getDayOptions(
            trip.startDate,
            trip.endDate,
            point.day,
            MAX_DAYS_OUTSIDE_TRIP,
          ).map(({ value, label: text }) => ({ value, text }))}
          value={String(point.day)}
          onChange={(value) => onChange({ ...point, day: Number(value) })}
        />
      )}
      <Input
        type='time'
        variant='outline'
        aria-label={`${label} time`}
        value={point.time}
        onChange={(event) => onChange({ ...point, time: event.target.value })}
      />
    </div>
  );
}

function RentalFlow({
  isOpen,
  trip,
  rental,
  hasOtherZones = false,
  placeBias,
  isSubmitting = false,
  onSubmit,
  onDelete,
  onClose,
}: RentalFlowProps) {
  const [draft, setDraft] = useState(() => toDraft(trip, rental));
  const [isTouched, setIsTouched] = useState(false);
  const [error, setError] = useState<{ message: string; raw: string } | null>(
    null,
  );
  const [extras, setExtras] = useState<ExtraKey[]>(() => [
    ...(rental?.vehicle ? (['vehicle'] as const) : []),
    ...(rental?.timezone ? (['timezone'] as const) : []),
    ...(rental?.linkUrl ? (['link'] as const) : []),
  ]);
  const [openExtra, setOpenExtra] = useState<string | null>(null);
  const lastReachableDay =
    getDayCount(trip.startDate, trip.endDate) + MAX_DAYS_OUTSIDE_TRIP - 1;

  const update = (changes: Partial<RentalDraft>) => {
    setIsTouched(true);
    setDraft((current) => ({ ...current, ...changes }));
  };

  const applyUpload = (fields: RentalFormFields) => {
    const uploaded = {
      ...fields,
      id: '',
      tripId: trip.id,
      createdBy: '',
      createdAt: 0,
      lastEditedAt: 0,
    } as Rental;
    const read = toDraft(trip, uploaded);
    setIsTouched(true);
    setDraft((current) => ({
      ...read,
      name: read.name || current.name,
      vehicle: read.vehicle || current.vehicle,
      pickup: fields.pickupAddress ? read.pickup : current.pickup,
      isReturnElsewhere: fields.returnAddress
        ? true
        : current.isReturnElsewhere,
      returnLocation: fields.returnAddress
        ? read.returnLocation
        : current.returnLocation,
      isBooked: read.confirmationCode ? true : current.isBooked,
      confirmationCode: read.confirmationCode || current.confirmationCode,
      linkUrl: current.linkUrl,
      linkPreview: current.linkPreview,
      timezone: current.timezone,
    }));
    if (fields.vehicle)
      setExtras((current) =>
        current.includes('vehicle') ? current : [...current, 'vehicle'],
      );
  };

  const updatePickup = (pickupAt: DayTime) => {
    const end = shiftRangeEnd({
      start: draft.pickupAt,
      end: draft.returnAt,
      nextStart: pickupAt,
      max:
        pickupAt.day <= lastReachableDay
          ? { day: lastReachableDay, time: '23:59' }
          : undefined,
    });
    update({ pickupAt, returnAt: end });
  };

  const isReturnAfter =
    draft.pickupAt.time !== '' &&
    draft.returnAt.time !== '' &&
    compareDayTime(draft.returnAt, draft.pickupAt) > 0;
  const whenBlocker = !isReturnAfter
    ? 'The return comes after the pick-up.'
    : draft.isReturnElsewhere && draft.returnLocation.address.trim() === ''
      ? 'Add where it goes back, or return it to the same place.'
      : null;

  const steps: QuestionStep[] = [
    {
      id: 'who',
      title: 'Who’s it with?',
      summaryLabel: 'With',
      summaryValue: draft.name.trim(),
      summaryDetail: draft.pickup.address.trim() || undefined,
      isAnswered:
        draft.name.trim() !== '' && draft.pickup.address.trim() !== '',
      blocker: 'Add the company and where you pick it up.',
      render: () => (
        <div className='space-y-4'>
          <div className='space-y-1.5'>
            <Label>Company</Label>
            <Input
              variant='outline'
              aria-label='Company'
              value={draft.name}
              placeholder='Enterprise'
              onChange={(event) => update({ name: event.target.value })}
            />
          </div>
          <PlaceAutocompleteInput
            label='Pick-up place'
            placeholder='PHX Sky Harbor Rental Car Center'
            value={draft.pickup.address}
            onChange={(address) =>
              update({
                pickup: { ...draft.pickup, address, ...UNLINKED_PLACE },
              })
            }
            bias={placeBias}
            onSelect={(result) =>
              update({
                pickup: toLocation(result),
                name: draft.name.trim() ? draft.name : result.name,
              })
            }
          />
        </div>
      ),
    },
    {
      id: 'when',
      title: 'When?',
      summaryLabel: 'When',
      summaryValue: `Pick up ${formatPoint(trip, draft.pickupAt)}`,
      summaryDetail: `Return ${formatPoint(trip, draft.returnAt)}${
        draft.isReturnElsewhere && draft.returnLocation.address
          ? ` at ${draft.returnLocation.address}`
          : ''
      }`,
      isAnswered: whenBlocker === null,
      blocker: whenBlocker,
      render: () => (
        <div className='space-y-6'>
          <DayTimePick
            trip={trip}
            label='Pick up'
            point={draft.pickupAt}
            onChange={updatePickup}
          />
          <DayTimePick
            trip={trip}
            label='Return'
            point={draft.returnAt}
            onChange={(returnAt) => update({ returnAt })}
          />
          {draft.isReturnElsewhere ? (
            <div className='space-y-2'>
              <PlaceAutocompleteInput
                label='Return place'
                placeholder='Where it goes back'
                value={draft.returnLocation.address}
                onChange={(address) =>
                  update({
                    returnLocation: {
                      ...draft.returnLocation,
                      address,
                      ...UNLINKED_PLACE,
                    },
                  })
                }
                bias={placeBias}
                onSelect={(result) =>
                  update({ returnLocation: toLocation(result) })
                }
              />
              <Button
                type='button'
                variant='tertiary'
                size='sm'
                className='min-h-10'
                onClick={() =>
                  update({
                    isReturnElsewhere: false,
                    returnLocation: EMPTY_LOCATION,
                  })
                }
              >
                Same place after all
              </Button>
            </div>
          ) : (
            <Button
              type='button'
              variant='secondary'
              size='sm'
              className='min-h-10 gap-1.5 rounded-full'
              onClick={() => update({ isReturnElsewhere: true })}
            >
              <MapPin className='size-4' aria-hidden='true' />
              Return somewhere else?
            </Button>
          )}
        </div>
      ),
    },
    {
      id: 'booked',
      title: 'Already booked?',
      summaryLabel: 'Booked',
      summaryValue:
        draft.isBooked === null
          ? ''
          : draft.isBooked
            ? draft.confirmationCode.trim()
              ? `Yes · ${draft.confirmationCode.trim()}`
              : 'Yes'
            : 'Not yet',
      isAnswered: draft.isBooked !== null,
      blocker: 'Pick one.',
      render: ({ moveOn }) => (
        <div className='space-y-4'>
          <PillGroup
            label='Already booked'
            options={[
              { value: 'yes', label: 'Yes, I have the details' },
              { value: 'no', label: 'Not yet' },
            ]}
            value={
              draft.isBooked === null ? null : draft.isBooked ? 'yes' : 'no'
            }
            onChange={(value) => {
              update({
                isBooked: value === 'yes',
                ...(value === 'no' ? { confirmationCode: '' } : {}),
              });
              if (value === 'no') moveOn();
            }}
          />
          {draft.isBooked === true && (
            <>
              <div className='space-y-1.5'>
                <Label>Confirmation code</Label>
                <Input
                  variant='outline'
                  aria-label='Confirmation code'
                  value={draft.confirmationCode}
                  placeholder='XK7P2Q'
                  onChange={(event) =>
                    update({ confirmationCode: event.target.value })
                  }
                />
              </div>
              {rental === undefined && (
                <UploadAutofill
                  kind='rental'
                  trip={trip}
                  noun='rental confirmation'
                  convert={(extracted) => rentalToFields(trip, extracted)}
                  onFilled={({ value }) => applyUpload(value)}
                />
              )}
            </>
          )}
        </div>
      ),
    },
  ];

  const questions = useQuestionFlow({
    steps,
    startFolded: rental !== undefined,
  });
  const requestClose = useDiscardGuard({
    isDirty: isTouched,
    isBusy: isSubmitting,
    onClose,
  });
  const goBack =
    rental !== undefined && questions.isReview ? null : questions.back;
  useBackStep(isOpen && goBack !== null && !isSubmitting, () => goBack?.());

  const canSave = steps.every((step) => step.isAnswered);
  const lastId = steps[steps.length - 1]?.id ?? null;
  const isLast =
    questions.open === null ||
    (questions.open.id === lastId && questions.open.isAnswered);

  const addExtra = (key: string) => {
    setExtras((current) => [...current, key as ExtraKey]);
    setOpenExtra(key);
  };

  const removeExtra = (key: string) => {
    const extra = key as ExtraKey;
    setExtras((current) => current.filter((each) => each !== extra));
    setOpenExtra(null);
    const cleared: Record<ExtraKey, Partial<RentalDraft>> = {
      vehicle: { vehicle: '' },
      timezone: { timezone: '' },
      link: { linkUrl: '', linkPreview: null },
    };
    update(cleared[extra]);
  };

  const effectiveTimezone = draft.timezone || trip.timezone || '';
  const details: OptionalDetail[] = [
    {
      key: 'vehicle',
      label: 'Car',
      value: draft.vehicle.trim(),
      isEmpty: draft.vehicle.trim() === '',
      render: () => (
        <Input
          variant='outline'
          aria-label='Car'
          value={draft.vehicle}
          placeholder='Toyota Sienna or similar'
          onChange={(event) => update({ vehicle: event.target.value })}
        />
      ),
    },
    {
      key: 'timezone',
      label: 'Time zone',
      value: effectiveTimezone,
      isEmpty: draft.timezone === '',
      render: () => (
        <TimezoneSelect
          pill
          value={effectiveTimezone}
          onChange={(value) =>
            update({ timezone: value === trip.timezone ? '' : value })
          }
        />
      ),
    },
    {
      key: 'link',
      label: 'Link',
      value: draft.linkPreview?.title ?? draft.linkUrl,
      isEmpty: draft.linkUrl.trim() === '',
      render: () => (
        <LinkAttachField
          url={draft.linkUrl}
          preview={draft.linkPreview}
          label='Link'
          placeholder='https://www.hertz.com/…'
          startRevealed
          onChange={(linkUrl, linkPreview) => update({ linkUrl, linkPreview })}
        />
      ),
    },
  ].filter((detail) => extras.includes(detail.key as ExtraKey));

  const chips = [
    { key: 'vehicle', label: 'Car', icon: <Car className='h-4 w-4' /> },
    ...(hasOtherZones
      ? [
          {
            key: 'timezone',
            label: 'Time zone',
            icon: <Globe className='h-4 w-4' />,
          },
        ]
      : []),
    { key: 'link', label: 'Link', icon: <Link2 className='h-4 w-4' /> },
  ].filter((chip) => !extras.includes(chip.key as ExtraKey));

  const save = async () => {
    if (!canSave) return;
    const returnAddress = draft.isReturnElsewhere
      ? draft.returnLocation.address.trim()
      : '';
    try {
      await onSubmit({
        rentalType: 'CAR',
        name: draft.name.trim(),
        vehicle: extras.includes('vehicle') ? draft.vehicle.trim() : '',
        pickupAddress: draft.pickup.address.trim(),
        pickupLatitude: draft.pickup.latitude,
        pickupLongitude: draft.pickup.longitude,
        pickupPlace: draft.pickup.place,
        returnAddress: returnAddress || null,
        returnLatitude: returnAddress ? draft.returnLocation.latitude : null,
        returnLongitude: returnAddress ? draft.returnLocation.longitude : null,
        returnPlace: returnAddress ? draft.returnLocation.place : null,
        pickupDayIndex: draft.pickupAt.day,
        pickupTime: draft.pickupAt.time,
        returnDayIndex: draft.returnAt.day,
        returnTime: draft.returnAt.time,
        timezone: extras.includes('timezone') ? draft.timezone : '',
        confirmationCode: draft.isBooked ? draft.confirmationCode.trim() : '',
        linkUrl: extras.includes('link') ? draft.linkUrl.trim() : '',
        linkPreview: extras.includes('link') ? draft.linkPreview : null,
        historyBatchId: null,
        historyBatchKind: null,
        historyRelatedId: null,
      });
      setError(null);
    } catch (submitError) {
      setError({
        message: getErrorMessage(submitError, 'Unable to save this rental.'),
        raw:
          submitError instanceof Error
            ? submitError.message
            : String(submitError),
      });
    }
  };

  const primary = isLast ? (
    <Button
      type='button'
      loading={isSubmitting}
      disabled={isSubmitting || !canSave}
      onClick={() => void save()}
    >
      {isSubmitting ? 'Saving…' : rental ? 'Save' : 'Add the rental'}
    </Button>
  ) : (
    <Button
      type='button'
      disabled={!questions.open?.isAnswered}
      onClick={questions.advance}
    >
      Next
    </Button>
  );

  return (
    <FormSheet
      isOpen={isOpen}
      onClose={requestClose}
      title={rental ? 'Car rental' : 'Add a rental'}
    >
      <div className='flex flex-col gap-5'>
        <QuestionFlow flow={questions} />
        {isLast && (
          <div className='space-y-4'>
            <OptionalDetailRows
              heading='Also on this rental'
              details={details}
              openKey={openExtra}
              onOpen={setOpenExtra}
              onClose={() => setOpenExtra(null)}
              onRemove={removeExtra}
            />
            {chips.length > 0 && (
              <AddFieldChips
                heading={details.length > 0 ? 'Add more' : 'Add to this rental'}
                chips={chips}
                onAdd={addExtra}
              />
            )}
          </div>
        )}
        <ModalFooterActions
          top={
            error !== null && (
              <div className='mb-2 space-y-1'>
                <p className='text-destructive text-sm' role='alert'>
                  {error.message}
                </p>
                <DebugDetails message={error.raw} />
              </div>
            )
          }
          note={questions.blocker}
          leftActions={
            rental !== undefined &&
            onDelete !== undefined && (
              <DeleteIconButton
                label='Delete this rental'
                onClick={() => void onDelete()}
                disabled={isSubmitting}
              />
            )
          }
          cancelAction={
            goBack !== null ? (
              <Button
                type='button'
                variant='secondary'
                className='gap-1'
                disabled={isSubmitting}
                onClick={goBack}
              >
                <ChevronLeft className='size-4' aria-hidden='true' />
                Back
              </Button>
            ) : (
              <Button
                type='button'
                variant='secondary'
                disabled={isSubmitting}
                onClick={requestClose}
              >
                Cancel
              </Button>
            )
          }
          rightActions={primary}
        />
      </div>
    </FormSheet>
  );
}

export default RentalFlow;
