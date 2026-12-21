import BottomSheet, { BottomSheetFlatList } from '@gorhom/bottom-sheet';
import {
  Camera,
  type CameraRef,
  type LngLatBounds,
  Map,
  type StyleSpecification,
  ViewAnnotation,
} from '@maplibre/maplibre-react-native';
import { Button, Screen, Sheet, useToast } from '@moondreams/native-ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { PersonAvatar, PersonRow, UNNAMED } from '@/components/PersonRow';
import { type Freshness, personFreshness } from '@/data/freshness';
import {
  type CircleMember,
  type CircleMeta,
  watchCircleMembers,
  watchCircleMeta,
  watchMyCircleIds,
} from '@/data/sharing';
import { type LiveSpot, watchLiveSpot } from '@/data/spots';
import { useShowError } from '@/debug/DebugDetails';
import { Pip } from '@/onboarding/Pip';

// The map home (canvas boards ScreenMap and DarkMap): the circle on show, everyone in it you can see as an avatar
// at their spot, and a sheet listing them with how fresh each spot is. Ages are worked out on this phone from when
// each spot was taken (src/data/freshness.ts), and redrawn every half minute, so a spot that stops arriving fades
// from Live to its age while the screen is open. Tiles and attribution: docs/decisions/2026-12-21-waybi-map.md.

const TILES_URL = 'https://tiles.openfreemap.org/planet';
const GLYPHS_URL = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
const COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';
const TICK_MS = 30_000;
const PERSON_ZOOM = 15;
/** The list folded down, at the canvas's height, and opened up; the map keeps its people above the first two. */
const SNAPS = [0.22, 0.52, 0.9];
const SNAP_POINTS = SNAPS.map((share) => `${share * 100}%`);

type MapColors = { land: string; water: string; park: string; road: string; label: string; halo: string; building: string };

/** OpenStreetMap's data (OpenMapTiles layers, served by OpenFreeMap) in the canvas's calm map colours. */
function mapStyle(c: MapColors): StyleSpecification {
  const roadWidth = (base: number) =>
    ['interpolate', ['exponential', 1.5], ['zoom'], 8, base * 0.3, 14, base * 2, 18, base * 10] as never;
  return {
    version: 8,
    glyphs: GLYPHS_URL,
    sources: { openmaptiles: { type: 'vector', url: TILES_URL } },
    layers: [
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
      {
        id: 'road-name',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'transportation_name',
        minzoom: 14,
        layout: {
          'symbol-placement': 'line',
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
        },
        paint: { 'text-color': c.label, 'text-halo-color': c.halo, 'text-halo-width': 1.5 },
      },
      {
        id: 'place-name',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'village', 'suburb', 'neighbourhood']]],
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['match', ['get', 'class'], ['city', 'town'], 14, 12] as never,
        },
        paint: { 'text-color': c.label, 'text-halo-color': c.halo, 'text-halo-width': 1.5 },
      },
    ],
  };
}

/** Now, moved on every half minute while the screen is up. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

type CircleView = { cid: string; meta: CircleMeta | null; members: CircleMember[] };
type Circles = { loaded: boolean; list: CircleView[] };

/** The circles the signed-in person is in, each with its name and members, as they change. */
function useCircles(uid: string | null): Circles {
  const showError = useShowError();
  const [cids, setCids] = useState<{ uid: string; ids: string[] } | null>(null);
  const [metas, setMetas] = useState<Record<string, CircleMeta | null>>({});
  const [members, setMembers] = useState<Record<string, CircleMember[]>>({});

  useEffect(() => {
    if (uid === null) return;
    return watchMyCircleIds(
      uid,
      (ids) => setCids({ uid, ids: [...ids].sort() }),
      (error) => {
        setCids({ uid, ids: [] });
        showError("Couldn't load your circles.", error);
      },
    );
  }, [uid, showError]);

  const ids = cids !== null && cids.uid === uid ? cids.ids : null;
  const idsKey = ids?.join(',') ?? '';
  useEffect(() => {
    if (idsKey === '') return;
    const stops = idsKey.split(',').flatMap((cid) => [
      watchCircleMeta(
        cid,
        (meta) => setMetas((all) => ({ ...all, [cid]: meta })),
        (error) => showError("Couldn't load one of your circles.", error),
      ),
      watchCircleMembers(
        cid,
        (list) => setMembers((all) => ({ ...all, [cid]: list })),
        (error) => showError("Couldn't load who's in one of your circles.", error),
      ),
    ]);
    return () => stops.forEach((stop) => stop());
  }, [idsKey, showError]);

  const list = useMemo(
    () =>
      (ids ?? [])
        .filter((cid) => cid in members)
        .map((cid) => ({ cid, meta: metas[cid] ?? null, members: members[cid] }))
        .sort((a, b) => (a.meta?.name ?? '').localeCompare(b.meta?.name ?? '')),
    [ids, metas, members],
  );
  return { loaded: ids !== null && list.length === (ids?.length ?? 0), list };
}

