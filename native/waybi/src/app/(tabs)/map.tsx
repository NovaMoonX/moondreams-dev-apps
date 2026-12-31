import BottomSheet, { BottomSheetFlatList, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import {
  Camera,
  type CameraRef,
  Layer,
  type LayerSpecification,
  Map,
  type StyleSpecification,
  ViewAnnotation,
  type MapRef,
} from '@maplibre/maplibre-react-native';
import { Button, READABLE_WIDTH, Screen, ScrollFade, Sheet, useScrollFade, useToast } from '@moondreams/native-ui';
import { router, useFocusEffect, useIsFocused, useNavigation } from 'expo-router';
import { type ComponentRef, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, BackHandler, Linking, PixelRatio, Pressable, StyleSheet, Text, useColorScheme, useWindowDimensions, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  useReducedMotion,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { useCSSVariable } from 'uniwind';

import { AccountButton } from '@/account/AccountButton';
import { useAccountCheckSettled } from '@/account/useAccountGone';
import { useAuth } from '@/auth/AuthProvider';
import { asSeen, pageRowLabel, type SheetCircle, splitBlocked } from '@/blocks/blockModel';
import { BlockedRow } from '@/blocks/BlockedRow';
import { usePersonSheet } from '@/blocks/PersonSheet';
import { PersonAvatar, PersonRow, UNNAMED } from '@/components/PersonRow';
import { useMyBlocks } from '@/data/blocks';
import { memberChangesAt, memberShows, showsSpot } from '@/data/breakTimes';
import { memberName } from '@/data/circles';
import { type Freshness, nextChangeAtMs, type Pace, personFreshness, readFreshness, readPace, spotTimeMs } from '@/data/freshness';
import { useNoSignal } from '@/data/connection';
import { lastSaverWord, mayNeedOpening } from '@/data/saverMark';
import { useGrants } from '@/data/grants';
import { isRefusal, watchPatiently } from '@/data/patientWatch';
import { peopleCount } from '@/data/peopleLine';
import { useCirclePhotos, useMyPhoto } from '@/data/photos';
import {
  type CircleMember,
  type CircleMeta,
  watchCircleMembers,
  watchCircleMeta,
  watchMyCircleIds,
} from '@/data/sharing';
import { type LiveSpot, SAVER_MARK_MS, saverOn, watchLiveSpot, watchServerTimeOffset } from '@/data/spots';
import { useShowError } from '@/debug/DebugDetails';
import { liveDetail, pinLook, readLiveDot, readsFor } from '@/live/liveDot';
import { useInFront } from '@/lib/useInFront';
import { useUnits } from '@/lib/useUnits';
import { SLOWED_EXPLAINER, viewerPausedLine } from '@/live/liveCopy';
import { MyLiveCard, MyLiveSheet, useMyLiveSheet } from '@/live/LiveSlowed';
import { closeMyLive, useMyLive } from '@/live/myLiveStore';
import { CircleButton, CirclePicker } from '@/map/CircleSwitcher';
import { cameraFrame, FRAME_START, framePadding, type FrameSpot, middleSheetHeight, nextFrameStep, offersEveryone, whoToFrame } from '@/map/frame';
import { LiveDotPin } from '@/map/LiveDotPin';
import { pickMySpot } from '@/map/mySpotPick';
import { useMyFix } from '@/map/useMyFix';
import {
  type Box,
  faceOrder,
  intoView,
  openByZoom,
  PIN_TOUCH_PT,
  type Pile,
  type PilePin,
  pilesAt,
  pileTap,
  pinsClear,
  PLACE_NAME_PT,
  ringSpots,
  stillOpen,
  worldPoint,
} from '@/map/pinPiles';
import { OpenInMapsSheet } from '@/map/OpenInMapsSheet';
import { formatSpeed, MARK_TUCK_PT, markAbove, markHeight, sharedSpeed, speedOf, spokenSpeed } from '@/map/speedMark';
import { SpeedMark } from '@/map/SpeedMark';
import {
  boundaryLayers,
  CONTINENT_SOURCE,
  continentSource,
  highwayLayer,
  nameIn,
  phoneMapLanguage,
  placeNameLayers,
  PLACES_MIN_ZOOM,
} from '@/map/bearings';
import { useDevLook } from '@/map/devLook';
import { storeLabelLayer } from '@/map/storeLabels';
import { useLiveRecords } from '@/map/useLiveRecords';
import { MAP_TILES_URL, mapDataAt, useCirclePlaces, useWhereNames, type WhereAsk } from '@/map/useWhereNames';
import { isMoving, type LatLon, metersBetween, placeAt, ROUGH_M, type WhereAccess, whereLine } from '@/map/whereLine';
import { somewhereNew } from '@/person/bellModel';
import { PersonPage } from '@/person/PersonPage';
import { useMyLivePause } from '@/live/useMyLivePause';
import { useReceivedLog } from '@/tracking/useReceivedLog';
import { YouInGroup, YouRow } from '@/map/YouRow';
import { PermissionNudges } from '@/permissions/PermissionNudges';
import { RequiredBanner, useRequiredBanner } from '@/permissions/RequiredBanner';
import { NewsCard } from '@/news/NewsCard';
import { useNewsCard } from '@/news/news';
import { type Area, type EdgeMarker, edgeMarkers, pillCenter, visibleArea } from '@/map/edgeMarkers';
import { FacesPill } from '@/map/FacesPill';
import { GroupPage } from '@/map/GroupPage';
import { groupShape, groupTitle, PIN_REACH, type Reach, reachOf } from '@/map/groupShape';
import { MyPin } from '@/map/MyPin';
import { pinPhotoState, useMapReadyForPins, usePhotosReady } from '@/map/photoReady';
import { RefreshingPin } from '@/map/pinRefresh';
import { NewPlaceCard, StayCard, usePlaceOffers } from '@/places/PlaceSuggestionCards';
import { PowerSavingCard, PowerSavingSheet } from '@/sharingGap/PowerSaving';
import { SharingGapCard } from '@/sharingGap/SharingGapCard';
import { useSharingGap } from '@/sharingGap/useSharingGap';
import { useTrialStay } from '@/places/trialStay';
import { PlacesOnMap } from '@/places/PlacesOnMap';
import { PlaceIcon, PlaceTab } from '@/places/parts';
import { mapPlacesFor, placeHolding, type VisiblePlace } from '@/places/placeModel';
import { DRAW_RANK, drawOrder, labelBelow } from '@/map/drawOrder';
import { usePlaces } from '@/places/usePlaces';
import { ReportButton } from '@/reports/ReportButton';

// The map home (canvas boards ScreenMap and DarkMap): the circle on show, everyone in it you can see as an avatar
// at their spot, and a sheet listing them with how fresh each spot is (src/data/freshness.ts), redrawn whenever what
// a spot shows next changes. A tap on someone, in the list or on the map, opens their page in that sheet, in the
// list's place (src/person/PersonPage.tsx), so the map above stays live and shows them. Nothing here listens or ticks
// while the map is out of sight, since the tracking service keeps the app running in the background. Tiles and
// attribution: docs/decisions/2026-12-21-waybi-map.md.

const TILES_URL = MAP_TILES_URL;
const GLYPHS_URL = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
const COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';
/** The phone's language for the map's names, read once. */
const MAP_LANGUAGE = phoneMapLanguage();
const PERSON_ZOOM = 15;
const INITIAL_ZOOM = 2.5;
/** Each opened pile person's button: at least 48pt to tap, and the ring keeps their centers 50pt apart. */
const OPEN_BUTTON_PT = 48;
/** When a tap came in; only ever called from a tap handler. */
const tapTime = () => Date.now();
/** Your own pin's id among the piles; a person's id is their uid, which is never this. */
const ME = 'me';
/** "Kai, Sam and you". */
const listNames = (names: string[]) =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
/** The viewer's own spot among the names looked up, for their town; never a person's id, which has no colon. */
const VIEWER_KEY = 'viewer:me';
/** How long framing waits for a slow spot once the first has come in, before framing what it has. */
const FRAME_WAIT_MS = 1500;
/** Dev probe: a map at this zoom or closer shows a circle, not the whole country (about 3). Read by map-open.yaml. */
const FRAMED_MIN_ZOOM = 9;
/** The list folded down, at the canvas's height, and opened up; the map keeps its people above the first two. */
const SNAPS = [0.22, 0.52, 0.9];
const SNAP_POINTS = SNAPS.map((share) => `${share * 100}%`);
/** A redraw waits at least this long, and at most this long (a day's change in the clock words, at the latest). */
const MIN_WAIT_MS = 1000;
const MAX_WAIT_MS = 60 * 60 * 1000;
/** A spot is read again this long after a break ends, once the server's own clock has passed the end too. */
const BREAK_GRACE_MS = 5000;
/** The credit and Center on me ride this far above the sheet; they fade out before reaching the top controls. */
const RIDE_HEIGHT = 56;
/** The part of RIDE_HEIGHT that is the gap under them (Center on me is 44). */
const RIDE_GAP = 12;
/** Where the top controls end, with a little room, until they are laid out. */
const TOP_CONTROLS_BOTTOM = 12 + 44 + 8;
/** How far under the top of the map the top controls start. */
const TOP_ROW = 10;
/** Where the round buttons down the right side end, with a little room, until they are laid out. */
const SIDE_BUTTONS_BOTTOM = 176;
/** The new-place card keeps clear of the round buttons: their 44, the 16 to the edge and a 12 gap. */
const CARD_CLEAR_RIGHT = 16 + 44 + 12;
const TOP_SNAP = SNAPS.length - 1;
/** How far the edge arrow's middle sits past the pill's side: its base (9pt long) just meets the pill. */
const ARROW_TOUCH_PT = 3;
/** The What's new card's height until it is laid out, its gap above the sheet, and the row's gap above it. */
const NEWS_HEIGHT = 66;
const NEWS_ABOVE_SHEET = 10;
const NEWS_ROW_GAP = 8;

type MapColors = { land: string; water: string; park: string; road: string; label: string; halo: string; building: string };

/** OpenStreetMap's data (OpenMapTiles layers, served by OpenFreeMap) in the canvas's calm map colours. */
function mapLayers(c: MapColors): LayerSpecification[] {
  const roadWidth = (base: number) =>
    ['interpolate', ['exponential', 1.5], ['zoom'], 8, base * 0.3, 14, base * 2, 18, base * 10] as never;
  return [
      { id: 'land', type: 'background', paint: { 'background-color': c.land } },
      {
        id: 'park',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['grass', 'wood']]],
        paint: { 'fill-color': c.park },
      },
      { id: 'parks', type: 'fill', source: 'openmaptiles', 'source-layer': 'park', paint: { 'fill-color': c.park } },
      { id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', paint: { 'fill-color': c.water } },
      {
        id: 'waterway',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'waterway',
        paint: { 'line-color': c.water, 'line-width': 2 },
      },
      // Country and state lines under the roads and every name (src/map/bearings.ts).
      ...(boundaryLayers({ label: c.label, halo: c.halo }) as LayerSpecification[]),
      highwayLayer({ label: c.label, halo: c.halo }) as LayerSpecification,
      {
        id: 'building',
        type: 'fill',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 14,
        paint: { 'fill-color': c.building },
      },
      {
        id: 'minor-road',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'track']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': c.road, 'line-width': roadWidth(0.8) },
      },
      {
        id: 'main-road',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': c.road, 'line-width': roadWidth(1.4) },
      },
      // Under road and place names, so those win where labels would overlap.
      storeLabelLayer({ label: c.label, halo: c.halo }) as StyleSpecification['layers'][number],
      {
        id: 'road-name',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'transportation_name',
        minzoom: 14,
        layout: {
          'symbol-placement': 'line',
          'text-field': nameIn(MAP_LANGUAGE) as never,
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
        },
        paint: { 'text-color': c.label, 'text-halo-color': c.halo, 'text-halo-width': 1.5 },
      },
      // Names by zoom: countries far out, then states, cities, towns and neighbourhoods (src/map/bearings.ts).
      ...(placeNameLayers({ label: c.label, halo: c.halo }, MAP_LANGUAGE) as LayerSpecification[]),
  ];
}

/**
 * The style the map loads once. A light/dark switch never sends a new one: on Android that rebuilds the style, and
 * every pin (drawn into the style as a picture) is lost with it, since the pins only draw their picture again when
 * their size changes. The colours follow the theme through `<Layer>` children with the same ids instead, which repaint
 * the loaded layers in place (docs/decisions/2026-12-21-waybi-map.md, "Light and dark").
 */
function mapStyle(c: MapColors): StyleSpecification {
  return { version: 8, glyphs: GLYPHS_URL, sources: { openmaptiles: { type: 'vector', url: TILES_URL }, [CONTINENT_SOURCE]: continentSource() as never }, layers: mapLayers(c) };
}

/** This phone's time, moved on whenever the app comes back to the front or the map tab is picked again. */
function useNow(): [number, () => void] {
  const navigation = useNavigation();
  const [now, setNow] = useState(() => Date.now());
  const refresh = useCallback(() => setNow(Date.now()), []);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    const stopFocus = navigation.addListener('focus', refresh);
    return () => {
      subscription.remove();
      stopFocus();
    };
  }, [navigation, refresh]);
  return [now, refresh];
}

/** Moves the clock on after `waitMs`, while the map is in front; nothing ticks in the background. */
function useRedrawAfter(waitMs: number | null, inFront: boolean, now: number, refresh: () => void) {
  useEffect(() => {
    if (!inFront || waitMs === null) return;
    const timer = setTimeout(refresh, Math.min(Math.max(waitMs, MIN_WAIT_MS), MAX_WAIT_MS));
    return () => clearTimeout(timer);
  }, [waitMs, inFront, now, refresh]);
}

/** How far the server's clock is ahead of this phone's, so ages are counted in the server's time. */
function useServerOffset(inFront: boolean): number {
  const showError = useShowError();
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    if (!inFront) return;
    return watchServerTimeOffset(setOffset, (error) => showError("Couldn't check the time with Waybi.", error));
  }, [inFront, showError]);
  return offset;
}

type CircleView = { cid: string; meta: CircleMeta | null; members: CircleMember[] };
type Circles = { loaded: boolean; failed: boolean; list: CircleView[]; retry: () => void };
type Failures = Record<string, true>;

const failedOn = (key: string) => (all: Failures): Failures => (key in all ? all : { ...all, [key]: true });
const settledOn = (key: string) => (all: Failures): Failures =>
  key in all ? Object.fromEntries(Object.entries(all).filter(([other]) => other !== key)) : all;

