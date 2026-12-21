import { useState } from 'react';

import { useAppSelector } from '@/store';

import BeforeYouHeadOut from '@apps/waypoint/components/BeforeYouHeadOut';
import WeatherDetailSheet from '@apps/waypoint/components/WeatherDetailSheet';
import { useHeadsUp } from '@apps/waypoint/hooks/useHeadsUp';
import { useTripWeather } from '@apps/waypoint/hooks/useTripWeather';
import { selectSortedTimelineEvents } from '@apps/waypoint/store/selectors';
import type { TripSpace } from '@apps/waypoint/types';
import {
  getHeadsUpWeight,
  type HeadsUpLine,
} from '@apps/waypoint/utils/headsUp';
import { toLocalHour } from '@apps/waypoint/utils/weather';

interface EveHeadsUpProps {
  trip: TripSpace;
  currentUserId: string;
  now: number;
  onOpenToDo: (itemId: string) => void;
  onOpenDay: (dayIndex: number) => void;
}

function EveHeadsUp({
  trip,
  currentUserId,
  now,
  onOpenToDo,
  onOpenDay,
}: EveHeadsUpProps) {
  const events = useAppSelector(selectSortedTimelineEvents);
  const weather = useTripWeather(trip, events, now);
  const headsUp = useHeadsUp(trip, currentUserId, now, weather, true);
  const [held, setHeld] = useState<HeadsUpLine[]>([]);
  const [weatherFocus, setWeatherFocus] = useState<{
    at: number | null;
  } | null>(null);
  const weight =
    headsUp.weight ??
    getHeadsUpWeight(
      held,
      headsUp.window,
      headsUp.firstEventStart,
      headsUp.now,
    );

  if (weight === null) {
    return null;
  }

  const openWeather = (line: HeadsUpLine) => {
    if (!weather.getDayDetails(0) && line.eventId !== null) {
      onOpenDay(0);
      return;
    }
    setWeatherFocus({ at: line.hourAt });
  };

  return (
    <div className='mt-5'>
      <BeforeYouHeadOut
        trip={trip}
        currentUserId={currentUserId}
        headsUp={{ ...headsUp, weight }}
        held={held}
        onHeldChange={setHeld}
        onOpenToDo={onOpenToDo}
        onOpenEvent={() => onOpenDay(0)}
        onOpenWeather={openWeather}
      />
      <WeatherDetailSheet
        isOpen={weatherFocus !== null}
        onClose={() => setWeatherFocus(null)}
        title="Tomorrow's weather"
        details={weather.getDayDetails(0)}
        focusHour={toLocalHour(
          weatherFocus?.at ?? null,
          weather.getTimezone(0),
        )}
      />
    </div>
  );
}

export default EveHeadsUp;
