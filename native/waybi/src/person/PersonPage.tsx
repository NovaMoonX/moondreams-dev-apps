import { Button } from '@moondreams/native-ui';
import { Clock, InfoIcon, Shield, Smartphone } from 'lucide-react-native';
import { router } from 'expo-router';
import { type ReactNode, useEffect } from 'react';
import {
  AccessibilityInfo,
  Linking,
  Platform,
  Pressable,
  Text,
  View,
} from 'react-native';
import { useCSSVariable } from 'uniwind';

import { BackButton } from '@/circles/parts';
import { SavingIcon } from '@/components/SavingMark';
import {
  PersonAvatar,
  personLine,
  spokenLine,
  UNNAMED,
} from '@/components/PersonRow';
import type { FromSpot } from '@/data/alertsModel';
import { formatSeenAt } from '@/data/clock';
import { formatAge } from '@/data/freshness';
import { CheckInAsk } from '@/checkIn/CheckInAsk';
import { useShowError } from '@/debug/DebugDetails';
import { directionsFrom } from '@/lib/directions';
import { formatDistance, type Units } from '@/lib/units';
import { openInMapsAction } from '@/map/openInMaps';
import { type PlaceNow } from '@/person/bellModel';
import { AlertsBell } from '@/person/AlertsBell';
import { DirectionsIcon } from '@/person/DirectionsIcon';
import { keepUnits, type PersonStatus } from '@/person/personLine';
import {
  closeFact,
  directionsButton,
  type MySpot,
  updatedFact,
} from '@/person/personSummary';
import type { StoredPhoto } from '@/photos/photoModel';

type Props = PersonStatus & {
  uid: string;
  name: string | null;
  photo: StoredPhoto | null;
  spot: { lat: number; lon: number; accuracyM: number } | null;
  /** The circle's place they're at, the one the line under their name says; null anywhere else. */
  place: PlaceNow | null;
  /** Where they are when it isn't a place yet and could be one (src/person/bellModel.ts, `somewhereNew`). */
  somewhere: FromSpot | null;
  /** Meters from the viewer's own spot; null when this phone has sent none lately. */
  metersAway: number | null;
  mySpot: MySpot;
  units: Units;
  /** Now in the server's time, so ages match `spotMs`. */
  nowMs: number;
  /** Their power saving is on, as far as their phone last said. */
  saving: boolean;
  /** That ended with no newer spot (`mayNeedOpening`, src/data/saverMark.ts). */
  mayNeedOpening: boolean;
  onBack: () => void;
  /** Offered while their Live is slowed: says what that means. */
  onExplainLive?: () => void;
  /** The quiet last row, which opens the sheet to block them (src/blocks/PersonSheet.tsx). */
  blockRow: { label: string; spoken: string; onPress: () => void };
};

