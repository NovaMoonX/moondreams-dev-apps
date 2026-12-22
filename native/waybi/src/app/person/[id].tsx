import { Button, cn, Screen, useToast } from '@moondreams/native-ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { BackButton, goBack, useAndroidBack } from '@/circles/parts';
import { PersonAvatar, UNNAMED } from '@/components/PersonRow';
import { breakIsOpenEnded } from '@/data/breakTimes';
import { formatAge, formatClock, formatSeenAt } from '@/data/freshness';
import { useShowError } from '@/debug/DebugDetails';
import { directionsFrom } from '@/lib/directions';
import { openInMapsAction } from '@/map/openInMaps';
import { ASK_GAP_MS, askedLine, askFailedLine, askToCheckIn, refusalLine } from '@/person/checkIn';
import { directionsButton, howClose } from '@/person/personSummary';
import { usePerson } from '@/person/usePerson';

// A person's page (MVP 12; canvas boards ScreenPerson and DarkPerson): who they are, how fresh and how close their
// spot is, **Directions to {name}** through Open in maps (`src/lib/directions.ts`), **Ask to check in**, and links to
// their alerts and their day. It opens from a person in the map's list (`?cid=` names the circle on show) or from a
// check-in reply's push (`/person/{uid}`, no circle). The board's "Waybi asked Kai's phone for a fresher spot" line is
// MVP 13 and isn't here yet.
//
// Opened over the map it is a sheet (the root layout presents `person/[id]` as a form sheet), so the map behind shows
// the person it flew to; opened by a push from a cold start there is nothing under it, so it is a full screen with a
// Back button that goes Home (`personSheetOptions` in src/app/_layout.tsx decides the same way).

/** Shown in place of a name for someone who shares with the viewer only one to one and has no name in any circle. */
const SHARER = 'Someone who shares with you';

const CarIcon = ({ color }: { color: string }) => (
  <Svg
    width={20}
    height={20}
    viewBox='0 0 24 24'
    fill='none'
    stroke={color}
    strokeWidth={2.2}
    strokeLinejoin='round'
    strokeLinecap='round'
  >
    <Path d='M5 16l1.5-5h11L19 16z' />
    <Path d='M4 16h16v3H4z' />
    <Circle cx={8} cy={19} r={1.2} />
    <Circle cx={16} cy={19} r={1.2} />
  </Svg>
);

/** One of the two cards under the name: a small grey label over a bold value. */
function Fact({
  label,
  value,
  spoken,
  children,
}: {
  label: string;
  value: string;
  spoken?: string;
  children?: React.ReactNode;
}) {
  return (
    <View
      accessible
      accessibilityLabel={spoken ?? `${label}, ${value}`}
      className='bg-muted flex-1 rounded-[18px] px-3.5 py-3'
    >
      <Text className='font-sans-bold text-muted-foreground text-[13px]'>{label}</Text>
      <View className='flex-row items-center gap-2'>
        {children}
        <Text className='font-sans-extrabold text-foreground text-lg'>{value}</Text>
      </View>
    </View>
  );
}