type SpotRead = { spot: LiveSpot | null; failed: boolean };

/** The newest spot of each person listed, as it changes; a read the rules refuse is reported once per person. */
function useSpots(uids: string[], describe: (uid: string) => string): Record<string, SpotRead> {
  const showError = useShowError();
  const [reads, setReads] = useState<Record<string, SpotRead>>({});
  const describeRef = useRef(describe);
  useEffect(() => {
    describeRef.current = describe;
  });
  const key = [...uids].sort().join(',');

  useEffect(() => {
    if (key === '') return;
    const stops = key.split(',').map((uid) =>
      watchLiveSpot(
        uid,
        (spot) => setReads((all) => ({ ...all, [uid]: { spot, failed: false } })),
        (error) => {
          setReads((all) => ({ ...all, [uid]: { spot: null, failed: true } }));
          showError(`Couldn't load ${describeRef.current(uid)}'s spot on the map.`, error);
        },
      ),
    );
    return () => stops.forEach((stop) => stop());
  }, [key, showError]);

  return reads;
}

/** A member's name, once the circle stores the one from their sign-in. */
function nameOf(member: CircleMember): string | null {
  const { name } = member as CircleMember & { name?: unknown };
  return typeof name === 'string' && name.trim() !== '' ? name : null;
}

type Person = {
  member: CircleMember;
  name: string | null;
  freshness: Freshness;
  spot: LiveSpot | null;
  loading: boolean;
  failed: boolean;
};

const ChevronDown = ({ color }: { color: string }) => (
  <Svg width={16} height={16} viewBox='0 0 24 24' fill='none' stroke={color} strokeWidth={2.5} strokeLinecap='round' strokeLinejoin='round'>
    <Path d='M6 9l6 6 6-6' />
  </Svg>
);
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

/** A box around every spot on show, or null when there are none. */
function boundsOf(spots: LiveSpot[]): LngLatBounds | null {
  if (spots.length === 0) return null;
  return [
    Math.min(...spots.map((s) => s.lon)),
    Math.min(...spots.map((s) => s.lat)),
    Math.max(...spots.map((s) => s.lon)),
    Math.max(...spots.map((s) => s.lat)),
  ];
}

