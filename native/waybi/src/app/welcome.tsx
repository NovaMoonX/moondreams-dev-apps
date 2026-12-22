import { Button, Screen } from '@moondreams/native-ui';
import {
  type ComponentRef,
  type ComponentType,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  type LayoutChangeEvent,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';

import type { WaybiArtId } from '@shared/waybi/art';

import { WaybiArt } from '@/art/WaybiArt';
import { markIntroSeen } from '@/onboarding/introSeen';

// The welcome intro, shown before sign-in the first time Waybi opens on a phone: a welcome from Pip, then four pages
// on circles, places, what each circle sees and breaks. Words and drawings follow the owner's canvas boards
// (OnbWelcome, OnbCircles, OnbPlaces, OnbLevels, OnbBreak). The copy says what people experience, not what a
// setting is called, and **names** of other parts of the app are bold.
//
// Skip, "I already have an account" and the last page's Continue all go to sign-in, and from then on this phone
// opens on sign-in (src/onboarding/introSeen.ts). The steps after sign-in (asking for location and notifications,
// starting or joining a circle, the join code, the ready screens) attach in the signed-in group once circles are
// built; this intro only explains.

type Page = {
  title: string;
  body: string;
  art: WaybiArtId;
  extra?: ComponentType;
};

// The welcome drawing is the canvas's 300 × 300 board; a page's card is its 342 × 250 board at the screen's width.
const WELCOME_ART = { ratio: 1, maxWidth: 300, minHeight: 140 };
const PAGE_ART = {
  ratio: 342 / 250,
  maxWidth: Number.POSITIVE_INFINITY,
  minHeight: 120,
};

const PAGES: Page[] = [
  {
    title: 'Share with the people you choose',
    body: 'Make a circle for each group in your life, like **Us two** or **Family**. Only people in your circles can see you.',
    art: 'circles',
  },
  {
    title: 'Save the places that matter',
    body: 'Add spots like **Home**, **Work** and **School**, or even **The good taco place**. Your circles can get a note when you arrive or leave, so no one has to text you "are you home yet?"',
    art: 'places',
  },
  {
    title: 'Each circle sees only what you choose',
    body: '**Us two** can watch your dot move on the map, while **Family** just gets a note when you get home. You can change it any time.',
    art: 'levels',
    extra: LevelRows,
  },
  {
    title: 'Take a break when you need one',
    body: "Need some space? Pause one circle for a while. They'll see **Taking a break** instead of where you are, and your other circles carry on as usual.",
    art: 'break',
  },
];

// The welcome is step 0; pages are steps 1 to 4.
export default function Welcome() {
  const [step, setStep] = useState(0);
  const title = useRef<ComponentRef<typeof Text>>(null);
  const moved = useRef(false);

  // Android's Back steps back through the pages; on the welcome it leaves the app as usual.
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (step === 0) return false;
        setStep(step - 1);
        return true;
      },
    );
    return () => subscription.remove();
  }, [step]);

  // A screen reader starts each new page at its title, as it would on a new screen.
  useEffect(() => {
    if (!moved.current) return;
    if (title.current)
      AccessibilityInfo.sendAccessibilityEvent(title.current, 'focus');
  }, [step]);

  const go = (next: number) => {
    moved.current = true;
    setStep(next);
  };
  // The layout swaps this screen for sign-in once the intro is marked seen.
  const toSignIn = () => markIntroSeen();

  if (step === 0) {
    return (
      <Screen
        className='px-6 pt-16'
        footer={
          <View className='gap-2'>
            <Button size='full' onPress={() => go(1)}>
              Get started
            </Button>
            <Button variant='tertiary' className='w-full' onPress={toSignIn}>
              I already have an account
            </Button>
          </View>
        }
      >
        <Fade step={step}>
          <View className='flex-1 gap-[26px]'>
            <FitArt {...WELCOME_ART}>
              <WaybiArt id='welcome' className='w-full' />
            </FitArt>
            <View className='gap-2.5'>
              <Text
                ref={title}
                accessibilityRole='header'
                className='font-title text-foreground text-center text-[36px] leading-[40px]'
              >
                Welcome to Waybi
              </Text>
              <Text
                testID='welcome-line'
                className='text-muted-foreground text-center font-sans text-[17px] leading-[25px]'
              >
                Hi, I&apos;m Pip. I help you and your people know where each
                other are, only when you want.
              </Text>
            </View>
          </View>
        </Fade>
      </Screen>
    );
  }

  const page = PAGES[step - 1];
  const last = step === PAGES.length;
  const { art, extra: Extra } = page;
  return (
    <Screen
      className='px-6 pt-1'
      footer={
        <View className='gap-[18px]'>
          <PageDots current={step} total={PAGES.length} />
          <Button size='full' onPress={last ? toSignIn : () => go(step + 1)}>
            {last ? 'Continue' : 'Next'}
          </Button>
        </View>
      }
    >
      <View className='h-11 flex-row justify-end'>
        <Button
          size='sm'
          variant='tertiary'
          accessibilityLabel='Skip'
          onPress={toSignIn}
        >
          <Text className='font-sans-extrabold text-muted-foreground text-[15px]'>
            Skip
          </Text>
        </Button>
      </View>
      <Fade step={step}>
        <View className='flex-1 gap-[18px] pt-[18px] pb-4'>
          <FitArt {...PAGE_ART}>
            <WaybiArt id={art} />
          </FitArt>
          <View className='gap-2.5 px-1'>
            <Text
              ref={title}
              accessibilityRole='header'
              className='font-title text-foreground text-center text-[30px] leading-[35px]'
            >
              {page.title}
            </Text>
            <Text className='text-muted-foreground text-center font-sans text-base leading-6'>
              <Copy text={page.body} />
            </Text>
          </View>
          {Extra ? <Extra /> : null}
        </View>
      </Fade>
    </Screen>
  );
}

