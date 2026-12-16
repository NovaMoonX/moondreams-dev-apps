import {
  Car,
  PlaneLanding,
  PlaneTakeoff,
  TrainFront,
  Users,
} from 'lucide-react';

import type { TravelMarker } from '@apps/waypoint/utils/travelInfo';

/** The way's icon; a folded row (several ways at once) has no single way and shows people. */
function TravelMarkerIcon({
  marker,
  className,
}: {
  marker: TravelMarker | null;
  className?: string;
}) {
  if (marker === null) return <Users className={className} />;
  if (marker.way === 'DRIVING') return <Car className={className} />;
  if (marker.way === 'TRAIN_OR_BUS')
    return <TrainFront className={className} />;
  return marker.direction === 'HOME' ? (
    <PlaneTakeoff className={className} />
  ) : (
    <PlaneLanding className={className} />
  );
}

export default TravelMarkerIcon;
