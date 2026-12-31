import { cn } from '@moondreams/native-ui';
import { router, useFocusEffect } from 'expo-router';
import { ChevronLeft, ChevronRight, Plus, Ticket } from 'lucide-react-native';
import { type ReactNode, useCallback } from 'react';
import { ActivityIndicator, BackHandler, Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { PersonPicture } from '@/components/PersonPicture';
import { formatCode, LEVEL_CHOICES } from '@/data/circles';
import type { PhotoOf } from '@/data/photos';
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
      <Text key={index} className={cn('font-sans-extrabold', bold)}>
        {part}
      </Text>
    ) : (
      part
    ),
  );
}

/**
 * Back from a step. A screen an invite link opened from a cold start has nothing under it, so Back goes Home there
 * instead of doing nothing (or, on Android, closing the app).
 */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** Android's Back button runs `onBack` while the screen is in front, instead of popping it. */
export function useAndroidBack(onBack: () => void) {
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener(
        'hardwareBackPress',
        () => {
          onBack();
          return true;
        },
      );
      return () => subscription.remove();
    }, [onBack]),
  );
}

/** The round back button at the top of a step. */
export function BackButton({ onPress }: { onPress?: () => void }) {
  const ink = useColor('foreground');
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel='Back'
      testID='back'
      onPress={onPress ?? goBack}
      className='bg-muted size-11 items-center justify-center rounded-full'
    >
      <ChevronLeft size={22} color={ink} strokeWidth={2.5} />
    </Pressable>
  );
}

/** A small title stops growing here, so it stays on one line beside Back at the largest text. */
const SMALL_TITLE_MAX_SCALE = 1.2;

/**
 * The top of a screen opened on top of another: Back and the title on one row, close under the status bar, so the
 * screen starts with what it's for (owner, Dec 24: Add a place's tall gap and lone Back button read as a "horrible
 * layout"). A long title wraps to a second line beside Back. `right` holds one quiet action, such as Discard. `isSmall`
 * is the report screens' title, which the owner found too large at the usual size (Dec 27); it keeps to one line.
 */
export function PageHeader({
  title,
  onBack,
  right,
  isSmall = false,
}: {
  title: string;
  onBack?: () => void;
  right?: ReactNode;
  isSmall?: boolean;
}) {
  return (
    <View className='flex-row items-center gap-3'>
      <BackButton onPress={onBack} />
      <Text
        accessibilityRole='header'
        numberOfLines={isSmall ? 1 : 2}
        maxFontSizeMultiplier={isSmall ? SMALL_TITLE_MAX_SCALE : undefined}
        className={cn('font-title text-foreground min-w-0 flex-1', isSmall ? 'text-xl' : 'text-[26px] leading-[31px]')}
      >
        {title}
      </Text>
      {right}
    </View>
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
  const Icon = icon === 'plus' ? Plus : Ticket;
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={`${title}. ${line}`}
      onPress={onPress}
      className='bg-muted min-h-[76px] flex-row items-center gap-[14px] rounded-[20px] px-4 py-3'
    >
      <View className='bg-secondary size-[46px] items-center justify-center rounded-[14px]'>
        <Icon
          size={24}
          color={onTint}
          strokeWidth={icon === 'plus' ? 2.5 : 2}
        />
      </View>
      <View className='min-w-0 flex-1'>
        <Text className='font-sans-extrabold text-foreground text-[17px]'>
          {title}
        </Text>
        <Text className='text-muted-foreground font-sans text-sm'>{line}</Text>
      </View>
      <ChevronRight size={16} color={muted} strokeWidth={2.5} />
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

/** The choices of what a circle sees, as radio rows with a line under each. */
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
            ? `No dot. They're notified when you get to or leave places you share with ${circleName}.`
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
                className={cn(
                  'font-sans text-sm',
                  picked
                    ? 'text-secondary-foreground'
                    : 'text-muted-foreground',
                )}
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
            className={cn(
              'min-h-11 flex-1 items-center justify-center rounded-full px-1',
              picked && 'bg-popover',
            )}
          >
            <Text
              className={cn(
                'text-center text-[13px]',
                picked
                  ? 'font-sans-extrabold text-foreground'
                  : 'font-sans-bold text-muted-foreground',
              )}
            >
              {choice.chip}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * A code in six boxes with a dash after the third; `active` outlines the box the next character goes in. The boxes
 * shrink with the width they're given, up to `boxClassName`'s max width, so the row fits the narrowest phones.
 * `hidden` keeps it from screen readers where a field over it reads the code instead.
 */
export function CodeBoxes({
  code,
  active = null,
  boxClassName = 'max-w-[46px]',
  hidden = false,
  loading = false,
}: {
  code: string;
  active?: number | null;
  boxClassName?: string;
  hidden?: boolean;
  /** The code is on its way from the server: the boxes say so instead of sitting empty. */
  loading?: boolean;
}) {
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const box = (index: number) => (
    <View
      key={index}
      style={{ aspectRatio: 46 / 58 }}
      className={cn(
        'bg-muted min-w-0 flex-1 items-center justify-center rounded-[14px]',
        boxClassName,
        active === index && 'border-primary border-2',
      )}
    >
      <Text
        className='font-title text-foreground text-[26px]'
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {code[index] ?? ''}
      </Text>
    </View>
  );
  return (
    <View
      accessible={!hidden}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      accessibilityLabel={
        code.length > 0
          ? `Invite code ${formatCode(code)}`
          : loading
            ? 'Making your invite code'
            : 'Invite code, empty'
      }
      className='w-full items-center gap-2'
    >
      <View className='w-full flex-row items-center justify-center gap-[7px]'>
        {[0, 1, 2].map(box)}
        <View className='bg-muted-foreground h-[3px] w-3 shrink-0 rounded-sm' />
        {[3, 4, 5].map(box)}
      </View>
      {loading && code.length === 0 ? (
        <View className='flex-row items-center gap-2' testID='invite-code-loading'>
          <ActivityIndicator size='small' color={muted} />
          <Text className='text-muted-foreground font-sans text-sm'>
            Making your code…
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** Up to three members' pictures overlapping, then "+N" for the rest. */
export function AvatarStack({ members, photoOf }: { members: CircleMember[]; photoOf: PhotoOf }) {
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
          <PersonPicture uid={member.uid} name={member.name} photo={photoOf(member.uid)} size={40} />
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
