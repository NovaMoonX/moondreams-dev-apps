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
import { circlePolygon } from './PlaceMap';
import { placesWithSomeoneIn, ringToOpen, type Spot, type VisiblePlace } from './placeModel';

/**
 * Places drawn on the main map: the picked circle's places (the person's own among them), each as its ring with its
 * picture in the middle, so the map never suggests a circle sees a place it doesn't. With no circle, the person's own
 * places. Tapping the picture opens the place.
 */
export function PlacesOnMap({
  places,
  cid,
  pinsKey,
  people,
}: {
  places: VisiblePlace[];
  /** The circle the map shows; null shows only the person's own places. */
  cid: string | null;
  /** The map's key suffix that redraws pins after a style reload on Android, where they are pictures in the style. */
  pinsKey: string;
  /** Where the pins on the map are, the person's own among them: a place with someone in it shows only its ring. */
  people: Spot[];
}) {
  const primary = String(useCSSVariable('--color-primary') ?? '');
  const shown = useMemo(
    () =>
      cid === null
        ? places.filter((place) => place.isMine)
        : places.filter((place) => place.circleIds.includes(cid)),
    [places, cid],
  );
  const occupied = useMemo(() => placesWithSomeoneIn(shown, people), [shown, people]);
  const rings = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      // Each ring carries its place, so a tap on the ring opens it (the picture is hidden while someone is there).
      features: shown.map((place) => ({
        ...circlePolygon({ lat: place.lat, lng: place.lng }, place.radiusM),
        properties: { key: place.key, radiusM: place.radiusM },
      })),
    }),
    [shown],
  );
  return (
    <>
      <GeoJSONSource
        id='map-places'
        data={rings}
        // A tap inside a ring opens its place; with rings inside rings, the smallest. A person's pin sits above the
        // map, so a tap on a pin reaches the pin and never the ring under it.
        onPress={(event) => {
          const key = ringToOpen(event.nativeEvent.features);
          if (key === null) return;
          event.stopPropagation();
          router.push({ pathname: '/places/[key]', params: { key } });
        }}
      >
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
      {shown.filter((place) => !occupied.has(place.key)).map((place) => (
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
