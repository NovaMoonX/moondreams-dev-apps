import { Button, Sheet } from '@moondreams/native-ui';
import { Bell, Eye, Heart } from 'lucide-react-native';
import { Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { checkInPoints } from './introModel';

const ICONS = { notified: Bell, answer: Heart, same: Eye };

/** Shown on the first tap of **Check in**, before anything is sent. Only its own button asks. */
export function CheckInIntro({
  name,
  isOpen,
  onAsk,
  onClose,
}: {
  name: string;
  isOpen: boolean;
  onAsk: () => void;
  onClose: () => void;
}) {
  const ink = String(useCSSVariable('--color-secondary-foreground') ?? '');
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={`Ask ${name} to check in`}
      scroll
      footer={
        <View className='gap-2'>
          <Button testID='check-in-intro-ask' size='full' onPress={onAsk}>
            {`Ask ${name}`}
          </Button>
          <Button testID='check-in-intro-not-now' variant='tertiary' className='w-full' onPress={onClose}>
            Not now
          </Button>
        </View>
      }
    >
      <View testID='check-in-intro' className='gap-3.5 pb-2'>
        {checkInPoints(name).map(({ icon, text }) => {
          const Icon = ICONS[icon];
          return (
            <View key={icon} className='flex-row items-center gap-4'>
              <View className='bg-secondary size-10 items-center justify-center rounded-full'>
                <Icon size={20} color={ink} strokeWidth={2} />
              </View>
              <Text className='font-sans text-foreground min-w-0 flex-1 text-base'>{text}</Text>
            </View>
          );
        })}
      </View>
    </Sheet>
  );
}
