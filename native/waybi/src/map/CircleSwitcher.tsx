import { cn, Sheet } from '@moondreams/native-ui';
import { type LayoutChangeEvent, Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { CirclePicture } from '@/circles/CirclePicture';
import { MyLevelBadge, useMyBadge } from '@/circles/MyLevelBadge';
import type { CircleMember } from '@/data/sharing';
import type { LivePause } from '@/live/liveDot';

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

/**
 * The button: the circle's name with the badge under it, so a long name and a long level both fit at large text on a
 * narrow phone. The whole button is one target that opens the list; the badge does nothing of its own.
 */
export function CircleButton({
  circle,
  onPress,
  onLayout,
  chevron,
  ...shared
}: Shared & {
  circle: SwitcherCircle;
  onPress: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
  chevron: string;
}) {
  const mine = useMyBadge({ ...shared, cid: circle.cid, name: circle.name, me: meIn(circle, shared.uid) });
  return (
    <Pressable
      testID='circle-switcher'
      accessibilityRole='button'
      accessibilityLabel={[`${circle.name}.`, mine?.spoken, 'Switch circle'].filter(Boolean).join(' ')}
      onPress={onPress}
      onLayout={onLayout}
      className='bg-popover border-border min-h-[52px] shrink flex-row items-center gap-2 rounded-[26px] border py-1.5 pl-2.5 pr-4'
    >
      <Picture circle={circle} size={34} />
      <View className='shrink items-start gap-0.5'>
        <Text numberOfLines={1} className='font-sans-extrabold text-foreground max-w-[260px] text-base leading-5'>
          {circle.name}
        </Text>
        {mine ? <MyLevelBadge badge={mine.badge} /> : null}
      </View>
      <ChevronDown color={chevron} />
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
  const count = circle.members.filter((member) => member.uid !== shared.uid).length;
  const people = `${count} ${count === 1 ? 'person' : 'people'}`;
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

/** The list the button opens: tap a circle to show it on the map. The badge sits under the name, as on the button. */
export function CirclePicker({
  circles,
  selectedCid,
  isOpen,
  onClose,
  onPick,
  ...shared
}: Shared & {
  circles: SwitcherCircle[];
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
