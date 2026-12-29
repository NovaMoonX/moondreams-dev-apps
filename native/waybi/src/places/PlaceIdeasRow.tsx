import { useEffect, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import {
  loadSuggestionMemory,
  onSuggestionMemory,
  setPlaceIdeas,
} from './suggestionsStore';

/**
 * Place ideas on or off (owner, Dec 29: on by default, and a person can turn it off). On, Waybi may ask "You've been
 * here a while" and this phone keeps stops of an hour or more for 7 days to know when; off, it keeps none and asks
 * nothing, and turning it off deletes the stops kept. On this phone only, like the stops themselves
 * (src/places/suggestionsStore.ts); an off choice is kept for the account through sign-out.
 */
export function PlaceIdeasRow({ uid }: { uid: string }) {
  const [on, setOn] = useState<boolean | null>(null);
  const plum = String(useCSSVariable('--color-primary') ?? '');
  const knob = String(useCSSVariable('--color-popover') ?? '');
  useEffect(() => {
    const read = () =>
      void loadSuggestionMemory().then((memory) => setOn(!memory.ideasOff));
    read();
    return onSuggestionMemory(read);
  }, []);
  const change = (next: boolean) => {
    setOn(next);
    void setPlaceIdeas(uid, next);
  };
  return (
    <View className='bg-muted min-h-14 flex-row items-center gap-3 rounded-2xl px-4 py-3'>
      <View className='flex-1'>
        <Text className='font-sans-bold text-foreground text-base'>
          Suggest places
        </Text>
        <Text className='text-muted-foreground font-sans text-sm'>
          Waybi asks if you want to save a spot where you spend a lot of time.
          To know when, this phone keeps your stops for 7 days.
        </Text>
      </View>
      <Switch
        testID='place-ideas-switch'
        accessibilityLabel='Suggest places'
        value={on ?? true}
        disabled={on === null}
        onValueChange={change}
        trackColor={{ true: plum }}
        // Android's own knob is teal; ours matches the app's surfaces.
        thumbColor={knob}
      />
    </View>
  );
}
