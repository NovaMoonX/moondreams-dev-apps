import { Button, Sheet } from '@moondreams/native-ui';
import { Linking, Platform, Text, View } from 'react-native';

import { UNNAMED } from '@/components/PersonRow';
import { type Freshness, formatAge, formatClock } from '@/data/freshness';
import { useShowError } from '@/debug/DebugDetails';
import { openInMapsAction } from '@/map/openInMaps';

export type MapsPerson = {
  name: string | null;
  spot: { lat: number; lon: number } | null;
  freshness: Freshness;
  /** When the spot was taken, in the server's time. */
  spotMs: number | null;
};

type Props = {
  /** Who it's for; kept while the sheet slides away, so its words don't vanish mid-close. */
  person: MapsPerson | null;
  isOpen: boolean;
  /** Asks the sheet to close (the parent sets `isOpen` false). */
  onDone: () => void;
  /** The sheet has gone (after a drag, Back, a tap outside or `onDone`). */
  onClose: () => void;
  /** Now in the server's time, so the age matches `spotMs`. */
  nowMs: number;
};

/**
 * Open in maps for one person: their spot in the viewer's own map app, with how old it is under the button and what
 * the map app is given. Their saved place names the pin once places exist; until then it is a plain Waybi spot.
 */
export function OpenInMapsSheet({ person, isOpen, onDone, onClose, nowMs }: Props) {
  const showError = useShowError();
  const spotMs = person?.spotMs ?? null;
  const action =
    person === null || spotMs === null
      ? null
      : openInMapsAction({
          name: person.name,
          spot: person.spot,
          freshness: person.freshness,
          placeName: null,
          ageText: formatAge(spotMs, nowMs),
          clockText: formatClock(spotMs, nowMs),
          platform: Platform.OS === 'ios' ? 'ios' : 'android',
        });
  const shownName = person?.name ?? UNNAMED;

  const open = async () => {
    if (action === null) return;
    onDone();
    try {
      await Linking.openURL(action.url);
    } catch {
      // No app on this phone takes a map link: the spot opens on OpenStreetMap's site instead.
      try {
        await Linking.openURL(action.fallbackUrl);
      } catch (error) {
        showError("Couldn't open a maps app on this phone.", error);
      }
    }
  };

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={shownName}
      footer={
        action ? (
          <View className='gap-2'>
            <Button testID='open-in-maps-go' size='full' onPress={open}>
              Open in maps
            </Button>
            <Text className='font-sans text-muted-foreground text-center text-sm'>{action.subtitle}</Text>
          </View>
        ) : (
          <Button size='full' onPress={onDone}>
            OK
          </Button>
        )
      }
    >
      <Text testID='open-in-maps-sheet' className='font-sans text-muted-foreground pb-2 text-base'>
        {action
          ? `Your maps app gets the spot, pinned as “${action.label}”, and never ${person?.name ? `${person.name}’s` : 'their'} name.`
          : "Their spot isn't on show in this circle right now."}
      </Text>
    </Sheet>
  );
}