// Each step fades in; with Reduce motion on, it just appears.
function Fade({ step, children }: { step: number; children: ReactNode }) {
  return (
    <Animated.View
      key={step}
      entering={FadeIn.duration(220).reduceMotion(ReduceMotion.System)}
      style={styles.fill}
    >
      {children}
    </Animated.View>
  );
}

// The drawing takes the height the words and buttons leave, up to its full size, so on a short (16:9) phone it
// shrinks before a line of copy slips under the footer; below minHeight the screen scrolls instead.
function FitArt({
  ratio,
  maxWidth,
  minHeight,
  children,
}: {
  ratio: number;
  maxWidth: number;
  minHeight: number;
  children: ReactNode;
}) {
  const [space, setSpace] = useState<{ width: number; height: number } | null>(
    null,
  );
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSpace((last) =>
      last?.width === width && last.height === height
        ? last
        : { width, height },
    );
  };
  const fullWidth = space ? Math.min(space.width, maxWidth) : 0;
  const width = space ? Math.min(fullWidth, space.height * ratio) : 0;
  return (
    <View
      onLayout={onLayout}
      className='items-center justify-center'
      style={{
        flex: 1,
        minHeight,
        maxHeight: space ? Math.max(minHeight, fullWidth / ratio) : undefined,
      }}
    >
      {width > 0 ? <View style={{ width }}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });

// Copy with **names** of other parts of the app in bold, in the ink colour, as the canvas sets them.
function Copy({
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

function PageDots({ current, total }: { current: number; total: number }) {
  return (
    <View
      accessible
      accessibilityLabel={`Page ${current} of ${total}`}
      className='flex-row justify-center gap-1.5'
    >
      {Array.from({ length: total }, (_, index) => (
        <View
          key={index}
          className={
            index + 1 === current
              ? 'bg-primary h-2 w-[22px] rounded-full'
              : 'bg-dot size-2 rounded-full'
          }
        />
      ))}
    </View>
  );
}

// Page 3's two examples: one circle watching the dot, the other hearing about arrivals (the second shown picked).
function LevelRows() {
  const [live, onTint] = useCSSVariable([
    '--color-live',
    '--color-secondary-foreground',
  ]).map((value) => String(value ?? ''));
  return (
    <View className='gap-2'>
      <View className='bg-muted flex-row items-center gap-3 rounded-2xl px-4 py-3'>
        <Svg
          width={22}
          height={22}
          viewBox='0 0 24 24'
          accessibilityElementsHidden
          importantForAccessibility='no'
        >
          <Circle cx={12} cy={12} r={4} fill={live} />
          <Circle
            cx={12}
            cy={12}
            r={8.5}
            fill='none'
            stroke={live}
            strokeWidth={2.2}
          />
        </Svg>
        <Text className='font-sans-bold text-foreground flex-1 text-[15px]'>
          <Copy text='**Us two** sees your dot on the map' />
        </Text>
      </View>
      <View className='bg-secondary border-primary flex-row items-center gap-3 rounded-2xl border-2 px-[14px] py-2.5'>
        <Svg
          width={22}
          height={22}
          viewBox='0 0 24 24'
          accessibilityElementsHidden
          importantForAccessibility='no'
        >
          <Path
            d='M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z'
            fill='none'
            stroke={onTint}
            strokeWidth={2}
            strokeLinecap='round'
            strokeLinejoin='round'
          />
          <Path
            d='M10 20.5a2 2 0 0 0 4 0'
            fill='none'
            stroke={onTint}
            strokeWidth={2}
            strokeLinecap='round'
          />
        </Svg>
        <Text className='font-sans-bold text-secondary-foreground flex-1 text-[15px]'>
          <Copy
            text='**Family** hears when you get home'
            bold='text-secondary-foreground'
          />
        </Text>
      </View>
    </View>
  );
}
