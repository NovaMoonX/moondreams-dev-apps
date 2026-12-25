import { cn } from '@moondreams/native-ui';
import { BatteryLow, Clock, InfoIcon, MapIcon } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { FreshnessBadge } from '@/components/FreshnessBadge';
import { type Freshness, formatAge, formatClock } from '@/data/freshness';
import type { SharingLevel } from '@/data/sharing';
import { PinPhoto } from '@/map/PinPhoto';
import { photoUri, type StoredPhoto } from '@/photos/photoModel';

const TONES = ['bg-avatar-1', 'bg-avatar-2', 'bg-avatar-3', 'bg-avatar-4'] as const;

/** The same soft tone for a person everywhere, picked from their account id. */
export function toneFor(uid: string): (typeof TONES)[number] {
  const sum = [...uid].reduce((total, char) => total + char.charCodeAt(0), 0);
  return TONES[sum % TONES.length];
}

/** Shown until the circle has a person's name from their sign-in. */
export const UNNAMED = 'Circle member';

type AvatarProps = {
  uid: string;
  name: string | null;
  freshness: Freshness;
  slowed?: boolean;
  onMap?: boolean;
  /** Their photo, shown in place of their initial (src/photos/photoModel.ts). */
  photo?: StoredPhoto | null;
};

/**
 * A low-battery badge tucked into the pin's lower right while a Live sharer's phone is saving battery. It sits inside
 * the pin's own square, so the pin stays centred on the spot and Android's picture of the pin includes it.
 */
function SlowedBadge() {
  const ink = String(useCSSVariable('--color-foreground') ?? '');
  return (
    <View
      testID='pin-slowed-badge'
      className='bg-popover border-border absolute right-0 bottom-0 h-5 w-5 items-center justify-center rounded-full border-2'
    >
      <BatteryLow size={12} color={ink} strokeWidth={2.5} />
    </View>
  );
}

/** On a pin last seen hours ago: a small clock, so the spot reads as old, not as where they are now. */
function LastSeenBadge() {
  const ink = String(useCSSVariable('--color-muted-foreground') ?? '');
  return (
    <View
      testID='pin-last-seen-badge'
      className='bg-popover border-border absolute right-0 bottom-0 h-5 w-5 items-center justify-center rounded-full border-2'
    >
      <Clock size={12} color={ink} strokeWidth={2.5} />
    </View>
  );
}

/**
 * A person's round 44pt avatar with their initial. On the map every pin has the same light border, and its ring says how
 * fresh the spot is: a dashed amber ring for getting old and a gray one with a clock for last known, both faded,
 * so an old spot never looks like where they are now. A green ring with a halo is for Live, only while a Live sharer's updates keep coming
 * (`src/live/liveDot.ts`). A slowed Live sharer's pin adds a low-battery badge and keeps the ring for its spot's age.
 * In the list an old spot looks as it does on the map (faded, the clock once hours old) and a break is marked; a recent
 * spot has no ring there, since the time beside it says it's fresh.
 */
export function PersonAvatar({ uid, name, freshness, slowed = false, onMap = false, photo = null }: AvatarProps) {
  const initial = (name?.trim()[0] ?? '?').toUpperCase();
  const onBreak = freshness === 'break';
  // On the map: the photo that has loaded, so the pin grows a pixel and Android pictures it again (src/map/PinPhoto.tsx).
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const photoLoaded = photo !== null && loadedUri === photoUri(photo);
  const avatar = (
    <View
      className={cn(
        'h-11 w-11 items-center justify-center rounded-full',
        onBreak ? 'bg-paused' : toneFor(uid),
        freshness === 'gettingOld' && 'border-stale border-[3px] border-dashed',
        freshness === 'lastKnown' && 'border-muted-foreground border-[3px]',
        freshness === 'gettingOld' && 'opacity-80',
        freshness === 'lastKnown' && 'opacity-60',
        photo && 'overflow-hidden',
      )}
    >
      {photo && onMap ? (
        // On the map the initial shows until the photo has loaded, and if it fails (src/map/PinPhoto.tsx).
        <PinPhoto
          photo={photo}
          initial={initial}
          initialClass={cn('font-sans-extrabold text-base', onBreak ? 'text-muted-foreground' : 'text-avatar-foreground')}
          imageClass={onBreak ? 'opacity-50' : undefined}
          onLoaded={setLoadedUri}
        />
      ) : photo ? (
        // A break keeps the photo but fades it, so "Taking a break" still reads at a glance.
        <Image
          source={{ uri: photoUri(photo) }}
          accessibilityIgnoresInvertColors
          className={cn('h-full w-full rounded-full', onBreak && 'opacity-50')}
        />
      ) : (
        <Text className={cn('font-sans-extrabold text-base', onBreak ? 'text-muted-foreground' : 'text-avatar-foreground')}>
          {initial}
        </Text>
      )}
    </View>
  );
  // The list marks an old spot the same way the map does: faded, and the clock once it's hours old.
  if (!onMap) {
    if (freshness !== 'lastKnown') return avatar;
    return (
      <View>
        {avatar}
        <LastSeenBadge />
      </View>
    );
  }
  const ringed = mapRing(freshness, avatar);
  // The one pixel is the size change that makes Android picture the pin again with the photo in it.
  const pin = photoLoaded ? <View className='pr-px'>{ringed}</View> : ringed;
  if (!slowed && freshness !== 'lastKnown') return pin;
  return (
    <View>
      {pin}
      {slowed ? <SlowedBadge /> : <LastSeenBadge />}
    </View>
  );
}

