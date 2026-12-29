import { Button, Sheet } from '@moondreams/native-ui';
import { Text, View } from 'react-native';

import { CloseCard } from './SharingGapCard';

/**
 * Said once while power saving is on (Nova, Dec 29: "I'd like for us to not force a user to do so. We can just
 * generally inform users"): calm and gray, not the purple of something to fix. Closed, it doesn't come back.
 */
export function PowerSavingCard({
  className = '',
  onClose,
  onLearnMore,
}: {
  className?: string;
  onClose: () => void;
  onLearnMore: () => void;
}) {
  return (
    <View
      testID='power-saving-card'
      className={`bg-muted flex-row items-start rounded-[18px] py-3 pl-4 pr-1 ${className}`}
    >
      <View className='min-w-0 flex-1 gap-1'>
        <Text className='font-sans-extrabold text-foreground text-base'>Power saving can pause sharing</Text>
        <Text className='text-muted-foreground font-sans text-sm leading-5'>
          {"It's on now, so your circles may see an old spot."}
        </Text>
        <Button
          testID='power-saving-learn'
          size='sm'
          variant='outline'
          className='mt-1 self-start'
          onPress={onLearnMore}
        >
          Learn more
        </Button>
      </View>
      <CloseCard label='Close Power saving can pause sharing' onPress={onClose} />
    </View>
  );
}

/**
 * Where Learn more goes. It lives in the app, so it needs no web page and no signal. The help center's answers say the
 * same (docs/waybi/help): change them together.
 */
const PARTS = [
  {
    title: 'It can stop Waybi',
    body: 'Some phones stop apps while power saving is on. Open Waybi after it ends to start sharing again.',
  },
  { title: 'What your circles see', body: 'Your last spot, faded, with how old it is and a small battery mark.' },
  {
    title: 'You can leave it on',
    body: "Some phones let you pick apps that keep running. It's in your battery settings, if you'd like to try it.",
  },
] as const;

export function PowerSavingSheet({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title='Power saving'
      scroll
      footer={
        <Button testID='power-saving-close' size='full' onPress={onClose}>
          Got it
        </Button>
      }
    >
      <View testID='power-saving-sheet' className='gap-4 pb-2'>
        {PARTS.map(({ title, body }) => (
          <View key={title} className='gap-1'>
            <Text className='font-sans-extrabold text-foreground text-base'>{title}</Text>
            <Text className='text-muted-foreground font-sans text-[15px] leading-[21px]'>{body}</Text>
          </View>
        ))}
      </View>
    </Sheet>
  );
}
