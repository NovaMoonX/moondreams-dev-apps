import { cn } from '@moondreams/native-ui';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import { formatDistance, type Units } from '@/lib/units';

import { PLACE_SIZE_STOPS, settleRadius } from './placeModel';
import { sizeLabelBoxes } from './sizeLabels';

// How big a place is: a track from 150 to 500 m (500 ft to 0.3 mi) with three stops to tap, in the person's unit (owner,
// Dec 21: "a slider with labeled stops", any size in between). The picked size is named above the slider, and the two
// ends under it (./sizeLabels.ts). The sizes between two stops spread evenly between them. Dragging settles on a stop
// when it lands close to one.

const THUMB = 26;
const LAST = PLACE_SIZE_STOPS.imperial.length - 1;
const stopsOf = (unit: Units) =>
  PLACE_SIZE_STOPS[unit].map((stop) => stop.meters);

/** Where a size sits along the track, 0 to 1, with the stops evenly spaced. */
function shareOf(STOPS: number[], meters: number): number {
  const index = STOPS.findIndex((stop) => meters <= stop);
  if (index <= 0) return index === 0 ? 0 : 1;
  const low = STOPS[index - 1];
  return (index - 1 + (meters - low) / (STOPS[index] - low)) / LAST;
}

/** The size at a share of the track. */
function metersAt(STOPS: number[], share: number): number {
  const along = Math.min(1, Math.max(0, share)) * LAST;
  const index = Math.min(LAST - 1, Math.floor(along));
  return STOPS[index] + (along - index) * (STOPS[index + 1] - STOPS[index]);
}

/** The next stop up or down from a size, for a screen reader's swipe, so every swipe changes the size. */
const stepTo = (STOPS: number[], meters: number, up: boolean) =>
  up
    ? (STOPS.find((stop) => stop > meters) ?? STOPS[LAST])
    : ([...STOPS].reverse().find((stop) => stop < meters) ?? STOPS[0]);

export function SizeSlider({
  value,
  unit,
  onChange,
}: {
  value: number;
  unit: Units;
  onChange: (meters: number) => void;
}) {
  const STOPS = stopsOf(unit);
  const [width, setWidth] = useState(0);
  const usable = Math.max(1, width - THUMB);
  const valueAt = (x: number) =>
    settleRadius(metersAt(STOPS, (x - THUMB / 2) / usable), unit);
  // On the JS thread: a drag starts only once it moves sideways, so a page scroll that starts here still scrolls.
  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-4, 4],
    failOffsetY: [-10, 10],
    onActivate: (event) => onChange(valueAt(event.x)),
    onUpdate: (event) => onChange(valueAt(event.x)),
  });
  const left = shareOf(STOPS, value) * usable;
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
          accessibilityValue={{
            text: formatDistance(value, unit, { long: true }) ?? '',
          }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) =>
            onChange(
              stepTo(
                STOPS,
                value,
                event.nativeEvent.actionName === 'increment',
              ),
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
              style={{
                left: THUMB / 2 - 3.5 + shareOf(STOPS, meters) * usable,
              }}
            />
          ))}
          <View
            className='bg-primary border-secondary absolute rounded-full border-4'
            style={{ left, width: THUMB, height: THUMB }}
          />
        </View>
      </GestureDetector>
      <View className='h-11'>
        {/* Only the two ends are named, each in its own half (./sizeLabels.ts); the picked size is named above. */}
        {sizeLabelBoxes(width, STOPS.length).map((box) => {
          const stop = PLACE_SIZE_STOPS[unit][box.index];
          return (
            <View
              key={`name-${stop.meters}`}
              pointerEvents='none'
              className='absolute h-11 justify-center'
              style={{
                left: box.left,
                width: box.right - box.left,
                alignItems: box.align === 'left' ? 'flex-start' : 'flex-end',
              }}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                className={cn(
                  'font-sans-extrabold text-xs',
                  stop.meters === value
                    ? 'text-primary'
                    : 'text-muted-foreground',
                )}
              >
                {stop.label}
              </Text>
            </View>
          );
        })}
        {/* Each stop still owns the stretch of track nearest it as a tap area, named for screen readers. */}
        {PLACE_SIZE_STOPS[unit].map((stop, index) => {
          const position =
            index === 0
              ? { left: 0, width: centreOf(0) + span / 2 }
              : index === LAST
                ? { right: 0, width: width - centreOf(LAST) + span / 2 }
                : { left: centreOf(index) - span / 2, width: span };
          return (
            <Pressable
              key={stop.meters}
              testID={`place-size-${index}`}
              accessibilityRole='button'
              accessibilityLabel={`${stop.label}, ${formatDistance(stop.meters, unit, { long: true }) ?? ''}`}
              accessibilityState={{ selected: stop.meters === value }}
              onPress={() => onChange(stop.meters)}
              className='absolute h-11'
              style={position}
            />
          );
        })}
      </View>
    </View>
  );
}
