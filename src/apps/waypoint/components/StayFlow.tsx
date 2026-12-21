import { useState, type ReactNode } from 'react';

import {
  Button,
  Input,
  Label,
  Textarea,
} from '@moondreamsdev/dreamer-ui/components';
import {
  BedDouble,
  ChevronLeft,
  Clock,
  Globe,
  Hotel,
  House,
  Link2,
  StickyNote,
  Users,
} from 'lucide-react';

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
import { fromDateInputValue, toDateInputValue } from '@/utils/dateInputUtils';
import {
  getDayCount,
  getDayDateLabel,
  getDayOptions,
} from '@/utils/dateRangeUtils';
import { compareDayTime } from '@/utils/dayTimeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatClockTime } from '@/utils/formatUtils';
import type { StayPrefill } from '@apps/waypoint/components/StayFormModal';
import TripRangeCalendar from '@apps/waypoint/components/TripRangeCalendar';
import UploadAutofill from '@apps/waypoint/components/UploadAutofill';
import { MAX_DAYS_OUTSIDE_TRIP } from '@apps/waypoint/constants';
import type { Stay, StayType, TripSpace } from '@apps/waypoint/types';
import {
  stayToFields,
  type StayFields,
} from '@apps/waypoint/utils/bookingImport';
import type { DayRange } from '@apps/waypoint/utils/dayRange';
import {
  buildStayTimeFields,
  getStayTime,
  toTripDayTime,
} from '@apps/waypoint/utils/tripTime';

type StayValues = Omit<
  Stay,
  'id' | 'tripId' | 'createdBy' | 'createdAt' | 'lastEditedAt'
>;
type ExtraKey = 'timezone' | 'planned' | 'link' | 'note';

interface StayFlowProps {
  isOpen: boolean;
  trip: TripSpace;
  stay?: Stay;
  prefill?: StayPrefill;
  title?: string;
  submitLabel?: string;
  /** Shown once the last question is answered, above the footer (the price going into Expenses). */
  review?: ReactNode;
  /** Some of the trip runs in another zone, so a stay's own zone is worth offering. */
  hasOtherZones?: boolean;
  placeBias?: PlaceSelectionBias;
  isSubmitting?: boolean;
  onSubmit: (stay: StayValues) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
  onClose: () => void;
}

interface DayTime {
  day: number;
  time: string;
}

interface StayDraft {
  name: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  place: PlaceRef | null;
  stayType: StayType | null;
  range: DayRange;
  checkInTime: string;
  checkOutTime: string;
  isBooked: boolean | null;
  confirmationCode: string;
  linkUrl: string;
  linkPreview: LinkPreview | null;
  checkInTimezone: string;
  plannedArrival: DayTime;
  plannedDeparture: DayTime;
  note: string;
}

const DAY_MS = 86_400_000;
const OTHER = 'OTHER';

const KINDS: { value: StayType; label: string; icon: ReactNode }[] = [
  {
    value: 'RENTAL',
    label: 'A house or flat',
    icon: <House className='size-4' aria-hidden='true' />,
  },
  {
    value: 'HOTEL',
    label: 'Hotel',
    icon: <Hotel className='size-4' aria-hidden='true' />,
  },
  {
    value: 'FRIEND_FAMILY',
    label: 'A friend’s or family’s home',
    icon: <Users className='size-4' aria-hidden='true' />,
  },
  {
    value: 'OTHER',
    label: 'Somewhere else',
    icon: <BedDouble className='size-4' aria-hidden='true' />,
  },
];

const CHECK_IN_TIMES = [
  { value: '15:00', label: '3 PM' },
  { value: '16:00', label: '4 PM' },
];
const CHECK_OUT_TIMES = [
  { value: '10:00', label: '10 AM' },
  { value: '11:00', label: '11 AM' },
];

const WEEKDAY = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});
const WEEKDAY_DATE = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

const keyOf = (trip: TripSpace, day: number) =>
  toDateInputValue(trip.startDate + day * DAY_MS);
const dayOf = (trip: TripSpace, key: string) =>
  Math.round(
    ((fromDateInputValue(key) ?? trip.startDate) - trip.startDate) / DAY_MS,
  );

