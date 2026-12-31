import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import type { ReactNode } from 'react';
import { useMemo } from 'react';
import { type ColorValue, PixelRatio, Text, useWindowDimensions, View } from 'react-native';
// The tab bar is the one bar outside @moondreams/native-ui that meets the system's bottom inset itself.
// eslint-disable-next-line no-restricted-imports
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';

import { usePendingDeletion } from '@/account/PendingDeletion';
import { useAuth } from '@/auth/AuthProvider';
import { logTabTap } from '@/debug/navLog';
import { showOnce } from '@/permissions/shownThisRun';
import { bottomInset, LABEL_MAX_SCALE, TAB_BAR, tabBarContentHeight } from '@/ui/tabBar';

import { useKeepTabs } from '@/map/devLook';
import { readBottomBars } from '../../../modules/waybi-tracking';

// The signed-in home: Map, Places, History and Sharing, as the canvas board "Map home" draws the bar. The selected
// tab's icon sits in a lavender pill. The bar keeps clear of the home indicator itself.

type IconProps = { color: string };

const MapIcon = ({ color }: IconProps) => (
  <Svg width={22} height={22} viewBox='0 0 24 24' fill='none' stroke={color} strokeWidth={2} strokeLinejoin='round'>
    <Path d='M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z' />
    <Path d='M9 4v14M15 6v14' />
  </Svg>
);
const PlacesIcon = ({ color }: IconProps) => (
  <Svg width={22} height={22} viewBox='0 0 24 24' fill='none' stroke={color} strokeWidth={2} strokeLinejoin='round'>
    <Path d='M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11z' />
    <Circle cx={12} cy={10} r={2.5} />
  </Svg>
);
const HistoryIcon = ({ color }: IconProps) => (
  <Svg width={22} height={22} viewBox='0 0 24 24' fill='none' stroke={color} strokeWidth={2} strokeLinecap='round'>
    <Circle cx={12} cy={12} r={9} />
    <Path d='M12 7v5l3 2' />
  </Svg>
);
const SharingIcon = ({ color }: IconProps) => (
  <Svg width={22} height={22} viewBox='0 0 24 24' fill='none' stroke={color} strokeWidth={2} strokeLinecap='round'>
    <Circle cx={9} cy={8} r={3.5} />
    <Path d='M2.5 19c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5' />
    <Circle cx={17} cy={9} r={2.5} />
    <Path d='M17 14c2.3 0 4 1.3 4.5 4' />
  </Svg>
);

function TabIcon({ focused, children }: { focused: boolean; children: ReactNode }) {
  return (
    <View className={focused ? 'bg-secondary h-[30px] w-14 items-center justify-center rounded-full' : 'h-[30px] items-center justify-center'}>
      {children}
    </View>
  );
}

/** A tab's name in the extra-bold Nunito of the theme's `font-sans-extrabold`, in the bar's tint. */
function TabLabel({ color, children }: { color: ColorValue; children: string }) {
  return (
    <Text className='font-sans-extrabold text-xs' style={{ color }} maxFontSizeMultiplier={LABEL_MAX_SCALE}>
      {children}
    </Text>
  );
}

export default function TabsLayout() {
  // The permission asks open from the steps after sign-in (src/onboarding/afterSignIn.ts), in order, before the circle
  // step; the tabs no longer redirect to them, which raced that step and let a new person reach a circle unasked.
  // Someone who signs back in during the 14 days sees the day their account goes and Cancel deletion first, on
  // Your account. Decided once a run, the first time the request is read, so asking from Your account later doesn't
  // send them there again.
  const { user } = useAuth();
  const deletion = usePendingDeletion(user?.uid ?? null);
  // Only the background until that first read is back, so someone sent to Your account goes there before the map
  // exists. A map mounted and pulled down while still starting crashed MapLibre (CI on #1764).
  if (!deletion.loaded) return <View className='bg-background flex-1' />;
  if (deletion.loaded && showOnce('deletion-check') && deletion.pending)
    return <Redirect href='/account' />;
  return <Home />;
}

function Home() {
  // The bar ends above whatever the system draws at the bottom (gesture bar, three buttons, a folded or unfolded Fold).
  const insets = useSafeAreaInsets();
  // Android's own readings of the bottom bar, read again whenever the safe area or the window changes (a fold, a turn, a
  // switch between buttons and gestures): the bar keeps clear of the largest of them (src/ui/tabBar.ts).
  const { width, height } = useWindowDimensions();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- width and height are what make Android's readings change.
  const bars = useMemo(() => readBottomBars(), [insets.bottom, width, height]);
  const bottom = bottomInset(insets.bottom, bars);
  const barHeight = tabBarContentHeight(PixelRatio.getFontScale()) + bottom;
  const surface = String(useCSSVariable('--color-popover') ?? '');
  const line = String(useCSSVariable('--color-border') ?? '');
  const selected = String(useCSSVariable('--color-secondary-foreground') ?? '');
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');

  const icon = (Drawn: (props: IconProps) => ReactNode) =>
    function Icon({ focused }: { focused: boolean }) {
      return (
        <TabIcon focused={focused}>
          <Drawn color={focused ? selected : muted} />
        </TabIcon>
      );
    };

  // Development builds can take hidden tabs off again, to measure both (waybi://dev/look?tabs=detach).
  const keepTabs = useKeepTabs();
  return (
    <Tabs
      // Keep every visited tab on screen behind the one in front, instead of taking it off (Android and iPhone took it
      // off by default): going back to the map redrew it from nothing, about 2 s each time (Dec 31, #2078). A hidden
      // tab stays still: the map stops its data watches and Live's pace while another tab is in front (useInFront),
      // and map-return.yaml fails if it draws a frame then.
      detachInactiveScreens={!keepTabs}
      // Development builds only: says the bar got a tap, for a lost first tap (src/debug/navLog.ts).
      screenListeners={({ route }) => ({ tabPress: () => logTabTap(route.name) })}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: selected,
        tabBarInactiveTintColor: muted,
        tabBarStyle: {
          backgroundColor: surface,
          borderTopColor: line,
          borderTopWidth: 1,
          height: barHeight,
          paddingTop: TAB_BAR.padTop,
          paddingBottom: bottom + TAB_BAR.padBottom,
        },
        tabBarLabel: TabLabel,
      }}
    >
      <Tabs.Screen name='map' options={{ title: 'Map', tabBarIcon: icon(MapIcon), tabBarButtonTestID: 'tab-map' }} />
      <Tabs.Screen
        name='places'
        options={{ title: 'Places', tabBarIcon: icon(PlacesIcon), tabBarButtonTestID: 'tab-places' }}
      />
      <Tabs.Screen
        name='history'
        // Hidden until its screens are built (0.1.3 is the app as people use it, owner Dec 22).
        options={{ href: null, title: 'History', tabBarIcon: icon(HistoryIcon), tabBarButtonTestID: 'tab-history' }}
      />
      <Tabs.Screen
        name='sharing'
        options={{ title: 'Sharing', tabBarIcon: icon(SharingIcon), tabBarButtonTestID: 'tab-sharing' }}
      />
    </Tabs>
  );
}