/** The ring around a pin: a 3pt ring and a 5pt halo for Live, 60pt across, as the canvas draws them; a light 3pt border on every other. */
function mapRing(freshness: Freshness, avatar: ReactNode) {
  if (freshness === 'live') {
    return (
      <View className='bg-live-ring rounded-full p-[5px]'>
        <View className='bg-live rounded-full p-[3px]'>{avatar}</View>
      </View>
    );
  }
  // Every other pin, yours included, has the same light 3pt border, so all pins are one size (Nova, Dec 25: "the circles
  // are different sizes", "I don't like the bold, dark border"). A recent spot needs no mark of its own: the old states
  // carry theirs inside it (a dashed amber ring, a gray ring and a clock, faded).
  return <View className='bg-popover rounded-full p-[3px]'>{avatar}</View>;
}

type RowProps = {
  uid: string;
  name: string | null;
  photo?: StoredPhoto | null;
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
  /** For someone sharing Live: why Live is slowed or paused, or what they're doing (`liveDetail`). */
  liveLine?: string | null;
  /**
   * Where they are in words, as far as the viewer's level lets them see (src/map/whereLine.ts): "At Home",
   * "On I-35 · 62 mph", "Near 2nd Street, Round Rock · 3.2 mi away". Null keeps the row's own line.
   */
  whereLine?: string | null;
  /** Offered while their Live is slowed: says what that means. */
  onExplainLive?: () => void;
};

type Status = Omit<RowProps, 'uid' | 'name' | 'onPress' | 'onOpenInMaps' | 'onExplainLive'>;

/**
 * What the line under a person's name says, in what the viewer experiences rather than a setting's name. The badge
 * beside it already gives a spot's age, so the line never repeats it as a time. Where they are (`whereLine`) comes
 * after a break, a paused or slowed Live and anything that kept their spot from loading.
 */
function detailLine({ level, freshness, spotMs, breakUntil, loading, failed, nowMs, liveLine, whereLine }: Status) {
  if (freshness === 'break' && breakUntil !== null) return `Taking a break until ${formatClock(breakUntil, nowMs)}`;
  if (liveLine) return liveLine;
  if (level === 'places') return whereLine ?? 'You hear when they come and go';
  if (level === 'nothing') return "You don't see where they are";
  if (failed) return "Couldn't load their spot";
  if (loading) return 'Finding their spot…';
  if (spotMs === null) return 'Nothing from their phone yet';
  if (whereLine) return whereLine;
  if (freshness === 'live') return 'You see them move as it happens';
  return 'Finding where they are…';
}

/** What a screen reader says for the row: the spot's age in words where the screen shows it in the badge. */
function spokenDetail(status: Status, detail: string) {
  const { freshness, spotMs, nowMs } = status;
  const showsAge = freshness === 'recent' || freshness === 'gettingOld' || freshness === 'lastKnown';
  const age = showsAge && spotMs !== null ? `seen ${formatAge(spotMs, nowMs).toLowerCase()}` : null;
  // "·" reads oddly aloud, so a screen reader hears a comma there.
  const said = detail.replace(/ · /g, ', ');
  return age ? `${said}, ${age}` : said;
}

/** One person in the map's list: avatar, name, what their spot says, and how fresh it is. */
export function PersonRow({ uid, name, photo = null, onPress, onOpenInMaps, onExplainLive, ...status }: RowProps) {
  const detail = detailLine(status);
  const shownName = name ?? UNNAMED;
  const iconColor = String(useCSSVariable('--color-muted-foreground') ?? '');
  // Open in maps sits beside the row's own press, not inside it, so a screen reader reaches it as its own button. It is
  // a bare grey icon, quieter than the name, since it repeats on every row with a spot.
  return (
    <View className='min-h-16 flex-row items-center gap-3'>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={`${shownName}, ${spokenDetail(status, detail)}`}
        className='min-h-16 min-w-0 flex-1 flex-row items-center gap-3.5 py-2'
      >
        <PersonAvatar uid={uid} name={name} freshness={status.freshness} photo={photo} />
        <View className='min-w-0 flex-1'>
          <Text numberOfLines={1} className='font-sans-extrabold text-foreground text-base'>
            {shownName}
          </Text>
          {/* No line limit, so where they are or why Live slowed is never cut short (owner, Dec 24): at larger text two
              lines still cut "Last seen near …" (OnePlus 12, Dec 25). The text is Waybi's own short line, so it stays small. */}
          <Text
            testID='person-where'
            className='font-sans text-muted-foreground text-sm'
          >
            {detail}
          </Text>
        </View>
        <FreshnessBadge freshness={status.freshness} spotMs={status.spotMs} nowMs={status.nowMs} />
      </Pressable>
      {onExplainLive ? (
        <Pressable
          testID='live-slowed-info'
          accessibilityRole='button'
          accessibilityLabel='What Live slowed means'
          onPress={onExplainLive}
          className={cn('h-12 w-12 items-center justify-center rounded-full', !onOpenInMaps && '-mr-3')}
        >
          <InfoIcon size={20} color={iconColor} strokeWidth={2} />
        </Pressable>
      ) : null}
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
