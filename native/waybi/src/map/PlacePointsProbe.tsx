import type { MapRef } from '@maplibre/maplibre-react-native';
import { type ComponentRef, type RefObject, useRef, useState } from 'react';
import { PixelRatio, Pressable, StyleSheet, Text, View } from 'react-native';

// Development builds only: where each place's picture sits on screen, in screen pixels, for the phone check that taps
// a place's picture on the map and counts how often the tap opens the place (.maestro/screens/place-icon-taps.yaml).
// Pressing the hidden button writes "Name@x,y …" into the hidden text map-place-points. Release builds draw nothing.

export function PlacePointsProbe({
  mapRef,
  places,
}: {
  mapRef: RefObject<MapRef | null>;
  places: { name: string; lat: number; lng: number }[];
}) {
  const box = useRef<ComponentRef<typeof View>>(null);
  const [points, setPoints] = useState('not read');
  if (!__DEV__) return null;
  const read = () => {
    const map = mapRef.current;
    if (!map || !box.current) return setPoints('no map');
    // The probe fills the map's area, so its place on screen is the map's.
    box.current.measureInWindow((left, top) => {
      const scale = PixelRatio.get();
      Promise.all(places.map((place) => map.project([place.lng, place.lat])))
        .then((xy) =>
          setPoints(
            xy
              .map(([x, y], i) => `${places[i].name}@${Math.round((left + x) * scale)},${Math.round((top + y) * scale)}`)
              .join(' ') || 'no places',
          ),
        )
        .catch(() => setPoints('could not read'));
    });
  };
  return (
    <View ref={box} style={StyleSheet.absoluteFill} pointerEvents='box-none'>
      <Text testID='map-place-points' style={styles.probe}>
        {points}
      </Text>
      <Pressable testID='dev-read-place-points' onPress={read} style={styles.button} accessibilityLabel='Read place points' />
    </View>
  );
}

const styles = StyleSheet.create({
  probe: { position: 'absolute', left: 0, top: 4, fontSize: 2, lineHeight: 3, opacity: 0.02 },
  button: { position: 'absolute', right: 0, bottom: 0, width: 4, height: 4, opacity: 0.02 },
});
