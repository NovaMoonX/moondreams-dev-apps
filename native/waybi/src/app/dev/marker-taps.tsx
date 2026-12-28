import { Camera, Map, type MapRef, Marker, ViewAnnotation } from '@maplibre/maplibre-react-native';
import { Redirect } from 'expo-router';
import { type ComponentRef, useRef, useState } from 'react';
import { PixelRatio, Pressable, StyleSheet, Text, View } from 'react-native';

import { PlaceIcon } from '@/places/parts';

// A development screen (waybi://dev/marker-taps) for a one-off measuring run (coordinator, Dec 28): the same place
// picture and the same person-sized pin, each drawn two ways on one plain map, the way the real map draws them today
// (`ViewAnnotation`, which Android turns into a picture inside the map) and as a `Marker` (a real view the map's own
// code keeps in place). .maestro/ci/measure-taps.yaml taps each ten times where the probe says it is and reads how many
// taps each one got. Release builds send it home.

const CENTER: [number, number] = [-73.95, 40.68];
const SPOTS = {
  'va-place': [-73.956, 40.684],
  'va-pin': [-73.944, 40.684],
  'mk-place': [-73.956, 40.676],
  'mk-pin': [-73.944, 40.676],
} as const;
type Key = keyof typeof SPOTS;
const KEYS = Object.keys(SPOTS) as Key[];
const PLAIN_STYLE = {
  version: 8 as const,
  sources: {},
  layers: [{ id: 'bg', type: 'background' as const, paint: { 'background-color': '#EDE9E3' } }],
};

function PlaceLook() {
  return (
    <View className='size-12 items-center justify-center'>
      <PlaceIcon kind='school' size={26} />
    </View>
  );
}

function PinLook() {
  // The size of a person's pin (44 points) with an initial, as PersonAvatar draws one without a photo.
  return (
    <View style={styles.pin}>
      <Text style={styles.initial}>K</Text>
    </View>
  );
}

export default function MarkerTaps() {
  const map = useRef<MapRef>(null);
  const box = useRef<ComponentRef<typeof View>>(null);
  const [taps, setTaps] = useState<Record<Key, number>>({ 'va-place': 0, 'va-pin': 0, 'mk-place': 0, 'mk-pin': 0 });
  const [points, setPoints] = useState('not read');
  if (!__DEV__) return <Redirect href='/' />;
  const tap = (key: Key) => setTaps((all) => ({ ...all, [key]: all[key] + 1 }));
  const read = () => {
    if (!map.current || !box.current) return setPoints('no map');
    box.current.measureInWindow((left, top) => {
      const scale = PixelRatio.get();
      Promise.all(KEYS.map((key) => map.current!.project([...SPOTS[key]])))
        .then((xy) =>
          setPoints(
            xy.map(([x, y], i) => `${KEYS[i]}@${Math.round((left + x) * scale)},${Math.round((top + y) * scale)}`).join(' '),
          ),
        )
        .catch(() => setPoints('could not read'));
    });
  };
  return (
    <View ref={box} style={StyleSheet.absoluteFill}>
      <Map ref={map} style={StyleSheet.absoluteFill} mapStyle={PLAIN_STYLE} logo={false} attribution={false} compass={false}>
        <Camera initialViewState={{ center: CENTER, zoom: 14 }} />
        <ViewAnnotation id='va-place' lngLat={[...SPOTS['va-place']]} onPress={() => tap('va-place')}>
          <PlaceLook />
        </ViewAnnotation>
        <ViewAnnotation id='va-pin' lngLat={[...SPOTS['va-pin']]} onPress={() => tap('va-pin')}>
          <PinLook />
        </ViewAnnotation>
        <Marker id='mk-place' lngLat={[...SPOTS['mk-place']]} onPress={() => tap('mk-place')}>
          <PlaceLook />
        </Marker>
        <Marker id='mk-pin' lngLat={[...SPOTS['mk-pin']]} onPress={() => tap('mk-pin')}>
          <PinLook />
        </Marker>
      </Map>
      <Text testID='marker-taps' style={styles.readout}>
        {KEYS.map((key) => `${key}=${taps[key]}`).join(' ')}
      </Text>
      <Text testID='marker-points' style={styles.readout2}>
        {points}
      </Text>
      <Pressable testID='dev-read-marker-points' onPress={read} style={styles.button}>
        <Text>Read points</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pin: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#463A5E',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  initial: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  readout: { position: 'absolute', left: 8, top: 48, fontSize: 12 },
  readout2: { position: 'absolute', left: 8, top: 68, fontSize: 8 },
  button: { position: 'absolute', left: 8, bottom: 48, padding: 12, backgroundColor: '#FFFFFF' },
});
