import { cn, Sheet } from '@moondreams/native-ui';
import { Pressable, Text, View } from 'react-native';

import { PlaceIcon } from './parts';
import { KIND_NAMES, PLACE_KINDS, type PlaceKind } from './placeModel';

// The Icon row on Name this place and Change place, and the sheet it opens (drawing "preview-while-adding-v2", Dec 25;
// owner, Dec 30: set an icon for a place). Waybi picks the icon from the name or the search; tapping Change picks
// another, which then stays when the name changes (kindWhileNaming). Icons only, no photos.

/** One row: the icon, its name, and Change. The line under it says why the icon is there. */
export function KindRow({
  kind,
  onChange,
}: {
  kind: PlaceKind;
  onChange: () => void;
}) {
  return (
    <View className='gap-1'>
      <Pressable
        testID='place-icon-change'
        accessibilityRole='button'
        accessibilityLabel={`Icon: ${KIND_NAMES[kind]}. Change`}
        onPress={onChange}
        className='border-border min-h-[52px] flex-row items-center gap-3 rounded-2xl border px-3 py-2'
      >
        <PlaceIcon kind={kind} size={32} />
        <Text
          numberOfLines={1}
          className='font-sans-extrabold text-foreground min-w-0 flex-1 text-base'
        >
          {`Icon: ${KIND_NAMES[kind]}`}
        </Text>
        <Text className='font-sans-extrabold text-primary text-base'>
          Change
        </Text>
      </Pressable>
      <Text className='text-muted-foreground font-sans text-sm'>
        It makes this place easy to spot on the map.
      </Text>
    </View>
  );
}

/** Every icon in a grid; the current one is filled in. Picking one closes the sheet. */
export function KindSheet({
  isOpen,
  kind,
  onPick,
  onClose,
}: {
  isOpen: boolean;
  kind: PlaceKind;
  onPick: (kind: PlaceKind) => void;
  onClose: () => void;
}) {
  return (
    <Sheet isOpen={isOpen} onClose={onClose} title='Pick an icon'>
      <View className='flex-row flex-wrap justify-center gap-2 pb-2'>
        {PLACE_KINDS.map((each) => {
          const isOn = each === kind;
          return (
            <Pressable
              key={each}
              testID={`place-icon-${each}`}
              accessibilityRole='radio'
              accessibilityState={{ checked: isOn }}
              accessibilityLabel={KIND_NAMES[each]}
              onPress={() => onPick(each)}
              className={cn(
                'w-[76px] items-center gap-1 rounded-2xl py-2',
                isOn ? 'bg-secondary' : undefined,
              )}
            >
              <PlaceIcon kind={each} size={40} />
              <Text
                numberOfLines={1}
                className={cn(
                  'font-sans text-xs',
                  isOn
                    ? 'font-sans-extrabold text-secondary-foreground'
                    : 'text-muted-foreground',
                )}
              >
                {KIND_NAMES[each]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}
