import {
  GeoJSONSource,
  Layer,
  ViewAnnotation,
} from '@maplibre/maplibre-react-native';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { PlaceIcon } from './parts';
import { circlePolygon } from './PlaceMap';
import type { VisiblePlace } from './placeModel';

/**
 * Places drawn on the main map: the person's own places and the picked circle's, each as its ring with its picture in
 * the middle. Tapping the picture opens the place. Rings sit under the people's pins.
 */
export function PlacesOnMap({
  places,
  cid,
}: {
  places: VisiblePlace[];
  /** The circle the map shows; null shows only the person's own places. */
  cid: string | null;
}) {
  const primary = String(useCSSVariable('--color-primary') ?? '');
  const shown = useMemo(
    () =>
      places.filter(
        (place) =>
          (place.isMine && !place.isLeft) ||
          (cid !== null && place.circleIds.includes(cid)),
      ),
    [places, cid],
  );
  const rings = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: shown.map((place) =>
        circlePolygon({ lat: place.lat, lng: place.lng }, place.radiusM),
      ),
    }),
    [shown],
  );
  return (
    <>
      <GeoJSONSource id='map-places' data={rings}>
        <Layer
          type='fill'
          id='map-places-fill'
          paint={{ 'fill-color': primary, 'fill-opacity': 0.1 }}
        />
        <Layer
          type='line'
          id='map-places-line'
          paint={{
            'line-color': primary,
            'line-width': 1.5,
            'line-opacity': 0.6,
          }}
        />
      </GeoJSONSource>
      {shown.map((place) => (
        <ViewAnnotation
          key={`place:${place.key}`}
          id={`place:${place.key}`}
          lngLat={[place.lng, place.lat]}
        >
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={`${place.name}, open the place`}
            onPress={() =>
              router.push({
                pathname: '/places/[key]',
                params: { key: place.key },
              })
            }
          >
            <PlaceIcon kind={place.kind} size={26} />
          </Pressable>
        </ViewAnnotation>
      ))}
    </>
  );
}
