import {
  Camera,
  type CameraRef,
  GeoJSONSource,
  Layer,
  Map,
  ViewAnnotation,
} from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import {
  COPYRIGHT_URL,
  FIRST_LABEL_LAYER,
  MAP_CREDIT,
  useMapStyle,
} from '@/map/style';

import type { DayEntry } from './dayHistory';
import {
  dayBox,
  routeFeatures,
  stopDots,
  tripBox,
  type TripLine,
  tripLines,
  metresPerPoint,
  TAP_REACH_PT,
  tripNearTap,
} from './dayMap';

/** Before the map reports its zoom (it does once it settles), a tap reaches as at a city's streets. */
const FALLBACK_ZOOM = 14;

// A day on one map: each trip's route in its own colour over the stops, as dayMap.ts lays it out. As a card on the
// History screen it doesn't move (a tap opens the full screen); full screen it pans and zooms, a tap on a route picks
// that trip, and the picked trip's start and end times sit at its ends.

/** The route colours, in order (dayMap.ts ROUTE_COLORS): four hues set apart in global.css, none of them Live's green. */
const COLOR_VARS = [
  '--color-route-1',
  '--color-route-2',
  '--color-route-3',
  '--color-route-4',
] as const;
const EDGE = 40;

export function DayMap({
  entries,
  interactive,
  picked = null,
  onPick,
  timeOf,
  height,
  bottomCovered = 0,
}: {
  entries: DayEntry[];
  interactive: boolean;
  picked?: string | null;
  onPick?: (id: string | null) => void;
  /** The picked trip's end times, in the day's own zone and the phone's clock. */
  timeOf?: (ms: number) => string;
  /** A card's height; full screen fills its parent. */
  height?: number;
  /** How much of the map's bottom a sheet covers, so the framed routes stay above it. */
  bottomCovered?: number;
}) {
  const style = useMapStyle();
  const colors = [
    String(useCSSVariable(COLOR_VARS[0]) ?? ''),
    String(useCSSVariable(COLOR_VARS[1]) ?? ''),
    String(useCSSVariable(COLOR_VARS[2]) ?? ''),
    String(useCSSVariable(COLOR_VARS[3]) ?? ''),
  ];
  const land = String(useCSSVariable('--color-land') ?? '');
  const ink = String(useCSSVariable('--color-foreground') ?? '');
  const camera = useRef<CameraRef>(null);
  // The map's zoom after it last moved, so a tap's reach is a fingertip at any zoom.
  const zoom = useRef<number | null>(null);
  // The camera can't move before the map has loaded, so the first framing waits for it.
  const [loaded, setLoaded] = useState(false);

  const lines = useMemo(() => tripLines(entries), [entries]);
  const stops = useMemo(() => stopDots(entries), [entries]);
  const routes = useMemo(() => routeFeatures(lines, picked), [lines, picked]);
  const stopShapes = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: stops.map((s) => ({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
      })),
    }),
    [stops],
  );
  const pickedLine: TripLine | null =
    lines.find((line) => line.id === picked) ?? null;
  const box = pickedLine ? tripBox(pickedLine) : dayBox(lines, stops);
  const boxKey = box?.join(',') ?? '';
  // The whole day's box: the map opens on it, and a new day (another box) opens a new map. A fit sent on load
  // sometimes never moved the camera (CI's second run opened on the whole country), so opening uses no fit.
  const day = dayBox(lines, stops);
  const dayKey = day?.join(',') ?? '';
  const padding = {
    top: EDGE,
    right: EDGE,
    bottom: EDGE + bottomCovered,
    left: EDGE,
  };

  // A picked trip, and back to the whole day when it's let go; the opening view comes from initialViewState.
  const shownKey = useRef(dayKey);
  useEffect(() => {
    if (boxKey === '' || !loaded || boxKey === shownKey.current) return;
    shownKey.current = boxKey;
    const [w, s, e, n] = boxKey.split(',').map(Number);
    camera.current?.fitBounds([w, s, e, n], {
      padding: {
        top: EDGE,
        right: EDGE,
        bottom: EDGE + bottomCovered,
        left: EDGE,
      },
      duration: 300,
    });
  }, [boxKey, bottomCovered, loaded]);

  if (day === null)
    return (
      <View
        style={height ? { height } : StyleSheet.absoluteFill}
        className='bg-muted'
      />
    );

  return (
    <View
      style={height ? { height } : StyleSheet.absoluteFill}
      className='overflow-hidden'
    >
      <Map
        key={dayKey}
        style={StyleSheet.absoluteFill}
        mapStyle={style}
        logo={false}
        attribution={false}
        compass={false}
        touchPitch={false}
        touchRotate={false}
        dragPan={interactive}
        touchZoom={interactive}
        doubleTapZoom={interactive}
        onPress={
          interactive
            ? (event) => {
                // The press position only: the trip is worked out from Waybi's own routes, never asked of the map.
                const [lon, lat] = event.nativeEvent.lngLat;
                const reach =
                  TAP_REACH_PT *
                  metresPerPoint(zoom.current ?? FALLBACK_ZOOM, lat);
                onPick?.(tripNearTap(lines, [lon, lat], reach, picked));
              }
            : undefined
        }
        onRegionDidChange={(event) => {
          zoom.current = event.nativeEvent.zoom;
        }}
        onDidFinishLoadingMap={() => setLoaded(true)}
      >
        <Camera ref={camera} initialViewState={{ bounds: day, padding }} />
        {/* No onPress here: asking the map engine what it drew can close the app (#1959). The map's own press picks the
            nearest route (tripNearTap), and a tap away from every route shows every trip again. */}
        <GeoJSONSource id='day-routes' data={routes}>
          {/* A light edge under every route keeps two routes on one road apart, and each readable on the map. */}
          <Layer
            type='line'
            beforeId={FIRST_LABEL_LAYER}
            id='day-routes-edge'
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{
              'line-color': land,
              'line-width': ['match', ['get', 'state'], 'picked', 10, 8],
              'line-opacity': ['match', ['get', 'state'], 'faded', 0.4, 1],
            }}
          />
          <Layer
            type='line'
            beforeId={FIRST_LABEL_LAYER}
            id='day-routes-line'
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{
              'line-color': [
                'match',
                ['get', 'color'],
                0,
                colors[0],
                1,
                colors[1],
                2,
                colors[2],
                colors[3],
              ],
              'line-width': ['match', ['get', 'state'], 'picked', 6, 4],
              'line-opacity': ['match', ['get', 'state'], 'faded', 0.35, 1],
            }}
          />
        </GeoJSONSource>
        <GeoJSONSource id='day-stops' data={stopShapes}>
          <Layer
            type='circle'
            id='day-stops-dot'
            paint={{
              'circle-radius': 5,
              'circle-color': ink,
              'circle-stroke-color': land,
              'circle-stroke-width': 2,
            }}
          />
        </GeoJSONSource>
        {interactive && pickedLine && timeOf ? (
          <>
            <TimeChip
              id='trip-start'
              at={pickedLine.coords[0]}
              text={timeOf(pickedLine.fromMs)}
            />
            <TimeChip
              id='trip-end'
              at={pickedLine.coords[pickedLine.coords.length - 1]}
              text={pickedLine.ongoing ? 'Now' : timeOf(pickedLine.toMs)}
            />
          </>
        ) : null}
      </Map>
      <Pressable
        accessibilityRole='link'
        accessibilityLabel='Map data credit'
        onPress={() => Linking.openURL(COPYRIGHT_URL)}
        style={{ bottom: 6 + bottomCovered }}
        className='bg-popover/80 absolute right-1.5 rounded-md px-1.5 py-0.5'
      >
        <Text className='text-muted-foreground font-sans text-[10px]'>
          {MAP_CREDIT}
        </Text>
      </Pressable>
    </View>
  );
}

