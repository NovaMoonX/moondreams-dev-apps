import { cn } from '@moondreams/native-ui';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import {
  MAX_PLACE_RADIUS_M,
  MIN_PLACE_RADIUS_M,
  PLACE_SIZE_STOPS,
  settleRadius,
} from './placeModel';

// How big a place is: a track from 100 to 500 m with the four labeled stops to tap (owner, Dec 21: "a slider with
// labeled stops", any size in between). Dragging settles on a stop when it lands close to one.

const THUMB = 26;
const STEP_M = 10;
const SPAN = MAX_PLACE_RADIUS_M - MIN_PLACE_RADIUS_M;

const shareOf = (meters: number) => (meters - MIN_PLACE_RADIUS_M) / SPAN;

export function SizeSlider({
  value,
  onChange,
}: {
  value: number;
  onChange: (meters: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const valueAt = (x: number) => {
    const share = Math.min(
      1,
      Math.max(0, (x - THUMB / 2) / Math.max(1, width - THUMB)),
    );
    return settleRadius(MIN_PLACE_RADIUS_M + share * SPAN);
  };
  // On the JS thread: each move sets the size, which redraws the map's circle anyway.
  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    activeOffsetX: [-4, 4],
    onBegin: (event) => onChange(valueAt(event.x)),
    onUpdate: (event) => onChange(valueAt(event.x)),
  });

  const usable = Math.max(0, width - THUMB);
  const left = shareOf(value) * usable;

  return (
    <View className='gap-1.5'>
      <GestureDetector gesture={pan}>
        <View
          testID='place-size-slider'
          accessible
          accessibilityRole='adjustable'
          accessibilityLabel='How big is this place?'
          accessibilityValue={{ text: `${value} meters` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) =>
            onChange(
              settleRadius(
                value +
                  (event.nativeEvent.actionName === 'increment'
                    ? STEP_M
                    : -STEP_M),
              ),
            )
          }
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
          className='h-10 justify-center'
        >
          <View
            className='bg-border absolute h-[5px] rounded-full'
            style={{ left: THUMB / 2, right: THUMB / 2 }}
          />
          <View
            className='bg-primary absolute h-[5px] rounded-full'
            style={{ left: THUMB / 2, width: left }}
          />
          {PLACE_SIZE_STOPS.map((stop) => (
            <View
              key={stop.meters}
              className='bg-muted-foreground absolute size-[7px] rounded-full'
              style={{ left: THUMB / 2 - 3.5 + shareOf(stop.meters) * usable }}
            />
          ))}
          <View
            className='bg-primary border-secondary absolute rounded-full border-4'
            style={{ left, width: THUMB, height: THUMB }}
          />
        </View>
      </GestureDetector>
      <View className='h-5 flex-row'>
        {PLACE_SIZE_STOPS.map((stop, index) => {
          const isOn = stop.meters === value;
          const isEnd = index === PLACE_SIZE_STOPS.length - 1;
          return (
            <Pressable
              key={stop.meters}
              accessibilityRole='button'
              accessibilityLabel={`${stop.label}, ${stop.meters} meters`}
              accessibilityState={{ selected: isOn }}
              hitSlop={12}
              onPress={() => onChange(stop.meters)}
              className='absolute'
              style={
                isEnd
                  ? { right: 0 }
                  : index === 0
                    ? { left: 0 }
                    : {
                        left: THUMB / 2 + shareOf(stop.meters) * usable,
                        transform: [{ translateX: index === 1 ? -14 : -44 }],
                      }
              }
            >
              <Text
                className={cn(
                  'font-sans-extrabold text-[11px]',
                  isOn ? 'text-primary' : 'text-muted-foreground',
                )}
              >
                {stop.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
