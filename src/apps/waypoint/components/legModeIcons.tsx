import type { ReactNode } from 'react';

import {
  Bike,
  Car,
  Footprints,
  Plane,
  Scooter,
  Ship,
  TrainFront,
} from 'lucide-react';

import type { LegMode } from '@apps/waypoint/types';

export const LEG_MODE_ICONS: Record<LegMode, ReactNode> = {
  WALK: <Footprints aria-hidden='true' />,
  DRIVE: <Car aria-hidden='true' />,
  BIKE: <Bike aria-hidden='true' />,
  SCOOTER: <Scooter aria-hidden='true' />,
  TRANSIT: <TrainFront aria-hidden='true' />,
  BOAT: <Ship aria-hidden='true' />,
  FLIGHT: <Plane aria-hidden='true' />,
};
