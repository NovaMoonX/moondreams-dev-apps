import { collection, onSnapshot, query, type Unsubscribe } from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import { readRentalCar } from '@apps/waypoint/utils/rentalCar';
import type { Rental } from '@apps/waypoint/types';

export function startTripRentalsListener(
  tripId: string | null,
  onChange: (rentals: Rental[]) => void,
): Unsubscribe {
  if (!tripId) {
    onChange([]);
    return () => undefined;
  }

  const rentalsQuery = query(collection(db, 'apps', 'waypoint', 'trips', tripId, 'rentals'));

  return onSnapshot(
    rentalsQuery,
    (snapshot) => {
      const rentals = snapshot.docs.map((rentalSnapshot) => {
        const data = rentalSnapshot.data() as Omit<Rental, 'id'>;
        return { id: rentalSnapshot.id, ...data, ...readRentalCar(data) };
      });
      onChange(rentals);
    },
    () => onChange([]),
  );
}
