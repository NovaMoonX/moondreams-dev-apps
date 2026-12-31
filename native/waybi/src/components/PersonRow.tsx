import { cn } from '@moondreams/native-ui';
import {
  BatteryLow,
  Bike,
  Car,
  Clock,
  InfoIcon,
  type LucideIcon,
  MapIcon,
  PersonRunning,
  PersonWalking,
} from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { FreshnessBadge } from '@/components/FreshnessBadge';
import { breakIsOpenEnded } from '@/data/breakTimes';
import { formatClock } from '@/data/clock';
import { type Freshness, formatAge } from '@/data/freshness';
import { detailLine, type PersonStatus, whereLines } from '@/person/personLine';
import { PersonPicture } from '@/components/PersonPicture';
import { SavingBadge } from '@/components/SavingMark';
import { TRAVEL_LABEL, type Travel } from '@/live/liveDot';
import type { StoredPhoto } from '@/photos/photoModel';

/** Shown until the circle has a person's name from their sign-in. */
export const UNNAMED = 'Circle member';

type AvatarProps = {
  uid: string;
  name: string | null;
  freshness: Freshness;
  slowed?: boolean;
  /** Their power saving is on, as far as their phone last said (`saverOn`, src/data/spots.ts). */
  saving?: boolean;
  /** How they're getting around, when every check for the sign holds (`travelSign`, src/live/liveDot.ts). */
  travel?: Travel | null;
  onMap?: boolean;
  /** Their photo, shown in place of their initial (src/photos/photoModel.ts). */
  photo: StoredPhoto | null;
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
 * A person's picture (`PersonPicture`) with what its spot says around it. On the map every pin has the same light
 * border, and how faded it is says how fresh the spot is: faded for getting old, more faded with a gray ring and a clock
 * for last known, so an old spot never looks like where they are now. No dashed or amber ring (Nova, Dec 25: "I don't
 * really like the dash look at all"). A green ring with a halo is for Live, only
 * while a Live sharer's updates keep coming (`src/live/liveDot.ts`). A slowed Live sharer's pin adds a low-battery badge
 * and keeps the ring for its spot's age. While someone's power saving is on, its own mark takes the place of the clock
 * and of the low battery, on the map, in the list and on their page (Nova, Dec 29), so one mark always means one thing. In the list an old spot looks as it does on the map (faded, the clock once hours
 * old). A recent spot has no ring there, since the time beside it says it's fresh, and someone on a break keeps their own
 * picture, since the row's words say it.
 */
const TRAVEL_ICON: Record<Travel, LucideIcon> = {
  walking: PersonWalking,
  running: PersonRunning,
  cycling: Bike,
  vehicle: Car,
};

/**
 * How a person is getting around, tucked into the pin's lower left as the other marks are into its lower right, so
 * both fit and Android's picture of the pin includes it. Only on the map, and only when the phone is sure (#1786).
 */
function TravelBadge({ travel }: { travel: Travel }) {
  const ink = String(useCSSVariable('--color-foreground') ?? '');
  const Icon = TRAVEL_ICON[travel];
  return (
    <View
      testID={`pin-travel-${travel}`}
      accessibilityLabel={TRAVEL_LABEL[travel]}
      className='bg-popover border-border absolute bottom-0 left-0 h-5 w-5 items-center justify-center rounded-full border-2'
    >
      <Icon size={12} color={ink} strokeWidth={2.5} />
    </View>
  );
}

export function PersonAvatar({
  uid,
  name,
  freshness,
  slowed = false,
  saving = false,
  travel = null,
  onMap = false,
  photo,
}: AvatarProps) {
  const ring = freshness === 'lastKnown' ? 'border-muted-foreground' : null;
  const avatar = (
    <View className={cn(freshness === 'gettingOld' && 'opacity-70', freshness === 'lastKnown' && 'opacity-60')}>
      <PersonPicture uid={uid} name={name} photo={photo} />
      {ring ? <View className={cn('absolute inset-0 rounded-full border-[3px]', ring)} /> : null}
    </View>
  );
  // The list marks an old spot the same way the map does: faded, and the clock once it's hours old.
  if (!onMap) {
    if (!saving && freshness !== 'lastKnown') return avatar;
    return (
      <View>
        {avatar}
        {saving ? <SavingBadge /> : <LastSeenBadge />}
      </View>
    );
  }
  const pin = mapRing(freshness, avatar);
  const corner = saving || slowed || freshness === 'lastKnown';
  if (!corner && travel === null) return pin;
  return (
    <View>
      {pin}
      {corner ? saving ? <SavingBadge /> : slowed ? <SlowedBadge /> : <LastSeenBadge /> : null}
      {travel !== null ? <TravelBadge travel={travel} /> : null}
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

type RowProps = PersonStatus & {
  uid: string;
  name: string | null;
  photo?: StoredPhoto | null;
  /** Now in the server's time, so ages match `spotMs`. */
  nowMs: number;
  /** Their power saving is on: the mark on their picture says so, with no line of its own (Nova, Dec 29). */
  saving?: boolean;
  /** Opens their page (src/person/PersonPage.tsx). */
  onPress?: () => void;
  /** Offered only while the viewer can see the person's spot: opens it in the phone's own map app. */
  onOpenInMaps?: () => void;
  /** Offered while their Live is slowed: says what that means. */
  onExplainLive?: () => void;
};

type Status = Omit<RowProps, 'uid' | 'name' | 'photo' | 'saving' | 'onPress' | 'onOpenInMaps' | 'onExplainLive'>;

/** The line under someone's name, with this phone's clock (`detailLine`, src/person/personLine.ts). */
export const personLine = (status: PersonStatus, nowMs: number) =>
  detailLine(status, { clock: (ms) => formatClock(ms, nowMs), openEnded: breakIsOpenEnded });

/** "·" reads oddly aloud, so a screen reader hears a comma there. */
export const spokenLine = (line: string) => line.replace(/ · /g, ', ');

/** What a screen reader says for the row: the spot's age in words where the screen shows it in the badge. */
function spokenDetail(status: Status, detail: string) {
  const { freshness, spotMs, nowMs } = status;
  const showsAge = freshness === 'recent' || freshness === 'gettingOld' || freshness === 'lastKnown';
  const age = showsAge && spotMs !== null ? `seen ${formatAge(spotMs, nowMs).toLowerCase()}` : null;
  const said = spokenLine(detail);
  return age ? `${said}, ${age}` : said;
}

/** One person in the map's list: avatar, name, what their spot says, and how fresh it is. */
export function PersonRow({ uid, name, photo = null, saving = false, onPress, onOpenInMaps, onExplainLive, ...status }: RowProps) {
  const detail = personLine(status, status.nowMs);
  const { fontScale } = useWindowDimensions();
  // At larger text the freshness ("Just now") goes under the lines, not beside them: beside them, with the Live slowed
  // info and the maps buttons, it left "Live slowed: their battery is low" a word a line (#2022's run, OnePlus 12).
  const stacked = fontScale > 1.15;
  const badge = <FreshnessBadge freshness={status.freshness} spotMs={status.spotMs} nowMs={status.nowMs} />;
  const shownName = name ?? UNNAMED;
  const iconColor = String(useCSSVariable('--color-muted-foreground') ?? '');
  // Open in maps sits beside the row's own press, not inside it, so a screen reader reaches it as its own button. It is
  // a bare grey icon, quieter than the name, since it repeats on every row with a spot.
  return (
    <View className='min-h-16 flex-row items-center gap-3'>
      <Pressable
        testID={`person-row-${uid}`}
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={`${shownName}, ${spokenDetail(status, detail)}${saving ? ', power saving is on' : ''}`}
        className='min-h-16 min-w-0 flex-1 flex-row items-center gap-3.5 py-2'
      >
        <PersonAvatar uid={uid} name={name} freshness={status.freshness} saving={saving} photo={photo} />
        <View className='min-w-0 flex-1'>
          <Text numberOfLines={1} className='font-sans-extrabold text-foreground text-base'>
            {shownName}
          </Text>
          {/* No line limit, so where they are or why Live slowed is never cut short (owner, Dec 24): at larger text two
              lines still cut "Last seen near …" (OnePlus 12, Dec 25). The text is Waybi's own short line, so it stays small. */}
          {/* Each part on its own line at larger text, never a line that starts with a dot (whereLines). */}
          {whereLines(detail, fontScale).map((line, i) => (
            <Text
              key={line}
              testID={i === 0 ? 'person-where' : undefined}
              className='font-sans text-muted-foreground text-sm'
            >
              {line}
            </Text>
          ))}
          {stacked ? <View className='mt-0.5 flex-row'>{badge}</View> : null}
        </View>
        {stacked ? null : badge}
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
