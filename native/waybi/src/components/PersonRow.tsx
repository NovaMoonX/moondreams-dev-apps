import { Pressable, Text, View } from 'react-native';

import { FreshnessBadge } from '@/components/FreshnessBadge';
import { type Freshness, formatClock } from '@/data/freshness';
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
 * A person's round avatar with their initial. On the map its ring says how fresh the spot is: green with a halo for
 * live, plum for recent, a dashed amber ring for getting old and a gray one for last known, both faded, so an old
 * spot never looks live. In the list only an old spot and a break are marked; the badge says the rest.
 */
export function PersonAvatar({ uid, name, freshness, onMap = false }: AvatarProps) {
  const initial = (name?.trim()[0] ?? '?').toUpperCase();
  const fill = freshness === 'break' ? 'bg-paused' : toneFor(uid);
  const letter = freshness === 'break' ? 'text-muted-foreground' : 'text-avatar-foreground';
  const ring =
    freshness === 'gettingOld'
      ? 'border-[3px] border-dashed border-stale opacity-80'
      : freshness === 'lastKnown'
        ? 'border-[3px] border-muted-foreground opacity-80'
        : onMap && freshness === 'live'
          ? 'border-[3px] border-live'
          : onMap && freshness === 'recent'
            ? 'border-[3px] border-primary'
            : '';
  const avatar = (
    <View className={`h-11 w-11 items-center justify-center rounded-full ${fill} ${ring}`}>
      <Text className={`font-sans-extrabold text-base ${letter}`}>{initial}</Text>
    </View>
  );
  // The live halo sits outside the ring, as the canvas draws it.
  if (onMap && freshness === 'live') return <View className='bg-live-ring rounded-full p-[5px]'>{avatar}</View>;
  return avatar;
}

type RowProps = {
  uid: string;
  name: string | null;
  /** Their level in the circle on show: only `live` lets the viewer see a spot. */
  level: SharingLevel;
  freshness: Freshness;
  atMs: number | null;
  breakUntil: number | null;
  /** Their spot is still on its way from the database. */
  loading: boolean;
  /** Their spot couldn't be read (the failure itself went through `useShowError`). */
  failed: boolean;
  nowMs: number;
  onPress?: () => void;
};

/** What the line under a person's name says, in what the viewer experiences rather than a setting's name. */
function detailLine({ level, freshness, atMs, breakUntil, loading, failed, nowMs }: Omit<RowProps, 'uid' | 'name' | 'onPress'>) {
  if (freshness === 'break' && breakUntil !== null) return `Taking a break until ${formatClock(breakUntil, nowMs)}`;
  if (level === 'places') return 'You hear when they come and go';
  if (level === 'nothing') return "You don't see where they are";
  if (failed) return "Couldn't load their spot";
  if (loading) return 'Finding their spot…';
  if (atMs === null) return 'Nothing from their phone yet';
  if (freshness === 'live') return 'On the map now';
  if (freshness === 'recent') return `Seen at ${formatClock(atMs, nowMs)}`;
  return `Last seen at ${formatClock(atMs, nowMs)}`;
}

/** One person in the map's list: avatar, name, what their spot says, and how fresh it is. */
export function PersonRow({ uid, name, onPress, ...status }: RowProps) {
  const detail = detailLine(status);
  const shownName = name ?? UNNAMED;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${shownName}, ${detail}`}
      className='h-16 flex-row items-center gap-3.5'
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
      <FreshnessBadge freshness={status.freshness} atMs={status.atMs} nowMs={status.nowMs} />
    </Pressable>
  );
}