/** The circles the signed-in person is in, each with its name and members, as they change while the map is up. */
function useCircles(uid: string | null, inFront: boolean): Circles {
  const showError = useShowError();
  const [cids, setCids] = useState<{ uid: string; ids: string[] } | null>(null);
  const [metas, setMetas] = useState<Record<string, CircleMeta | null>>({});
  const [members, setMembers] = useState<Record<string, CircleMember[]>>({});
  const [failures, setFailures] = useState<Failures>({});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (uid === null || !inFront) return;
    return watchMyCircleIds(
      uid,
      (ids) => {
        setCids({ uid, ids: [...ids].sort() });
        setFailures(settledOn('ids'));
      },
      (error) => {
        setFailures(failedOn('ids'));
        showError("Couldn't load your circles.", error);
      },
    );
  }, [uid, inFront, attempt, showError]);

  const ids = cids !== null && cids.uid === uid ? cids.ids : null;
  const idsKey = ids?.join(',') ?? '';
  useEffect(() => {
    if (idsKey === '' || !inFront) return;
    const stops = idsKey.split(',').flatMap((cid) => [
      // Patient, as the spots are: being taken out of a circle refuses its reads a moment before the list of
      // circles drops it, and that list's change stops this watch before anyone is told.
      watchPatiently<CircleMeta | null>(
        (onValue, onError) => watchCircleMeta(cid, onValue, onError),
        (meta) => {
          setMetas((all) => ({ ...all, [cid]: meta }));
          setFailures(settledOn(`meta:${cid}`));
        },
        (error) => {
          setFailures(failedOn(`meta:${cid}`));
          showError("Couldn't load one of your circles.", error);
        },
      ),
      watchPatiently<CircleMember[]>(
        (onValue, onError) => watchCircleMembers(cid, onValue, onError),
        (list) => {
          setMembers((all) => ({ ...all, [cid]: list }));
          setFailures(settledOn(`members:${cid}`));
        },
        (error) => {
          setFailures(failedOn(`members:${cid}`));
          showError("Couldn't load who's in one of your circles.", error);
        },
      ),
    ]);
    return () => stops.forEach((stop) => stop());
  }, [idsKey, inFront, attempt, showError]);

  const list = useMemo(
    () =>
      (ids ?? [])
        .filter((cid) => cid in members)
        .map((cid) => ({ cid, meta: metas[cid] ?? null, members: members[cid] }))
        .sort((a, b) => (a.meta?.name ?? '').localeCompare(b.meta?.name ?? '')),
    [ids, metas, members],
  );
  const failed = Object.keys(failures).some((key) => key === 'ids' || (ids ?? []).includes(key.split(':')[1]));
  const retry = useCallback(() => {
    setFailures({});
    setAttempt((count) => count + 1);
  }, []);
  return { loaded: ids !== null && list.length === ids.length, failed, list, retry };
}

/** `refused`: the rules said no to the end, which shows as Hidden and never as an error (src/blocks/blockModel.ts). */
type SpotRead = { spot: LiveSpot | null; failed: boolean; refused?: boolean };

/**
 * The newest spot of each person listed, as it changes while the map is up. A refused read is tried again at 2, 5
 * and 15 seconds (a grant the server hasn't written yet); one still refused then shows as Hidden, and any other failure
 * is reported, once per person.
 */
function useSpots(uids: string[], describe: (uid: string) => string, inFront: boolean): Record<string, SpotRead> {
  const showError = useShowError();
  const [reads, setReads] = useState<Record<string, SpotRead>>({});
  const describeRef = useRef(describe);
  useEffect(() => {
    describeRef.current = describe;
  });
  const key = [...uids].sort().join(',');

  useEffect(() => {
    if (key === '' || !inFront) return;
    const stops = key.split(',').map((uid) =>
      watchPatiently<LiveSpot | null>(
        (onValue, onError) => watchLiveSpot(uid, onValue, onError),
        (spot) => setReads((all) => ({ ...all, [uid]: { spot, failed: false } })),
        (error) => {
          const refused = isRefusal(error);
          setReads((all) => ({ ...all, [uid]: { spot: null, failed: !refused, refused } }));
          if (refused) return;
          showError(`Couldn't load ${describeRef.current(uid)}'s spot on the map.`, error);
        },
      ),
    );
    return () => stops.forEach((stop) => stop());
  }, [key, inFront, showError]);

  return reads;
}

/** A member's name as the circle stores it from their sign-in; never an email address. */
function nameOf(member: CircleMember): string | null {
  const name = member.name?.trim() ?? '';
  return name !== '' && !name.includes('@') ? name : null;
}

type Person = {
  member: CircleMember;
  name: string | null;
  freshness: Freshness;
  spot: LiveSpot | null;
  /** When the spot was taken, in the server's time. */
  spotMs: number | null;
  loading: boolean;
  failed: boolean;
  /** For someone sharing Live with the viewer: why Live is slowed or paused. */
  liveLine: string | null;
  /** While **Live** shows and isn't paused: what they're doing ("On the move"), until their names are found. */
  liveActivity: string | null;
  /** How much of them this line may say (src/map/whereLine.ts). */
  access: WhereAccess;
  moving: boolean | null;
  speedMps: number | null;
  /** Where they are in words. */
  where: string | null;
  slowed: boolean;
  /** Their power saving is on, as far as their phone last said (`saverOn`, src/data/spots.ts). */
  saving: boolean;
  /** When that mark gives way to the clock with no newer spot. */
  savingUntilMs: number | null;
  /** That mark ended with no newer spot, so someone may need to ask them to open Waybi (src/data/saverMark.ts). */
  mayNeedOpening: boolean;
  /** When **Live** gives way to the spot's age. */
  liveUntilMs: number | null;
  /** How often their phone sends right now, which sets when **Last seen** shows (src/data/freshness.ts `readPace`). */
  pace: Pace;
  /** A still iPhone's own word that it sends again only once it moves (src/data/freshness.ts STILL_QUIET_MS). */
  stillQuiet: boolean;
};

/** What a screen reader says for a person's pin: their name, and Live or why it is slowed. */
const pinLabel = ({ name, freshness, slowed, saving, liveLine }: Person) =>
  [name ?? UNNAMED, freshness === 'live' ? 'Live' : null, slowed ? liveLine : saving ? 'power saving is on' : null].filter(Boolean).join(', ');

const AddPersonIcon = ({ color }: { color: string }) => (
  <Svg width={22} height={22} viewBox='0 0 24 24' fill='none' stroke={color} strokeWidth={2} strokeLinecap='round'>
    <Circle cx={10} cy={8} r={4} />
    <Path d='M3 20c1-4 4-6 7-6s6 2 7 6' />
    <Path d='M19 8v6M16 11h6' />
  </Svg>
);
/** Two people inside a frame, for See everyone. */
const EveryoneIcon = ({ color }: { color: string }) => (
  <Svg width={23} height={23} viewBox='0 0 24 24' fill='none' stroke={color} strokeWidth={1.9} strokeLinecap='round' strokeLinejoin='round'>
    <Path d='M2.5 7V4.5a2 2 0 0 1 2-2H7M17 2.5h2.5a2 2 0 0 1 2 2V7M21.5 17v2.5a2 2 0 0 1-2 2H17M7 21.5H4.5a2 2 0 0 1-2-2V17' />
    <Path d='M12.2 9a2.2 2.2 0 1 1-4.4 0a2.2 2.2 0 1 1 4.4 0M6 16.8a4 4 0 0 1 8 0M15 7.1a2.2 2.2 0 0 1 0 3.8M16.2 13.6a4 4 0 0 1 1.8 3.2' />
  </Svg>
);

const CenterIcon = ({ color }: { color: string }) => (
  <Svg width={22} height={22} viewBox='0 0 24 24' fill='none' stroke={color} strokeWidth={2} strokeLinecap='round'>
    <Circle cx={12} cy={12} r={6} />
    <Path d='M12 2v3M12 19v3M2 12h3M19 12h3' />
  </Svg>
);

/** The longest the map waits for the start-up account check before it starts anyway (a check that never comes back). */
const MAP_START_WAIT_MS = 5000;
/** A beat after the tab is ready, so a redirect or sign-out already under way lands before the map starts. */
const MAP_START_BEAT_MS = 250;

/**
 * Whether the MapLibre map may start: its tab focused, this run's first account check back (or `MAP_START_WAIT_MS`
 * gone by), and a beat after that. On a cold start into a deleted or leaving account the app signs out or
 * moves to Your account in its first second; a map that started then and was pulled down mid-start crashed MapLibre
 * (ConcurrentModificationException in MapView's onMapReady, CI on #1764). Once started it stays, so switching tabs
 * doesn't start it again.
 */
function useMapCanStart(uid: string | null): boolean {
  const isFocused = useIsFocused();
  const settled = useAccountCheckSettled(uid);
  const [waitedOut, setWaitedOut] = useState(false);
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (started || settled) return undefined;
    const timer = setTimeout(() => setWaitedOut(true), MAP_START_WAIT_MS);
    return () => clearTimeout(timer);
  }, [started, settled]);
  const ready = isFocused && (settled || waitedOut);
  useEffect(() => {
    if (started || !ready) return undefined;
    // InteractionManager is gone from React Native 0.88, so a short timer gives navigation that beat. A screen pulled
    // down first clears it, and the map never starts.
    const timer = setTimeout(() => setStarted(true), MAP_START_BEAT_MS);
    return () => clearTimeout(timer);
  }, [started, ready]);
  return started;
}

