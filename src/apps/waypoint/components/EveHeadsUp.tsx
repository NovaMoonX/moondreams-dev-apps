import { useState } from 'react';

import { useAppSelector } from '@/store';

import BeforeYouHeadOut from '@apps/waypoint/components/BeforeYouHeadOut';
import WeatherDetailSheet from '@apps/waypoint/components/WeatherDetailSheet';
import { useHeadsUp } from '@apps/waypoint/hooks/useHeadsUp';
import { useTripWeather } from '@apps/waypoint/hooks/useTripWeather';
import { selectSortedTimelineEvents } from '@apps/waypoint/store/selectors';
import type { TripSpace } from '@apps/waypoint/types';

interface EveHeadsUpProps {
  trip: TripSpace;
  currentUserId: string;
  now: number;
  onOpenToDo: (itemId: string) => void;
  onOpenDay: (dayIndex: number) => void;
}

/** "For tomorrow" on the evening before Day 1, before the trip's live Overview exists. */
function EveHeadsUp({ trip, currentUserId, now, onOpenToDo, onOpenDay }: EveHeadsUpProps) {
  const events = useAppSelector(selectSortedTimelineEvents);
  const weather = useTripWeather(trip, events, now);
  const headsUp = useHeadsUp(trip, currentUserId, now, weather);
  const [isWeatherOpen, setIsWeatherOpen] = useState(false);

  return (
    <>
      <BeforeYouHeadOut
        trip={trip}
        currentUserId={currentUserId}
        headsUp={headsUp}
        onOpenToDo={onOpenToDo}
        onOpenEvent={() => onOpenDay(0)}
        onOpenWeather={() => setIsWeatherOpen(true)}
      />
      <WeatherDetailSheet
        isOpen={isWeatherOpen}
        onClose={() => setIsWeatherOpen(false)}
        title="Tomorrow's weather"
        details={weather.getDayDetails(0)}
      />
    </>
  );
}

export default EveHeadsUp;
