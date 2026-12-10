import { toComparable } from '@/utils/optionMatchUtils';
import type { CarSize, FuelPolicy, Rental } from '@apps/waypoint/types';

export const CAR_SIZE_LABELS: Record<CarSize, string> = {
  COMPACT: 'Compact',
  MIDSIZE: 'Mid-size',
  MINIVAN: 'Minivan',
  SUV: 'SUV',
  PICKUP: 'Pickup',
  VAN: 'Van',
};

export const CAR_PHOTOS: Record<CarSize, string> = {
  COMPACT: '/by-app/waypoint/cars/compact.webp',
  MIDSIZE: '/by-app/waypoint/cars/midsize.webp',
  MINIVAN: '/by-app/waypoint/cars/minivan.webp',
  SUV: '/by-app/waypoint/cars/suv.webp',
  PICKUP: '/by-app/waypoint/cars/pickup.webp',
  VAN: '/by-app/waypoint/cars/van.webp',
};

export const FUEL_POLICY_LABELS: Record<FuelPolicy, string> = {
  FULL_TO_FULL: 'Return it full',
  SAME_LEVEL: 'Return it as you got it',
  PREPAID: 'Gas is prepaid',
};

// Checked in this order, so "Ram ProMaster" is a van and "Corolla Cross" an SUV.
// The first group with a match wins, so a size word (compact, economy) sits above a body style (sedan).
const SIZE_WORDS: [CarSize, string[]][] = [
  [
    'MINIVAN',
    [
      'minivan',
      'mini van',
      'sienna',
      'odyssey',
      'pacifica',
      'carnival',
      'sedona',
      'caravan',
      'voyager',
      'quest',
    ],
  ],
  [
    'VAN',
    [
      'van',
      'transit',
      'sprinter',
      'promaster',
      'express',
      'passenger van',
      'cargo van',
      '12 passenger',
      '15 passenger',
    ],
  ],
  [
    'PICKUP',
    [
      'pickup',
      'truck',
      'f 150',
      'f150',
      'silverado',
      'ram',
      'tacoma',
      'tundra',
      'colorado',
      'canyon',
      'frontier',
      'ranger',
      'ridgeline',
      'sierra',
      'gladiator',
      'maverick',
    ],
  ],
  [
    'SUV',
    [
      'suv',
      'crossover',
      'rav4',
      'cr v',
      'crv',
      'equinox',
      'rogue',
      'explorer',
      'tahoe',
      'suburban',
      'highlander',
      '4runner',
      'pilot',
      'escape',
      'edge',
      'expedition',
      'traverse',
      'blazer',
      'trailblazer',
      'trax',
      'tucson',
      'santa fe',
      'kona',
      'sorento',
      'sportage',
      'telluride',
      'outback',
      'forester',
      'crosstrek',
      'ascent',
      'cx 5',
      'cx 50',
      'cx 30',
      'cx 90',
      'cherokee',
      'wrangler',
      'compass',
      'durango',
      'tiguan',
      'atlas',
      'pathfinder',
      'murano',
      'kicks',
      'yukon',
      'terrain',
      'acadia',
      'bronco',
      'venza',
      'corolla cross',
      'model y',
      'x3',
      'x5',
      'q5',
      'glc',
    ],
  ],
  [
    'COMPACT',
    [
      'compact',
      'subcompact',
      'economy',
      'versa',
      'corolla',
      'civic',
      'rio',
      'mirage',
      'sentra',
      'elantra',
      'forte',
      'spark',
      'yaris',
      'fiesta',
      'focus',
      'golf',
      'jetta',
      'impreza',
      'mazda3',
      'mazda 3',
      'honda fit',
      'accent',
    ],
  ],
  [
    'MIDSIZE',
    [
      'midsize',
      'mid size',
      'intermediate',
      'standard',
      'full size',
      'fullsize',
      'sedan',
      'camry',
      'accord',
      'altima',
      'malibu',
      'sonata',
      'k5',
      'optima',
      'fusion',
      'passat',
      'legacy',
      'mazda6',
      'mazda 6',
      'model 3',
      'charger',
      'impala',
      'avalon',
      'maxima',
    ],
  ],
];

/** The size a car's name points to ("Toyota Sienna or similar" is a minivan), or `null` when no word in it is known. */
export function guessCarSize(vehicle: string): CarSize | null {
  const text = ` ${toComparable(vehicle)} `;
  const found = SIZE_WORDS.find(([, words]) =>
    words.some((word) => text.includes(` ${word} `)),
  );
  return found?.[0] ?? null;
}

type RentalCar = Pick<
  Rental,
  'carSize' | 'mileageAllowance' | 'mileageLimit' | 'mileageUnit' | 'fuelPolicy'
>;

/** "Unlimited miles", "200 miles a day", "1,000 km in all"; `null` when nobody said. */
export function formatMileage({
  mileageAllowance,
  mileageLimit,
  mileageUnit,
}: Pick<RentalCar, 'mileageAllowance' | 'mileageLimit' | 'mileageUnit'>):
  string | null {
  const unit = mileageUnit === 'KM' ? 'km' : 'miles';
  if (mileageAllowance === 'UNLIMITED') return `Unlimited ${unit}`;
  if (mileageAllowance === null || mileageLimit === null) return null;
  return `${mileageLimit.toLocaleString()} ${unit} ${mileageAllowance === 'PER_DAY' ? 'a day' : 'in all'}`;
}

/** The car as written, with its size after it when the words don't already say it ("Toyota Sienna or similar · Minivan"). */
export function formatCarLine({
  vehicle,
  carSize,
}: Pick<Rental, 'vehicle' | 'carSize'>): string | null {
  if (!carSize) return vehicle;
  const sizeLabel = CAR_SIZE_LABELS[carSize];
  if (!vehicle) return sizeLabel;
  return vehicle.toLowerCase().includes(sizeLabel.toLowerCase())
    ? vehicle
    : `${vehicle} · ${sizeLabel}`;
}

/** The car fields read off a stored rental, older rentals having none of them. */
export const readRentalCar = (raw: Partial<RentalCar>): RentalCar => ({
  carSize: raw.carSize ?? null,
  mileageAllowance: raw.mileageAllowance ?? null,
  mileageLimit: raw.mileageLimit ?? null,
  mileageUnit: raw.mileageUnit ?? null,
  fuelPolicy: raw.fuelPolicy ?? null,
});
