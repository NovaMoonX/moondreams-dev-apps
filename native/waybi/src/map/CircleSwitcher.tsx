import { cn, Sheet } from '@moondreams/native-ui';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { CirclePicture } from '@/circles/CirclePicture';
import { MyLevelBadge, useMyBadge } from '@/circles/MyLevelBadge';
import { peopleCount } from '@/data/peopleLine';
import type { CircleMember } from '@/data/sharing';
import type { LivePause } from '@/live/liveDot';
import type { MyLive } from '@/live/myLive';
import { MyLiveCard } from '@/live/LiveSlowed';

// The map's circle button and the list it opens. Both carry a badge saying what that circle sees of you now
// (src/circles/myBadge.ts), since the level differs by circle and the map is where people look first.

/** `named` is false until the circle's own name is read, while `name` holds a stand-in. */
export type SwitcherCircle = { cid: string; name: string; named: boolean; members: CircleMember[] };
type Shared = { uid: string; nowMs: number; pause: LivePause | null | undefined; noSignal: boolean };

const meIn = (circle: SwitcherCircle, uid: string) => circle.members.find((member) => member.uid === uid) ?? null;

const Picture = ({ circle, size }: { circle: SwitcherCircle; size: number }) => (
  <CirclePicture cid={circle.cid} name={circle.named ? circle.name : null} size={size} />
);

const ChevronDown = ({ color }: { color: string }) => (
  <Svg
    width={16}
    height={16}
    viewBox='0 0 24 24'
    fill='none'
    stroke={color}
    strokeWidth={2.5}
    strokeLinecap='round'
    strokeLinejoin='round'
  >
    <Path d='M6 9l6 6 6-6' />
  </Svg>
);

/** Large text stops growing here in the button, as on the tab bar, so the level still fits beside a name. */
const MAX_SCALE = 1.3;

/**
 * The button: one line, as tall as the round buttons beside it (owner, Dec 28: with the level under the name it "is
 * tall, which is odd"). The level always shows whole and a long name gives way with "…"; the picture and the list still
 * say which circle it is. At 360 points wide and MAX_SCALE the name keeps about 60 points beside the longest level. The
 * whole button is one target that opens the list; the badge does nothing of its own.
 */
export function CircleButton({
  circle,
  onPress,
  chevron,
  ...shared
}: Shared & { circle: SwitcherCircle; onPress: () => void; chevron: string }) {
  const mine = useMyBadge({ ...shared, cid: circle.cid, name: circle.name, me: meIn(circle, shared.uid) });
  return (
    <Pressable
      testID='circle-switcher'
      accessibilityRole='button'
      accessibilityLabel={[`${circle.name}.`, mine?.spoken, 'Switch circle'].filter(Boolean).join(' ')}
      onPress={onPress}
      // Drawn at 44 points, it takes touches over 48, the least Android asks for. The map's row leaves the 2 above and
      // below, since a touch area ends where its parent does.
      hitSlop={{ top: 2, bottom: 2 }}
      className='bg-popover border-border h-11 shrink flex-row items-center gap-2 rounded-full border pl-1.5 pr-3'
    >
      <Picture circle={circle} size={30} />
      {/* overflow-visible: Android makes room for "…" at the system's own text size and then draws it at this one, so at
          large text its last dot fell outside the name and was cut off ("Johns.."). It lands in the gap instead. */}
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={MAX_SCALE}
        className='font-sans-extrabold text-foreground max-w-[260px] shrink overflow-visible text-base leading-5'
      >
        {circle.name}
      </Text>
      {mine ? <MyLevelBadge badge={mine.badge} maxScale={MAX_SCALE} /> : null}
      {/* Its middle is the button's. The phone flow checks the badge starts above it, so the badge is beside the name. */}
      <View testID='circle-switcher-arrow' collapsable={false} className='-ml-1'>
        <ChevronDown color={chevron} />
      </View>
    </Pressable>
  );
}

function CircleRow({
  circle,
  selected,
  onPress,
  ...shared
}: Shared & { circle: SwitcherCircle; selected: boolean; onPress: () => void }) {
  const mine = useMyBadge({ ...shared, cid: circle.cid, name: circle.name, me: meIn(circle, shared.uid) });
  const people = peopleCount(circle.members);
  return (
    <Pressable
      testID={`circle-row-${circle.cid}`}
      accessibilityRole='button'
      accessibilityState={{ selected }}
      accessibilityLabel={[`${circle.name}.`, `${people}.`, mine?.spoken].filter(Boolean).join(' ')}
      onPress={onPress}
      className={cn('min-h-[64px] flex-row items-center gap-3 rounded-2xl px-3 py-2.5', selected && 'bg-secondary')}
    >
      <Picture circle={circle} size={44} />
      <View className='min-w-0 flex-1 gap-1'>
        <Text numberOfLines={2} className='font-sans-extrabold text-foreground text-base'>
          {circle.name}
        </Text>
        <View className='flex-row items-center gap-2'>
          {mine ? <MyLevelBadge badge={mine.badge} onTint={selected} /> : null}
          <Text className='font-sans text-muted-foreground text-sm'>{people}</Text>
        </View>
      </View>
    </Pressable>
  );
}

/** The list the button opens: tap a circle to show it on the map. Here the badge sits under the name, which has the room. */
export function CirclePicker({
  circles,
  selectedCid,
  isOpen,
  myLive,
  onExplainMyLive,
  onClose,
  onPick,
  ...shared
}: Shared & {
  circles: SwitcherCircle[];
  /** Their own Live, while something slows it: said here too, since the card on the map can be closed. */
  myLive: MyLive | null;
  onExplainMyLive: () => void;
  selectedCid: string | null;
  isOpen: boolean;
  onClose: () => void;
  onPick: (cid: string) => void;
}) {
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title='Your circles'
      description='Under each name is what that circle sees of you.'
      scroll
    >
      <View className='pb-2'>
        {myLive ? <MyLiveCard testID='picker-my-live' live={myLive} className='mb-2' onOpen={onExplainMyLive} /> : null}
        {circles.map((circle) => (
          <CircleRow
            key={circle.cid}
            {...shared}
            circle={circle}
            selected={circle.cid === selectedCid}
            onPress={() => onPick(circle.cid)}
          />
        ))}
      </View>
    </Sheet>
  );
}
