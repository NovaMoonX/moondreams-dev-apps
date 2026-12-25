import { cn, Screen } from '@moondreams/native-ui';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { WaybiArtId } from '@shared/waybi/art';

import { WaybiArt } from '@/art/WaybiArt';
import type { SharingLevel } from '@/data/sharing';

// A development screen (waybi://dev/sharing-choices?copy=1&layout=a) showing the owner's choices for the level picker
// side by side, before one ships (owner, Dec 23): two sets of words (copy=1 or 2) and two picture layouts (layout=a, a
// small picture right of each choice; layout=b, a larger one under the picked choice). The real picker
// (src/circles/parts.tsx LevelOptions) and LEVEL_CHOICES change only after her pick. Release builds send it home.

type Words = { level: SharingLevel; name: string; line: string; tag?: string };

// Set 1 names each level and says what the circle sees and how often, in one line.
// Set 2 keeps a short line and moves "how often" into a tag beside the name.
const COPY: Record<'1' | '2', Words[]> = {
  '1': [
    {
      level: 'stream',
      name: 'Live',
      line: 'They see your dot move as you go. It updates every few seconds.',
    },
    {
      level: 'live',
      name: 'Every 5-15 min',
      line: 'They see where you are. It updates about every 5 minutes while you move, and every 15 when you stay put.',
    },
    {
      level: 'places',
      name: 'Arrive & leave',
      line: "They don't see your dot. They're notified when you arrive at or leave one of your places, like Home.",
    },
    {
      level: 'nothing',
      name: 'Watch only',
      line: "They don't see where you are. You still see your family or friends.",
    },
  ],
  '2': [
    {
      level: 'stream',
      name: 'Live',
      tag: 'Every few seconds',
      line: 'Your dot moves as you go.',
    },
    {
      level: 'live',
      name: 'Every 5-15 min',
      tag: 'About every 5 min',
      line: 'Your spot on the map.',
    },
    {
      level: 'places',
      name: 'Arrive & leave',
      tag: 'At your places',
      line: "They're notified when you come or go. No dot.",
    },
    {
      level: 'nothing',
      name: 'Watch only',
      tag: 'Not shared',
      line: 'You still see your family or friends.',
    },
  ],
};

// Each level's picture, from Waybi's shared drawings (packages/shared/src/waybi/art), the same ones the web page draws.
const LEVEL_ART: Record<SharingLevel, WaybiArtId> = {
  stream: 'levelLive',
  live: 'levelOnMap',
  places: 'levelArriveLeave',
  nothing: 'levelHidden',
};

export default function SharingChoicesPreview() {
  const params = useLocalSearchParams<{
    copy?: string;
    layout?: string;
    picked?: string;
  }>();
  if (!__DEV__) return <Redirect href='/' />;
  // Opening the screen again with other words or another pick (the screenshot flow does) reuses it, so the key starts
  // it over from the new link.
  return <Choices key={`${params.copy}-${params.layout}-${params.picked}`} {...params} />;
}

function Choices(params: { copy?: string; layout?: string; picked?: string }) {
  const words = COPY[params.copy === '2' ? '2' : '1'];
  const layout = params.layout === 'b' ? 'b' : 'a';
  const [picked, setPicked] = useState<SharingLevel>(
    words.some((choice) => choice.level === params.picked)
      ? (params.picked as SharingLevel)
      : 'live',
  );
  return (
    <Screen className='gap-4 pt-6'>
      <Text className='font-sans-extrabold text-foreground text-2xl'>
        What does Family see?
      </Text>
      <View accessibilityRole='radiogroup' className='gap-2'>
        {words.map((choice) => {
          const isPicked = choice.level === picked;
          return (
            <Pressable
              key={choice.level}
              testID={`choice-${choice.level}`}
              accessibilityRole='radio'
              accessibilityState={{ checked: isPicked }}
              accessibilityLabel={`${choice.name}. ${choice.tag ? `${choice.tag}. ` : ''}${choice.line}`}
              onPress={() => setPicked(choice.level)}
              className={
                isPicked
                  ? 'bg-secondary border-primary gap-3 rounded-[18px] border-2 px-[14px] py-2.5'
                  : 'bg-muted gap-3 rounded-[18px] px-4 py-3'
              }
            >
              <View className='flex-row items-center gap-[14px]'>
                <View
                  className={
                    isPicked
                      ? 'border-primary size-[22px] rounded-full border-[7px]'
                      : 'border-muted-foreground size-[22px] rounded-full border-2'
                  }
                />
                <View className='flex-1 gap-0.5'>
                  <View className='flex-row flex-wrap items-center gap-2'>
                    <Text className='font-sans-extrabold text-foreground text-base'>
                      {choice.name}
                    </Text>
                    {choice.tag ? (
                      <View
                        className={cn(
                          'rounded-full px-2 py-0.5',
                          isPicked ? 'bg-popover' : 'bg-secondary',
                        )}
                      >
                        <Text className='font-sans-bold text-secondary-foreground text-xs'>
                          {choice.tag}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text
                    className={cn(
                      'font-sans text-sm',
                      isPicked
                        ? 'text-secondary-foreground'
                        : 'text-muted-foreground',
                    )}
                  >
                    {choice.line}
                  </Text>
                </View>
                {layout === 'a' ? (
                  <WaybiArt id={LEVEL_ART[choice.level]} className='w-20 overflow-hidden rounded-xl' />
                ) : null}
              </View>
              {layout === 'b' && isPicked ? (
                <WaybiArt id={LEVEL_ART[choice.level]} />
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}