export default function MapHome() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const myPhoto = useMyPhoto(uid).photo;
  const banner = useRequiredBanner();
  const inFront = useInFront();
  const [nowMs, refreshNow] = useNow();
  const serverOffset = useServerOffset(inFront);
  const serverNow = nowMs + serverOffset;
  const { addToast } = useToast();
  const showError = useShowError();
  const circles = useCircles(uid, inFront);
  const [pickedCid, setPickedCid] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [explainingSlowed, setExplainingSlowed] = useState(false);
  // Whose page is open in the sheet, in the list's place.
  const [openUid, setOpenUid] = useState<string | null>(null);
  const [mapsFor, setMapsFor] = useState<{ uid: string; isOpen: boolean } | null>(null);
  const circle = circles.list.find(({ cid }) => cid === pickedCid) ?? circles.list[0] ?? null;
  const placesView = usePlaces(uid ?? '', { enabled: inFront });
  // Away from the map nothing is read, so the list empties; the pictures keep the last full list until the map has
  // read its places again, or MapLibre makes their annotations again and leaves a stray tap target (Android check).
  const [places, setPlaces] = useState(placesView.places);
  if (inFront && placesView.loaded && places !== placesView.places) setPlaces(placesView.places);
  // Photos of the people in the circle on show; anyone without one keeps their initial.
  const photos = useCirclePhotos(circle?.cid ?? null);
  const circleName = circle?.meta?.name ?? 'Your circle';
  // The signed-in person's own record in each circle, for the badge that says what each one sees of them.
  const switcherCircles = circles.list.map(({ cid, meta, members }) => ({
    cid,
    name: meta?.name ?? 'Your circle',
    named: meta !== null,
    members,
  }));
  const myRecords = circles.list.flatMap(({ members }) => members.filter((member) => member.uid === uid));
  const myPause = useMyLivePause(uid, inFront && myRecords.some((me) => readsFor(memberShows(me, serverNow)).live));
  const noSignal = useNoSignal(inFront);
  const shownCircle = switcherCircles.find(({ cid }) => cid === circle?.cid) ?? null;

  const everyoneElse = useMemo(
    () => (circle?.members ?? []).filter((member) => member.uid !== uid).sort((a, b) => a.joinedAt - b.joinedAt),
    [circle, uid],
  );
  // The people this person blocked go to the end of the list, off the map, with nothing of them read. Until the blocks
  // are read nobody's spot is asked for, so a blocked person's pin never flashes up; if they can't be, that's said.
  const { blocks, error: blocksError } = useMyBlocks(uid);
  useEffect(() => {
    if (blocksError) showError("Couldn't check who you blocked, so they may show here.", blocksError);
  }, [blocksError, showError]);
  const blocksRead = blocks !== null || blocksError !== null;
  const { seen, blocked } = useMemo(() => splitBlocked(everyoneElse, blocks ?? {}), [everyoneElse, blocks]);
  // Someone with no grant to this person shows as Hidden (`asSeen`), whatever their level says, and nobody's spot is
  // asked for before their grant is read.
  const grants = useGrants(uid, seen.map((member) => member.uid), inFront);
  const others = useMemo(() => seen.map((member) => asSeen(member, grants[member.uid])), [seen, grants]);
  // What the rules let this circle see of each member (`readsFor`), even where another circle shares more. Each is
  // read again a few seconds after a break ends.
  const afterGrace = (member: CircleMember) =>
    member.breakUntil === null || member.breakUntil + BREAK_GRACE_MS <= serverNow;
  const seesSpot = (member: CircleMember) => readsFor(memberShows(member, serverNow)).spot;
  const seesLive = (member: CircleMember) => readsFor(memberShows(member, serverNow)).live;
  const readsSpot = (member: CircleMember) => seesSpot(member) && afterGrace(member);
  const readsLive = (member: CircleMember) => seesLive(member) && afterGrace(member);
  const shares = (member: CircleMember) => blocksRead && grants[member.uid] === true;
  const watched = [
    ...(uid ? [uid] : []),
    ...others.filter((member) => shares(member) && readsSpot(member)).map((member) => member.uid),
  ];
  const liveWatched = others.filter((member) => shares(member) && readsLive(member)).map((member) => member.uid);
  const names = useMemo(() => Object.fromEntries(others.map((member) => [member.uid, nameOf(member)])), [others]);
  const reads = useSpots(watched, (id) => names[id] ?? 'someone', inFront);
  const liveReads = useLiveRecords(liveWatched, (id) => names[id] ?? 'someone', inFront, refreshNow);
  // Your own dot follows this phone's latest fix, not just the upload every few minutes (owner, Dec 23 drive).
  const myFix = useMyFix(inFront);
  const mySpot = uid ? pickMySpot(reads[uid]?.spot ?? null, myFix) : null;
  const trialStay = useTrialStay();
  // Two quiet place offers, on this phone only (src/places/PlaceSuggestionCards.tsx).
  const placeOffers = usePlaceOffers({
    uid,
    inFront,
    now: serverNow,
    mine: myRecords,
    places,
    here: mySpot ? { lat: mySpot.lat, lng: mySpot.lon } : null,
    blocked: blocksRead ? new Set(Object.keys(blocks ?? {})) : null,
    circleName: (cid) => switcherCircles.find((c) => c.cid === cid)?.name ?? 'your circle',
  });
  useReceivedLog(
    others.map((member) => ({ uid: member.uid, name: names[member.uid] ?? null, level: member.level })),
    reads,
    liveReads,
    serverOffset,
  );

  const units = useUnits();
  const circlePlaces = useCirclePlaces(circle?.cid ?? null, inFront);
  const unworded: Person[] = others.map((other) => {
    // The rules can shut a person out a moment, or longer, before the server takes the grant away.
    const refused =
      (readsSpot(other) && reads[other.uid]?.refused) || (readsLive(other) && liveReads[other.uid]?.refused);
    const member = refused && shares(other) ? asSeen(other, false) : other;
    const read = shares(member) && readsSpot(member) ? reads[member.uid] : undefined;
    const liveRead = shares(member) && readsLive(member) ? liveReads[member.uid] : undefined;
    const dot = readsLive(member)
      ? readLiveDot({ live: liveRead?.record ?? null, latest: read?.spot ?? null }, serverNow)
      : null;
    const spot = dot ? dot.spot : (read?.spot ?? null);
    const spotMs = spot ? spotTimeMs(spot) : null;
    // How long their phone may stay quiet before **Last seen** (owner, Dec 25): by what the viewer may already read.
    const pace = readPace({
      liveCurrent: dot?.current ?? false,
      liveMoving: dot?.moving ?? null,
      slowed: dot?.slowed ?? false,
      liveStopped: dot !== null && dot.pause !== null && !dot.slowed,
      spotMode: read?.spot?.mode ?? null,
    });
    // A still iPhone's own word, only while its latest spot is the one shown (not a newer Live record).
    const stillQuiet = !dot?.current && read?.spot?.stillQuiet === true;
    const byAge = personFreshness({ atMs: spotMs, breakUntil: member.breakUntil, isLiveLevel: false, pace, stillQuiet }, serverNow);
    const freshness = byAge !== 'break' && dot?.isLive ? 'live' : byAge;
    const onBreak = freshness === 'break';
    const sees = seesSpot(member) || seesLive(member);
    const shows = memberShows(member, serverNow);
    const access: WhereAccess =
      shows === 'live' || shows === 'spot' || shows === 'goLive' ? 'street' : shows === 'places' ? 'places' : 'none';
    const saverAtMs =
      onBreak || spot === null
        ? null
        : lastSaverWord(read?.spot ?? null, dot ? { current: dot.current, pause: dot.pause, atMs: spotMs } : null);
    const saving = spot !== null && saverOn({ ...spot, saverAtMs }, serverNow);
    // From then on nothing says power saving is on, a slowed Live's own line and badge included.
    const needsOpening = mayNeedOpening({ saverAtMs, saving, freshness, pause: dot?.pause ?? null });
    const pending = (seesSpot(member) && read === undefined) || (seesLive(member) && liveRead === undefined);
    return {
      member,
      name: names[member.uid] ?? null,
      freshness: sees || onBreak ? freshness : 'none',
      spot: onBreak ? null : spot,
      spotMs: onBreak ? null : spotMs,
      loading: sees && spot === null && pending,
      failed: spot === null && !pending && ((read?.failed ?? false) || (liveRead?.failed ?? false)),
      liveLine: dot && !onBreak && !needsOpening && dot.pause !== null ? liveDetail(dot, viewerPausedLine) : null,
      liveActivity: dot && !onBreak && dot.pause === null ? liveDetail(dot, viewerPausedLine) : null,
      access,
      moving: dot?.moving ?? null,
      speedMps: dot?.speedMps ?? null,
      where: null,
      slowed: !onBreak && !needsOpening && (dot?.slowed ?? false),
      saving,
      savingUntilMs: saving && saverAtMs !== null ? saverAtMs + SAVER_MARK_MS : null,
      mayNeedOpening: needsOpening,
      liveUntilMs: onBreak ? null : (dot?.liveUntilMs ?? null),
      pace,
      stillQuiet,
    };
  });
  // Where each person is in words, and the viewer's own town to word it from (#1791).
  const whereAsks: WhereAsk[] = [
    ...(mySpot ? [{ key: VIEWER_KEY, spot: mySpot, moving: false }] : []),
    // A pretend stay's spot, so its map data comes in for the place offer's rules (src/places/trialStay.ts).
    ...(trialStay ? [{ key: 'trial:stay', spot: { lat: trialStay.spot.lat, lon: trialStay.spot.lng }, moving: false }] : []),
    ...unworded.flatMap((person) =>
      person.spot && person.access === 'street'
        ? [{ key: person.member.uid, spot: person.spot, moving: isMoving(person) }]
        : [],
    ),
  ];
  const whereNames = useWhereNames(whereAsks, inFront);
  const whereOf = (person: Person) =>
    whereLine({
      access: person.access,
      spot: person.spot,
      accuracyM: person.spot?.accuracyM ?? null,
      freshness: person.freshness,
      moving: person.moving,
      speedMps: person.speedMps,
      names: whereNames[person.member.uid] ?? null,
      places: circlePlaces,
      atPlaceName: null,
      viewer: { spot: mySpot, town: whereNames[VIEWER_KEY]?.town ?? null },
      waiting: person.liveActivity,
    }) ?? person.liveActivity;
  // Only where they are, with nothing about you: the name of a spot that could become a place.
  const whereOnly = (person: Person) =>
    whereLine({
      access: person.access,
      spot: person.spot,
      accuracyM: person.spot?.accuracyM ?? null,
      freshness: 'recent',
      moving: false,
      speedMps: null,
      names: whereNames[person.member.uid] ?? null,
      viewer: { spot: null, town: whereNames[person.member.uid]?.town ?? null },
    });
  const people: Person[] = unworded.map((person) => ({
    ...person,
    where: whereOf(person),
  }));
  // You, at the bottom of the list: your own spot as your circles see it (Nova, Dec 24).
  const mySpotMs = mySpot ? spotTimeMs(mySpot) : null;
  const myFreshness = personFreshness({ atMs: mySpotMs, breakUntil: null, isLiveLevel: false }, serverNow);
  const myWhere = mySpot
    ? whereLine({
        access: 'street',
        spot: mySpot,
        freshness: myFreshness,
        moving: false,
        speedMps: null,
        names: whereNames[VIEWER_KEY] ?? null,
        places: circlePlaces,
        atPlaceName: null,
        // Worded from nowhere in particular, so it never says "Near you" about you.
        viewer: { spot: null, town: null },
        // Your own row speaks to you (Nova, Dec 25: it said "Finding where they are…").
        waiting: 'Finding where you are…',
      })
    : null;
  const pinned = people.filter((person) => person.spot !== null);
  // Someone who leaves the circle on show closes their own page: the list comes back without them.
  const openPerson = openUid === null ? null : (people.find((person) => person.member.uid === openUid) ?? null);
  if (openUid !== null && openPerson === null && circles.loaded) setOpenUid(null);
  // Your own spot, for how close they are on their page: left out once it's old, since you may be anywhere by then.
  const myPace = readPace({ liveCurrent: false, liveMoving: null, slowed: false, spotMode: mySpot?.mode ?? null });
  const myAge = { isLiveLevel: false, pace: myPace };
  const recentMySpot = readFreshness(mySpotMs, serverNow, myAge) === 'recent' ? mySpot : null;
  const mapsPerson = mapsFor === null ? null : (people.find((person) => person.member.uid === mapsFor.uid) ?? null);

  // The next moment anything on show changes: a spot's age or freshness, a break ending, or a spot read after it.
  const nextChange = Math.min(
    ...people.flatMap((person) =>
      person.spotMs === null ? [] : [nextChangeAtMs(person.spotMs, serverNow, { isLiveLevel: false, pace: person.pace, stillQuiet: person.stillQuiet })],
    ),
    ...people.flatMap((person) => (person.liveUntilMs === null ? [] : [person.liveUntilMs])),
    ...people.flatMap((person) => (person.savingUntilMs === null ? [] : [person.savingUntilMs])),
    ...(openPerson && mySpotMs !== null ? [nextChangeAtMs(mySpotMs, serverNow, myAge)] : []),
    ...others.flatMap(({ breakUntil }) =>
      breakUntil === null ? [] : [breakUntil, breakUntil + BREAK_GRACE_MS].filter((at) => at > serverNow),
    ),
    // Your own break or Go Live ending, in any circle, changes its badge.
    ...myRecords.flatMap((me) => memberChangesAt(me, serverNow) ?? []),
  );
  useRedrawAfter(Number.isFinite(nextChange) ? nextChange - serverNow : null, inFront, nowMs, refreshNow);

  const land = String(useCSSVariable('--color-land') ?? '');
  const water = String(useCSSVariable('--color-water') ?? '');
  const park = String(useCSSVariable('--color-park') ?? '');
  const road = String(useCSSVariable('--color-road') ?? '');
  const building = String(useCSSVariable('--color-muted') ?? '');
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const colors = useMemo(
    () => ({ land, water, park, road, building, label: muted, halo: land }),
    [land, water, park, road, building, muted],
  );
  const layers = useMemo(() => mapLayers(colors), [colors]);
  const [style] = useState(() => mapStyle(colors));
  const scheme = useColorScheme() ?? 'light';
  const surface = String(useCSSVariable('--color-popover') ?? '');
  const handle = String(useCSSVariable('--color-handle') ?? '');
  const ink = String(useCSSVariable('--color-foreground') ?? '');

  const camera = useRef<CameraRef>(null);
  const mapStarted = useMapCanStart(uid);
  const sheet = useRef<BottomSheet>(null);
  // The people list and a person's page fade at the bottom while there's more below.
  const { fade, scrollProps } = useScrollFade({ spare: styles.list.paddingBottom, of: openPerson?.member.uid });
  const [sheetIndex, setSheetIndex] = useState(1);
  const [areaHeight, setAreaHeight] = useState(0);
  // What's new, one small card just above the list, only in a circle: with no circle the list asks them to start one.
  // It steps aside while someone's page is open, and is back with the list.
  const newsFits = circle !== null && openPerson === null;
  // Sharing that stopped, and power saving now (Nova, Dec 29): the first takes the What's new card's place while it's up.
  const mineSent = uid ? (reads[uid]?.spot ?? null) : null;
  const gap = useSharingGap({
    inFront,
    sharesSpot: myRecords.length === 0 ? null : myRecords.some((me) => showsSpot(memberShows(me, serverNow))),
    sentMs: mineSent ? spotTimeMs(mineSent) : null,
    isBlocked: banner !== null,
  });
  const [explainingSaving, setExplainingSaving] = useState(false);
  const { live: myLive, isClosed: isMyLiveClosed } = useMyLive();
  const myLiveSheet = useMyLiveSheet();
  const gapShown = newsFits ? gap.phase : null;
  const newsShown = useNewsCard(inFront && newsFits && gapShown === null && sheetIndex < TOP_SNAP);
  const newsWaiting = newsFits && gapShown === null ? newsShown : null;
  const cardUp = gapShown !== null || newsWaiting !== null;
  const [newsHeight, setNewsHeight] = useState(NEWS_HEIGHT);
  // The list gives up the room the card takes, so the map, its people and the row above the card stay where they were.
  // RIDE_HEIGHT already holds the row's own gap above the sheet, which the card's takes the place of.
  const newsRoom = !cardUp ? 0 : newsHeight + NEWS_ROW_GAP + NEWS_ABOVE_SHEET - RIDE_GAP;
  const middleHeight = middleSheetHeight(areaHeight, SNAPS, newsRoom);
  const snapPoints = useMemo(
    () => (areaHeight === 0 || newsRoom === 0 ? SNAP_POINTS : [SNAP_POINTS[0], middleHeight, SNAP_POINTS[TOP_SNAP]]),
    [areaHeight, newsRoom, middleHeight],
  );
  /** How far the credit and Center on me stand above their usual place over the sheet, moving as the sheet does. */
  const rideLift = useSharedValue(0);
  useEffect(() => {
    rideLift.set(withTiming(newsRoom, { duration: 250 }));
  }, [rideLift, newsRoom]);
  // The map's size, so folding or unfolding the phone frames the circle again (below).
  const [mapSize, setMapSize] = useState({ width: 0, height: 0 });
  const [controlsBottom, setControlsBottom] = useState(TOP_CONTROLS_BOTTOM);
  // Center on me fades out before it reaches the round buttons above it.
  const [sideBottom, setSideBottom] = useState(SIDE_BUTTONS_BOTTOM);
  const centerFadeStart = sideBottom + RIDE_HEIGHT;
  // The credit is on the other side, so it only gives way to the circle button; the card is under both.
  // The new-place card sits under the top row, so the map keeps people clear of it too.
  const [newPlaceHeight, setNewPlaceHeight] = useState(0);
  const topCovered = controlsBottom + (placeOffers.newPlace ? newPlaceHeight + 8 : 0);
  const creditFadeStart = controlsBottom + RIDE_HEIGHT;
  const position = useSharedValue(0);
  const sheetAt = useSharedValue(1);
  const ridesOnSheet = useAnimatedStyle(() => ({
    transform: [{ translateY: position.value - rideLift.value }],
    opacity: interpolate(position.value - rideLift.value, [creditFadeStart, creditFadeStart + 48], [0, 1], Extrapolation.CLAMP),
  }));
  const clearsSheet = useAnimatedStyle(() => ({
    opacity: interpolate(position.value, [sideBottom, sideBottom + 32], [0, 1], Extrapolation.CLAMP),
  }));
  // Faded, it sits over the round buttons, so it lets their taps through. In a short window that's at the middle too.
  const sheetHeight = sheetIndex === 1 ? middleHeight : areaHeight * SNAPS[Math.min(Math.max(sheetIndex, 0), TOP_SNAP)];
  const centerIsClear = areaHeight === 0 || areaHeight - sheetHeight - newsRoom > centerFadeStart;
  const centerFades = useAnimatedStyle(() => ({
    opacity: interpolate(position.value - rideLift.value, [centerFadeStart, centerFadeStart + 48], [0, 1], Extrapolation.CLAMP),
  }));
  // See everyone is one step higher, so it fades that much sooner as the list comes up.
  const everyoneFades = useAnimatedStyle(() => ({
    opacity: interpolate(
      position.value - rideLift.value,
      [centerFadeStart + SIDE_STEP_PT, centerFadeStart + SIDE_STEP_PT + 24],
      [0, 1],
      Extrapolation.CLAMP,
    ),
  }));
  const newsRidesOnSheet = useAnimatedStyle(() => ({
    transform: [{ translateY: position.value }],
    opacity: interpolate(position.value - rideLift.value, [sideBottom, sideBottom + 48], [0, 1], Extrapolation.CLAMP),
  }));

  // Where the sheet rests, read from its index as it moves as well as from onAnimate and onChange: onChange alone
  // misses a drag from folded straight to the top, which left Back closing the app with the list opened up.
  useAnimatedReaction(
    () => {
      const snap = Math.round(sheetAt.value);
      return Math.abs(sheetAt.value - snap) < 0.01 ? snap : null;
    },
    (snap, before) => {
      if (snap !== null && snap >= 0 && snap !== before) scheduleOnRN(setSheetIndex, snap);
    },
  );
  const onSheetAnimate = (_from: number, to: number) => {
    if (to >= 0) setSheetIndex(to);
  };

  // How tall the people sheet is at a rest: the middle rest gives up the What's new card's room (middleHeight).
  const sheetHeightAt = useCallback(
    (index: number) => (index === 1 ? middleHeight : areaHeight * SNAPS[Math.min(Math.max(index, 0), TOP_SNAP)]),
    [areaHeight, middleHeight],
  );
  const paddingAt = useCallback(
    (index: number) =>
      framePadding({
        areaHeight,
        topCovered,
        bottomCovered: sheetHeightAt(index) + RIDE_HEIGHT + newsRoom,
      }),
    [areaHeight, topCovered, sheetHeightAt, newsRoom],
  );

  // Each circle is framed around everyone on show once its first spots are in, and again only if a slow spot adds
  // someone; once the person moves the map or taps someone, it stays where they put it.
  const [styleLoads, setStyleLoads] = useState(0);
  // Dev builds only: the map's zoom, so a screens flow can see that opening Waybi framed the circle.
  const [shownZoom, setShownZoom] = useState<number | null>(null);
  // Places show only from PLACES_MIN_ZOOM in; set as the camera settles, so it changes only when that line is crossed.
  const [placesInView, setPlacesInView] = useState(false);
  // The zoom on show, for the places that would touch someone's pin (src/places/placeOverlap.ts).
  const [placesZoom, setPlacesZoom] = useState(PLACES_MIN_ZOOM);
  // Who stands in which of the map's places: each person with the smallest place that holds them, whose own icon then
  // goes under their pin (owner's pick D, Dec 25). Nothing while the map is too far out to show places.
  const circleMapPlaces = mapPlacesFor(places, circle?.cid ?? null);
  const shownPlaces = placesInView ? circleMapPlaces : [];
  const placeOf = (spot: { lat: number; lon: number }) => placeHolding({ lat: spot.lat, lng: spot.lon }, shownPlaces);
  const myPlace = mySpot ? placeOf(mySpot) : null;
  // The person whose pin was tapped: their pin is drawn on top with the place they're at (owner's pick D, Dec 25).
  const [tappedUid, setTappedUid] = useState<string | null>(null);
  const frameState = useRef(FRAME_START);
  const touched = useRef<string | null>(null);
  const [waitedFor, setWaitedFor] = useState<string | null>(null);
  const frameFor = circle?.cid ?? null;
  // The others on show, not you (src/map/frame.ts whoToFrame); you only when nobody else is.
  const spotsToFrame: { uid: string; spot: FrameSpot }[] = whoToFrame(
    uid && mySpot ? { uid, spot: mySpot as FrameSpot } : null,
    pinned.map((person) => ({ uid: person.member.uid, spot: person.spot as LiveSpot })),
  );
  const holders = spotsToFrame.map((entry) => entry.uid).sort().join(',');
  const allRead =
    blocksRead &&
    seen.every((member) => member.uid in grants) &&
    watched.every((id) => id in reads) && liveWatched.every((id) => id in liveReads);
  const hasHolders = holders !== '';
  useEffect(() => {
    if (frameFor === null || !hasHolders || allRead || waitedFor === frameFor) return;
    const timer = setTimeout(() => setWaitedFor(frameFor), FRAME_WAIT_MS);
    return () => clearTimeout(timer);
  }, [frameFor, hasHolders, allRead, waitedFor]);
  const latestSpots = useRef(spotsToFrame);
  // Dev builds only: who the last frame was made around, so the pins clear check covers the framed pins only (a spot
  // that came in after the frame, far away, is off screen by design).
  const framedUids = useRef<Set<string>>(new Set());
  useEffect(() => {
    latestSpots.current = spotsToFrame;
  });
  useEffect(() => {
    // The camera exists only once the map has started; framing waits for it instead of being spent on nothing. It also
    // waits for the map's style to load: a camera move asked before then is dropped, and framing was already marked
    // done, so a quick open (spots read from the phone's cache) left the map on the whole country (Nova, Dec 25).
    if (areaHeight === 0 || !mapStarted || styleLoads === 0) return;
    const step = nextFrameStep(frameState.current, {
      cid: frameFor,
      holders,
      allRead,
      waited: waitedFor === frameFor,
      touched: touched.current === frameFor,
    });
    frameState.current = step.state;
    if (!step.frame) return;
    framedUids.current = new Set(latestSpots.current.map((entry) => entry.uid));
    const frame = cameraFrame(latestSpots.current.map((entry) => entry.spot), paddingAt(sheetIndex));
    if (frame?.kind === 'fit') camera.current?.fitBounds(frame.bounds, { padding: frame.padding, duration: 600 });
    else if (frame) camera.current?.flyTo({ center: frame.center, zoom: frame.zoom, padding: frame.padding, duration: 600 });
  }, [frameFor, holders, allRead, waitedFor, areaHeight, paddingAt, sheetIndex, mapStarted, styleLoads]);

  // Folding or unfolding a phone changes the map's size under a frame made for the old size, which can leave a pin
  // under the sheet or the map credit (Galaxy Fold folded, Dec 24). Unless the person has moved the map, the circle is
  // framed again for the new size.
  const framedSize = useRef<{ width: number; height: number } | null>(null);
  useEffect(() => {
    if (!mapStarted || mapSize.width === 0 || mapSize.height === 0) return;
    const before = framedSize.current;
    framedSize.current = mapSize;
    if (before === null) return;
    const changed = Math.abs(before.width - mapSize.width) > 40 || Math.abs(before.height - mapSize.height) > 40;
    if (!changed || !frameState.current.done || touched.current === frameFor) return;
    const frame = cameraFrame(latestSpots.current.map((entry) => entry.spot), paddingAt(sheetIndex));
    if (frame?.kind === 'fit') camera.current?.fitBounds(frame.bounds, { padding: frame.padding, duration: 0 });
    else if (frame) camera.current?.flyTo({ center: frame.center, zoom: frame.zoom, padding: frame.padding, duration: 0 });
  }, [mapSize, mapStarted, frameFor, paddingAt, sheetIndex]);

  // The last look a screens flow asked for, and a count that tells an old check of the map's data from the newest.
  const lastLook = useRef<{ lat: number; lon: number; zoom: number } | null>(null);
  const tilesCheck = useRef(0);
  // Development builds only: a screens flow moves the camera to a set zoom (waybi://dev/look, src/app/dev/look.tsx),
  // so the far, state, city and street views get their pictures too.
  useDevLook((look) => {
    touched.current = frameFor;
    lastLook.current = look;
    // With the sheet's padding, as every other move here, so the spot lands in the part of the map on show.
    camera.current?.jumpTo({ center: [look.lon, look.lat], zoom: look.zoom, padding: paddingAt(sheetIndex) });
  });

  const flyTo = useCallback(
    (spot: LatLon) => {
      touched.current = frameFor;
      camera.current?.flyTo({ center: [spot.lon, spot.lat], zoom: PERSON_ZOOM, padding: paddingAt(1), duration: 600 });
    },
    [frameFor, paddingAt],
  );

  // Pins that sit on top of each other share one pile pin (src/map/pinPiles.ts), worked out at the zoom on show.
  const [zoom, setZoom] = useState(INITIAL_ZOOM);
  // Counts the map's moves, so the opened pile's buttons are placed again after each one (mapRef.project).
  const [mapMoved, setMapMoved] = useState(0);
  const mapRef = useRef<MapRef>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const byUid: Record<string, Person> = Object.fromEntries(pinned.map((person) => [person.member.uid, person]));
  // A tap on a pile can reach the map under it too; that one mustn't close the pile it just opened.
  const justOpened = useRef(false);
  // Dev builds only: which took the last tap, the map or a pin, for the pin-piles flow's on-screen dump.
  const [lastPress, setLastPress] = useState('no press');
  const pressPin = (person: Person) => {
    // Someone in the opened group: everyone else there stays on the map, and Back returns to the group.
    if (!tapped?.ids.includes(person.member.uid)) setOpenKey(null);
    setTappedUid(person.member.uid);
    if (__DEV__) setLastPress(`pin ${person.name ?? person.member.uid} at ${tapTime() % 100000}`);
    openPage(person);
  };
  // Your own button in an opened pile takes its tap and leaves the pile open; you have no page of your own to open.
  const pressMe = () => {
    if (__DEV__) setLastPress(`pin me at ${tapTime() % 100000}`);
  };
  // How fast each person goes, on their picture (src/map/speedMark.ts). People sharing a pin show one speed, and only
  // when they all move at about the same one.
  const speedFor = (person: Person) => speedOf({ ...person, isMoving: isMoving(person) });
  const pileSpeed = (pile: Pile) =>
    sharedSpeed(
      pile.ids.filter((id) => id !== ME).map((id) => speedFor(byUid[id])),
      !pile.ids.includes(ME) ? 'absent' : myPace === 'moving' ? 'moving' : 'still',
    );
  const spokenFor = (mps: number | null) => (mps === null ? '' : `, going ${spokenSpeed(mps, units)}`);
  const pilePins: PilePin[] = [
    ...pinned.map((person) => {
      const spot = person.spot as LiveSpot;
      return { id: person.member.uid, lon: spot.lon, lat: spot.lat };
    }),
    ...(mySpot ? [{ id: ME, lon: mySpot.lon, lat: mySpot.lat }] : []),
  ];
  // Pins that were in a pile stay together a little longer (HOLD_PT), so a Live pin moving along the line between
  // together and apart doesn't make the pile split and join over and over.
  // Worked out once for each set of spots and zoom, from the piles before (React's pattern for state that follows what
  // was drawn), so a shape's own size can never have the map group people over and over.
  const groupedFor = `${zoom}:${pilePins.map((pin) => `${pin.id}@${pin.lon},${pin.lat}`).join('|')}`;
  const [grouped, setGrouped] = useState<{ for: string; piles: Pile[] }>({ for: '', piles: [] });
  const piles =
    grouped.for === groupedFor
      ? grouped.piles
      : pilesAt(pilePins, zoom, PIN_TOUCH_PT, grouped.piles.filter((pile) => pile.ids.length > 1).map((pile) => pile.key));
  if (grouped.for !== groupedFor) setGrouped({ for: groupedFor, piles });
  // Zoomed in far enough, every pile opens out by itself; zooming back out past the lower line closes them again
  // (openByZoom). A tap on a pile at the very same spot opens it at once, at any zoom.
  const [zoomOpen, setZoomOpen] = useState(false);
  const tapped = stillOpen(openKey, piles);
  // Once its people have gone their own ways it stays closed, even if they meet again.
  if (openKey !== null && tapped === null) setOpenKey(null);
  const openPiles = piles.filter((pile) => pile.ids.length > 1 && (zoomOpen || pile.key === tapped?.key));
  const isOpen = (pile: Pile) => openPiles.some((open) => open.key === pile.key);
  // The places a pile's people are in, the one most of them are in first. Each keeps its icon with them.
  const placesOf = (pile: Pile, among = shownPlaces): VisiblePlace[] => {
    const all = pile.ids.flatMap((id) => {
      const spot = id === ME ? mySpot : byUid[id].spot;
      const place = spot ? placeHolding({ lat: spot.lat, lng: spot.lon }, among) : null;
      return place ? [place] : [];
    });
    const count = (key: string) => all.filter((place) => place.key === key).length;
    return all.filter((place, i) => all.findIndex((other) => other.key === place.key) === i).sort((one, two) => count(two.key) - count(one.key));
  };
  // An opened group says its place however far out the map is.
  const middleOf = (pile: Pile): VisiblePlace | null => placesOf(pile, circleMapPlaces)[0] ?? null;
  // Places whose icon sits with people: under their pin or their group, or in the middle of an opened one. Every other
  // place draws its own, moved just clear of anyone in its way (src/places/placeOverlap.ts).
  const takenPlaces = new Set(piles.flatMap((pile) => (isOpen(pile) ? placesOf(pile).slice(0, 1) : placesOf(pile))).map((place) => place.key));
  // Everyone's pin or shape as it sits on the map, with how far it reaches.
  const onMap: { lat: number; lon: number; reach: Reach }[] = piles.flatMap((pile) => {
    const [lon, lat] = pile.center;
    if (pile.ids.length === 1 || !isOpen(pile)) {
      const speed = pile.ids.length > 1 ? pileSpeed(pile) : pile.ids[0] === ME ? null : speedFor(byUid[pile.ids[0]]);
      return [{ lat, lon, reach: reachOf(pile.ids.length, speed !== null || placesOf(pile).length > 0) }];
    }
    const place = middleOf(pile);
    return [
      ...Object.values(ringSpots(pile, zoom, place !== null)).map(([ringLon, ringLat]) => ({ lat: ringLat, lon: ringLon, reach: PIN_REACH })),
      ...(place ? [{ lat, lon, reach: MIDDLE_REACH }] : []),
    ];
  });
  // Where the opened pile's people sit over the map, in points from the map's top left: their places on the ring, moved
  // together when some would sit under the drawer or past the side, so nobody is out of sight. The place they're at moves
  // with them; a plain dot stays on the real spot.
  type OpenGroup = { key: string; people: { id: string; x: number; y: number }[]; middle: { place: VisiblePlace; x: number; y: number } | null };
  const [openPlaces, setOpenPlaces] = useState<OpenGroup[] | null>(null);
  const openRingKey =
    openPiles.length > 0
      ? `${openPiles.map((pile) => `${pile.key}@${pile.center.join(',')}/${middleOf(pile)?.key ?? ''}`).join('|')}:${zoom}:${mapMoved}:${mapSize.width}x${mapSize.height}:${sheetIndex}:${newsRoom}:${middleHeight}:${topCovered}`
      : null;
  useEffect(() => {
    const map = mapRef.current;
    if (openPiles.length === 0 || !map) {
      setOpenPlaces(null);
      return;
    }
    let gone = false;
    // Above the sheet and the What's new card riding on it.
    const area = { left: 0, top: topCovered, right: mapSize.width, bottom: areaHeight - sheetHeightAt(sheetIndex) - newsRoom };
    Promise.all(
      openPiles.map((pile) => {
        const place = middleOf(pile);
        const ring = ringSpots(pile, zoom, place !== null);
        return Promise.all([pile.center, ...pile.ids.map((id) => ring[id])].map((spot) => map.project(spot))).then(([middle, ...points]) => {
          const [dx, dy] = intoView(points, area);
          return {
            key: pile.key,
            people: pile.ids.map((id, i) => ({ id, x: points[i][0] + dx, y: points[i][1] + dy })),
            middle: place ? { place, x: middle[0] + dx, y: middle[1] + dy } : null,
          };
        });
      }),
    )
      .then((each) => {
        if (!gone) setOpenPlaces(each);
      })
      .catch(() => setOpenPlaces(null));
    return () => {
      gone = true;
    };
    // openRingKey stands for the pile, zoom, map position, size, drawer height and the What's new card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRingKey]);
  // A place on the map opens its own page (Nova, Dec 31), and Back brings the map back as it was, since this screen stays
  // under it. Someone who can see a place but not change it gets the same page without those buttons.
  const openPlace = (place: VisiblePlace) => router.push({ pathname: '/places/[key]', params: { key: place.key } });
  // The place shown with the person just tapped is drawn into their pin, which takes one tap for all of it, so its icon
  // and its name each get a button of their own over it.
  const tappedPin = tappedUid !== null && piles.some((pile) => pile.ids.length === 1 && pile.ids[0] === tappedUid) ? byUid[tappedUid] : undefined;
  const tappedSpot = tappedPin?.spot ?? null;
  const tappedPlace = tappedSpot ? placeOf(tappedSpot) : null;
  const isLabelBelow =
    tappedSpot !== null &&
    labelBelow(
      { lat: tappedSpot.lat, lng: tappedSpot.lon },
      pilePins.filter((other) => other.id !== tappedUid).map((other) => ({ lat: other.lat, lng: other.lon })),
      zoom,
    );
  const [tappedAt, setTappedAt] = useState<[number, number] | null>(null);
  const tappedKey = tappedSpot && tappedPlace ? `${tappedUid}@${tappedSpot.lon},${tappedSpot.lat}:${zoom}:${mapMoved}:${mapSize.width}x${mapSize.height}` : null;
  useEffect(() => {
    const map = mapRef.current;
    if (tappedKey === null || !tappedSpot || !map) {
      setTappedAt(null);
      return;
    }
    let gone = false;
    map
      .project([tappedSpot.lon, tappedSpot.lat])
      .then(([x, y]) => {
        if (!gone) setTappedAt([x, y]);
      })
      .catch(() => setTappedAt(null));
    return () => {
      gone = true;
    };
    // tappedKey stands for who, where they are, and the map's position and size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tappedKey]);

  // Dev builds only: where a tapped pile's pins should land, so a screens flow can check they are apart and above the
  // sheet (the Mac, Dec 25: they landed under its top edge, still touching).
  const [lastSpread, setLastSpread] = useState<string>('no tap');
  // Dev builds only: where each pin sits on the phone's screen, in screen pixels, so a screens flow can put a real tap
  // on a pile or a pin wherever the layout put it (the coordinator, Dec 28: the dev tap alone never checks a finger).
  const screenRef = useRef<ComponentRef<typeof View>>(null);
  const [pinPoints, setPinPoints] = useState('not read');
  // What lies over the map, measured where it is now: Center on me, the map credit and the What's new card.
  const centerRef = useRef<ComponentRef<typeof Pressable>>(null);
  const everyoneRef = useRef<ComponentRef<typeof Pressable>>(null);
  // Dev builds only: when the camera last started and stopped moving, so a flow taps only once the map is still (a tap
  // during a camera move only stops the move).
  const cameraMoves = useRef({ will: 0, did: 0 });
  const creditRef = useRef<ComponentRef<typeof Pressable>>(null);
  const newsRef = useRef<ComponentRef<typeof Animated.View>>(null);
  const readPinPoints = () => {
    const map = mapRef.current;
    if (!map || !screenRef.current) return setPinPoints("the map isn't connected to the probe (mapRef is empty)");
    const uidOf = (id: string) => (id === ME ? (uid ?? ME) : id);
    const spots: { label: string; at: [number, number]; uids: string[]; width?: number; height?: number }[] = piles.flatMap((pile) => {
      const label = (id: string) => (id === ME ? 'me' : (byUid[id]?.name ?? id));
      if (pile.ids.length > 1 && isOpen(pile)) {
        const ring = ringSpots(pile, zoom, middleOf(pile) !== null);
        return pile.ids.map((id) => ({ label: label(id), at: ring[id], uids: [uidOf(id)] }));
      }
      if (pile.ids.length > 1) return [{ label: 'pile', at: pile.center, uids: pile.ids.map(uidOf), width: groupShape(pile.ids.length).width, height: groupShape(pile.ids.length).height }];
      return [{ label: label(pile.ids[0]), at: pile.center, uids: [uidOf(pile.ids[0])] }];
    });
    const boxOf = (ref: { current: { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null }) =>
      new Promise<Box | null>((done) => {
        if (!ref.current) return done(null);
        ref.current.measureInWindow((x, y, w, h) => done(w > 0 && h > 0 ? { left: x, top: y, right: x + w, bottom: y + h } : null));
      });
    screenRef.current.measureInWindow((left, top) => {
      const scale = PixelRatio.get();
      const inMap = (box: Box | null) =>
        box && { left: box.left - left, top: box.top - top, right: box.right - left, bottom: box.bottom - top };
      Promise.all([Promise.all(spots.map((spot) => map.project(spot.at))), boxOf(centerRef), boxOf(everyoneRef), boxOf(creditRef), boxOf(newsRef)])
        .then(([points, center, everyone, credit, news]) => {
          const px = (x: number, y: number) => `${Math.round((left + x) * scale)},${Math.round((top + y) * scale)}`;
          const covers = [
            { name: 'top-controls', box: { left: 0, top: 0, right: mapSize.width, bottom: controlsBottom } as Box | null },
            // The sheet only covers the map below its top edge while it rests there; at the top rest the map is hidden.
            { name: 'sheet', box: { left: 0, top: position.value, right: mapSize.width, bottom: mapSize.height } as Box | null },
            // You, Add someone and Report a problem down the right side, which reach below the top controls (on the OnePlus 12
            // and the folded Fold 8 the empty tap still opened Report a problem, #2022's second run).
            { name: 'side-buttons', box: sideColumn as Box | null },
            { name: 'center-on-me', box: inMap(center) },
            { name: 'see-everyone', box: inMap(everyone) },
            { name: 'credit', box: inMap(credit) },
            { name: 'whats-new', box: inMap(news) },
          ].filter((cover): cover is { name: string; box: Box } => cover.box !== null);
          const named = points.map(([x, y], i) => ({ label: spots[i].label, x, y, width: spots[i].width, height: spots[i].height }));
          // A spot on the map with no pin, for a tap that should close a pile: on the side away from the pile, at the
          // pile's height, and clear of everything over the map.
          const pile = piles.find((candidate) => candidate.ids.length > 1);
          const pileAt =
            (pile
              ? named.find((point) => point.label === 'pile' || pile.ids.some((id) => (id === ME ? 'me' : byUid[id]?.name) === point.label))
              : undefined) ?? named.find((point) => point.label !== 'me');
          // The side away from the pile first, then the other side, then just under the top controls: the first spot
          // under no cover and 56pt from every pin (on the OnePlus 12 at large text the pile's height met the top controls,
          // and the tap opened Report a problem, #2022's run).
          const away = pileAt && pileAt.x > mapSize.width / 2 ? 0.12 : 0.88;
          const clearY = controlsBottom + 32;
          const emptyAt = pileAt
            ? ([
                [mapSize.width * away, pileAt.y],
                [mapSize.width * (1 - away), pileAt.y],
                [mapSize.width * away, clearY],
                [mapSize.width * (1 - away), clearY],
              ] as const).find(
                ([x, y]) =>
                  !covers.some(({ box }) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) &&
                  named.every((point) => Math.hypot(point.x - x, point.y - y) >= 56),
              ) ?? [mapSize.width * away, pileAt.y]
            : null;
          setPinPoints(
            [
              ...named.map((point) => `${point.label}@${px(point.x, point.y)}`),
              ...(emptyAt ? [`empty@${px(emptyAt[0], emptyAt[1])}`] : []),
              // Center on me's own touch box, so a flow can tap just outside it and see the map take that tap.
              ...(center ? [`center-box@${px(center.left - left, center.top - top)},${px(center.right - left, center.bottom - top)}`] : []),
              // Only the pins the frame was made around; before any frame, every pin.
              // Still once the last move has ended and nothing has moved for half a second.
              `camera:${cameraMoves.current.will > cameraMoves.current.did || Date.now() - cameraMoves.current.did < 500 ? 'moving' : 'still'}`,
              pinsClear(
                named.filter(
                  (_, i) => framedUids.current.size === 0 || spots[i].uids.some((id) => framedUids.current.has(id)),
                ),
                mapSize,
                covers,
              ),
            ].join(' ') || 'no pins',
          );
        })
        .catch(() => setPinPoints('could not read'));
    });
  };
  // Whether the map keeps the person whose page is open in view as they move (below).
  const following = useRef(false);
  // Where the list rested when a page took its place, so closing the page puts it back there.
  const listIndex = useRef(1);
  const tapPile = (pile: Pile) => {
    const tap = pileTap(pile, pilePins, zoom);
    if (__DEV__ && tap.kind === 'open') {
      const ring = Object.values(ringSpots(pile, zoom, middleOf(pile) !== null)).map(([lon, lat]) => worldPoint(lon, lat, zoom));
      const level = ring.length === 2 && Math.abs(ring[0][1] - ring[1][1]) < 1 ? 'yes' : 'no';
      setLastSpread(`opened side-by-side:${level}`);
    }
    if (__DEV__ && tap.kind === 'zoom') {
      const pad = paddingAt(sheetIndex);
      const sheetTop = areaHeight - (sheetHeightAt(sheetIndex) + RIDE_HEIGHT + newsRoom);
      setLastSpread(spreadReport(pilePins.filter((pin) => pile.ids.includes(pin.id)), tap.center, tap.zoom, pad, mapSize, sheetTop));
    }
    touched.current = frameFor;
    if (tap.kind === 'open') {
      justOpened.current = true;
      setTimeout(() => {
        justOpened.current = false;
      }, 400);
      setOpenKey(tap.key);
      if (openUid === null && !tapped) listIndex.current = sheetIndex;
      following.current = false;
      setOpenUid(null);
      sheet.current?.snapToIndex(1);
    } else {
      // Centered in the part of the map above the sheet, so the pins don't land under its top edge (the Mac, Dec 25).
      camera.current?.flyTo({ center: tap.center, zoom: tap.zoom, padding: paddingAt(sheetIndex), duration: 600 });
    }
  };

  // The map keeps the person whose page is open in view as they move, and goes to them when their spot comes in after
  // the page opened, until the viewer moves the map or asks for their own spot. A tap on them takes it back.
  const openLat = openPerson?.spot?.lat ?? null;
  const openLon = openPerson?.spot?.lon ?? null;
  useEffect(() => {
    if (following.current && openLat !== null && openLon !== null) flyTo({ lat: openLat, lon: openLon });
  }, [openUid, openLat, openLon, flyTo]);

  const openPage = (person: Person) => {
    if (openUid === null && !tapped) listIndex.current = sheetIndex;
    following.current = true;
    // The circle on show stays the one they were opened from, even if another now sorts first.
    if (circle) setPickedCid(circle.cid);
    setOpenUid(person.member.uid);
    // Tapped again with their page already open, nothing else changes, so the map goes back to them here.
    if (person.member.uid === openUid && person.spot) flyTo(person.spot);
    sheet.current?.snapToIndex(1);
  };
  const isGroupOpen = tapped !== null;
  const closePage = useCallback(() => {
    following.current = false;
    setOpenUid(null);
    // Opened from a group: the group is next, and says its own name.
    if (isGroupOpen) return;
    sheet.current?.snapToIndex(listIndex.current);
    AccessibilityInfo.announceForAccessibility(circleName);
  }, [circleName, isGroupOpen]);
  const closeGroup = useCallback(() => {
    setOpenKey(null);
    setTappedUid(null);
    sheet.current?.snapToIndex(listIndex.current);
    AccessibilityInfo.announceForAccessibility(circleName);
  }, [circleName]);

  // Blocking or removing someone from their page puts the list back, with them at its end or gone from it.
  const personSheet = usePersonSheet(uid ?? '', (step) => {
    if (step !== 'unblock' && openUid !== null) closePage();
  });
  const sheetCircle: SheetCircle | null = circle
    ? { cid: circle.cid, name: circleName, canRemove: circle.meta !== null && circle.meta.createdBy === uid }
    : null;

  const centerOnMe = () => {
    following.current = false;
    if (mySpot) {
      flyTo(mySpot);
      sheet.current?.snapToIndex(1);
    } else addToast({ title: 'Your spot shows here once your phone has sent one.', type: 'info' });
  };

  // People outside the part of the map you can see, shown at its edge in their direction with a small arrow; a tap
  // takes the map to them (Nova, Dec 28; src/map/edgeMarkers.ts). Never you: Center on me does that.
  const reduceMotion = useReducedMotion();
  const [edges, setEdges] = useState<EdgeMarker[]>([]);
  // The part of the map on show: under the top row and any new-place card, above the sheet, Center on me's row and the
  // What's new card.
  // The top is under the new-place card when it's up, so a pill to the north sits below the card, not under it.
  const edgeArea = visibleArea({
    width: mapSize.width,
    height: areaHeight,
    topCovered,
    bottomCovered: sheetHeightAt(sheetIndex) + RIDE_HEIGHT + newsRoom,
  });
  // The pins on show, with the room kept above (the "You" tag) and below (a place's icon): an edge pill keeps clear of
  // them, so it never covers a person or the place they're at (OnePlus 12, #2029: Kai's pill sat on your Home icon).
  const [pinBoxes, setPinBoxes] = useState<Area[]>([]);
  // You, Add someone and Report a problem down the right side reach below the top row: no edge pill sits under them
  // (a pill to the east showed only its arrow, OnePlus 12 and folded Fold 8, #2022's third run). The pile's empty tap
  // keeps clear of the same column.
  const sideColumn = { left: mapSize.width - SIDE_COLUMN_PT, top: 0, right: mapSize.width, bottom: sideBottom };
  // Above Center on me where there's room under the round buttons at the top, else beside it, so it never covers them.
  const showsEveryone = offersEveryone(pinned.length, edges.reduce((sum, marker) => sum + marker.ids.length, 0));
  const everyoneAbove = !cardUp && areaHeight - sheetHeight - newsRoom > centerFadeStart + SIDE_STEP_PT;
  const everyoneBox = {
    left: mapSize.width - SIDE_COLUMN_PT,
    top: edgeArea.bottom - SIDE_STEP_PT,
    right: mapSize.width,
    bottom: edgeArea.bottom,
  };
  const edgeKey = `${pinned
    .map((person) => `${person.member.uid}@${(person.spot as LiveSpot).lat},${(person.spot as LiveSpot).lon}`)
    .join('|')}:${mySpot ? `${mySpot.lat},${mySpot.lon}` : '-'}:${mapMoved}:${mapSize.width}x${mapSize.height}:${sheetIndex}:${newsRoom}:${middleHeight}:${topCovered}:${openPiles.map((pile) => pile.key).join('/')}`;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapStarted || pinned.length === 0) {
      setEdges([]);
      setPinBoxes([]);
      return;
    }
    let gone = false;
    const area = edgeArea;
    Promise.all([
      Promise.all(pinned.map((person) => map.project([(person.spot as LiveSpot).lon, (person.spot as LiveSpot).lat]))),
      Promise.all(onMap.map(({ lon, lat }) => map.project([lon, lat]))),
    ])
      .then(([points, shapes]) => {
        if (gone) return;
        setEdges(edgeMarkers(points.map(([x, y], i) => ({ id: pinned[i].member.uid, x, y })), area));
        setPinBoxes(
          shapes.flatMap(([x, y], i) => {
            const { side, up, down } = onMap[i].reach;
            if (x < area.left || x > area.right || y < area.top || y > area.bottom) return [];
            return [{ left: x - side - PIN_EDGE_PT, right: x + side + PIN_EDGE_PT, top: y - up - PIN_ROOM_PT, bottom: y + down + PIN_EDGE_PT }];
          }),
        );
      })
      .catch(() => {
        setEdges([]);
        setPinBoxes([]);
      });
    return () => {
      gone = true;
    };
    // edgeKey stands for everyone's spot, the map's position and size, the sheet's height and the What's new card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edgeKey]);
  const goToEdge = (marker: EdgeMarker) => {
    const spots = marker.ids.map((id) => byUid[id]?.spot as LiveSpot | undefined).filter((spot): spot is LiveSpot => !!spot);
    if (spots.length === 0) return;
    touched.current = frameFor;
    following.current = false;
    const duration = reduceMotion ? 0 : 600;
    const frame = cameraFrame(spots, paddingAt(sheetIndex));
    if (frame?.kind === 'fit') camera.current?.fitBounds(frame.bounds, { padding: frame.padding, duration });
    else if (frame) camera.current?.flyTo({ center: frame.center, zoom: Math.max(zoom, PERSON_ZOOM), padding: frame.padding, duration });
  };
  // Everyone back in view in one tap (Nova, Dec 23 and Dec 31), as the map first opened: the others, since Center on me
  // is right beside it for you.
  const seeEveryone = () => {
    touched.current = frameFor;
    following.current = false;
    const duration = reduceMotion ? 0 : 600;
    const frame = cameraFrame(pinned.map((person) => person.spot as LiveSpot), paddingAt(sheetIndex));
    if (frame?.kind === 'fit') camera.current?.fitBounds(frame.bounds, { padding: frame.padding, duration });
    else if (frame) camera.current?.flyTo({ center: frame.center, zoom: frame.zoom, padding: frame.padding, duration });
  };
  // Back closes someone's page, then the opened group, then folds an opened-up list down, before it leaves the map; only
  // while the map is the tab in front.
  const pageOpen = openPerson !== null;
  useFocusEffect(
    useCallback(() => {
      if (!pageOpen && !isGroupOpen && sheetIndex < TOP_SNAP) return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (pageOpen) closePage();
        else if (isGroupOpen) closeGroup();
        else sheet.current?.snapToIndex(1);
        return true;
      });
      return () => subscription.remove();
    }, [sheetIndex, pageOpen, isGroupOpen, closePage, closeGroup]),
  );

  // What the opened group's page says: the place they're at with its address, or who they are and where. A row then says
  // where only for someone who is somewhere else.
  const groupPlace = tapped ? middleOf(tapped) : null;
  const groupWords = tapped?.ids.filter((id) => id !== ME).map((id) => whereOnly(byUid[id])).find((words) => words !== null) ?? null;
  const group = {
    title: groupPlace?.name ?? groupTitle((tapped?.ids ?? []).map((id) => (id === ME ? 'you' : (byUid[id]?.name ?? UNNAMED)))),
    where: groupPlace ? groupPlace.address || null : groupWords,
    isWhere: (person: Person) =>
      groupPlace
        ? person.spot !== null && placeHolding({ lat: person.spot.lat, lng: person.spot.lon }, circleMapPlaces)?.key === groupPlace.key
        : whereOnly(person) === groupWords,
  };
  const personRow = (person: Person, isWhereKnown = false) => (
    <PersonRow
      key={person.member.uid}
      uid={person.member.uid}
      name={person.name}
      photo={photos[person.member.uid] ?? null}
      level={person.member.level}
      freshness={person.freshness}
      spotMs={person.spotMs}
      breakUntil={person.member.breakUntil}
      loading={person.loading}
      failed={person.failed}
      nowMs={serverNow}
      onPress={() => openPage(person)}
      onOpenInMaps={person.spot ? () => setMapsFor({ uid: person.member.uid, isOpen: true }) : undefined}
      liveLine={person.liveLine}
      saving={person.saving}
      whereLine={person.where}
      isWhereKnown={isWhereKnown}
      spokenSpeed={spokenFor(speedFor(person))}
      onExplainLive={person.slowed ? () => setExplainingSlowed(true) : undefined}
    />
  );

  // Leaving the map tab closes its sheets, so the circle chip opens the picker again on the way back: the sheet
  // closes when its tab is hidden without telling `onClose`, which left `picking` true and a tap changed nothing.
  useFocusEffect(
    useCallback(
      () => () => {
        setPicking(false);
        setExplainingSlowed(false);
      },
      [],
    ),
  );

  // Android draws each pin into the style as a picture of its view, taken again only when the view's size changes, so
  // after a light/dark switch, a same-size ring change or a slowed badge a pin would keep its old picture: each pin is
  // made again for its new look (the theme here, the rest by `pinLook`).
  // Development builds count the style loads for the Maestro theme-switch flow (.maestro/ci/map-theme.yaml): one load
  // however often the theme switches, since a second one is what dropped the pins.
  const pinsKey = `:${scheme}`;
  // Every photo on a pin is loaded off the map first, and its pin is made again once it has (src/map/photoReady.tsx).
  const pinsReady = useMapReadyForPins(styleLoads);
  const { ready: readyPhotos, warmers: photoWarmers } = usePhotosReady([
    myPhoto,
    ...pinned.map((person) => photos[person.member.uid] ?? null),
  ]);
  // Dev builds only: whether the map has drawn every tile of the view it's on, so a screens flow takes its picture
  // after the tiles come in, not while they load (a streets picture once showed a blank map, Dec 28).
  const [tilesDrawn, setTilesDrawn] = useState(false);
  const tilesDrawnRef = useRef(false);
  const markTiles = useCallback((drawn: boolean) => {
    if (!__DEV__ || tilesDrawnRef.current === drawn) return;
    tilesDrawnRef.current = drawn;
    setTilesDrawn(drawn);
  }, []);
  // A frame can finish with no map data in it: a picture once showed a blank map with "tiles drawn" (unfolded Fold,
  // Dec 28). The map engine can't be asked what it drew (scripts/checkMapNeverAsked.mjs), so after a finished frame
  // "tiles drawn" also waits for the map service to hand over the data under the look's spot. If it doesn't, the
  // camera jumps to the same look again every 2 seconds, so the map asks again; a flow's 20-second wait fails the step
  // if the data never comes.
  const checkTiles = useCallback(() => {
    if (!__DEV__ || tilesDrawnRef.current) return;
    const at = lastLook.current;
    if (!at) return markTiles(true);
    const check = ++tilesCheck.current;
    const look = async (tries: number) => {
      const ok = await mapDataAt({ lat: at.lat, lon: at.lon }, at.zoom);
      if (check !== tilesCheck.current) return;
      // Names fade in after the shapes, so the flag waits a moment more (a streets picture showed no names, Dec 28).
      if (ok) {
        setTimeout(() => {
          if (check === tilesCheck.current) markTiles(true);
        }, 1500);
        return;
      }
      if (tries <= 1) return;
      setTimeout(() => {
        if (check !== tilesCheck.current) return;
        camera.current?.jumpTo({ center: [at.lon, at.lat], zoom: at.zoom, padding: paddingAt(sheetIndex) });
        void look(tries - 1);
      }, 2000);
    };
    void look(8);
  }, [markTiles, paddingAt, sheetIndex]);

  const countLine = peopleCount(circle?.members ?? []);
  const hasCircle = circle !== null;
  const loading = uid !== null && !circles.loaded && !circles.failed && circles.list.length === 0;
  const couldntLoad = (
    <View testID='circles-failed' className='gap-3 py-4'>
      <Text className='font-sans text-muted-foreground text-base'>
        {circles.list.length === 0
          ? "Couldn't load your circles. Check your connection, then try again."
          : "Couldn't load all of your circles."}
      </Text>
      <Button variant='outline' size='sm' className='self-start' onPress={circles.retry}>
        Try again
      </Button>
    </View>
  );

  return (
    <Screen inTabs scroll={false} wide className='px-0'>
      <View
        ref={screenRef}
        testID='map-screen'
        className='flex-1'
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          setAreaHeight(height);
          setMapSize({ width, height });
        }}
      >
        {photoWarmers}
        {/* Until the map may start, its land colour stands in, so the screen looks the same a beat earlier. */}
        {mapStarted ? (
          <Map
            ref={mapRef}
            style={StyleSheet.absoluteFill}
            mapStyle={style}
            logo={false}
            attribution={false}
            compass={false}
            touchPitch={false}
            onRegionWillChange={(event) => {
              if (__DEV__) cameraMoves.current.will = Date.now();
              tilesCheck.current += 1;
              markTiles(false);
              if (!event.nativeEvent.userInteraction) return;
              touched.current = frameFor;
              following.current = false;
              setOpenKey(null);
            }}
            onRegionDidChange={(event) => {
              if (__DEV__) cameraMoves.current.did = Date.now();
              setZoom(event.nativeEvent.zoom);
              setZoomOpen((was) => openByZoom(was, event.nativeEvent.zoom));
              if (__DEV__) setShownZoom(event.nativeEvent.zoom);
              setPlacesInView(event.nativeEvent.zoom >= PLACES_MIN_ZOOM);
              setPlacesZoom(event.nativeEvent.zoom);
              setMapMoved((count) => count + 1);
            }}
            onPress={() => {
              if (__DEV__) setLastPress(`map at ${tapTime() % 100000}`);
              if (!justOpened.current) setOpenKey(null);
              setTappedUid(null);
            }}
            onDidFinishLoadingStyle={() => setStyleLoads((count) => count + 1)}
            onDidFinishRenderingFrameFully={__DEV__ ? checkTiles : undefined}
          >
            <Camera ref={camera} initialViewState={{ center: [-98.5, 39.5], zoom: INITIAL_ZOOM }} />
            {layers.map((layer) => (
              <Layer key={layer.id} {...layer} />
            ))}
            {placesInView ? (
              <PlacesOnMap
                places={places}
                cid={circle?.cid ?? null}
                pinsKey={pinsKey}
                taken={takenPlaces}
                inTheWay={onMap}
                onOpen={openPlace}
                zoom={placesZoom}
              />
            ) : null}
            {/* People over places, and the tapped one over everyone (src/map/drawOrder.ts): the pile holding the
                tapped person is added last, and within it the tapped pin. */}
            {drawOrder(piles, (pile) => (tappedUid !== null && pile.ids.includes(tappedUid) ? DRAW_RANK.tapped : DRAW_RANK.person)).map((pile) => {
              // One pin alone, or a pile opened out into a ring: each pin at its own spot (or its place on the ring).
              if (pile.ids.length === 1 || isOpen(pile)) {
                const ring = pile.ids.length === 1 ? null : ringSpots(pile, zoom);
                return [
                  // At a place its icon and name take the middle, as buttons over the map (below); anywhere else a dot does.
                  ...(ring && middleOf(pile) === null
                    ? [
                        <ViewAnnotation
                          key={`pile-spot:${pile.key}${pinsKey}`}
                          id={`pile-spot:${pile.key}`}
                          lngLat={pile.center}
                        >
                          <View
                            testID='pile-spot'
                            collapsable={false}
                            className='bg-foreground border-popover h-3 w-3 rounded-full border-2'
                          />
                        </ViewAnnotation>,
                      ]
                    : []),
                  // The opened pile's people are ordinary buttons over the map (below), not map pins: a tap on a pin
                  // the map draws often reached only the map (pin-piles, Dec 28).
                  ...drawOrder(ring ? [] : pile.ids, (id) => (id === tappedUid ? DRAW_RANK.tapped : DRAW_RANK.person)).map((id) => {
                    const at = ring?.[id];
                    if (id === ME) {
                      const spot = mySpot as LiveSpot;
                      return (
                        // Glides to each new fix of this phone, as Live dots do (useMyFix reads it once a second).
                        <LiveDotPin
                          key='me'
                          id='me'
                          lngLat={at ?? [spot.lon, spot.lat]}
                          atMs={at ? null : spot.atMs}
                          lookKey={`me${pinsKey}:${pinPhotoState(myPhoto, readyPhotos, pinsReady)}:${myPlace?.key ?? ''}`}
                          onPress={pressMe}
                        >
                          <PinWithPlace places={myPlace ? [myPlace] : []}>
                            <View accessible accessibilityLabel={myPlace ? `You, at ${myPlace.name}` : 'You, your spot on the map'}>
                              <MyPin uid={user?.uid ?? ''} name={user ? memberName(user) : null} photo={myPhoto} />
                            </View>
                          </PinWithPlace>
                        </LiveDotPin>
                      );
                    }
                    const person = byUid[id];
                    const spot = person.spot as LiveSpot;
                    const place = placeOf(spot);
                    const isTapped = person.member.uid === tappedUid && place !== null;
                    // The tapped pin's label goes below it when another pin would be under the label above.
                    const below = isTapped && isLabelBelow;
                    const mps = speedFor(person);
                    return (
                      <LiveDotPin
                        key={`${person.member.uid}${isTapped ? ':tapped' : ''}`}
                        id={person.member.uid}
                        lngLat={at ?? [spot.lon, spot.lat]}
                        atMs={at ? null : spot.atMs}
                        lookKey={`${pinsKey}:${pinLook({ ...person, photo: pinPhotoState(photos[person.member.uid] ?? null, readyPhotos, pinsReady) })}:${place?.key ?? ''}:${isTapped ? (below ? 'b' : 'a') : ''}`}
                        onPress={() => pressPin(person)}
                      >
                        <PinWithPlace
                          places={place ? [place] : []}
                          label={isTapped ? (below ? 'below' : 'above') : null}
                          speed={mps === null ? null : formatSpeed(mps, units)}
                          isSpeedAbove={mps !== null && markAbove({ lat: spot.lat, lon: spot.lon }, pilePins.filter((other) => other.id !== id), zoom)}
                        >
                          <View accessibilityLabel={`${pinLabel(person)}${spokenFor(mps)}${place ? `, at ${place.name}` : ''}`}>
                            <PersonAvatar
                              uid={person.member.uid}
                              name={person.name}
                              photo={photos[person.member.uid] ?? null}
                              freshness={person.freshness}
                              slowed={person.slowed}
                              saving={person.saving}
                              onMap
                            />
                          </View>
                        </PinWithPlace>
                      </LiveDotPin>
                    );
                  }),
                ];
              }
              // A group: everyone's picture whole, side by side in one white shape, Live first and you last
              // (src/map/groupShape.ts). A tap zooms in until it comes apart, or opens it at once where zooming can't.
              const order = faceOrder(pile.ids, (id) => byUid[id]?.freshness === 'live', ME);
              const shown = order;
              const names = order.map((id) => (id === ME ? 'you' : (byUid[id]?.name ?? UNNAMED)));
              // Every place they're at keeps its icon, tucked under them, as one pin's does (pick D).
              const pilePlaces = placesOf(pile);
              const together = pileSpeed(pile);
              return (
                <RefreshingPin
                  key={`pile:${pile.key}${pinsKey}:${shown.map((id) => (byUid[id] ? pinLook({ ...byUid[id], photo: pinPhotoState(photos[id] ?? null, readyPhotos, pinsReady) }) : `me:${pinPhotoState(myPhoto, readyPhotos, pinsReady)}`)).join('|')}:${pilePlaces.map((place) => place.key).join(',')}`}
                  id={`pile:${pile.key}`}
                  lngLat={pile.center}
                  onPress={() => tapPile(pile)}
                >
                  <PinWithPlace
                    places={pilePlaces}
                    speed={together === null ? null : formatSpeed(together, units)}
                    isSpeedAbove={
                      together !== null &&
                      markAbove({ lat: pile.center[1], lon: pile.center[0] }, pilePins.filter((other) => !pile.ids.includes(other.id)), zoom)
                    }
                  >
                    <View
                      testID='pin-pile'
                      collapsable={false}
                      accessibilityRole='button'
                      accessibilityLabel={`${pile.ids.length} people here${pilePlaces.length > 0 ? `, at ${listNames(pilePlaces.map((place) => place.name))}` : ''}${spokenFor(together)}: ${listNames(names)}. Tap to see each one.`}
                      style={styles.pileTouch}
                    >
                      <FacesPill
                        faces={shown.map((id) => {
                          const person = byUid[id];
                          return person
                            ? { uid: person.member.uid, name: person.name, photo: photos[person.member.uid] ?? null, live: person.freshness === 'live' }
                            : { uid: user?.uid ?? '', name: user ? memberName(user) : null, photo: myPhoto, live: false };
                        })}
                      />
                    </View>
                  </PinWithPlace>
                </RefreshingPin>
              );
            })}
          </Map>
        ) : (
          <View testID='map-waiting' style={[StyleSheet.absoluteFill, { backgroundColor: land }]} />
        )}
        {/* The opened pile's people, as ordinary buttons over the map at their places on the ring (openPlaces). */}
        {mapStarted && openPiles.length > 0 && openPlaces ? (
          <View pointerEvents='box-none' style={StyleSheet.absoluteFill}>
            {openPlaces.map(({ key, middle, people: inGroup }) =>
              middle ? (
                <Pressable
                  key={`middle:${key}`}
                  testID='group-place'
                  accessibilityRole='button'
                  accessibilityLabel={`${middle.place.name}, open the place`}
                  onPress={() => openPlace(middle.place)}
                  className='absolute items-center'
                  style={{ left: middle.x - PLACE_NAME_PT.ring / 2, top: middle.y - MIDDLE_REACH.up, width: PLACE_NAME_PT.ring }}
                >
                  <View className='border-popover rounded-[12px] border-2'>
                    <PlaceIcon kind={middle.place.kind} size={32} />
                  </View>
                  <View
                    className='bg-popover border-border -mt-1 rounded-xl border px-2.5 py-1'
                    style={{ maxWidth: inGroup.length === 2 ? PLACE_NAME_PT.pair : PLACE_NAME_PT.ring }}
                  >
                    <Text numberOfLines={1} maxFontSizeMultiplier={1.3} className='text-foreground font-sans-bold text-sm'>
                      {middle.place.name}
                    </Text>
                  </View>
                </Pressable>
              ) : null,
            )}
            {openPlaces.flatMap(({ key, people: inGroup }) => inGroup.map((one) => ({ ...one, key }))).map(({ id, key, x, y }) => {
              const person = id === ME ? null : byUid[id];
              if (id !== ME && !person) return null;
              return (
                <Pressable
                  key={`${key}:${id}`}
                  testID={id === ME ? 'pile-person-me' : `pile-person-${person?.member.uid}`}
                  accessibilityRole='button'
                  accessibilityLabel={person ? `${pinLabel(person)}${spokenFor(speedFor(person))}. Open their page` : 'You'}
                  onPress={() => (person ? pressPin(person) : pressMe())}
                  style={[styles.pileButton, { left: x - OPEN_BUTTON_PT / 2, top: y - OPEN_BUTTON_PT / 2 }]}
                >
                  {person ? (
                    <PersonAvatar
                      uid={person.member.uid}
                      name={person.name}
                      photo={photos[person.member.uid] ?? null}
                      freshness={person.freshness}
                      slowed={person.slowed}
                      saving={person.saving}
                      onMap
                    />
                  ) : (
                    <MyPin uid={user?.uid ?? ''} name={user ? memberName(user) : null} photo={myPhoto} />
                  )}
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {/* The place shown with the person just tapped: its icon and its name each open it. */}
        {mapStarted && tappedAt && tappedPlace ? (
          <View pointerEvents='box-none' style={StyleSheet.absoluteFill}>
            {TAPPED_PLACE_BOXES[isLabelBelow ? 'below' : 'above'].map((box, i) => (
              <Pressable
                key={box.top}
                testID={i === 0 ? 'tapped-place' : 'tapped-place-icon'}
                accessibilityRole='button'
                accessibilityLabel={`${tappedPlace.name}, open the place`}
                onPress={() => openPlace(tappedPlace)}
                style={[styles.tappedPlace, { width: box.width, height: box.height, left: tappedAt[0] - box.width / 2, top: tappedAt[1] + box.top }]}
              />
            ))}
          </View>
        ) : null}
        {/* People off the map, at its edge (edges): the same pill as people at one spot, with an arrow toward them. */}
        {mapStarted && edges.length > 0 ? (
          <View pointerEvents='box-none' style={StyleSheet.absoluteFill}>
            {edges.map((marker) => {
              const people = marker.ids.map((id) => byUid[id]).filter((person): person is Person => !!person);
              // Gone from the map since the edges were worked out: no empty pill, with its arrow, for a moment.
              if (people.length === 0) return null;
              const order = faceOrder(people.map((person) => person.member.uid), (id) => byUid[id]?.freshness === 'live', ME);
              const { width, height } = groupShape(people.length);
              const slot = Math.max(48, height);
              const cos = Math.cos(marker.angle);
              const sin = Math.sin(marker.angle);
              // The arrow touches the pill where the line from its middle along the arrow leaves it, pointing out.
              const at = pillCenter(marker, { width, height }, edgeArea, undefined, [
                sideColumn,
                ...(showsEveryone && everyoneAbove ? [everyoneBox] : []),
                ...pinBoxes,
              ]);
              const reach = Math.min(Math.abs(cos) > 1e-6 ? width / 2 / Math.abs(cos) : Infinity, Math.abs(sin) > 1e-6 ? height / 2 / Math.abs(sin) : Infinity) + ARROW_TOUCH_PT;
              return (
                <View key={marker.key} pointerEvents='box-none' style={[styles.edgeSlot, { left: at.x - 120, top: at.y - slot / 2, height: slot }]}>
                  <Pressable
                    testID={`edge-${marker.key}`}
                    accessibilityRole='button'
                    accessibilityLabel={`${listNames(people.map((person) => person.name ?? UNNAMED))}, off the map. Go to ${people.length > 1 ? 'them' : 'them on the map'}`}
                    onPress={() => goToEdge(marker)}
                    style={styles.edgeTouch}
                  >
                    <FacesPill
                      faces={order.map((id) => {
                        const person = byUid[id];
                        return { uid: id, name: person.name, photo: photos[id] ?? null, live: person.freshness === 'live' };
                      })}
                    />
                  </Pressable>
                  <View
                    pointerEvents='none'
                    style={[styles.edgeArrow, { transform: [{ translateX: cos * reach }, { translateY: sin * reach }, { rotate: `${marker.angle}rad` }] }]}
                  />
                </View>
              );
            })}
          </View>
        ) : null}
        {__DEV__ ? (
          <Text testID='map-style-loads' style={styles.probe}>
            {`style loads ${styleLoads}, ${scheme}`}
          </Text>
        ) : null}
        {__DEV__ ? (
          <Text testID='map-tiles' style={styles.probe}>
            {tilesDrawn ? 'tiles drawn' : 'tiles loading'}
          </Text>
        ) : null}
        {__DEV__ ? (
          // The speed on each pin, which a screens flow can't read off the map (Android draws pins as pictures).
          <Text testID='map-speeds' style={styles.probe}>
            {pinned
              .map((person) => ({ name: person.name ?? person.member.uid, mps: speedFor(person) }))
              .map(({ name, mps }) => `${name}:${mps === null ? 'no speed' : formatSpeed(mps, units)}`)
              .join(' ') || 'no pins'}
          </Text>
        ) : null}
        {__DEV__ ? (
          // Each pin on the map with the look it was last made with, so a screens flow waits for an old spot's pin to be
          // made again before its picture (a half-redrawn pin once showed as a plain green dot, Dec 24).
          <Text testID='map-pin-looks' style={styles.probe}>
            {pinned.map((person) => `${person.name ?? person.member.uid}:${person.freshness}`).join(' ') || 'no pins'}
          </Text>
        ) : null}
        {__DEV__ ? (
          <Text testID='map-pile-spread' style={styles.probe}>
            {lastSpread}
          </Text>
        ) : null}
        {__DEV__ ? (
          // Dev builds only: taps the first pile, wherever the layout put it, the same as a finger on it would. A screens
          // flow can't know where a pile sits on every phone (the unfolded Fold and larger text move it, Dec 27).
          <Pressable
            testID='dev-tap-pile'
            accessibilityLabel='Tap the first pile'
            style={styles.probeButton}
            onPress={() => {
              const pile = piles.find((candidate) => candidate.ids.length > 1);
              if (pile) tapPile(pile);
              else setLastSpread('no pile to tap');
            }}
          />
        ) : null}
        {__DEV__ ? (
          // Dev builds only: closes an opened pile, as a tap on an empty part of the map does.
          <Pressable
            testID='dev-close-pile'
            accessibilityLabel='Close the opened pile'
            style={[styles.probeButton, { left: 10 }]}
            onPress={() => {
              setOpenKey(null);
              setLastSpread('closed');
            }}
          />
        ) : null}
        {__DEV__ ? (
          <Text testID='map-pile-open' style={styles.probe}>
            {`pile open:${openPiles.length > 0 ? 'yes' : 'no'}`}
          </Text>
        ) : null}
        {__DEV__ ? (
          <Text testID='map-last-press' style={styles.probe}>
            {lastPress}
          </Text>
        ) : null}
        {__DEV__ ? (
          <Text testID='map-pin-points' style={styles.probe}>
            {pinPoints}
          </Text>
        ) : null}
        {__DEV__ ? (
          // Dev builds only: reads where each pin sits on screen into map-pin-points (above).
          <Pressable
            testID='dev-read-pin-points'
            accessibilityLabel='Read where the pins are'
            style={[styles.probeButton, { left: 20 }]}
            onPress={readPinPoints}
          />
        ) : null}
        {__DEV__ ? (
          // Dev builds only: why the place offer is up or not, so a screens flow that waits for it says why it didn't come.
          <Text testID='place-offer-why' style={styles.probe}>
            {placeOffers.why}
          </Text>
        ) : null}
        {__DEV__ ? (
          <Text testID='map-zoom' style={styles.probe}>
            {shownZoom === null ? 'zoom not set' : shownZoom >= FRAMED_MIN_ZOOM ? 'framed' : `not framed, zoom ${Math.round(shownZoom)}`}
          </Text>
        ) : null}

        <View
          className='absolute left-4 right-4 top-2.5 flex-row items-start justify-between gap-3'
          pointerEvents='box-none'
        >
          <View
            // As tall as the circle button from the start, so the map isn't framed again when the circles arrive.
            className='min-h-12 shrink py-0.5'
            pointerEvents='box-none'
            // The button's 2 above and below are its touch area. The map is framed under this button; the round ones
            // beside it are kept clear at the side (BUTTONS_SIDE in src/map/frame.ts).
            onLayout={(event) => setControlsBottom(Math.round(TOP_ROW + event.nativeEvent.layout.height + 6))}
          >
            {shownCircle ? (
              <CircleButton
                uid={uid ?? ''}
                circle={shownCircle}
                nowMs={serverNow}
                pause={myPause}
                noSignal={noSignal}
                chevron={muted}
                onPress={() => setPicking(true)}
              />
            ) : null}
          </View>
          {/* You in the corner, as on every tab, with what you can do here under you. */}
          <View
            className='shrink-0 items-center gap-2 pt-0.5'
            pointerEvents='box-none'
            onLayout={(event) => setSideBottom(Math.round(TOP_ROW + event.nativeEvent.layout.height + 8))}
          >
            <AccountButton />
            {/* Opened up, the list covers these two, so they go before it reaches them. */}
            <Animated.View
              className='items-center gap-2'
              pointerEvents={sheetIndex === TOP_SNAP ? 'none' : 'box-none'}
              importantForAccessibility={sheetIndex === TOP_SNAP ? 'no-hide-descendants' : 'auto'}
              accessibilityElementsHidden={sheetIndex === TOP_SNAP}
              style={clearsSheet}
            >
              {shownCircle ? (
                <Pressable
                  accessibilityRole='button'
                  accessibilityLabel='Add someone'
                  hitSlop={2}
                  onPress={() => {
                    // The circle's own page has its invite link and code.
                    if (circle) router.push({ pathname: '/circles/[cid]', params: { cid: circle.cid } });
                  }}
                  className='bg-popover border-border h-11 w-11 shrink-0 items-center justify-center rounded-full border'
                >
                  <AddPersonIcon color={ink} />
                </Pressable>
              ) : null}
              <ReportButton />
            </Animated.View>
          </View>
        </View>
        {placeOffers.newPlace ? (
          <View
            className='absolute items-start'
            // Left of the round buttons down the right side, under the circle button.
            style={{ top: controlsBottom, left: 16, right: CARD_CLEAR_RIGHT }}
            pointerEvents='box-none'
            onLayout={(event) => setNewPlaceHeight(Math.round(event.nativeEvent.layout.height))}
          >
            <NewPlaceCard offers={placeOffers} onShow={(spot) => flyTo({ lat: spot.lat, lon: spot.lng })} />
          </View>
        ) : null}

        {/* The map's own corner: the credit OpenStreetMap asks for, and Center on me, riding just above the sheet. */}
        <Animated.View
          pointerEvents={sheetIndex === TOP_SNAP ? 'none' : 'box-none'}
          style={[styles.ridesOnSheet, showsEveryone && everyoneAbove && styles.ridesTall, ridesOnSheet]}
        >
          <Pressable
            ref={creditRef}
            accessibilityRole='link'
            onPress={() => Linking.openURL(COPYRIGHT_URL)}
            className='bg-popover shrink rounded-full px-2 py-1'
          >
            <Text className='font-sans text-muted-foreground text-[11px]'>© OpenStreetMap · OpenMapTiles · OpenFreeMap</Text>
          </Pressable>
          <Animated.View
            pointerEvents={centerIsClear ? 'box-none' : 'none'}
            className={everyoneAbove ? 'gap-2' : 'flex-row gap-2'}
            style={[styles.center, centerFades]}
          >
            {showsEveryone ? (
              <Animated.View style={everyoneAbove ? everyoneFades : undefined}>
                <Pressable
                  ref={everyoneRef}
                  testID='map-see-everyone'
                  accessibilityRole='button'
                  accessibilityLabel='See everyone'
                  hitSlop={2}
                  onPress={seeEveryone}
                  className='bg-popover border-border h-11 w-11 shrink-0 items-center justify-center rounded-full border'
                >
                  <EveryoneIcon color={ink} />
                </Pressable>
              </Animated.View>
            ) : null}
            <Pressable
              ref={centerRef}
              accessibilityRole='button'
              accessibilityLabel='Center on me'
              onPress={centerOnMe}
              className='bg-popover border-border h-11 w-11 shrink-0 items-center justify-center rounded-full border'
            >
              <CenterIcon color={ink} />
            </Pressable>
          </Animated.View>
        </Animated.View>
        {cardUp ? (
          <Animated.View
            ref={newsRef}
            pointerEvents={sheetIndex === TOP_SNAP ? 'none' : 'box-none'}
            style={[styles.newsOnSheet, { top: -(newsHeight + NEWS_ABOVE_SHEET) }, newsRidesOnSheet]}
          >
            {gapShown !== null ? (
              <SharingGapCard
                phase={gapShown}
                nowMs={nowMs}
                onClose={gap.closeBack}
                onLearnMore={() => setExplainingSaving(true)}
                onStartAgain={gap.startAgain}
                onLayout={(event) => setNewsHeight(Math.round(event.nativeEvent.layout.height))}
              />
            ) : newsWaiting !== null ? (
              <NewsCard card={newsWaiting} onLayout={(event) => setNewsHeight(Math.round(event.nativeEvent.layout.height))} />
            ) : null}
          </Animated.View>
        ) : null}

        <BottomSheet
          ref={sheet}
          index={1}
          snapPoints={snapPoints}
          enableDynamicSizing={false}
          animatedPosition={position}
          animatedIndex={sheetAt}
          onAnimate={onSheetAnimate}
          onChange={setSheetIndex}
          backgroundStyle={[styles.sheet, { backgroundColor: surface }]}
          handleIndicatorStyle={[styles.handle, { backgroundColor: handle }]}
        >
          {openPerson ? (
            <BottomSheetScrollView
              key={openPerson.member.uid}
              contentContainerStyle={[styles.list, styles.page]}
              {...scrollProps}
            >
              <PersonPage
                uid={openPerson.member.uid}
                name={openPerson.name}
                level={openPerson.member.level}
                freshness={openPerson.freshness}
                spot={openPerson.spot}
                spotMs={openPerson.spotMs}
                breakUntil={openPerson.member.breakUntil}
                loading={openPerson.loading}
                failed={openPerson.failed}
                liveLine={openPerson.liveLine}
                saving={openPerson.saving}
                mayNeedOpening={openPerson.mayNeedOpening}
                whereLine={whereOf(openPerson)}
                place={openPerson.access === 'street' && openPerson.spot ? placeAt(openPerson.spot, circlePlaces) : null}
                somewhere={somewhereNew({
                  cid: circle?.cid ?? null,
                  spot: openPerson.access === 'street' ? openPerson.spot : null,
                  place: openPerson.spot ? placeAt(openPerson.spot, circlePlaces) : null,
                  freshness: openPerson.freshness,
                  isMoving: isMoving(openPerson),
                  roughM: ROUGH_M,
                  words: whereOnly(openPerson),
                })}
                metersAway={recentMySpot && openPerson.spot ? metersBetween(recentMySpot, openPerson.spot) : null}
                mySpot={myPace === 'moving' ? 'moving' : 'still'}
                units={units}
                nowMs={serverNow}
                onBack={closePage}
                onExplainLive={openPerson.slowed ? () => setExplainingSlowed(true) : undefined}
                blockRow={{
                  ...pageRowLabel(openPerson.name),
                  onPress: () =>
                    personSheet.open({ uid: openPerson.member.uid, name: openPerson.name, blocked: false }, sheetCircle),
                }}
              />
            </BottomSheetScrollView>
          ) : tapped ? (
            <BottomSheetScrollView key={`group:${openKey}`} contentContainerStyle={[styles.list, styles.page]} {...scrollProps}>
              <GroupPage title={group.title} where={group.where} onBack={closeGroup}>
                {faceOrder(tapped.ids, (id) => byUid[id]?.freshness === 'live', ME).map((id) => {
                  const person = byUid[id];
                  return id === ME ? (
                    <YouInGroup key={ME} uid={uid ?? ''} name={user ? memberName(user) : null} photo={myPhoto} />
                  ) : person ? (
                    personRow(person, group.isWhere(person))
                  ) : null;
                })}
              </GroupPage>
            </BottomSheetScrollView>
          ) : (
            <BottomSheetFlatList
              data={people}
              keyExtractor={(person: Person) => person.member.uid}
              contentContainerStyle={[styles.list, styles.readable]}
              {...scrollProps}
              ListHeaderComponent={
                <View>
                  <Pressable
                    testID='people-sheet-header'
                    accessibilityRole='button'
                    accessibilityLabel={hasCircle ? `${circleName}, ${countLine}. Show everyone` : 'Your people'}
                    onPress={() => sheet.current?.snapToIndex(2)}
                    className='flex-row items-baseline justify-between gap-3 pb-1.5 pt-3.5'
                  >
                    <Text numberOfLines={1} className='font-title text-foreground flex-1 text-2xl'>
                      {hasCircle ? circleName : 'Your people'}
                    </Text>
                    {hasCircle ? <Text className='font-sans text-muted-foreground text-sm'>{countLine}</Text> : null}
                  </Pressable>
                  {circles.failed && circles.list.length > 0 ? couldntLoad : null}
                  {/* One at a time on the map, most important first, so the people stay in view at larger text: the banner
                      in short, else one closable line (owner, Dec 23: flagged where it matters). Sharing shows them all. */}
                  <RequiredBanner className='mb-2' short />
                  {/* While Live is on, its own card says power saving slows it, with what they can do about it. */}
                  {banner ? null : myLive && !isMyLiveClosed ? (
                    <MyLiveCard
                      className='mb-2'
                      live={myLive}
                      onOpen={myLiveSheet.open}
                      onClose={closeMyLive}
                    />
                  ) : gap.isSaving && !myLive ? (
                    <PowerSavingCard
                      className='mb-2'
                      onClose={gap.closeSaving}
                      onLearnMore={() => setExplainingSaving(true)}
                    />
                  ) : (
                    <PermissionNudges className='mb-2' max={1} />
                  )}
                  <StayCard offers={placeOffers} />
                </View>
              }
              ListEmptyComponent={
                circles.failed && circles.list.length === 0 ? (
                  couldntLoad
                ) : blocked.length > 0 ? undefined : (
                  <View className='gap-3 py-4'>
                    <Text className='font-sans text-muted-foreground text-base'>
                      {loading
                        ? 'Finding your people…'
                        : hasCircle
                          ? "Nobody else is in this circle yet. Once someone joins, they show up here with how long ago their spot was seen."
                          : 'Once you start or join a circle, the people in it show up here, each with how long ago their spot was seen.'}
                    </Text>
                    {!loading && !hasCircle ? (
                      <Button
                        testID='map-start-or-join'
                        size='sm'
                        className='self-start'
                        onPress={() => router.push('/onboarding/start-or-join')}
                      >
                        Start or join a circle
                      </Button>
                    ) : null}
                  </View>
                )
              }
              // Spacing, not lines, between people (owner, Dec 25: agents over-suggest dividers).
              ItemSeparatorComponent={() => <View className='h-1' />}
              ListFooterComponent={
                uid ? (
                  <View className='gap-1 pt-1'>
                    {blocked.map((member) => (
                      <BlockedRow
                        key={member.uid}
                        uid={member.uid}
                        name={nameOf(member)}
                        onPress={() =>
                          personSheet.open({ uid: member.uid, name: nameOf(member), blocked: true }, sheetCircle, 'unblock')
                        }
                      />
                    ))}
                    <YouRow
                      uid={uid}
                      name={user ? memberName(user) : null}
                      photo={myPhoto}
                      freshness={myFreshness}
                      spotMs={mySpotMs}
                      nowMs={serverNow}
                      where={myWhere}
                      onPress={centerOnMe}
                    />
                  </View>
                ) : undefined
              }
              renderItem={({ item: person }: { item: Person }) => personRow(person)}
            />
          )}
          <ScrollFade fade={fade} on='sheet' />
        </BottomSheet>
      </View>

      <CirclePicker
        uid={uid ?? ''}
        circles={switcherCircles}
        selectedCid={circle?.cid ?? null}
        nowMs={serverNow}
        pause={myPause}
        noSignal={noSignal}
        isOpen={picking}
        myLive={myLive}
        onExplainMyLive={() => {
          setPicking(false);
          myLiveSheet.open();
        }}
        onClose={() => setPicking(false)}
        onPick={(cid) => {
          setPickedCid(cid);
          setOpenUid(null);
          setPicking(false);
        }}
      />

      <OpenInMapsSheet
        person={mapsPerson}
        isOpen={mapsFor?.isOpen ?? false}
        onDone={() => setMapsFor((shown) => (shown === null ? null : { ...shown, isOpen: false }))}
        onClose={() => setMapsFor(null)}
        nowMs={serverNow}
      />

      <Sheet
        isOpen={explainingSlowed}
        onClose={() => setExplainingSlowed(false)}
        title='Live slowed'
        description={SLOWED_EXPLAINER}
        footer={
          <Button size='full' onPress={() => setExplainingSlowed(false)}>
            Got it
          </Button>
        }
      >
        <View />
      </Sheet>

      <MyLiveSheet live={myLive} isOpen={myLiveSheet.isOpen} onClose={myLiveSheet.close} />
      <PowerSavingSheet isOpen={explainingSaving} onClose={() => setExplainingSaving(false)} />

      {personSheet.sheet}
    </Screen>
  );
}

// Rounded 28pt at the top with the 40×5 handle and no shadow, as the shared Sheet draws it.
/** The column of round buttons down the right side: 44pt buttons, 16pt from the edge, and room around them. */
const SIDE_COLUMN_PT = 72;
/** From one round button to the next in a column: 44pt and an 8pt gap. */
const SIDE_STEP_PT = 52;

const styles = StyleSheet.create({
  // Read by Maestro, never seen: a line too small and faint to show, in development builds only.
  probe: { position: 'absolute', left: 0, top: 0, fontSize: 2, lineHeight: 3, opacity: 0.02 },
  // The pill's touch area is at least 48pt tall (Nova's rule for anything tapped).
  // An edge marker's slot: wide enough for any pill, centered on the marker's spot; the arrow sits on top.
  edgeSlot: { position: 'absolute', width: 240, alignItems: 'center', justifyContent: 'center' },
  edgeTouch: { minHeight: 48, justifyContent: 'center' },
  // A small solid arrow pointing east before it's turned toward them (a CSS triangle: no dashes, no picture).
  edgeArrow: {
    position: 'absolute',
    width: 0,
    height: 0,
    borderTopWidth: 6,
    borderBottomWidth: 6,
    borderLeftWidth: 9,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: '#1E1A26',
  },
  pileTouch: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  tappedPlace: { position: 'absolute' },
  pileButton: { position: 'absolute', width: OPEN_BUTTON_PT, height: OPEN_BUTTON_PT, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  probeButton: { position: 'absolute', left: 0, top: 0, width: 8, height: 8, opacity: 0.02 },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  handle: { width: 40, height: 5, borderRadius: 3 },
  list: { paddingHorizontal: 20, paddingBottom: 24 },
  newsOnSheet: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  // Unfolded, the page keeps a readable width, centred, and the map fills the screen (docs/conventions/foldables.md).
  page: { width: '100%', maxWidth: READABLE_WIDTH, alignSelf: 'center' },
  // The people list keeps a readable width when the sheet spans an unfolded Fold (`foldables.md`); the map fills it.
  readable: { width: '100%', maxWidth: READABLE_WIDTH, alignSelf: 'center' },
  center: { flexShrink: 0 },
  ridesOnSheet: {
    position: 'absolute',
    top: -RIDE_HEIGHT,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    // With larger text the credit wraps and shrinks, and Center on me keeps its size beside it (OnePlus 12, Dec 25).
    columnGap: 8,
  },
  // With See everyone above Center on me, the row starts one step higher, so its bottom stays where it was.
  ridesTall: { top: -(RIDE_HEIGHT + SIDE_STEP_PT) },
});

/**
 * A person's pin with the place they're at (owner's pick D, Dec 25): the pin at full size, the place's icon tucked under
 * it, and once tapped, the place's name in a label above it (or below, to keep clear of someone else). Space is kept on
 * the other side too, so the pin itself stays centred on the person's spot.
 * How fast they go sits beside the place's icon, or above the pin when someone else's pin is right below.
 */
function PinWithPlace({
  places,
  label = null,
  speed = null,
  isSpeedAbove = false,
  children,
}: {
  /** The places they're at: one for a person, more for a group spread over places side by side. */
  places: VisiblePlace[];
  label?: 'above' | 'below' | null;
  speed?: string | null;
  isSpeedAbove?: boolean;
  children: ReactNode;
}) {
  const { fontScale } = useWindowDimensions();
  // Always the same views around the picture, so it is never made again as they start and stop moving.
  const place = places[0] ?? null;
  const tag = place ? (
    <View testID='map-place-label' className='bg-popover border-border max-w-[200px] rounded-xl border px-3 py-1.5'>
      <Text numberOfLines={1} className='text-foreground font-sans-bold text-sm'>
        {place.name}
      </Text>
    </View>
  ) : null;
  const mark = speed === null ? null : <SpeedMark text={speed} />;
  // A tapped pin's label has its own side worked out, so the speed stays below it.
  const goesAbove = mark !== null && isSpeedAbove && !label;
  const markRoom = mark === null ? 0 : markHeight(fontScale) - MARK_TUCK_PT;
  const under = Math.max(place ? TAB_SPACE : 0, goesAbove ? 0 : markRoom);
  // The same room on both sides keeps the picture on their spot.
  const room = Math.max(goesAbove ? markRoom : 0, under + (label ? LABEL_SPACE - TAB_SPACE : 0));
  return (
    <View className='items-center'>
      <View className='z-10 items-center justify-end' style={{ height: room }}>
        {label === 'above' ? tag : goesAbove ? <View style={{ marginBottom: -MARK_TUCK_PT }}>{mark}</View> : null}
      </View>
      {children}
      <View className='items-center' style={{ height: room }}>
        <View className='flex-row items-start gap-1' style={{ height: under }}>
          {places.map((one) => (
            <PlaceTab key={one.key} kind={one.kind} />
          ))}
          {mark && !goesAbove ? <View style={{ marginTop: -MARK_TUCK_PT }}>{mark}</View> : null}
        </View>
        {label === 'below' ? tag : null}
      </View>
    </View>
  );
}

/** Room an edge pill keeps above a pin on show, for the "You" tag. */
const PIN_ROOM_PT = 25;
/** And on its other sides: the pin's border. */
const PIN_EDGE_PT = 3;
/** What a place's icon and name cover in the middle of an opened group. */
const MIDDLE_REACH: Reach = { side: PLACE_NAME_PT.ring / 2, up: 18, down: 46 };

/** The height the tucked-in place icon adds under a pin, matched above so the pin stays on its spot. */
const TAB_SPACE = 16;
/** The height kept for a tapped pin's label, above and below alike. */
const LABEL_SPACE = 44;
/** What takes a tap on a tapped pin's place, from the pin's middle: its name above and its icon under it, or both under it. */
const TAPPED_PLACE_BOXES = {
  above: [
    { top: -68, width: 128, height: 48 },
    { top: 20, width: 48, height: 48 },
  ],
  below: [{ top: 20, width: 128, height: 60 }],
} as const;

/**
 * Where a tapped pile's pins land on screen once the camera has flown to `center` at `zoom` with `pad`: whether every
 * pair is clear of each other and every pin is clear of the sheet's top edge. Read by pin-looks.yaml.
 */
function spreadReport(
  pins: PilePin[],
  center: [number, number],
  zoom: number,
  pad: { top: number; right: number; bottom: number; left: number },
  size: { width: number; height: number },
  sheetTop: number,
): string {
  const half = PIN_TOUCH_PT / 2;
  const [cx, cy] = worldPoint(center[0], center[1], zoom);
  const x0 = pad.left + (size.width - pad.left - pad.right) / 2;
  const y0 = pad.top + (size.height - pad.top - pad.bottom) / 2;
  const points = pins.map((pin) => {
    const [x, y] = worldPoint(pin.lon, pin.lat, zoom);
    return [x - cx + x0, y - cy + y0];
  });
  let closest = Infinity;
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++)
      closest = Math.min(closest, Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]));
  const lowest = Math.max(...points.map(([, y]) => y + half));
  const apart = closest >= PIN_TOUCH_PT ? 'yes' : 'no';
  const clear = lowest <= sheetTop ? 'yes' : 'no';
  return `apart:${apart} (${Math.round(closest)} pt) above-sheet:${clear} (${Math.round(sheetTop - lowest)} pt)`;
}
