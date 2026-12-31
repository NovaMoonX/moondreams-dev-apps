import {
  Camera,
  type CameraRef,
  GeoJSONSource,
  Layer,
  Map,
} from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useCSSVariable } from 'uniwind';

import {
  COPYRIGHT_URL,
  FIRST_LABEL_LAYER,
  MAP_CREDIT,
  useMapStyle,
} from '@/map/style';

import { PlaceIcon } from './parts';
import type { PlaceKind, Spot } from './placeModel';

// A place on the map: its circle, and in edit mode a pin fixed in the middle that the map moves under (the
// walkthrough's step 5). The map zooms so the whole circle stays in view as the size changes.

const EARTH_RADIUS_M = 6_371_000;
/** MapLibre's meters per pixel at zoom 0 at the equator, for its 512-pixel tiles. */
const METERS_PER_PIXEL_Z0 = 78_271.517;
/** The share of the map's width the circle's width takes. */
const FILL = 0.6;

/** A ring of points `meters` from a centre, as a GeoJSON polygon. */
export function circlePolygon(center: Spot, meters: number): GeoJSON.Feature {
  const lat = (center.lat * Math.PI) / 180;
  const lng = (center.lng * Math.PI) / 180;
  const angular = meters / EARTH_RADIUS_M;
  const ring = Array.from({ length: 65 }, (_, index) => {
    const bearing = (index / 64) * 2 * Math.PI;
    const pointLat = Math.asin(
      Math.sin(lat) * Math.cos(angular) +
        Math.cos(lat) * Math.sin(angular) * Math.cos(bearing),
    );
    const pointLng =
      lng +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angular) * Math.cos(lat),
        Math.cos(angular) - Math.sin(lat) * Math.sin(pointLat),
      );
    return [(pointLng * 180) / Math.PI, (pointLat * 180) / Math.PI];
  });
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [ring] },
  };
}

/**
 * The zoom at which a circle of `meters` fills `FILL` of a map's shorter side, so a wide, short map (a place's page)
 * still shows the whole circle top to bottom.
 */
export function zoomFor(center: Spot, meters: number, width: number, height = width) {
  const metersPerPixel = (2 * meters) / (FILL * Math.max(Math.min(width, height), 120));
  const zoom = Math.log2(
    (METERS_PER_PIXEL_Z0 * Math.cos((center.lat * Math.PI) / 180)) /
      metersPerPixel,
  );
  return Math.min(18, Math.max(3, zoom));
}

function CenterPin() {
  const primary = String(useCSSVariable('--color-primary') ?? '');
  const background = String(useCSSVariable('--color-background') ?? '');
  return (
    <Svg width={28} height={36} viewBox='0 0 28 36'>
      <Path
        d='M14 35s-12-11-12-20a12 12 0 0 1 24 0c0 9-12 20-12 20z'
        fill={primary}
      />
      <Circle cx={14} cy={14} r={4.5} fill={background} />
    </Svg>
  );
}

export function PlaceMap({
  center,
  radiusM,
  height,
  onCenterChange,
  startZoomedOut = false,
  kind,
  testID,
}: {
  center: Spot;
  radiusM: number;
  height: number;
  /** Given, the map can be moved and a pin stays in the middle; the new centre comes back once the map settles. */
  onCenterChange?: (spot: Spot) => void;
  /** Waybi has no spot for the person, so the map starts on the whole country until they search or zoom in. */
  startZoomedOut?: boolean;
  /** Given, the place's icon sits in the middle in place of the pin, centred on the spot, as it will on the map. */
  kind?: PlaceKind;
  testID?: string;
}) {
  const style = useMapStyle();
  const primary = String(useCSSVariable('--color-primary') ?? '');
  const camera = useRef<CameraRef>(null);
  const [width, setWidth] = useState(0);
  const [panned, setPanned] = useState<Spot | null>(null);
  const reported = useRef<Spot | null>(null);
  const isEditing = onCenterChange !== undefined;
  const shown = isEditing && panned ? panned : center;
  const ring = useMemo(() => circlePolygon(shown, radiusM), [shown, radiusM]);

  // The size changed, or the place moved from outside (a search): zoom so the whole circle shows. A centre that came
  // back from the person moving the map keeps their zoom until the size changes.
  const zoomedFor = useRef<number | null>(null);
  useEffect(() => {
    if (width === 0) return;
    const fromPan =
      reported.current !== null &&
      reported.current.lat === center.lat &&
      reported.current.lng === center.lng;
    if (fromPan && zoomedFor.current === radiusM) return;
    if (startZoomedOut && zoomedFor.current === null && !fromPan) {
      zoomedFor.current = radiusM;
      return;
    }
    // A drag along the size slider changes the size many times a second; the camera follows once it pauses.
    const timer = setTimeout(() => {
      zoomedFor.current = radiusM;
      camera.current?.easeTo({
        center: [center.lng, center.lat],
        zoom: zoomFor(center, radiusM, width, height),
        duration: 250,
      });
    }, 120);
    return () => clearTimeout(timer);
  }, [center, radiusM, width, height, startZoomedOut]);

  return (
    <View
      testID={testID}
      style={{ height }}
      className='overflow-hidden'
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      <Map
        style={StyleSheet.absoluteFill}
        mapStyle={style}
        logo={false}
        attribution={false}
        compass={false}
        touchPitch={false}
        touchRotate={false}
        dragPan={isEditing}
        touchZoom={isEditing}
        doubleTapZoom={isEditing}
        onRegionIsChanging={(event) => {
          if (!isEditing) return;
          const [lng, lat] = event.nativeEvent.center;
          setPanned({ lat, lng });
        }}
        onRegionDidChange={(event) => {
          if (!isEditing || !event.nativeEvent.userInteraction) return;
          const [lng, lat] = event.nativeEvent.center;
          setPanned({ lat, lng });
          reported.current = { lat, lng };
          onCenterChange({ lat, lng });
        }}
      >
        <Camera
          ref={camera}
          initialViewState={{
            center: [center.lng, center.lat],
            zoom: startZoomedOut ? 3 : zoomFor(center, radiusM, 360, height),
          }}
        />
        <GeoJSONSource id='place-ring' data={ring}>
          <Layer
            type='fill'
            beforeId={FIRST_LABEL_LAYER}
            id='place-ring-fill'
            paint={{ 'fill-color': primary, 'fill-opacity': 0.16 }}
          />
          <Layer
            type='line'
            beforeId={FIRST_LABEL_LAYER}
            id='place-ring-line'
            paint={{ 'line-color': primary, 'line-width': 2.5 }}
          />
        </GeoJSONSource>
      </Map>
      <View
        pointerEvents='none'
        className='absolute inset-0 items-center justify-center'
      >
        {kind ? (
          <View
            testID='place-map-icon'
            className='bg-popover rounded-[12px] p-1 shadow-sm'
          >
            <PlaceIcon kind={kind} size={36} />
          </View>
        ) : (
          <View style={{ marginBottom: 36 }}>
            <CenterPin />
          </View>
        )}
      </View>
      <Pressable
        accessibilityRole='link'
        accessibilityLabel='Map data credit'
        onPress={() => Linking.openURL(COPYRIGHT_URL)}
        className='bg-popover/80 absolute right-1.5 bottom-1.5 rounded-md px-1.5 py-0.5'
      >
        <Text className='text-muted-foreground font-sans text-[10px]'>
          {MAP_CREDIT}
        </Text>
      </Pressable>
    </View>
  );
}
