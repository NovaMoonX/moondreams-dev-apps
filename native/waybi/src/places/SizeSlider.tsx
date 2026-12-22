import { cn } from '@moondreams/native-ui';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import { PLACE_SIZE_STOPS, settleRadius } from './placeModel';

// How big a place is: a track from 100 to 500 m with the four labeled stops to tap (owner, Dec 21: "a slider with
// labeled stops", any size in between). The stops sit evenly along the track, so their labels never crowd, and the
// sizes between two stops spread evenly between them. Dragging settles on a stop when it lands close to one.

const THUMB = 26;
const STOPS = PLACE_SIZE_STOPS.map((stop) => stop.meters);
const LAST = STOPS.length - 1;

/** Where a size sits along the track, 0 to 1, with the stops evenly spaced. */
function shareOf(meters: number): number {
  const index = STOPS.findIndex((stop) => meters <= stop);
  if (index <= 0) return index === 0 ? 0 : 1;
  const low = STOPS[index - 1];
  return (index - 1 + (meters - low) / (STOPS[index] - low)) / LAST;
}

/** The size at a share of the track. */
function metersAt(share: number): number {
  const along = Math.min(1, Math.max(0, share)) * LAST;
  const index = Math.min(LAST - 1, Math.floor(along));
  return STOPS[index] + (along - index) * (STOPS[index + 1] - STOPS[index]);
}

/** The next stop up or down from a size, for a screen reader's swipe, so every swipe changes the size. */
const stepTo = (meters: number, up: boolean) =>
  up
    ? (STOPS.find((stop) => stop > meters) ?? STOPS[LAST])
    : ([...STOPS].reverse().find((stop) => stop < meters) ?? STOPS[0]);

export function SizeSlider({
  value,
  onChange,
}: {
  value: number;
  onChange: (meters: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const usable = Math.max(1, width - THUMB);
  const valueAt = (x: number) =>
    settleRadius(metersAt((x - THUMB / 2) / usable));
  // On the JS thread: a drag starts only once it moves sideways, so a page scroll that starts here still scrolls.
  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-4, 4],
    failOffsetY: [-10, 10],
    onActivate: (event) => onChange(valueAt(event.x)),
    onUpdate: (event) => onChange(valueAt(event.x)),
  });
  const left = shareOf(value) * usable;
  // Each label owns the stretch of track nearest its stop, so no two tap targets overlap.
  const span = usable / LAST;
  const centreOf = (index: number) => THUMB / 2 + index * span;

  return (
    <View className='gap-1'>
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
              stepTo(value, event.nativeEvent.actionName === 'increment'),
            )
          }
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
          className='h-11 justify-center'
        >
          <View
            className='bg-border absolute h-[5px] rounded-full'
            style={{ left: THUMB / 2, right: THUMB / 2 }}
          />
          <View
            className='bg-primary absolute h-[5px] rounded-full'
            style={{ left: THUMB / 2, width: left }}
          />
          {STOPS.map((meters) => (
            <View
              key={meters}
              className='bg-muted-foreground absolute size-[7px] rounded-full'
              style={{ left: THUMB / 2 - 3.5 + shareOf(meters) * usable }}
            />
          ))}
          <View
            className='bg-primary border-secondary absolute rounded-full border-4'
            style={{ left, width: THUMB, height: THUMB }}
          />
        </View>
      </GestureDetector>
      <View className='h-11'>
        {PLACE_SIZE_STOPS.map((stop, index) => {
          const isOn = stop.meters === value;
          const position =
            index === 0
              ? {
                  left: 0,
                  width: centreOf(0) + span / 2,
                  alignItems: 'flex-start' as const,
                }
              : index === LAST
                ? {
                    right: 0,
                    width: width - centreOf(LAST) + span / 2,
                    alignItems: 'flex-end' as const,
                  }
                : {
                    left: centreOf(index) - span / 2,
                    width: span,
                    alignItems: 'center' as const,
                  };
          return (
            <Pressable
              key={stop.meters}
              accessibilityRole='button'
              accessibilityLabel={`${stop.label}, ${stop.meters} meters`}
              accessibilityState={{ selected: isOn }}
              onPress={() => onChange(stop.meters)}
              className='absolute h-11 justify-center'
              style={position}
            >
              <Text
                numberOfLines={1}
                className={cn(
                  'font-sans-extrabold text-xs',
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
