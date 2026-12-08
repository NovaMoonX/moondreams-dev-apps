import { useAppSelector } from '@/store';
import { getDayCount } from '@/utils/dateRangeUtils';
import { getWeatherCondition, type WeatherConditionId } from '@/lib/weather/weatherCodes';

import { useTripWeather } from '@apps/waypoint/hooks/useTripWeather';
import { selectSortedTimelineEvents } from '@apps/waypoint/store/selectors';
import type { TripSpace } from '@apps/waypoint/types';
import { toTripDayTime } from '@apps/waypoint/utils/tripTime';

const SKY_WORDS: Record<WeatherConditionId, string | null> = {
  clear: 'sunny',
  'partly-sunny': 'partly sunny',
  overcast: 'cloudy',
  foggy: 'foggy',
  drizzle: 'drizzly',
  rain: 'rainy',
  'heavy-rain': 'pouring',
  snow: 'snowy',
  thunderstorms: 'stormy',
  unknown: null,
};

interface LiveDayMetaProps {
  trip: TripSpace;
  now: number;
}

/** "Day 3 of 4 · 81° and sunny": where the trip is and the day's high, under a live trip's title. */
function LiveDayMeta({ trip, now }: LiveDayMetaProps) {
  const events = useAppSelector(selectSortedTimelineEvents);
  const weather = useTripWeather(trip, events, now);
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const { dayIndex } = toTripDayTime(trip, now);
  const day = Math.min(dayCount, Math.max(1, dayIndex + 1));
  const forecast = weather.getDay(dayIndex);
  const sky = forecast ? SKY_WORDS[getWeatherCondition(forecast.weatherCode).id] : null;
  const high = forecast?.tempMax ?? null;
  const getWeatherText = () => {
    if (high === null) {
      return null;
    }
    return sky ? `${Math.round(high)}° and ${sky}` : `${Math.round(high)}°`;
  };
  const weatherText = getWeatherText();

  return (
    <p className='text-muted-foreground'>
      Day {day} of {dayCount}
      {weatherText && <span className='whitespace-nowrap'> · {weatherText}</span>}
    </p>
  );
}

export default LiveDayMeta;