const getNights = (trip: TripSpace, range: DayRange) => {
  if (range.startKey === '' || range.endKey === '') return null;
  const result = {
    checkInDay: dayOf(trip, range.startKey),
    checkOutDay: dayOf(trip, range.endKey),
  };
  return result;
};

const formatNights = (
  trip: TripSpace,
  checkInDay: number,
  checkOutDay: number,
) => {
  const format =
    getDayCount(trip.startDate, trip.endDate) <= 7 ? WEEKDAY : WEEKDAY_DATE;
  const count = checkOutDay - checkInDay;
  if (count === 0)
    return `${format.format(trip.startDate + checkInDay * DAY_MS)} · Same day`;
  const result = `${format.format(trip.startDate + checkInDay * DAY_MS)} to ${format.format(
    trip.startDate + checkOutDay * DAY_MS,
  )} · ${count} ${count === 1 ? 'night' : 'nights'}`;
  return result;
};

const formatPoint = (trip: TripSpace, point: DayTime) =>
  `${getDayDateLabel(trip.startDate, point.day)}, ${formatClockTime(point.time)}`;

function toDraft(
  trip: TripSpace,
  stay?: Stay,
  prefill?: StayPrefill,
): StayDraft {
  const lastDay = Math.max(getDayCount(trip.startDate, trip.endDate) - 1, 1);
  if (stay !== undefined) {
    const time = getStayTime(trip, stay);
    const checkInDay = time.checkIn.dayIndex ?? 0;
    const checkOutDay = time.checkOut.dayIndex ?? lastDay;
    const checkInTime = time.checkIn.time ?? '15:00';
    const checkOutTime = time.checkOut.time ?? '11:00';
    return {
      name: stay.name,
      address: stay.address,
      latitude: stay.latitude,
      longitude: stay.longitude,
      place: stay.place,
      stayType: stay.stayType,
      range: {
        startKey: keyOf(trip, checkInDay),
        endKey: keyOf(trip, checkOutDay),
      },
      checkInTime,
      checkOutTime,
      isBooked:
        stay.id === ''
          ? stay.confirmationCode
            ? true
            : null
          : Boolean(stay.confirmationCode),
      confirmationCode: stay.confirmationCode ?? '',
      linkUrl: stay.linkUrl ?? '',
      linkPreview: stay.linkPreview,
      checkInTimezone: stay.checkInTimezone ?? '',
      plannedArrival: {
        day: time.plannedArrival.dayIndex ?? checkInDay,
        time: time.plannedArrival.time ?? checkInTime,
      },
      plannedDeparture: {
        day: time.plannedDeparture.dayIndex ?? checkOutDay,
        time: time.plannedDeparture.time ?? checkOutTime,
      },
      note: stay.notes ?? '',
    };
  }

  const todayIndex = toTripDayTime(trip, Date.now()).dayIndex;
  const checkInDay =
    prefill?.checkInDay ?? Math.min(Math.max(todayIndex, 0), lastDay - 1);
  const checkOutDay = prefill?.checkOutDay ?? lastDay;
  return {
    name: prefill?.name ?? '',
    address: prefill?.address ?? '',
    latitude: prefill?.latitude ?? null,
    longitude: prefill?.longitude ?? null,
    place: null,
    stayType: prefill?.stayType ?? null,
    range: {
      startKey: keyOf(trip, checkInDay),
      endKey: keyOf(trip, checkOutDay),
    },
    checkInTime: '15:00',
    checkOutTime: '11:00',
    isBooked: prefill?.isBooked === true ? true : null,
    confirmationCode: '',
    linkUrl: prefill?.linkUrl ?? '',
    linkPreview: null,
    checkInTimezone: '',
    plannedArrival: { day: checkInDay, time: '15:00' },
    plannedDeparture: { day: checkOutDay, time: '11:00' },
    note: prefill?.notes ?? '',
  };
}

const isPlannedApart = (
  draft: StayDraft,
  nights: { checkInDay: number; checkOutDay: number } | null,
) =>
  nights !== null &&
  (draft.plannedArrival.day !== nights.checkInDay ||
    draft.plannedArrival.time !== draft.checkInTime ||
    draft.plannedDeparture.day !== nights.checkOutDay ||
    draft.plannedDeparture.time !== draft.checkOutTime);

interface TimeFigureProps {
  label: string;
  time: string;
  presets: { value: string; label: string }[];
  onChange: (time: string) => void;
}