export default function MapHome() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const nowMs = useNow();
  const { addToast } = useToast();
  const circles = useCircles(uid);
  const [pickedCid, setPickedCid] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [inviting, setInviting] = useState(false);
  const circle = circles.list.find(({ cid }) => cid === pickedCid) ?? circles.list[0] ?? null;
  const circleName = circle?.meta?.name ?? 'Your circle';

  const others = useMemo(
    () => (circle?.members ?? []).filter((member) => member.uid !== uid).sort((a, b) => a.joinedAt - b.joinedAt),
    [circle, uid],
  );
  // Only a member at Live and not on a break lets this circle see their spot; anyone else's spot isn't read here,
  // even where another circle shares it.
  const showsSpot = (member: CircleMember) =>
    member.level === 'live' && (member.breakUntil === null || member.breakUntil <= nowMs);
  const watched = [...(uid ? [uid] : []), ...others.filter(showsSpot).map((member) => member.uid)];
  const names = useMemo(() => Object.fromEntries(others.map((member) => [member.uid, nameOf(member)])), [others]);
  const reads = useSpots(watched, (id) => names[id] ?? 'someone');
  const mySpot = uid ? (reads[uid]?.spot ?? null) : null;

  const people: Person[] = others.map((member) => {
    const read = showsSpot(member) ? reads[member.uid] : undefined;
    const spot = read?.spot ?? null;
    const freshness = personFreshness({ atMs: spot?.atMs ?? null, breakUntil: member.breakUntil }, nowMs);
    return {
      member,
      name: names[member.uid] ?? null,
      freshness: showsSpot(member) || freshness === 'break' ? freshness : 'none',
      spot: freshness === 'break' ? null : spot,
      loading: showsSpot(member) && read === undefined,
      failed: read?.failed ?? false,
    };
  });
  const pinned = people.filter((person) => person.spot !== null);

  const land = String(useCSSVariable('--color-land') ?? '');
  const water = String(useCSSVariable('--color-water') ?? '');
  const park = String(useCSSVariable('--color-park') ?? '');
  const road = String(useCSSVariable('--color-road') ?? '');
  const building = String(useCSSVariable('--color-muted') ?? '');
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const style = useMemo(
    () => mapStyle({ land, water, park, road, building, label: muted, halo: land }),
    [land, water, park, road, building, muted],
  );
  const surface = String(useCSSVariable('--color-popover') ?? '');
  const handle = String(useCSSVariable('--color-handle') ?? '');
  const ink = String(useCSSVariable('--color-foreground') ?? '');

  const camera = useRef<CameraRef>(null);
  const sheet = useRef<BottomSheet>(null);
  const [sheetIndex, setSheetIndex] = useState(1);
  const [areaHeight, setAreaHeight] = useState(0);
  const position = useSharedValue(0);
  const ridesOnSheet = useAnimatedStyle(() => ({ transform: [{ translateY: position.value }] }));

  // Each circle is framed once, when its first spots arrive; after that the map stays where the person moves it.
  const framed = useRef<string | null>(null);
  const spotsToFrame = [...pinned.map((person) => person.spot as LiveSpot), ...(mySpot ? [mySpot] : [])];
  const frameBounds = boundsOf(spotsToFrame);
  const frameKey = frameBounds?.join(',') ?? '';
  const frameFor = circle?.cid ?? 'none';
  useEffect(() => {
    if (frameKey === '' || framed.current === frameFor) return;
    framed.current = frameFor;
    const [west, south, east, north] = frameKey.split(',').map(Number);
    const padding = { top: 120, right: 60, bottom: 60, left: 60 };
    if (west === east && south === north) {
      camera.current?.flyTo({ center: [west, south], zoom: PERSON_ZOOM, padding, duration: 600 });
    } else {
      camera.current?.fitBounds([west, south, east, north], { padding, duration: 600 });
    }
  }, [frameKey, frameFor]);

  const goTo = useCallback((spot: LiveSpot) => {
    camera.current?.flyTo({ center: [spot.lon, spot.lat], zoom: PERSON_ZOOM, duration: 600 });
    sheet.current?.snapToIndex(1);
  }, []);

  const centerOnMe = () => {
    if (mySpot) goTo(mySpot);
    else addToast({ title: 'Your spot shows here once your phone has sent one.', type: 'info' });
  };

  // Back folds an opened-up list down before it leaves the map.
  useEffect(() => {
    if (sheetIndex < 2) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      sheet.current?.snapToIndex(1);
      return true;
    });
    return () => subscription.remove();
  }, [sheetIndex]);

  const countLine = `${others.length} ${others.length === 1 ? 'person' : 'people'}`;
  const hasCircle = circle !== null;
  const loading = uid !== null && !circles.loaded && circles.list.length === 0;

  return (
    <Screen inTabs scroll={false} className='px-0'>
      <View testID='map-screen' className='flex-1' onLayout={(event) => setAreaHeight(event.nativeEvent.layout.height)}>
        <Map
          style={StyleSheet.absoluteFill}
          mapStyle={style}
          logo={false}
          attribution={false}
          compass={false}
          touchPitch={false}
          contentInset={{ bottom: areaHeight * (sheetIndex === 0 ? SNAPS[0] : SNAPS[1]) }}
        >
          <Camera ref={camera} initialViewState={{ center: [-98.5, 39.5], zoom: 2.5 }} />
          {pinned.map((person) => {
            const spot = person.spot as LiveSpot;
            return (
              <ViewAnnotation
                key={person.member.uid}
                id={person.member.uid}
                lngLat={[spot.lon, spot.lat]}
                onPress={() => goTo(spot)}
              >
                <View accessibilityLabel={person.name ?? UNNAMED}>
                  <PersonAvatar uid={person.member.uid} name={person.name} freshness={person.freshness} onMap />
                </View>
              </ViewAnnotation>
            );
          })}
          {mySpot ? (
            <ViewAnnotation id='me' lngLat={[mySpot.lon, mySpot.lat]}>
              <View
                accessibilityLabel='You'
                className='bg-dusk border-popover h-9 w-9 items-center justify-center rounded-full border-[3px]'
              >
                <Pip size={26} />
              </View>
            </ViewAnnotation>
          ) : null}
        </Map>

        {hasCircle ? (
          <View className='absolute left-4 right-4 top-3 flex-row items-center justify-between'>
            <Pressable
              testID='circle-switcher'
              accessibilityRole='button'
              accessibilityLabel={`${circleName}, switch circle`}
              onPress={() => setPicking(true)}
              className='bg-popover border-border h-11 flex-row items-center gap-2 rounded-full border pl-2 pr-4'
            >
              <View className='bg-dusk h-[30px] w-[30px] items-center justify-center rounded-full'>
                <Pip size={24} />
              </View>
              <Text numberOfLines={1} className='font-sans-extrabold text-foreground max-w-[220px] text-base'>
                {circleName}
              </Text>
              <ChevronDown color={muted} />
            </Pressable>
            <Pressable
              accessibilityRole='button'
              accessibilityLabel='Add someone'
              onPress={() => setInviting(true)}
              className='bg-popover border-border h-11 w-11 items-center justify-center rounded-full border'
            >
              <AddPersonIcon color={ink} />
            </Pressable>
          </View>
        ) : null}

        {/* The map's own corner: the credit OpenStreetMap asks for, and Center on me, riding just above the sheet. */}
        <Animated.View pointerEvents='box-none' style={[styles.ridesOnSheet, ridesOnSheet]}>
          <Pressable
            accessibilityRole='link'
            onPress={() => Linking.openURL(COPYRIGHT_URL)}
            className='bg-popover rounded-full px-2 py-1'
          >
            <Text className='font-sans text-muted-foreground text-[11px]'>© OpenStreetMap · OpenMapTiles · OpenFreeMap</Text>
          </Pressable>
          <Pressable
            accessibilityRole='button'
            accessibilityLabel='Center on me'
            onPress={centerOnMe}
            className='bg-popover border-border h-11 w-11 items-center justify-center rounded-full border'
          >
            <CenterIcon color={ink} />
          </Pressable>
        </Animated.View>

        <BottomSheet
          ref={sheet}
          index={1}
          snapPoints={SNAP_POINTS}
          enableDynamicSizing={false}
          animatedPosition={position}
          onChange={setSheetIndex}
          backgroundStyle={[styles.sheet, { backgroundColor: surface }]}
          handleIndicatorStyle={[styles.handle, { backgroundColor: handle }]}
        >
          <BottomSheetFlatList
            data={people}
            keyExtractor={(person: Person) => person.member.uid}
            contentContainerStyle={styles.list}
            ListHeaderComponent={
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
            }
            ListEmptyComponent={
              <Text className='font-sans text-muted-foreground py-4 text-base'>
                {loading
                  ? 'Finding your people…'
                  : hasCircle
                    ? "Nobody else is in this circle yet. Once someone joins, they show up here with how long ago their spot was seen."
                    : 'Once you start or join a circle, the people in it show up here, each with how long ago their spot was seen.'}
              </Text>
            }
            ItemSeparatorComponent={() => <View className='bg-border ml-[58px] h-px' />}
            renderItem={({ item: person }: { item: Person }) => (
              <PersonRow
                uid={person.member.uid}
                name={person.name}
                level={person.member.level}
                freshness={person.freshness}
                atMs={person.spot?.atMs ?? null}
                breakUntil={person.member.breakUntil}
                loading={person.loading}
                failed={person.failed}
                nowMs={nowMs}
                onPress={person.spot ? () => goTo(person.spot as LiveSpot) : undefined}
              />
            )}
          />
        </BottomSheet>
      </View>

      <Sheet isOpen={picking} onClose={() => setPicking(false)} title='Your circles'>
        <View className='pb-2'>
          {circles.list.map((item) => {
            const count = item.members.filter((member) => member.uid !== uid).length;
            const selected = item.cid === circle?.cid;
            return (
              <Pressable
                key={item.cid}
                accessibilityRole='button'
                accessibilityState={{ selected }}
                onPress={() => {
                  setPickedCid(item.cid);
                  setPicking(false);
                }}
                className={`h-14 flex-row items-center justify-between rounded-2xl px-4 ${selected ? 'bg-secondary' : ''}`}
              >
                <Text numberOfLines={1} className='font-sans-extrabold text-foreground flex-1 text-base'>
                  {item.meta?.name ?? 'Your circle'}
                </Text>
                <Text className='font-sans text-muted-foreground text-sm'>
                  {`${count} ${count === 1 ? 'person' : 'people'}`}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Sheet>

      <Sheet
        isOpen={inviting}
        onClose={() => setInviting(false)}
        title='Add someone'
        description={`Coming soon: invite people to ${circleName} with a link, or a short code to read out.`}
        footer={
          <Button size='full' onPress={() => setInviting(false)}>
            OK
          </Button>
        }
      >
        <View />
      </Sheet>
    </Screen>
  );
}

// Rounded 28pt at the top with the 40×5 handle and no shadow, as the shared Sheet draws it.
const styles = StyleSheet.create({
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  handle: { width: 40, height: 5, borderRadius: 3 },
  list: { paddingHorizontal: 20, paddingBottom: 24 },
  ridesOnSheet: {
    position: 'absolute',
    top: -56,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
});
