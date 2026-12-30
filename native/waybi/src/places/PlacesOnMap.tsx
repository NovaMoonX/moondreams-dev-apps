import {
  GeoJSONSource,
  Layer,
  ViewAnnotation,
} from '@maplibre/maplibre-react-native';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { FIRST_LABEL_LAYER } from '@/map/style';

import { PlaceIcon } from './parts';
import { iconsToDraw, touchesPerson } from './placeOverlap';
import { circlePolygon } from './PlaceMap';
import { mapPlacesFor, type VisiblePlace } from './placeModel';

/**
 * Places drawn on the main map: the picked circle's places (the person's own among them), each as its ring with its
 * picture in the middle, so the map never suggests a circle sees a place it doesn't. With no circle, the person's own
 * places. Tapping the picture opens the place.
 */
export function PlacesOnMap({
  places,
  cid,
  pinsKey,
  taken = new Set<string>(),
  people,
  zoom,
}: {
  places: VisiblePlace[];
  /** Places someone on the map stands in: their icon goes under that person's pin instead (owner's pick D, Dec 25). */
  taken?: ReadonlySet<string>;
  /** The circle the map shows; null shows only the person's own places. */
  cid: string | null;
  /** The map's key suffix that redraws pins after a style reload on Android, where they are pictures in the style. */
  pinsKey: string;
  /** Where people's pins are (your own too). People come first: a place's icon that would touch one isn't drawn. */
  people: { lat: number; lon: number }[];
  /** The map's zoom, to tell what touches on screen. */
  zoom: number;
}) {
  const primary = String(useCSSVariable('--color-primary') ?? '');
  const shown = useMemo(() => mapPlacesFor(places, cid), [places, cid]);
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
          beforeId={FIRST_LABEL_LAYER}
          id='map-places-fill'
          paint={{ 'fill-color': primary, 'fill-opacity': 0.1 }}
        />
        <Layer
          type='line'
          beforeId={FIRST_LABEL_LAYER}
          id='map-places-line'
          paint={{
            'line-color': primary,
            'line-width': 1.5,
            'line-opacity': 0.6,
          }}
        />
      </GeoJSONSource>
      {iconsToDraw(
        shown.filter(
          (place) =>
            !taken.has(place.key) && !touchesPerson(place, people, zoom),
        ),
        zoom,
      ).map((place) => (
        <ViewAnnotation
          key={`place:${place.key}${pinsKey}`}
          id={`place:${place.key}`}
          lngLat={[place.lng, place.lat]}
          onPress={() =>
            router.push({
              pathname: '/places/[key]',
              params: { key: place.key },
            })
          }
        >
          <View
            // The map draws rings as a layer, which flows can't see: the picture carries the place's name for them.
            testID={`place-pin-${place.name}`}
            accessible
            accessibilityRole='button'
            accessibilityLabel={`${place.name}, open the place`}
            className='size-12 items-center justify-center'
          >
            <PlaceIcon kind={place.kind} size={26} />
          </View>
        </ViewAnnotation>
      ))}
    </>
  );
}
