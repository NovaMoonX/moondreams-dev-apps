import { Button, Sheet } from '@moondreams/native-ui';
import { Text, View } from 'react-native';

import { TellCard } from '@/components/TellCard';

/**
 * Said once while power saving is on (Nova, Dec 29: "I'd like for us to not force a user to do so. We can just
 * generally inform users"): calm and gray, not the purple of something to fix. A tap opens what it means
 * (PowerSavingSheet). Closed, it doesn't come back.
 */
export function PowerSavingCard({
  className,
  onClose,
  onLearnMore,
}: {
  className?: string;
  onClose: () => void;
  onLearnMore: () => void;
}) {
  return (
    <TellCard
      testID='power-saving-card'
      surface='list'
      className={className}
      title='Power saving can pause sharing'
      body="It's on now, so your circles may see an old spot."
      more='Tap to learn more.'
      onOpen={onLearnMore}
      onClose={onClose}
    />
  );
}

/**
 * Where a tap on the card goes. It lives in the app, so it needs no web page and no signal. The help center's answers say the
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
