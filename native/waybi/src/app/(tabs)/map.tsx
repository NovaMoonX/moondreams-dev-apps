import BottomSheet, { BottomSheetFlatList, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import {
  Camera,
  type CameraRef,
  Layer,
  type LayerSpecification,
  Map,
  type StyleSpecification,
} from '@maplibre/maplibre-react-native';
import { Button, READABLE_WIDTH, Screen, Sheet, useToast } from '@moondreams/native-ui';
import { router, useFocusEffect, useIsFocused, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, BackHandler, Linking, Platform, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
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
import { memberChangesAt, memberShows } from '@/data/breakTimes';
import { memberName } from '@/data/circles';
import { type Freshness, nextChangeAtMs, type Pace, personFreshness, readFreshness, readPace, spotTimeMs } from '@/data/freshness';
import { useNoSignal } from '@/data/connection';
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
import { type LiveSpot, watchLiveSpot, watchServerTimeOffset } from '@/data/spots';
import { useShowError } from '@/debug/DebugDetails';
import { liveDetail, pinLook, readLiveDot, readsFor } from '@/live/liveDot';
import { formatDistance } from '@/lib/units';
import { useInFront } from '@/lib/useInFront';
import { useUnits } from '@/lib/useUnits';
import { slowedExplainer, viewerPausedLine } from '@/live/liveCopy';
import { CircleButton, CirclePicker } from '@/map/CircleSwitcher';
import { cameraFrame, FRAME_START, framePadding, type FrameSpot, middleSheetHeight, nextFrameStep, whoToFrame } from '@/map/frame';
import { LiveDotPin } from '@/map/LiveDotPin';
import { OpenInMapsSheet } from '@/map/OpenInMapsSheet';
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
import { MAP_TILES_URL, mapDataAt, useCirclePlaces, useFirstMapHint, useWhereNames, type WhereAsk } from '@/map/useWhereNames';
import { isMoving, type LatLon, metersBetween, type WhereAccess, whereLine } from '@/map/whereLine';
import { PersonPage } from '@/person/PersonPage';
import { useMyLivePause } from '@/live/useMyLivePause';
import { useReceivedLog } from '@/tracking/useReceivedLog';
import { YouRow } from '@/map/YouRow';
import { PermissionNudges } from '@/permissions/PermissionNudges';
import { RequiredBanner, useRequiredBanner } from '@/permissions/RequiredBanner';
import { NewsCard } from '@/news/NewsCard';
import { useNewsCard } from '@/news/news';
import { MyPin } from '@/map/MyPin';
import { pinPhotoState, usePhotosReady } from '@/map/photoReady';
import { RefreshingPin } from '@/map/pinRefresh';
import { NewPlaceCard, StayCard, usePlaceOffers } from '@/places/PlaceSuggestionCards';
import { useTrialStay } from '@/places/trialStay';
import { PlacesOnMap } from '@/places/PlacesOnMap';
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
  /** When **Live** gives way to the spot's age. */
  liveUntilMs: number | null;
  /** How often their phone sends right now, which sets when **Last seen** shows (src/data/freshness.ts `readPace`). */
  pace: Pace;
};

/** What a screen reader says for a person's pin: their name, and Live or why it is slowed. */
const pinLabel = ({ name, freshness, slowed, liveLine }: Person) =>
  [name ?? UNNAMED, freshness === 'live' ? 'Live' : null, slowed ? liveLine : null].filter(Boolean).join(', ');

const AddPersonIcon = ({ color }: { color: string }) => (
  <Svg width={22} height={22} viewBox='0 0 24 24' fill='none' stroke={color} strokeWidth={2} strokeLinecap='round'>
    <Circle cx={10} cy={8} r={4} />
    <Path d='M3 20c1-4 4-6 7-6s6 2 7 6' />
    <Path d='M19 8v6M16 11h6' />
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
  const mySpot = uid ? (reads[uid]?.spot ?? null) : null;
  const trialStay = useTrialStay();
  // Two quiet place offers, on this phone only (src/places/PlaceSuggestionCards.tsx).
  const placeOffers = usePlaceOffers({
    uid,
    inFront,
    now: serverNow,
    mine: myRecords,
    places,
    here: mySpot ? { lat: mySpot.lat, lng: mySpot.lon } : null,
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
    const byAge = personFreshness({ atMs: spotMs, breakUntil: member.breakUntil, isLiveLevel: false, pace }, serverNow);
    const freshness = byAge !== 'break' && dot?.isLive ? 'live' : byAge;
    const onBreak = freshness === 'break';
    const sees = seesSpot(member) || seesLive(member);
    const shows = memberShows(member, serverNow);
    const access: WhereAccess =
      shows === 'live' || shows === 'spot' || shows === 'goLive' ? 'street' : shows === 'places' ? 'places' : 'none';
    const pending = (seesSpot(member) && read === undefined) || (seesLive(member) && liveRead === undefined);
    return {
      member,
      name: names[member.uid] ?? null,
      freshness: sees || onBreak ? freshness : 'none',
      spot: onBreak ? null : spot,
      spotMs: onBreak ? null : spotMs,
      loading: sees && spot === null && pending,
      failed: spot === null && !pending && ((read?.failed ?? false) || (liveRead?.failed ?? false)),
      liveLine: dot && !onBreak && dot.pause !== null ? liveDetail(dot, viewerPausedLine) : null,
      liveActivity: dot && !onBreak && dot.pause === null ? liveDetail(dot, viewerPausedLine) : null,
      access,
      moving: dot?.moving ?? null,
      speedMps: dot?.speedMps ?? null,
      where: null,
      slowed: !onBreak && (dot?.slowed ?? false),
      liveUntilMs: onBreak ? null : (dot?.liveUntilMs ?? null),
      pace,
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
  const whereOf = (person: Person, distance: (meters: number) => string | null) =>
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
      units,
      distance,
    }) ?? person.liveActivity;
  const people: Person[] = unworded.map((person) => ({
    ...person,
    where: whereOf(person, (meters) => formatDistance(meters, units)),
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
        units,
        distance: (meters) => formatDistance(meters, units),
      })
    : null;
  const showHint = useFirstMapHint(people.some((person) => person.spot !== null));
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
      person.spotMs === null ? [] : [nextChangeAtMs(person.spotMs, serverNow, { isLiveLevel: false, pace: person.pace })],
    ),
    ...people.flatMap((person) => (person.liveUntilMs === null ? [] : [person.liveUntilMs])),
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
  const [sheetIndex, setSheetIndex] = useState(1);
  const [areaHeight, setAreaHeight] = useState(0);
  // What's new, one small card just above the list, only in a circle: with no circle the list asks them to start one.
  // It steps aside while someone's page is open, and is back with the list.
  const newsFits = circle !== null && openPerson === null;
  const newsShown = useNewsCard(inFront && newsFits && sheetIndex < TOP_SNAP);
  const newsWaiting = newsFits ? newsShown : null;
  const [newsHeight, setNewsHeight] = useState(NEWS_HEIGHT);
  // The list gives up the room the card takes, so the map, its people and the row above the card stay where they were.
  // RIDE_HEIGHT already holds the row's own gap above the sheet, which the card's takes the place of.
  const newsRoom = newsWaiting === null ? 0 : newsHeight + NEWS_ROW_GAP + NEWS_ABOVE_SHEET - RIDE_GAP;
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

  const paddingAt = useCallback(
    (index: number) =>
      framePadding({
        areaHeight,
        topCovered,
        bottomCovered: (index === 1 ? middleHeight : areaHeight * SNAPS[Math.min(Math.max(index, 0), TOP_SNAP)]) + RIDE_HEIGHT + newsRoom,
      }),
    [areaHeight, topCovered, middleHeight, newsRoom],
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

  // The map keeps the person whose page is open in view as they move, and goes to them when their spot comes in after
  // the page opened, until the viewer moves the map or asks for their own spot. A tap on them takes it back.
  const following = useRef(false);
  const openLat = openPerson?.spot?.lat ?? null;
  const openLon = openPerson?.spot?.lon ?? null;
  useEffect(() => {
    if (following.current && openLat !== null && openLon !== null) flyTo({ lat: openLat, lon: openLon });
  }, [openUid, openLat, openLon, flyTo]);

  // Where the list rested when someone's page took its place, so closing the page puts it back there.
  const listIndex = useRef(1);
  const openPage = (person: Person) => {
    if (openUid === null) listIndex.current = sheetIndex;
    following.current = true;
    // The circle on show stays the one they were opened from, even if another now sorts first.
    if (circle) setPickedCid(circle.cid);
    setOpenUid(person.member.uid);
    // Tapped again with their page already open, nothing else changes, so the map goes back to them here.
    if (person.member.uid === openUid && person.spot) flyTo(person.spot);
    sheet.current?.snapToIndex(1);
  };
  const closePage = useCallback(() => {
    following.current = false;
    setOpenUid(null);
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

  // Back closes someone's page, then folds an opened-up list down, before it leaves the map; only while the map is the
  // tab in front.
  const pageOpen = openPerson !== null;
  useFocusEffect(
    useCallback(() => {
      if (!pageOpen && sheetIndex < TOP_SNAP) return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (pageOpen) closePage();
        else sheet.current?.snapToIndex(1);
        return true;
      });
      return () => subscription.remove();
    }, [sheetIndex, pageOpen, closePage]),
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
            style={StyleSheet.absoluteFill}
            mapStyle={style}
            logo={false}
            attribution={false}
            compass={false}
            touchPitch={false}
            onRegionWillChange={(event) => {
              tilesCheck.current += 1;
              markTiles(false);
              if (!event.nativeEvent.userInteraction) return;
              touched.current = frameFor;
              following.current = false;
            }}
            onRegionDidChange={(event) => {
              if (__DEV__) setShownZoom(event.nativeEvent.zoom);
              setPlacesInView(event.nativeEvent.zoom >= PLACES_MIN_ZOOM);
              setPlacesZoom(event.nativeEvent.zoom);
            }}
            onDidFinishLoadingStyle={() => setStyleLoads((count) => count + 1)}
            onDidFinishRenderingFrameFully={__DEV__ ? checkTiles : undefined}
          >
            <Camera ref={camera} initialViewState={{ center: [-98.5, 39.5], zoom: 2.5 }} />
            {layers.map((layer) => (
              <Layer key={layer.id} {...layer} />
            ))}
            {placesInView ? (
              <PlacesOnMap
                places={places}
                cid={circle?.cid ?? null}
                pinsKey={pinsKey}
                people={[...pinned.map((person) => person.spot as LiveSpot), ...(mySpot ? [mySpot] : [])]}
                zoom={placesZoom}
              />
            ) : null}
            {pinned.map((person) => {
              const spot = person.spot as LiveSpot;
              return (
                <LiveDotPin
                  key={person.member.uid}
                  id={person.member.uid}
                  lngLat={[spot.lon, spot.lat]}
                  lookKey={`${pinsKey}:${pinLook({ ...person, photo: pinPhotoState(photos[person.member.uid] ?? null, readyPhotos) })}`}
                  onPress={() => openPage(person)}
                >
                  <View accessibilityLabel={pinLabel(person)}>
                    <PersonAvatar
                      uid={person.member.uid}
                      name={person.name}
                      photo={photos[person.member.uid] ?? null}
                      freshness={person.freshness}
                      slowed={person.slowed}
                      onMap
                    />
                  </View>
                </LiveDotPin>
              );
            })}
            {mySpot ? (
              <RefreshingPin
                key={`me${pinsKey}:${pinPhotoState(myPhoto, readyPhotos)}`}
                id='me'
                lngLat={[mySpot.lon, mySpot.lat]}
              >
                <MyPin uid={uid ?? ''} name={user ? memberName(user) : null} photo={myPhoto} />
              </RefreshingPin>
            ) : null}
          </Map>
        ) : (
          <View testID='map-waiting' style={[StyleSheet.absoluteFill, { backgroundColor: land }]} />
        )}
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
          // Each pin on the map with the look it was last made with, so a screens flow waits for an old spot's pin to be
          // made again before its picture (a half-redrawn pin once showed as a plain green dot, Dec 24).
          <Text testID='map-pin-looks' style={styles.probe}>
            {pinned.map((person) => `${person.name ?? person.member.uid}:${person.freshness}`).join(' ') || 'no pins'}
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
          style={[styles.ridesOnSheet, ridesOnSheet]}
        >
          <Pressable
            accessibilityRole='link'
            onPress={() => Linking.openURL(COPYRIGHT_URL)}
            className='bg-popover shrink rounded-full px-2 py-1'
          >
            <Text className='font-sans text-muted-foreground text-[11px]'>© OpenStreetMap · OpenMapTiles · OpenFreeMap</Text>
          </Pressable>
          <Animated.View pointerEvents={centerIsClear ? 'auto' : 'none'} style={[styles.center, centerFades]}>
            <Pressable
              accessibilityRole='button'
              accessibilityLabel='Center on me'
              onPress={centerOnMe}
              className='bg-popover border-border h-11 w-11 items-center justify-center rounded-full border'
            >
              <CenterIcon color={ink} />
            </Pressable>
          </Animated.View>
        </Animated.View>
        {newsWaiting !== null ? (
          <Animated.View
            pointerEvents={sheetIndex === TOP_SNAP ? 'none' : 'box-none'}
            style={[styles.newsOnSheet, { top: -(newsHeight + NEWS_ABOVE_SHEET) }, newsRidesOnSheet]}
          >
            <NewsCard card={newsWaiting} onLayout={(event) => setNewsHeight(Math.round(event.nativeEvent.layout.height))} />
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
            <BottomSheetScrollView key={openPerson.member.uid} contentContainerStyle={[styles.list, styles.page]}>
              <PersonPage
                uid={openPerson.member.uid}
                name={openPerson.name}
                photo={photos[openPerson.member.uid] ?? null}
                level={openPerson.member.level}
                freshness={openPerson.freshness}
                spot={openPerson.spot}
                spotMs={openPerson.spotMs}
                breakUntil={openPerson.member.breakUntil}
                loading={openPerson.loading}
                failed={openPerson.failed}
                liveLine={openPerson.liveLine}
                // How far away they are has its own card on the page.
                whereLine={whereOf(openPerson, () => null)}
                metersAway={recentMySpot && openPerson.spot ? metersBetween(recentMySpot, openPerson.spot) : null}
                mySpot={myPace === 'moving' ? 'moving' : 'still'}
                units={units}
                nowMs={serverNow}
                onBack={closePage}
                onExplainLive={openPerson.slowed ? () => setExplainingSlowed(true) : undefined}
                blockRow={{
                  label: pageRowLabel(openPerson.name, sheetCircle?.canRemove ?? false),
                  // With one thing to do, its question comes straight away.
                  onPress: () =>
                    personSheet.open(
                      { uid: openPerson.member.uid, name: openPerson.name, blocked: false },
                      sheetCircle,
                      sheetCircle?.canRemove ? 'choices' : 'block',
                    ),
                }}
              />
            </BottomSheetScrollView>
          ) : (
            <BottomSheetFlatList
              data={people}
              keyExtractor={(person: Person) => person.member.uid}
              contentContainerStyle={[styles.list, styles.readable]}
              ListHeaderComponent={
                <View>
                  <Pressable
                    testID='people-sheet-header'
                    accessibilityRole='button'
                    accessibilityLabel={hasCircle ? `${circleName}, ${countLine}. Show everyone` : 'Your people'}
                    onPress={() => sheet.current?.snapToIndex(2)}
                    className='flex-row items-baseline justify-between pb-1.5 pt-3.5'
                  >
                    <Text numberOfLines={1} className='font-title text-foreground flex-1 text-2xl'>
                      {hasCircle ? circleName : 'Your people'}
                    </Text>
                    {hasCircle ? <Text className='font-sans text-muted-foreground text-sm'>{countLine}</Text> : null}
                  </Pressable>
                  {showHint ? (
                    <Text testID='map-first-hint' className='font-sans text-muted-foreground pb-1 text-sm'>
                      Tap someone to see them on the map.
                    </Text>
                  ) : null}
                  {circles.failed && circles.list.length > 0 ? couldntLoad : null}
                  {/* One at a time on the map, most important first, so the people stay in view at larger text: the banner
                      in short, else one closable line (owner, Dec 23: flagged where it matters). Sharing shows them all. */}
                  <RequiredBanner className='mb-2' short />
                  {banner ? null : <PermissionNudges className='mb-2' max={1} />}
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
              renderItem={({ item: person }: { item: Person }) => (
                <PersonRow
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
                  whereLine={person.where}
                  onExplainLive={person.slowed ? () => setExplainingSlowed(true) : undefined}
                />
              )}
            />
          )}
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
        description={slowedExplainer('them', Platform.OS === 'ios' ? 'ios' : 'android')}
        footer={
          <Button size='full' onPress={() => setExplainingSlowed(false)}>
            Got it
          </Button>
        }
      >
        <View />
      </Sheet>

      {personSheet.sheet}
    </Screen>
  );
}

// Rounded 28pt at the top with the 40×5 handle and no shadow, as the shared Sheet draws it.
const styles = StyleSheet.create({
  // Read by Maestro, never seen: a line too small and faint to show, in development builds only.
  probe: { position: 'absolute', left: 0, top: 0, fontSize: 2, lineHeight: 3, opacity: 0.02 },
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
});
