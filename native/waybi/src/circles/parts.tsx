import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';

import { formatCode, LEVEL_CHOICES } from '@/data/circles';
import type { CircleMember, SharingLevel } from '@/data/sharing';

// The pieces the circle screens share, drawn as the canvas boards draw them (OnbStartCircle, OnbJoinCode,
// OnbReadyStarted, OnbReadyJoined).

const useColor = (name: string) =>
  String(useCSSVariable(`--color-${name}`) ?? '');

/** Bold for **names** of other parts of the app, in the ink colour, as the canvas sets them. */
export function Copy({
  text,
  bold = 'text-foreground',
}: {
  text: string;
  bold?: string;
}) {
  return text.split(/\*\*(.+?)\*\*/).map((part, index) =>
    index % 2 === 1 ? (
      <Text key={index} className={`font-sans-extrabold ${bold}`}>
        {part}
      </Text>
    ) : (
      part
    ),
  );
}

/** The round back button at the top of a step. */
export function BackButton({ onPress }: { onPress?: () => void }) {
  const ink = useColor('foreground');
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel='Back'
      onPress={onPress ?? (() => router.back())}
      className='bg-muted size-11 items-center justify-center rounded-full'
    >
      <Svg width={22} height={22} viewBox='0 0 24 24' fill='none'>
        <Path
          d='M15 5l-7 7 7 7'
          stroke={ink}
          strokeWidth={2.5}
          strokeLinecap='round'
          strokeLinejoin='round'
        />
      </Svg>
    </Pressable>
  );
}

/** A tappable card with a tinted icon, a title, a line under it and a chevron. */
export function ChoiceRow({
  icon,
  title,
  line,
  onPress,
}: {
  icon: 'plus' | 'ticket';
  title: string;
  line: string;
  onPress: () => void;
}) {
  const [onTint, muted] = [
    useColor('secondary-foreground'),
    useColor('muted-foreground'),
  ];
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={`${title}. ${line}`}
      onPress={onPress}
      className='bg-muted min-h-[76px] flex-row items-center gap-[14px] rounded-[20px] px-4 py-3'
    >
      <View className='bg-secondary size-[46px] items-center justify-center rounded-[14px]'>
        <Svg width={24} height={24} viewBox='0 0 24 24' fill='none'>
          {icon === 'plus' ? (
            <Path
              d='M12 5v14M5 12h14'
              stroke={onTint}
              strokeWidth={2.5}
              strokeLinecap='round'
            />
          ) : (
            <>
              <Path
                d='M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v8a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2z'
                stroke={onTint}
                strokeWidth={2}
                strokeLinejoin='round'
              />
              <Path
                d='M9 10h6M9 14h4'
                stroke={onTint}
                strokeWidth={2}
                strokeLinecap='round'
              />
            </>
          )}
        </Svg>
      </View>
      <View className='min-w-0 flex-1'>
        <Text className='font-sans-extrabold text-foreground text-[17px]'>
          {title}
        </Text>
        <Text className='text-muted-foreground font-sans text-sm'>{line}</Text>
      </View>
      <Svg width={16} height={16} viewBox='0 0 24 24' fill='none'>
        <Path
          d='M9 6l6 6-6 6'
          stroke={muted}
          strokeWidth={2.5}
          strokeLinecap='round'
        />
      </Svg>
    </Pressable>
  );
}

/** A small uppercase heading over a group, as the canvas sets them. */
export function GroupHeading({ children }: { children: string }) {
  return (
    <Text
      accessibilityRole='header'
      className='font-sans-extrabold text-muted-foreground mt-2 text-[13px]'
    >
      {children.toUpperCase()}
    </Text>
  );
}

