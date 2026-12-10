import assert from 'node:assert/strict';

import {
  formatMileage,
  guessCarSize,
} from '../../src/apps/waypoint/utils/rentalCar.ts';

const sizes: [string, ReturnType<typeof guessCarSize>][] = [
  ['Toyota Sienna or similar', 'MINIVAN'],
  ['Dodge Grand Caravan', 'MINIVAN'],
  ['Mini Van', 'MINIVAN'],
  ['Ford Transit 15 passenger', 'VAN'],
  ['Ford F-150', 'PICKUP'],
  ['Toyota RAV4 or similar', 'SUV'],
  ['Compact SUV', 'SUV'],
  ['Toyota Camry or similar', 'MIDSIZE'],
  ['Full size sedan', 'MIDSIZE'],
  ['Compact Sedan', 'COMPACT'],
  ['Economy sedan', 'COMPACT'],
  ['Nissan Versa Sedan or similar', 'COMPACT'],
  ['Mazda3', 'COMPACT'],
  ['Vanagon', null],
  ['Something fun', null],
  ['', null],
];

sizes.forEach(([vehicle, size]) =>
  assert.equal(guessCarSize(vehicle), size, `"${vehicle}" reads as ${size}`),
);

assert.equal(
  formatMileage({
    mileageAllowance: 'UNLIMITED',
    mileageLimit: null,
    mileageUnit: 'MI',
  }),
  'Unlimited miles',
);
assert.equal(
  formatMileage({
    mileageAllowance: 'PER_DAY',
    mileageLimit: 250,
    mileageUnit: 'MI',
  }),
  '250 miles a day',
);
assert.equal(
  formatMileage({
    mileageAllowance: 'TOTAL',
    mileageLimit: 1000,
    mileageUnit: 'KM',
  }),
  '1,000 km in all',
);
assert.equal(
  formatMileage({
    mileageAllowance: 'PER_DAY',
    mileageLimit: null,
    mileageUnit: 'MI',
  }),
  null,
);
assert.equal(
  formatMileage({
    mileageAllowance: null,
    mileageLimit: null,
    mileageUnit: null,
  }),
  null,
);

console.log(`${sizes.length + 5} rental car cases passed`);
