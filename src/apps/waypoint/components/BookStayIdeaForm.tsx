import { useState } from 'react';

import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import AppToggle from '@/components/AppToggle';
import { useAppDispatch } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import StayFormModal, {
  type StayPrefill,
} from '@apps/waypoint/components/StayFormModal';
import { bookStayIdea } from '@apps/waypoint/store/actions/stayActions';
import type { TripIdea, TripSpace } from '@apps/waypoint/types';
import {
  getListingSite,
  getStayCurrency,
  getStayNights,
  getStayPrice,
  formatStayMoney,
} from '@apps/waypoint/utils/stayCandidate';

const RENTAL_SITES = ['Airbnb', 'Vrbo'];

const getPrefill = (trip: TripSpace, idea: TripIdea): StayPrefill => {
  const stay = idea.stay;
  const nights = stay === null ? null : getStayNights(trip, stay);
  const site = getListingSite(idea.linkUrl);
  const location = stay?.candidate.location ?? null;
  return {
    name: idea.title,
    stayType: site !== null && RENTAL_SITES.includes(site) ? 'RENTAL' : null,
    address: location?.label ?? '',
    latitude: location?.latitude ?? null,
    longitude: location?.longitude ?? null,
    linkUrl: idea.linkUrl,
    notes: idea.notes,
    checkInDay: nights?.first ?? 0,
    checkOutDay: (nights?.last ?? 0) + 1,
  };
};

interface BookStayIdeaFormProps {
  trip: TripSpace;
  idea: TripIdea;
  currentUserId: string;
  onClose: () => void;
}

function BookStayIdeaForm({
  trip,
  idea,
  currentUserId,
  onClose,
}: BookStayIdeaFormProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPriceAdded, setIsPriceAdded] = useState(true);
  const { stay } = idea;
  const price = stay === null ? null : getStayPrice(trip, stay);
  const currency = stay === null ? 'USD' : getStayCurrency(trip, stay);

  return (
    <StayFormModal
      isOpen
      trip={trip}
      prefill={getPrefill(trip, idea)}
      title={`Book ${idea.title}`}
      submitLabel='Add the stay'
      isSubmitting={isSubmitting}
      lead={
        <div className='space-y-3'>
          <p className='text-muted-foreground text-sm'>
            It goes into Stays, and the other ideas for the same nights fold away. Check the address, dates and times.
          </p>
          {price !== null && (
          <label className='border-border flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3'>
            <span className='min-w-0 flex-1'>
              <span className='block font-medium'>
                Add the price to Expenses
              </span>
              <span className='text-muted-foreground block text-sm'>
                {formatStayMoney(price.totalMinor, currency)} as an expected
                cost, shared by everyone.
              </span>
            </span>
            <AppToggle
              checked={isPriceAdded}
              onCheckedChange={setIsPriceAdded}
            />
          </label>
          )}
        </div>
      }
      onSubmit={async (fields) => {
        setIsSubmitting(true);
        try {
          const booked = await dispatch(
            bookStayIdea({
              uid: currentUserId,
              trip,
              idea,
              stay: fields,
              priceExpense:
                price !== null && isPriceAdded
                  ? {
                      amountMinor: price.totalMinor,
                      currency,
                      memberIds: Object.keys(trip.members),
                    }
                  : null,
            }),
          ).unwrap();
          addToast({
            title: `Booked ${booked.name}`,
            description: "It's in Stays.",
            type: 'success',
          });
          onClose();
        } catch (bookError) {
          throw new Error(
            getErrorMessage(bookError, 'Unable to book this stay.'),
            { cause: bookError },
          );
        } finally {
          setIsSubmitting(false);
        }
      }}
      onClose={onClose}
    />
  );
}

export default BookStayIdeaForm;
