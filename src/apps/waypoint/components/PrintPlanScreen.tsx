import { useMemo, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { Printer } from 'lucide-react';

import AppToggle from '@/components/AppToggle';
import ModalFooterActions from '@/components/ModalFooterActions';
import SegmentedControl from '@/components/SegmentedControl';
import Subview from '@/components/Subview';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useUserInfo } from '@/hooks/useUserInfo';
import { useAppSelector } from '@/store';
import { getDisplayImage } from '@/utils/enrichmentUtils';
import { EVENT_LINK_KIND_LABELS } from '@apps/waypoint/constants';
import {
  getPrimaryEventLink,
  readEventLinks,
} from '@apps/waypoint/utils/eventLinks';
import { getEventPhoto } from '@apps/waypoint/utils/eventMark';
import { EventDetailLines } from '@apps/waypoint/components/EventDetails';
import { PlaceDetailsDrawer } from '@apps/waypoint/components/PlaceDetailsDrawer';
import PrintPlanPages from '@apps/waypoint/components/PrintPlanPages';
import { RentalDetailLines } from '@apps/waypoint/components/RentalCard';
import { StayDetailLines } from '@apps/waypoint/components/StayCard';
import {
  selectSortedRentals,
  selectSortedStays,
} from '@apps/waypoint/store/selectors';
import type {
  Rental,
  Stay,
  TimelineEvent,
  TripSpace,
} from '@apps/waypoint/types';
import {
  getEventNavigationLocation,
  getStayNavigationLocation,
} from '@apps/waypoint/utils/navigationLocation';
import {
  buildPrintPlan,
  type PrintRef,
  type PrintScope,
} from '@apps/waypoint/utils/printPlan';

interface PrintPlanScreenProps {
  trip: TripSpace;
  events: TimelineEvent[];
  currentUserId: string;
  onClose: () => void;
}

const SCOPE_OPTIONS = [
  { value: 'TRIP', label: 'Whole trip' },
  { value: 'MINE', label: 'Just mine' },
] as const;

function getRentalLocation(rental: Rental, leg: 'pickup' | 'return') {
  const isReturn = leg === 'return' && rental.returnAddress !== null;
  return {
    locationName: null,
    address: isReturn ? rental.returnAddress : rental.pickupAddress,
    latitude: isReturn ? rental.returnLatitude : rental.pickupLatitude,
    longitude: isReturn ? rental.returnLongitude : rental.pickupLongitude,
  };
}