function TimeFigure({ label, time, presets, onChange }: TimeFigureProps) {
  const [isOtherPicked, setIsOtherPicked] = useState(false);
  const isOther =
    isOtherPicked || !presets.some((preset) => preset.value === time);

  return (
    <div className='space-y-2'>
      <p className='text-muted-foreground text-xs font-medium'>{label}</p>
      <p className='text-2xl font-semibold tabular-nums'>
        {time ? formatClockTime(time) : '—'}
      </p>
      <PillGroup
        label={label}
        isThin
        options={[...presets, { value: OTHER, label: 'Other…' }]}
        value={isOther ? OTHER : time}
        onChange={(value) => {
          setIsOtherPicked(value === OTHER);
          if (value !== OTHER) onChange(value);
        }}
      />
      {isOther && (
        <Input
          type='time'
          variant='outline'
          aria-label={`${label} time`}
          value={time}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  );
}

interface DayTimeFieldProps {
  trip: TripSpace;
  label: string;
  point: DayTime;
  onChange: (point: DayTime) => void;
}

function DayTimeField({ trip, label, point, onChange }: DayTimeFieldProps) {
  return (
    <div className='space-y-1.5'>
      <Label>{label}</Label>
      <div className='grid gap-3 sm:grid-cols-2'>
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
        <Input
          type='time'
          aria-label={`${label} time`}
          value={point.time}
          onChange={(event) => onChange({ ...point, time: event.target.value })}
        />
      </div>
    </div>
  );
}

function StayFlow({
  isOpen,
  trip,
  stay,
  prefill,
  title,
  submitLabel = 'Add the stay',
  review,
  hasOtherZones = false,
  placeBias,
  isSubmitting = false,
  onSubmit,
  onDelete,
  onClose,
}: StayFlowProps) {
  const [draft, setDraft] = useState(() => toDraft(trip, stay, prefill));
  const [savedRange] = useState(draft.range);
  const [isTouched, setIsTouched] = useState(false);
  const [error, setError] = useState<{ message: string; raw: string } | null>(
    null,
  );
  const [extras, setExtras] = useState<ExtraKey[]>(() => {
    const start = toDraft(trip, stay, prefill);
    return [
      ...(start.checkInTimezone !== '' ? (['timezone'] as const) : []),
      ...(stay !== undefined &&
      isPlannedApart(start, getNights(trip, start.range))
        ? (['planned'] as const)
        : []),
      ...(start.linkUrl !== '' ? (['link'] as const) : []),
      ...(start.note !== '' ? (['note'] as const) : []),
    ];
  });
  const [openExtra, setOpenExtra] = useState<string | null>(null);
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const nights = getNights(trip, draft.range);

  const update = (changes: Partial<StayDraft>) => {
    setIsTouched(true);
    setDraft((current) => ({ ...current, ...changes }));
  };

  const applyUpload = (fields: StayFields) => {
    const uploaded = {
      ...fields,
      id: '',
      tripId: trip.id,
      createdBy: '',
      createdAt: 0,
      lastEditedAt: 0,
    } as Stay;
    const read = toDraft(trip, uploaded);
    const hasAddress = Boolean(fields.address);
    setIsTouched(true);
    setDraft((current) => ({
      ...read,
      name: read.name || current.name,
      stayType: current.stayType ?? read.stayType,
      address: hasAddress ? read.address : current.address,
      latitude: hasAddress ? read.latitude : current.latitude,
      longitude: hasAddress ? read.longitude : current.longitude,
      place: hasAddress ? read.place : current.place,
      isBooked: read.confirmationCode ? true : current.isBooked,
      confirmationCode: read.confirmationCode || current.confirmationCode,
      linkUrl: current.linkUrl,
      linkPreview: current.linkPreview,
      note: current.note,
    }));
  };

  const isSavedRange =
    stay !== undefined &&
    draft.range.startKey === savedRange.startKey &&
    draft.range.endKey === savedRange.endKey;
  const isNightsInReach =
    nights !== null &&
    (isSavedRange ||
      (nights.checkInDay >= -MAX_DAYS_OUTSIDE_TRIP &&
        nights.checkOutDay <= dayCount - 1 + MAX_DAYS_OUTSIDE_TRIP));
  const nightsBlocker =
    nights === null
      ? 'Tap the day you arrive, then the day you leave.'
      : !isNightsInReach
        ? `Pick nights within ${MAX_DAYS_OUTSIDE_TRIP} days of the trip.`
        : null;
  const kind = KINDS.find((option) => option.value === draft.stayType) ?? null;

  const isBookedKnown = stay === undefined && prefill?.isBooked === true;
  const steps: QuestionStep[] = [
    {
      id: 'kind',
      title: 'What kind of place?',
      summaryLabel: 'Kind of place',
      summaryValue: kind?.label ?? '',
      isAnswered: kind !== null,
      blocker: 'Pick one.',
      isPreAnswered: stay === undefined && prefill?.stayType != null,
      render: ({ moveOn }) => (
        <PillGroup
          label='Kind of place'
          options={KINDS}
          value={draft.stayType}
          onChange={(stayType) => {
            update({ stayType });
            moveOn();
          }}
        />
      ),
    },
    {
      id: 'where',
      title: 'Where is it?',
      summaryLabel: 'Where',
      summaryValue: draft.name.trim(),
      summaryDetail: draft.address.trim() || undefined,
      isAnswered: draft.name.trim() !== '' && draft.address.trim() !== '',
      blocker: 'Add its name and address.',
      isPreAnswered:
        stay === undefined &&
        Boolean(prefill?.name.trim()) &&
        /[\d,]/.test(prefill?.address ?? ''),
      render: () => (
        <div className='space-y-4'>
          <PlaceAutocompleteInput
            label='Name'
            placeholder='Hotel or place name'
            value={draft.name}
            onChange={(name) => update({ name, ...UNLINKED_PLACE })}
            bias={placeBias}
            onSelect={(result: PlaceSelectionResult) =>
              update({
                name: result.name,
                address: result.address,
                latitude: result.latitude,
                longitude: result.longitude,
                place: result.place,
              })
            }
          />
          <div className='space-y-1.5'>
            <Label>Address</Label>
            <Input
              aria-label='Address'
              value={draft.address}
              placeholder='Address'
              onChange={(event) =>
                update({ address: event.target.value, ...UNLINKED_PLACE })
              }
            />
          </div>
        </div>
      ),
    },
    {
      id: 'nights',
      title: 'Which nights?',
      summaryLabel: 'Nights',
      summaryValue:
        nights !== null && nightsBlocker === null
          ? formatNights(trip, nights.checkInDay, nights.checkOutDay)
          : '',
      isAnswered: nightsBlocker === null,
      blocker: nightsBlocker,
      isPreAnswered: stay === undefined && prefill?.hasNights === true,
      render: () => (
        <TripRangeCalendar
          range={draft.range}
          onChange={(range) => update({ range })}
          getLine={(range) => {
            const picked = getNights(trip, range);
            if (range.startKey === '')
              return 'Tap the day you arrive, then the day you leave';
            if (picked === null) return 'Now tap the day you leave';
            return formatNights(trip, picked.checkInDay, picked.checkOutDay);
          }}
        />
      ),
    },
    {
      id: 'times',
      title: 'Check in and out?',
      summaryLabel: 'Check in and out',
      summaryValue:
        draft.checkInTime && draft.checkOutTime
          ? `In ${formatClockTime(draft.checkInTime)} · Out ${formatClockTime(draft.checkOutTime)}`
          : '',
      isAnswered: draft.checkInTime !== '' && draft.checkOutTime !== '',
      blocker: 'Pick both times.',
      render: () => (
        <div className='grid gap-6 sm:grid-cols-2'>
          <TimeFigure
            label='Check in'
            time={draft.checkInTime}
            presets={CHECK_IN_TIMES}
            onChange={(checkInTime) => update({ checkInTime })}
          />
          <TimeFigure
            label='Check out'
            time={draft.checkOutTime}
            presets={CHECK_OUT_TIMES}
            onChange={(checkOutTime) => update({ checkOutTime })}
          />
        </div>
      ),
    },
    {
      id: 'booked',
      title: isBookedKnown ? 'Confirmation code?' : 'Already booked?',
      summaryLabel: isBookedKnown ? 'Confirmation code' : 'Booked',
      summaryValue: isBookedKnown
        ? draft.confirmationCode.trim() || 'None added'
        : draft.isBooked === null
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
          {!isBookedKnown && (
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
          )}
          {draft.isBooked === true && (
            <>
              <div className='space-y-1.5'>
                {!isBookedKnown && <Label>Confirmation code</Label>}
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
              {stay === undefined && (
                <UploadAutofill
                  kind='stay'
                  trip={trip}
                  noun='booking confirmation'
                  convert={(extracted) => stayToFields(trip, extracted)}
                  onFilled={({ value }) => applyUpload(value)}
                />
              )}
            </>
          )}
        </div>
      ),
    },
  ];

  const questions = useQuestionFlow({ steps, startFolded: stay !== undefined });
  const requestClose = useDiscardGuard({
    isDirty: isTouched,
    isBusy: isSubmitting,
    onClose,
  });
  const goBack =
    stay !== undefined && questions.isReview ? null : questions.back;
  useBackStep(isOpen && goBack !== null && !isSubmitting, () => goBack?.());

  const planned =
    extras.includes('planned') || nights === null
      ? { arrival: draft.plannedArrival, departure: draft.plannedDeparture }
      : {
          arrival: { day: nights.checkInDay, time: draft.checkInTime },
          departure: { day: nights.checkOutDay, time: draft.checkOutTime },
        };
  const isPlannedOrdered =
    planned.arrival.time !== '' &&
    planned.departure.time !== '' &&
    compareDayTime(planned.departure, planned.arrival) > 0;
  const isCheckOutAfter =
    nights !== null &&
    compareDayTime(
      { day: nights.checkOutDay, time: draft.checkOutTime },
      { day: nights.checkInDay, time: draft.checkInTime },
    ) > 0;
  const canSave =
    steps.every((step) => step.isAnswered) &&
    isPlannedOrdered &&
    isCheckOutAfter;
  const lastId = steps[steps.length - 1]?.id ?? null;
  const isLast =
    questions.open === null ||
    (questions.open.id === lastId && questions.open.isAnswered);

  const addExtra = (key: string) => {
    const extra = key as ExtraKey;
    if (extra === 'planned' && nights !== null) {
      update({
        plannedArrival: { day: nights.checkInDay, time: draft.checkInTime },
        plannedDeparture: { day: nights.checkOutDay, time: draft.checkOutTime },
      });
    }
    setExtras((current) => [...current, extra]);
    setOpenExtra(extra);
  };

  const removeExtra = (key: string) => {
    const extra = key as ExtraKey;
    setExtras((current) => current.filter((each) => each !== extra));
    setOpenExtra(null);
    setIsTouched(true);
    const cleared: Record<ExtraKey, Partial<StayDraft>> = {
      timezone: { checkInTimezone: '' },
      planned: {},
      link: { linkUrl: '', linkPreview: null },
      note: { note: '' },
    };
    setDraft((current) => ({ ...current, ...cleared[extra] }));
  };

  const effectiveTimezone = draft.checkInTimezone || trip.timezone || '';
  const details: OptionalDetail[] = [
    {
      key: 'timezone',
      label: 'Time zone',
      value: effectiveTimezone,
      isEmpty: draft.checkInTimezone === '',
      render: () => (
        <TimezoneSelect
          pill
          value={effectiveTimezone}
          onChange={(value) =>
            update({ checkInTimezone: value === trip.timezone ? '' : value })
          }
        />
      ),
    },
    {
      key: 'planned',
      label: 'Arrival plan',
      value: `${formatPoint(trip, planned.arrival)} to ${formatPoint(trip, planned.departure)}`,
      isEmpty: !isPlannedApart(draft, nights),
      render: () => (
        <div className='space-y-4'>
          <DayTimeField
            trip={trip}
            label='Arriving'
            point={draft.plannedArrival}
            onChange={(plannedArrival) => update({ plannedArrival })}
          />
          <DayTimeField
            trip={trip}
            label='Leaving'
            point={draft.plannedDeparture}
            onChange={(plannedDeparture) => update({ plannedDeparture })}
          />
          {!isPlannedOrdered && (
            <p className='text-destructive text-sm'>
              Leaving comes after arriving.
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'link',
      label: 'Listing or website',
      value: draft.linkPreview?.title ?? draft.linkUrl,
      isEmpty: draft.linkUrl.trim() === '',
      render: () => (
        <LinkAttachField
          url={draft.linkUrl}
          preview={draft.linkPreview}
          label='Listing or website link'
          placeholder='https://www.airbnb.com/rooms/… or the property website'
          startRevealed
          onChange={(linkUrl, linkPreview) => update({ linkUrl, linkPreview })}
          currentTitle={draft.name}
          onUseTitle={(name) => update({ name })}
        />
      ),
    },
    {
      key: 'note',
      label: 'Note',
      value: draft.note.trim(),
      isEmpty: draft.note.trim() === '',
      render: () => (
        <Textarea
          aria-label='Note'
          placeholder='Door code arrives the day before'
          value={draft.note}
          onChange={(event) => update({ note: event.target.value })}
        />
      ),
    },
  ].filter((detail) => extras.includes(detail.key as ExtraKey));

  const chips = [
    ...(hasOtherZones
      ? [
          {
            key: 'timezone',
            label: 'Time zone',
            icon: <Globe className='h-4 w-4' />,
          },
        ]
      : []),
    {
      key: 'planned',
      label: 'Arrival plan',
      icon: <Clock className='h-4 w-4' />,
    },
    { key: 'link', label: 'Link', icon: <Link2 className='h-4 w-4' /> },
    { key: 'note', label: 'Note', icon: <StickyNote className='h-4 w-4' /> },
  ].filter((chip) => !extras.includes(chip.key as ExtraKey));

  const save = async () => {
    if (!canSave || nights === null) return;
    try {
      await onSubmit({
        name: draft.name.trim(),
        stayType: draft.stayType ?? 'OTHER',
        address: draft.address.trim(),
        latitude: draft.latitude,
        longitude: draft.longitude,
        ...buildStayTimeFields({
          checkIn: { dayIndex: nights.checkInDay, time: draft.checkInTime },
          checkOut: { dayIndex: nights.checkOutDay, time: draft.checkOutTime },
          plannedArrival: {
            dayIndex: planned.arrival.day,
            time: planned.arrival.time,
          },
          plannedDeparture: {
            dayIndex: planned.departure.day,
            time: planned.departure.time,
          },
        }),
        checkInTimezone: extras.includes('timezone')
          ? draft.checkInTimezone
          : '',
        confirmationCode: draft.isBooked ? draft.confirmationCode.trim() : '',
        notes:
          extras.includes('note') && draft.note.trim() !== ''
            ? draft.note.trim()
            : null,
        place: draft.place,
        linkUrl: extras.includes('link') ? draft.linkUrl.trim() : '',
        linkPreview: extras.includes('link') ? draft.linkPreview : null,
        changeHistory: stay?.changeHistory ?? [],
        seenBy: stay?.seenBy ?? {},
        historyBatchId: null,
        historyBatchKind: null,
        historyRelatedId: null,
      });
      setError(null);
    } catch (submitError) {
      setError({
        message: getErrorMessage(submitError, 'Unable to save this stay.'),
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
      {isSubmitting ? 'Saving…' : stay ? 'Save' : submitLabel}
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
  const note =
    questions.blocker ??
    (isLast && !isCheckOutAfter ? 'Check out comes after check in.' : null) ??
    (isLast && !isPlannedOrdered ? 'Leaving comes after arriving.' : null);

  return (
    <FormSheet
      isOpen={isOpen}
      onClose={requestClose}
      title={title ?? (stay ? 'Stay' : 'Add a stay')}
    >
      <div className='flex flex-col gap-5'>
        <QuestionFlow flow={questions} />
        {isLast && (
          <div className='space-y-4'>
            <OptionalDetailRows
              heading='Also on this stay'
              details={details}
              openKey={openExtra}
              onOpen={setOpenExtra}
              onClose={() => setOpenExtra(null)}
              onRemove={removeExtra}
            />
            {chips.length > 0 && (
              <AddFieldChips
                heading={details.length > 0 ? 'Add more' : 'Add to this stay'}
                chips={chips}
                onAdd={addExtra}
              />
            )}
            {review}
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
          note={note}
          leftActions={
            stay !== undefined &&
            onDelete !== undefined && (
              <DeleteIconButton
                label='Delete this stay'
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

export default StayFlow;
