import { cn } from '@moondreams/native-ui';
import { MapIcon } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { FreshnessBadge } from '@/components/FreshnessBadge';
import { type Freshness, formatAge, formatClock } from '@/data/freshness';
import type { SharingLevel } from '@/data/sharing';

const TONES = ['bg-avatar-1', 'bg-avatar-2', 'bg-avatar-3', 'bg-avatar-4'] as const;

/** The same soft tone for a person everywhere, picked from their account id. */
function toneFor(uid: string): (typeof TONES)[number] {
  const sum = [...uid].reduce((total, char) => total + char.charCodeAt(0), 0);
  return TONES[sum % TONES.length];
}

/** Shown until the circle has a person's name from their sign-in. */
export const UNNAMED = 'Circle member';

type AvatarProps = { uid: string; name: string | null; freshness: Freshness; onMap?: boolean };

/**
 * A person's round 44pt avatar with their initial. On the map its ring says how fresh the spot is: plum for recent,
 * outside the avatar, and a dashed amber ring for getting old and a gray one for last known, both faded, so an old
 * spot never looks live. A green ring with a halo is kept for Live, the sharing level nobody is on yet
 * (`src/data/freshness.ts`). In the list only an old spot and a break are marked, unfaded; the badge says the rest.
 */
export function PersonAvatar({ uid, name, freshness, onMap = false }: AvatarProps) {
  const initial = (name?.trim()[0] ?? '?').toUpperCase();
  const onBreak = freshness === 'break';
  const isOld = freshness === 'gettingOld' || freshness === 'lastKnown';
  const avatar = (
    <View
      className={cn(
        'h-11 w-11 items-center justify-center rounded-full',
        onBreak ? 'bg-paused' : toneFor(uid),
        freshness === 'gettingOld' && 'border-stale border-[3px] border-dashed',
        freshness === 'lastKnown' && 'border-muted-foreground border-[3px]',
        onMap && isOld && 'opacity-80',
      )}
    >
      <Text className={cn('font-sans-extrabold text-base', onBreak ? 'text-muted-foreground' : 'text-avatar-foreground')}>
        {initial}
      </Text>
    </View>
  );
  if (!onMap) return avatar;
  // A 3pt ring and a 5pt halo around the 44pt avatar, 60pt across, as the canvas draws them.
  if (freshness === 'live') {
    return (
      <View className='bg-live-ring rounded-full p-[5px]'>
        <View className='bg-live rounded-full p-[3px]'>{avatar}</View>
      </View>
    );
  }
  if (freshness === 'recent') return <View className='bg-primary rounded-full p-[3px]'>{avatar}</View>;
  return avatar;
}

type RowProps = {
  uid: string;
  name: string | null;
  /** Their level in the circle on show: only `live` lets the viewer see a spot. */
  level: SharingLevel;
  freshness: Freshness;
  /** When their spot was taken, in the server's time (`spotTimeMs`). */
  spotMs: number | null;
  breakUntil: number | null;
  /** Their spot is still on its way from the database. */
  loading: boolean;
  /** Their spot couldn't be read (the failure itself went through `useShowError`). */
  failed: boolean;
  /** Now in the server's time, so ages match `spotMs`. */
  nowMs: number;
  onPress?: () => void;
  /** Offered only while the viewer can see the person's spot: opens it in the phone's own map app. */
  onOpenInMaps?: () => void;
};

/**
 * What the line under a person's name says, in what the viewer experiences rather than a setting's name. The badge
 * beside it already gives a spot's age, so the line never repeats it as a time.
 */
function detailLine({ level, freshness, spotMs, breakUntil, loading, failed, nowMs }: Omit<RowProps, 'uid' | 'name' | 'onPress' | 'onOpenInMaps'>) {
  if (freshness === 'break' && breakUntil !== null) return `Taking a break until ${formatClock(breakUntil, nowMs)}`;
  if (level === 'places') return 'You hear when they come and go';
  if (level === 'nothing') return "You don't see where they are";
  if (failed) return "Couldn't load their spot";
  if (loading) return 'Finding their spot…';
  if (spotMs === null) return 'Nothing from their phone yet';
  if (freshness === 'live') return 'On the map now';
  if (freshness === 'recent') return 'Tap to see where they are';
  return 'Tap to see where they were last';
}

/** What a screen reader says for the row: the spot's age in words where the screen shows it in the badge. */
function spokenDetail(status: Omit<RowProps, 'uid' | 'name' | 'onPress' | 'onOpenInMaps'>, detail: string) {
  const { freshness, spotMs, nowMs } = status;
  const showsAge = freshness === 'recent' || freshness === 'gettingOld' || freshness === 'lastKnown';
  return showsAge && spotMs !== null ? `seen ${formatAge(spotMs, nowMs).toLowerCase()}` : detail;
}

/** One person in the map's list: avatar, name, what their spot says, and how fresh it is. */
export function PersonRow({ uid, name, onPress, onOpenInMaps, ...status }: RowProps) {
  const detail = detailLine(status);
  const shownName = name ?? UNNAMED;
  const iconColor = String(useCSSVariable('--color-muted-foreground') ?? '');
  // Open in maps sits beside the row's own press, not inside it, so a screen reader reaches it as its own button. It is
  // a bare grey icon, quieter than the name, since it repeats on every row with a spot.
  return (
    <View className='h-16 flex-row items-center gap-3'>
      <Pressable
        testID={`person-row-${uid}`}
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={`${shownName}, ${spokenDetail(status, detail)}`}
        className='h-16 min-w-0 flex-1 flex-row items-center gap-3.5'
      >
        <PersonAvatar uid={uid} name={name} freshness={status.freshness} />
        <View className='min-w-0 flex-1'>
          <Text numberOfLines={1} className='font-sans-extrabold text-foreground text-base'>
            {shownName}
          </Text>
          <Text numberOfLines={1} className='font-sans text-muted-foreground text-sm'>
            {detail}
          </Text>
        </View>
        <FreshnessBadge freshness={status.freshness} spotMs={status.spotMs} nowMs={status.nowMs} />
      </Pressable>
      {onOpenInMaps ? (
        <Pressable
          testID='open-in-maps'
          accessibilityRole='button'
          accessibilityLabel={`Open ${name ? `${name}’s` : 'their'} spot in your maps app`}
          onPress={onOpenInMaps}
          className='-mr-3 h-12 w-12 items-center justify-center rounded-full'
        >
          <MapIcon size={20} color={iconColor} strokeWidth={2} />
        </Pressable>
      ) : null}
    </View>
  );
}
