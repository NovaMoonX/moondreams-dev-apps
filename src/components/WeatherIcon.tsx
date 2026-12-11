import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudRainWind,
  CloudSnow,
  CloudSun,
  Sun,
  Thermometer,
  type LucideIcon,
} from 'lucide-react';

import type { WeatherConditionId } from '@/lib/weather/weatherCodes';

const WEATHER_ICONS: Record<WeatherConditionId, LucideIcon> = {
  clear: Sun,
  'partly-sunny': CloudSun,
  overcast: Cloud,
  foggy: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  'heavy-rain': CloudRainWind,
  snow: CloudSnow,
  thunderstorms: CloudLightning,
  unknown: Thermometer,
};

interface WeatherIconProps {
  conditionId: WeatherConditionId;
  className?: string;
}

/** A forecast condition drawn as an icon in the text's colour, for screens that keep emoji out. */
function WeatherIcon({ conditionId, className }: WeatherIconProps) {
  const Icon = WEATHER_ICONS[conditionId];
  return (
    <Icon aria-hidden='true' className={join('h-4 w-4 shrink-0', className)} />
  );
}

export default WeatherIcon;