/** One of the two cards under the name: a small label over a bold value, read aloud as one. */
function FactCard({
  label,
  value,
  dot,
}: {
  label: string;
  value: string;
  dot?: 'live' | 'stale';
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${value}`}
      className='bg-muted min-w-[140px] flex-1 rounded-[18px] px-3.5 py-3'
    >
      <Text className='font-sans-bold text-muted-foreground text-[13px]'>
        {label}
      </Text>
      <View className='flex-row items-center gap-2'>
        {dot ? (
          <View
            className={`h-[9px] w-[9px] rounded-full ${dot === 'live' ? 'bg-live' : 'bg-stale'}`}
          />
        ) : null}
        <Text className='font-sans-extrabold text-foreground shrink text-lg'>
          {value}
        </Text>
      </View>
    </View>
  );
}

/** About their phone, under the facts: a sign, what's so, and what that means or what would help. */
function PhoneCard({
  testID,
  icon,
  title,
  body,
}: {
  testID: string;
  icon: ReactNode;
  title: string;
  body: string;
}) {
  return (
    <View
      testID={testID}
      accessible
      className='bg-muted flex-row items-center gap-3 rounded-[20px] px-4 py-3'
    >
      <View className='bg-secondary h-10 w-10 items-center justify-center rounded-full'>
        {icon}
      </View>
      <View className='min-w-0 flex-1'>
        <Text className='font-sans-extrabold text-foreground text-base'>
          {title}
        </Text>
        <Text className='text-muted-foreground font-sans text-sm'>{body}</Text>
      </View>
    </View>
  );
}

/**
 * Why their spot may be behind, in words for now, never the past (Nova, Dec 29), and what brings it back, so someone who
 * needs to know can tell them. A phone that keeps sending through power saving only gets the softer line.
 */
function SavingCard({ isOld }: { isOld: boolean }) {
  const ink = String(useCSSVariable('--color-secondary-foreground') ?? '');
  return (
    <PhoneCard
      testID='person-saving'
      icon={<SavingIcon size={22} color={ink} />}
      title='Power saving is on'
      body={
        isOld
          ? 'Their spot may not update until they open Waybi.'
          : 'Their spot may update less often.'
      }
    />
  );
}

/**
 * Once the power saving mark has ended with no newer spot. True for a phone that stopped Waybi and for one with no
 * signal, so it names neither. Words only, no share button: people tell each other themselves (Nova, Dec 29).
 */
function AskToOpenCard() {
  const ink = String(useCSSVariable('--color-secondary-foreground') ?? '');
  return (
    <PhoneCard
      testID='person-may-be-paused'
      icon={<Smartphone size={20} color={ink} strokeWidth={2} />}
      title='Sharing may be paused'
      body='Ask them to open Waybi.'
    />
  );
}

/**
 * A person's page (#1602; canvas boards ScreenPerson and DarkPerson): who they are, where, how fresh and how close, and
 * what you can do. The layout is Nova's pick of Dec 29 (third of three, with the bell in the corner). It takes the place of the list in the map's own sheet, so the map stays live above it and
 * everything it says comes from the same reading as their row and pin (src/app/(tabs)/map.tsx).
 */
export function PersonPage({
  uid,
  name,
  photo,
  spot,
  place,
  somewhere,
  metersAway,
  mySpot,
  units,
  nowMs,
  saving,
  mayNeedOpening,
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
  const line = personLine(status, nowMs);
  const age = spotMs === null ? '' : formatAge(spotMs, nowMs);
  const updated = spotMs === null ? null : updatedFact(freshness, age);
  const close = closeFact(
    {
      meters: metersAway,
      accuracyM: spot?.accuracyM ?? null,
      freshness,
      mine: mySpot,
    },
    (meters) => formatDistance(meters, units),
  );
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
        <View
          accessibilityElementsHidden
          importantForAccessibility='no-hide-descendants'
        >
          <PersonAvatar
            uid={uid}
            name={name}
            freshness={freshness}
            saving={saving}
            photo={photo}
          />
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
          {/* While Live is slowed the line says why, and a tap on it says what that means. */}
          <Pressable
            testID={onExplainLive ? 'person-page-live-info' : undefined}
            disabled={!onExplainLive}
            accessible={onExplainLive !== undefined}
            accessibilityRole={onExplainLive ? 'button' : undefined}
            accessibilityLabel={
              onExplainLive ? `${spokenLine(line)}. What this means` : undefined
            }
            hitSlop={{ top: 10, bottom: 14 }}
            onPress={onExplainLive}
            className='flex-row items-center gap-1.5 self-start active:opacity-70'
          >
            <Text
              testID='person-page-line'
              accessibilityLabel={spokenLine(line)}
              className='text-muted-foreground shrink font-sans text-[15px]'
            >
              {keepUnits(line)}
            </Text>
            {onExplainLive ? (
              <InfoIcon size={18} color={muted} strokeWidth={2} />
            ) : null}
          </Pressable>
          {/* Why Live slowed takes the line, so where they are follows it here, where there's room for both. */}
          {liveLine && whereLine ? (
            <Text
              accessibilityLabel={spokenLine(whereLine)}
              className='text-muted-foreground font-sans text-[15px]'
            >
              {keepUnits(whereLine)}
            </Text>
          ) : null}
        </View>
        <AlertsBell
          uid={uid}
          name={shownName}
          freshness={freshness}
          place={place}
          somewhere={somewhere}
          seesSpot={spot !== null}
        />
      </View>

      {updated ? (
        // The cards wrap onto two rows when larger text needs the width.
        <View className='flex-row flex-wrap gap-2.5'>
          <FactCard
            {...updated}
            dot={
              freshness === 'live'
                ? 'live'
                : freshness === 'gettingOld'
                  ? 'stale'
                  : undefined
            }
          />
          {close ? <FactCard {...close} /> : null}
        </View>
      ) : null}

      {/* A Live that slowed for it already says so in the line above. */}
      {saving && !liveLine ? (
        <SavingCard isOld={freshness === 'lastKnown'} />
      ) : mayNeedOpening ? (
        <AskToOpenCard />
      ) : null}

      {/* What you can do now shares a row and wraps when larger text needs it (Nova, Dec 29: not every button needs the
          full width). Without the name, since the page is already theirs; screen readers keep it. */}
      <CheckInAsk
        uid={uid}
        name={shownName}
        beside={
          directions ? (
            <Button
              testID='person-directions'
              size='half'
              accessibilityLabel={directionsButton(name)}
              icon={<DirectionsIcon color={onPrimary} />}
              onPress={openDirections}
            >
              Directions
            </Button>
          ) : null
        }
      />

      {/* Their day (plan.md, drawing 1): open to anyone in a circle together. If they haven't shared it, the day screen
          says so and offers to ask. Half width, like the other buttons here. Without the name, since the page is already theirs; screen readers keep it. */}
      <View className='flex-row'>
        <Button
          testID='person-their-day'
          size='half'
          variant='outline'
          accessibilityLabel={`${shownName}'s day`}
          icon={<Clock size={18} color={muted} strokeWidth={2} />}
          onPress={() =>
            router.push({ pathname: '/day/[uid]', params: { uid } })
          }
        >
          Their day
        </Button>
      </View>

      {/* Always the last thing on the page, whatever they share (Nova asked, Dec 29). */}
      <Pressable
        testID='person-block'
        accessibilityRole='button'
        accessibilityLabel={blockRow.spoken}
        onPress={blockRow.onPress}
        className='min-h-12 flex-row items-center justify-center gap-2 self-center px-4 py-2 active:opacity-70'
      >
        <Shield size={18} color={muted} strokeWidth={2} />
        <Text className='font-sans-bold text-muted-foreground shrink text-[15px]'>
          {blockRow.label}
        </Text>
      </Pressable>
    </View>
  );
}