function PrintPlanScreen({
  trip,
  events,
  currentUserId,
  onClose,
}: PrintPlanScreenProps) {
  const allStays = useAppSelector(selectSortedStays);
  const allRentals = useAppSelector(selectSortedRentals);
  const stayTripId = useAppSelector((state) => state.waypoint.stays.tripId);
  const rentalTripId = useAppSelector((state) => state.waypoint.rentals.tripId);
  const stays = useMemo(
    () => (stayTripId === trip.id ? allStays : []),
    [allStays, stayTripId, trip.id],
  );
  const rentals = useMemo(
    () => (rentalTripId === trip.id ? allRentals : []),
    [allRentals, rentalTripId, trip.id],
  );
  const memberIds = Object.keys(trip.members);
  const profiles = useUserInfo(memberIds)?.map;
  const [scope, setScope] = useState<PrintScope>('TRIP');
  const [includeCodes, setIncludeCodes] = useState(false);
  const [openRef, setOpenRef] = useState<PrintRef | null>(null);
  const [printedAt] = useState(() => Date.now());

  const plan = useMemo(
    () =>
      buildPrintPlan({
        trip,
        events,
        stays,
        rentals,
        memberNames: Object.fromEntries(
          Object.keys(trip.members).map((uid) => [
            uid,
            profiles?.[uid]?.displayName ?? '',
          ]),
        ),
        scope,
        currentUserId,
        includeCodes,
        now: printedAt,
        origin: window.location.origin,
      }),
    [
      trip,
      events,
      stays,
      rentals,
      profiles,
      scope,
      currentUserId,
      includeCodes,
      printedAt,
    ],
  );

  const openEvent =
    openRef?.type === 'event'
      ? events.find((event) => event.id === openRef.id)
      : undefined;
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const primaryEventLink = openEvent
    ? getPrimaryEventLink(readEventLinks(openEvent), {
        isAnyKind: !isEasierPlanning,
      })
    : null;
  const openStay =
    openRef?.type === 'stay'
      ? stays.find((stay: Stay) => stay.id === openRef.id)
      : undefined;
  const openRental =
    openRef?.type === 'rental'
      ? rentals.find((rental: Rental) => rental.id === openRef.id)
      : undefined;
  const closeDetails = () => setOpenRef(null);
  const noteIsReadOnly = async () => {};

  return (
    <Subview
      overlay
      title='Print the plan'
      onClose={onClose}
      className='print-plan-view'
    >
      <div className='flex flex-1 flex-col'>
        <div className='space-y-4 pb-6'>
          <div className='print-hide space-y-4'>
            <SegmentedControl
              label='What to print'
              options={SCOPE_OPTIONS}
              value={scope}
              onChange={setScope}
            />
            <label className='border-border flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3'>
              <span className='min-w-0 flex-1'>
                <span className='block font-medium'>Include booking codes</span>
                <span className='text-muted-foreground block text-sm'>
                  Confirmation numbers for flights, stays and cars. Leave off
                  for a copy you’ll share.
                </span>
              </span>
              <AppToggle
                checked={includeCodes}
                onCheckedChange={setIncludeCodes}
              />
            </label>
            <p className='text-muted-foreground text-sm'>
              Tap anything below to see its details.
            </p>
          </div>
          <PrintPlanPages plan={plan} onOpen={setOpenRef} />
        </div>
        <ModalFooterActions
          rightActions={
            <Button type='button' onClick={() => window.print()}>
              <Printer className='mr-2 h-4 w-4' />
              Print
            </Button>
          }
        />
      </div>
      {openEvent && (
        <PlaceDetailsDrawer
          key={openEvent.id}
          isOpen
          onClose={closeDetails}
          title={openEvent.title}
          imageUrl={getEventPhoto(openEvent)}
          location={getEventNavigationLocation(openEvent)}
          linkUrl={primaryEventLink?.url ?? null}
          linkLabel={
            primaryEventLink
              ? EVENT_LINK_KIND_LABELS[primaryEventLink.kind]
              : null
          }
          onEdit={null}
        >
          <EventDetailLines
            trip={trip}
            event={openEvent}
            zoneStyle='long'
            showTitle={false}
            showNotes
            canEdit={false}
            onSaveNotes={noteIsReadOnly}
          />
        </PlaceDetailsDrawer>
      )}
      {openStay && (
        <PlaceDetailsDrawer
          key={openStay.id}
          isOpen
          onClose={closeDetails}
          title={openStay.name}
          imageUrl={getDisplayImage(openStay)}
          location={getStayNavigationLocation(openStay)}
          linkUrl={openStay.linkUrl}
          onEdit={null}
        >
          <StayDetailLines
            trip={trip}
            stay={openStay}
            zoneStyle='long'
            showTitle={false}
            showExtras
            canEdit={false}
            onSaveNotes={noteIsReadOnly}
          />
        </PlaceDetailsDrawer>
      )}
      {openRental && openRef?.type === 'rental' && (
        <PlaceDetailsDrawer
          key={openRental.id}
          isOpen
          onClose={closeDetails}
          title={openRental.name}
          imageUrl={getDisplayImage({
            place: openRental.pickupPlace,
            linkPreview: openRental.linkPreview,
          })}
          location={getRentalLocation(openRental, openRef.leg)}
          linkUrl={openRental.linkUrl}
          onEdit={null}
        >
          <RentalDetailLines
            trip={trip}
            rental={openRental}
            zoneStyle='long'
            showTitle={false}
            showExtras
            canEdit={false}
            onSaveNotes={noteIsReadOnly}
          />
        </PlaceDetailsDrawer>
      )}
    </Subview>
  );
}

export default PrintPlanScreen;