function TimeChip({
  id,
  at,
  text,
}: {
  id: string;
  at: [number, number];
  text: string;
}) {
  return (
    <ViewAnnotation id={id} lngLat={at}>
      <View className='bg-popover border-border rounded-full border px-2 py-0.5'>
        <Text className='text-foreground font-sans-bold text-xs'>{text}</Text>
      </View>
    </ViewAnnotation>
  );
}

/**
 * A day's map as a card that doesn't move; tapping it opens the map full screen. Only stops and trips are drawn: at
 * Arrive & leave a copy has neither, and the card isn't shown. Null when no trip has a route.
 */
export function DayMapCard({
  entries,
  onOpen,
  label,
}: {
  entries: readonly { kind: string }[];
  onOpen: () => void;
  label: string;
}) {
  // Unfiltered, so each trip keeps its place in the day and a row's trip is the map's (dayMap.ts reads only stops and
  // trips and passes over the rest).
  const drawn = entries as DayEntry[];
  if (tripLines(drawn).length === 0) return null;
  return (
    <Pressable
      testID='history-map-card'
      accessibilityRole='button'
      accessibilityLabel={label}
      onPress={onOpen}
      className='overflow-hidden rounded-[20px]'
    >
      <View pointerEvents='none'>
        <DayMap entries={drawn} interactive={false} height={180} />
      </View>
      <View className='bg-popover/90 absolute right-3 bottom-3 rounded-full px-3 py-1'>
        <Text className='font-sans-bold text-foreground text-sm'>Open map</Text>
      </View>
    </Pressable>
  );
}
