import { Button } from '@moondreams/native-ui';
import { router } from 'expo-router';
import { Bell, CarFront, InfoIcon, Shield } from 'lucide-react-native';
import { useEffect } from 'react';
import { AccessibilityInfo, Linking, Platform, Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { BackButton } from '@/circles/parts';
import { PersonAvatar, personLine, spokenLine, UNNAMED } from '@/components/PersonRow';
import { formatSeenAt } from '@/data/clock';
import { formatAge } from '@/data/freshness';
import { CheckInAsk } from '@/checkIn/CheckInAsk';
import { useShowError } from '@/debug/DebugDetails';
import { directionsFrom } from '@/lib/directions';
import { formatDistance, type Units } from '@/lib/units';
import { openInMapsAction } from '@/map/openInMaps';
import { keepUnits, type PersonStatus } from '@/person/personLine';
import { closeFact, directionsButton, exactLine, type MySpot, updatedFact } from '@/person/personSummary';
import type { StoredPhoto } from '@/photos/photoModel';

type Props = PersonStatus & {
  uid: string;
  name: string | null;
  photo: StoredPhoto | null;
  spot: { lat: number; lon: number; accuracyM: number } | null;
  /** Meters from the viewer's own spot; null when this phone has sent none lately. */
  metersAway: number | null;
  mySpot: MySpot;
  units: Units;
  /** Now in the server's time, so ages match `spotMs`. */
  nowMs: number;
  onBack: () => void;
  /** Offered while their Live is slowed: says what that means. */
  onExplainLive?: () => void;
  /** The quiet last row, which opens the sheet to block them (src/blocks/PersonSheet.tsx). */
  blockRow: { label: string; spoken: string; onPress: () => void };
};

/** One of the two cards under the name: a small label over a bold value, read aloud as one. */
function FactCard({ label, value, dot }: { label: string; value: string; dot?: 'live' | 'stale' }) {
  return (
    <View accessible accessibilityLabel={`${label}, ${value}`} className='bg-muted min-w-[140px] flex-1 rounded-[18px] px-3.5 py-3'>
      <Text className='font-sans-bold text-muted-foreground text-[13px]'>{label}</Text>
      <View className='flex-row items-center gap-2'>
        {dot ? <View className={`h-[9px] w-[9px] rounded-full ${dot === 'live' ? 'bg-live' : 'bg-stale'}`} /> : null}
        <Text className='font-sans-extrabold text-foreground shrink text-lg'>{value}</Text>
      </View>
    </View>
  );
}

/**
 * A person's page (#1602; canvas boards ScreenPerson and DarkPerson): who they are, where, how fresh and how close, and
 * **Directions to {name}**. It takes the place of the list in the map's own sheet, so the map stays live above it and
 * everything it says comes from the same reading as their row and pin (src/app/(tabs)/map.tsx).
 */
export function PersonPage({
  uid,
  name,
  photo,
  spot,
  metersAway,
  mySpot,
  units,
  nowMs,
  onBack,
  onExplainLive,
  blockRow,
  ...status
}: Props) {
  const showError = useShowError();
  const { freshness, spotMs, liveLine, whereLine } = status;
  const shownName = name ?? UNNAMED;
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const onPrimary = String(useCSSVariable('--color-primary-foreground') ?? '');
  const ink = String(useCSSVariable('--color-foreground') ?? '');
  const line = personLine(status, nowMs);
  const age = spotMs === null ? '' : formatAge(spotMs, nowMs);
  const updated = spotMs === null ? null : updatedFact(freshness, age);
  const close = closeFact(
    { meters: metersAway, accuracyM: spot?.accuracyM ?? null, freshness, mine: mySpot },
    (meters) => formatDistance(meters, units),
  );
  const exact = spot === null || updated === null ? null : exactLine(spot.accuracyM > 0 ? spot.accuracyM : null, units);
  const platform = Platform.OS === 'ios' ? 'ios' : 'android';
  const action =
    spotMs === null
      ? null
      : openInMapsAction({
          name,
          spot,
          freshness,
          placeName: null,
          ageText: age,
          seenAtText: formatSeenAt(spotMs),
          platform,
        });
  const directions = directionsFrom(action, spot, platform);

  // The list gives way to the page in place, which a screen reader wouldn't notice by itself.
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(shownName);
  }, [uid, shownName]);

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

  return (
    <View testID='person-page' className='gap-4 pt-2'>
      <View className='flex-row items-center gap-3'>
        <BackButton onPress={onBack} />
        {/* The name beside it says who this is, so a screen reader skips the initial. */}
        <View accessibilityElementsHidden importantForAccessibility='no-hide-descendants'>
          <PersonAvatar uid={uid} name={name} freshness={freshness} photo={photo} />
        </View>
        <View className='min-w-0 flex-1'>
          <Text
            testID='person-page-name'
            accessibilityRole='header'
            numberOfLines={2}
            className='font-title text-foreground text-2xl'
          >
            {shownName}
          </Text>
          <Text
            testID='person-page-line'
            accessibilityLabel={spokenLine(line)}
            className='font-sans text-muted-foreground text-[15px]'
          >
            {keepUnits(line)}
          </Text>
          {/* Why Live slowed takes the line, so where they are follows it here, where there's room for both. */}
          {liveLine && whereLine ? (
            <Text accessibilityLabel={spokenLine(whereLine)} className='font-sans text-muted-foreground text-[15px]'>
              {keepUnits(whereLine)}
            </Text>
          ) : null}
          {/* How exact the spot is, small, under where they are (Nova, Dec 28: helpful, but quieter). */}
          {exact ? (
            <Text testID='person-page-exact' className='font-sans text-muted-foreground text-[13px]'>
              {exact}
            </Text>
          ) : null}
        </View>
        {onExplainLive ? (
          <Pressable
            testID='person-page-live-info'
            accessibilityRole='button'
            accessibilityLabel='What Live slowed means'
            onPress={onExplainLive}
            className='-mr-3 h-12 w-12 items-center justify-center rounded-full'
          >
            <InfoIcon size={20} color={muted} strokeWidth={2} />
          </Pressable>
        ) : null}
      </View>

      {updated ? (
        // The cards wrap onto two rows when larger text needs the width.
        <View className='flex-row flex-wrap gap-2.5'>
          <FactCard {...updated} dot={freshness === 'live' ? 'live' : freshness === 'gettingOld' ? 'stale' : undefined} />
          {close ? <FactCard {...close} /> : null}
        </View>
      ) : null}

      {freshness === 'break' ? (
        <Text className='font-sans text-muted-foreground px-1 text-[15px]'>
          While they take a break, you don&apos;t see where they are.
        </Text>
      ) : null}

      {/* Directions, then Alerts under it, full width and without the name: the page is already theirs (Nova, Dec 28,
          who expects more buttons under Directions later). Screen readers keep the name. */}
      <View className='gap-2.5'>
        {directions ? (
          <Button
            testID='person-directions'
            size='full'
            accessibilityLabel={directionsButton(name)}
            icon={<CarFront size={20} color={onPrimary} strokeWidth={2.2} />}
            onPress={openDirections}
          >
            Directions
          </Button>
        ) : null}
        {/* Their arrive and leave alerts (src/app/alerts/[uid].tsx), on their page so they're found where people look (#1722). */}
        <Button
          testID='person-alerts'
          variant='outline'
          size='full'
          accessibilityLabel={`Alerts about ${shownName}`}
          icon={<Bell size={20} color={ink} strokeWidth={2.2} />}
          onPress={() => router.push({ pathname: '/alerts/[uid]', params: { uid } })}
        >
          Alerts
        </Button>
        {/* Ask how they are (#1679): only their own tap on the answer shares anything. */}
        <CheckInAsk uid={uid} name={shownName} />
      </View>

      {/* "{name}'s day" (day history, #1607) goes here, under Alerts, once others can see it. */}

      <Pressable
        testID='person-block'
        accessibilityRole='button'
        accessibilityLabel={blockRow.spoken}
        onPress={blockRow.onPress}
        className='min-h-12 flex-row items-center justify-center gap-2 self-center px-4 py-2 active:opacity-70'
      >
        <Shield size={18} color={muted} strokeWidth={2} />
        <Text className='font-sans-bold text-muted-foreground shrink text-[15px]'>{blockRow.label}</Text>
      </Pressable>
    </View>
  );
}