/** A 44pt outlined pill, as the board draws **Alerts about Kai** and **Today's trips**. */
function Pill({ label, onPress, testID }: { label: string; onPress?: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole='button'
      accessibilityState={{ disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress}
      className={cn(
        'border-border h-11 flex-1 items-center justify-center rounded-full border-[1.5px]',
        !onPress && 'opacity-50',
      )}
    >
      <Text numberOfLines={1} className='font-sans-bold text-foreground px-2 text-[15px]'>
        {label}
      </Text>
    </Pressable>
  );
}

export default function PersonScreen() {
  const { id, cid } = useLocalSearchParams<{ id: string; cid?: string }>();
  const { user } = useAuth();
  const viewer = user?.uid ?? null;
  const person = usePerson(viewer, id, cid || null);
  const showError = useShowError();
  const { addToast } = useToast();
  const [asking, setAsking] = useState(false);
  const [asked, setAsked] = useState(false);
  // A second tap before the first answer comes back would send a second ask; state updates too late to stop it.
  const askingRef = useRef(false);
  // Over the map unless it's the only screen (a push opened the app on it).
  const [asSheet] = useState(() => router.canGoBack());
  const onPrimary = String(useCSSVariable('--color-primary-foreground') ?? '');
  useAndroidBack(goBack);

  const isMe = id === viewer;
  const { name, freshness, spot, spotMs, serverNow, shows, circle } = person;
  const shownName = name ?? (circle === null && person.share !== null ? SHARER : UNNAMED);
  const platform = Platform.OS === 'ios' ? 'ios' : 'android';
  const action =
    spotMs === null
      ? null
      : openInMapsAction({
          name,
          spot,
          freshness,
          placeName: null,
          ageText: formatAge(spotMs, serverNow),
          seenAtText: formatSeenAt(spotMs),
          platform,
        });
  const directions = directionsFrom(action, spot, platform);
  const close = spot ? howClose(spot.accuracyM > 0 ? spot.accuracyM : null) : null;
  const gone = person.loaded && circle === null && person.share === null;
  const circleName = circle?.meta?.name ?? 'this circle';
  const breakUntil = circle?.member.breakUntil ?? null;

  const openDirections = async () => {
    if (directions === null) return;
    try {
      await Linking.openURL(directions.url);
    } catch {
      // No app on this phone takes the link: the spot opens on OpenStreetMap's site instead.
      try {
        await Linking.openURL(directions.fallbackUrl);
      } catch (error) {
        showError("Couldn't open a maps app on this phone.", error);
      }
    }
  };

  // The server takes one ask per person every 10 minutes, so the button comes back after that.
  useEffect(() => {
    if (!asked) return;
    const timer = setTimeout(() => setAsked(false), ASK_GAP_MS);
    return () => clearTimeout(timer);
  }, [asked]);

  const ask = async () => {
    if (askingRef.current) return;
    askingRef.current = true;
    setAsking(true);
    try {
      const { delivered } = await askToCheckIn(id);
      setAsked(true);
      addToast({ title: askedLine(name, delivered), type: delivered ? 'success' : 'info' });
    } catch (error) {
      const refused = refusalLine(error, name);
      if (refused) addToast({ title: refused, type: 'info' });
      else showError(askFailedLine(error, name), error);
    } finally {
      askingRef.current = false;
      setAsking(false);
    }
  };

  // The line under the name. A place they're at would go here ("Near Elm Street Library") once places tell the
  // page; until then it says only what the viewer can't see.
  const line = gone
    ? "Isn't in a circle with you anymore"
    : shows === 'onBreak'
      ? `Taking a break from ${circleName}`
      : shows === 'places'
        ? 'You hear when they come and go'
        : shows === 'nothing'
          ? "You don't see where they are"
          : null;

  const status = (() => {
    if (shows === 'onBreak') {
      const ends =
        breakIsOpenEnded(breakUntil) || breakUntil === null ? "When they're back" : formatClock(breakUntil, serverNow);
      return (
        <View className='flex-row gap-2.5'>
          <Fact label='Break ends' value={ends} />
        </View>
      );
    }
    if (shows === null || shows === 'places' || shows === 'nothing') return null;
    if (spotMs === null) {
      const value = person.failedSpot ? "Couldn't load" : person.loadingSpot ? 'Finding it…' : 'Nothing yet';
      return (
        <View className='flex-row gap-2.5'>
          <Fact label='Their spot' value={value} />
        </View>
      );
    }
    const age = formatAge(spotMs, serverNow);
    const live = freshness === 'live';
    return (
      <View className='flex-row gap-2.5'>
        <Fact
          label='Updated'
          value={age}
          spoken={live ? `Live, updated ${age.toLowerCase()}` : `Updated ${age.toLowerCase()}`}
        >
          {live ? <View className='bg-live h-[9px] w-[9px] rounded-full' /> : null}
          {freshness === 'gettingOld' ? <View className='bg-stale h-[9px] w-[9px] rounded-full' /> : null}
        </Fact>
        {close ? <Fact label='How close' value={close} /> : null}
      </View>
    );
  })();

  const content = (
    <View testID='person-screen' className='gap-4 pb-6'>
      {asSheet ? (
        <View className='items-center pt-2.5'>
          <View className='bg-handle h-[5px] w-10 rounded-[3px]' />
        </View>
      ) : (
        <BackButton />
      )}
      <View className='flex-row items-center gap-3.5'>
        <PersonAvatar uid={id} name={name} freshness={freshness} />
        <View className='min-w-0 flex-1'>
          <Text
            accessibilityRole='header'
            numberOfLines={1}
            className='font-title text-foreground text-[26px] leading-[29px]'
          >
            {person.loaded || name ? shownName : ' '}
          </Text>
          {line ? <Text className='text-muted-foreground font-sans text-[15px]'>{line}</Text> : null}
        </View>
      </View>

      {status}

      {directions ? (
        <View className='gap-1.5'>
          <Pressable
            testID='person-directions'
            accessibilityRole='button'
            onPress={openDirections}
            className='bg-primary h-13 flex-row items-center justify-center gap-2 rounded-full px-6'
          >
            <CarIcon color={onPrimary} />
            <Text className='font-sans-extrabold text-primary-foreground text-base'>{directionsButton(shownName)}</Text>
          </Pressable>
          <Text className='text-muted-foreground text-center font-sans text-[13px]'>{directions.subtitle}</Text>
        </View>
      ) : null}

      {gone || !person.loaded ? null : (
        <>
          <View className='gap-1.5'>
            <View className='flex-row gap-2.5'>
              <Pill
                label={`Alerts about ${shownName}`}
                onPress={() => router.push({ pathname: '/alerts/[uid]', params: { uid: id } })}
              />
              <Pill label="Today's trips" onPress={isMe ? () => router.push('/(tabs)/history') : undefined} />
            </View>
            {isMe ? null : (
              <Text className='text-muted-foreground text-center font-sans text-[13px]'>
                {name ? `${name}'s trips are only visible to ${name}.` : 'Their trips are only visible to them.'}
              </Text>
            )}
          </View>

          {isMe ? null : (
            <View className='gap-1.5'>
              <Button
                testID='person-ask-check-in'
                variant='secondary'
                size='full'
                loading={asking}
                disabled={asked || asking}
                onPress={ask}
              >
                {asked ? `Asked ${name ?? 'them'} to check in` : `Ask ${name ?? 'them'} to check in`}
              </Button>
              <Text className='text-muted-foreground text-center font-sans text-[13px]'>
                {`${name ?? 'They'} get${name ? 's' : ''} a message asking how they are, and only their own tap shares anything. In an emergency, call your local emergency number.`}
              </Text>
            </View>
          )}
        </>
      )}
    </View>
  );

  if (!asSheet) return <Screen className='pt-14'>{content}</Screen>;
  // In the sheet: no safe-area top (the sheet starts below it) and room above Android's navigation bar at the bottom.
  return (
    <ScrollView className='bg-popover flex-1' contentContainerClassName='px-5 pb-10' nestedScrollEnabled>
      {content}
    </ScrollView>
  );
}
