import { cn } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { Bell } from 'lucide-react-native';
import { Pressable } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { useAlertChoices, useNotificationsAllowed } from '@/data/alerts';
import type { FromSpot } from '@/data/alertsModel';
import type { Freshness } from '@/data/freshness';

import { alertsBell, alertsParams, type PlaceNow } from './bellModel';

/** Opens the alerts about a person, on the place they're at now (src/person/bellModel.ts says when it's solid). */
export function AlertsBell({
  uid,
  name,
  freshness,
  place,
  somewhere,
  seesSpot,
}: {
  uid: string;
  name: string;
  freshness: Freshness;
  place: PlaceNow | null;
  /** Where they are when it isn't a place yet, for **Add this place**. */
  somewhere: FromSpot | null;
  seesSpot: boolean;
}) {
  const { user } = useAuth();
  const { choices } = useAlertChoices(user?.uid ?? '', uid);
  const { notifications } = useNotificationsAllowed();
  const solid = String(useCSSVariable('--color-primary') ?? '');
  const ink = String(useCSSVariable('--color-foreground') ?? '');
  const choice =
    choices === null || place === null ? undefined : (choices[place.pid] ?? { arrive: false, leave: false });
  const { isOn, spoken } = alertsBell({ name, freshness, place, seesSpot, choice, notifications });
  return (
    <Pressable
      testID='person-alerts'
      accessibilityRole='button'
      accessibilityLabel={spoken}
      onPress={() => router.push({ pathname: '/alerts/[uid]', params: alertsParams(uid, place, freshness, somewhere) })}
      className={cn(
        'h-12 w-12 shrink-0 items-center justify-center rounded-full active:opacity-70',
        isOn ? 'bg-secondary' : 'bg-muted',
      )}
    >
      {isOn ? (
        <Bell size={22} color={solid} fill={solid} strokeWidth={2.2} />
      ) : (
        <Bell size={22} color={ink} strokeWidth={2.2} />
      )}
    </Pressable>
  );
}