/** The three choices of what a circle sees, as radio rows with a line under each. */
export function LevelOptions({
  value,
  onChange,
  circleName,
}: {
  value: SharingLevel;
  onChange: (level: SharingLevel) => void;
  circleName?: string;
}) {
  return (
    <View accessibilityRole='radiogroup' className='gap-2'>
      {LEVEL_CHOICES.map((choice) => {
        const picked = choice.level === value;
        // On a circle that exists, "places you share" names it, as ScreenCircleLevel does.
        const body =
          circleName && choice.level === 'places'
            ? `No dot. They get a note when you get to or leave places you share with ${circleName}.`
            : choice.body;
        return (
          <Pressable
            key={choice.level}
            accessibilityRole='radio'
            accessibilityState={{ checked: picked }}
            accessibilityLabel={`${choice.title}. ${body}`}
            onPress={() => onChange(choice.level)}
            className={
              picked
                ? 'bg-secondary border-primary flex-row gap-[14px] rounded-[18px] border-2 px-[14px] py-2.5'
                : 'bg-muted flex-row gap-[14px] rounded-[18px] px-4 py-3'
            }
          >
            <View
              className={
                picked
                  ? 'border-primary mt-px size-[22px] rounded-full border-[7px]'
                  : 'border-muted-foreground mt-px size-[22px] rounded-full border-2'
              }
            />
            <View className='flex-1'>
              <Text className='font-sans-extrabold text-foreground text-base'>
                {choice.title}
              </Text>
              <Text
                className={`font-sans text-sm ${picked ? 'text-secondary-foreground' : 'text-muted-foreground'}`}
              >
                {body}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The short form of the same choice: three chips in a pill, for the Joined step. */
export function LevelChips({
  value,
  onChange,
}: {
  value: SharingLevel;
  onChange: (level: SharingLevel) => void;
}) {
  return (
    <View
      accessibilityRole='radiogroup'
      className='bg-muted flex-row gap-1 rounded-full p-1'
    >
      {LEVEL_CHOICES.map((choice) => {
        const picked = choice.level === value;
        return (
          <Pressable
            key={choice.level}
            accessibilityRole='radio'
            accessibilityState={{ checked: picked }}
            accessibilityLabel={choice.title}
            onPress={() => onChange(choice.level)}
            className={`h-10 flex-1 items-center justify-center rounded-full ${picked ? 'bg-popover' : ''}`}
          >
            <Text
              className={`text-[13px] ${picked ? 'font-sans-extrabold text-foreground' : 'font-sans-bold text-muted-foreground'}`}
            >
              {choice.chip}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A code in six boxes with a dash after the third; `active` outlines the box the next character goes in. */
export function CodeBoxes({
  code,
  active = null,
  boxClassName = 'w-[46px]',
}: {
  code: string;
  active?: number | null;
  boxClassName?: string;
}) {
  const box = (index: number) => (
    <View
      key={index}
      className={`bg-muted h-[58px] items-center justify-center rounded-[14px] ${boxClassName} ${active === index ? 'border-primary border-2' : ''}`}
    >
      <Text className='font-title text-foreground text-[26px]'>
        {code[index] ?? ''}
      </Text>
    </View>
  );
  return (
    <View
      accessible
      accessibilityLabel={
        code.length > 0
          ? `Invite code ${formatCode(code)}`
          : 'Invite code, empty'
      }
      className='flex-row items-center justify-center gap-[7px]'
    >
      {[0, 1, 2].map(box)}
      <View className='bg-muted-foreground h-[3px] w-3 rounded-sm' />
      {[3, 4, 5].map(box)}
    </View>
  );
}

const initial = (member: CircleMember) =>
  (member.name ?? '?').trim().charAt(0).toUpperCase() || '?';

/** A member's round initial. */
export function Avatar({
  member,
  size = 'size-11',
  children,
}: {
  member: CircleMember;
  size?: string;
  children?: ReactNode;
}) {
  return (
    <View
      className={`bg-secondary items-center justify-center rounded-full ${size}`}
    >
      <Text className='font-sans-extrabold text-secondary-foreground'>
        {children ?? initial(member)}
      </Text>
    </View>
  );
}

/** Up to three members' initials overlapping, then "+N" for the rest. */
export function AvatarStack({ members }: { members: CircleMember[] }) {
  const shown = members.slice(0, 3);
  const rest = members.length - shown.length;
  return (
    <View
      accessible
      accessibilityLabel={`${members.length} ${members.length === 1 ? 'person' : 'people'} in the circle`}
      className='flex-row justify-center pl-2'
    >
      {shown.map((member) => (
        <View
          key={member.uid}
          className='border-background -ml-2 rounded-full border-[3px]'
        >
          <Avatar member={member} size='size-10' />
        </View>
      ))}
      {rest > 0 ? (
        <View className='border-background bg-muted -ml-2 size-[46px] items-center justify-center rounded-full border-[3px]'>
          <Text className='font-sans-extrabold text-muted-foreground text-sm'>{`+${rest}`}</Text>
        </View>
      ) : null}
    </View>
  );
}
