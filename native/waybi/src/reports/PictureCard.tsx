import { Button, PictureViewer } from '@moondreams/native-ui';
import { Maximize2 } from 'lucide-react-native';
import { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';

import { setPictureIn, type ReportDraft } from './draft';
import { pictureLine } from './sentCopy';

const THUMB_HEIGHT = 124;
const PICTURE_LABEL = 'The picture of your screen';

/** The picture of the screen: out of the report until the person adds it, and never shown before that. Once added, a tap opens it full screen. */
export function PictureCard({ draft }: { draft: ReportDraft }) {
  const { picture, isPictureIn, about } = draft;
  const [isFull, setIsFull] = useState(false);
  if (picture === null)
    return (
      <View className='bg-muted rounded-[18px] p-3.5'>
        <Text className='text-muted-foreground font-sans text-sm'>
          Waybi couldn’t take a picture this time. Your words are enough.
        </Text>
      </View>
    );
  const line = pictureLine(about.shows);
  // The first sentence is a promise about what isn't sent, so it stays though the button hints at it.
  if (!isPictureIn)
    return (
      <View className='bg-muted items-start gap-3 rounded-[18px] p-3.5'>
        <Text className='text-muted-foreground font-sans text-sm'>{`Left out unless you add it. ${line}`}</Text>
        <Button testID='add-picture' size='sm' variant='outline' className='bg-background' onPress={() => setPictureIn(true)}>
          Add the picture
        </Button>
      </View>
    );
  return (
    <View className='bg-muted flex-row items-center gap-3.5 rounded-[18px] p-3.5'>
      <Pressable
        testID='picture-in'
        accessibilityRole='imagebutton'
        accessibilityLabel={PICTURE_LABEL}
        accessibilityHint='Opens it full screen'
        onPress={() => setIsFull(true)}
        className='border-border overflow-hidden rounded-xl border active:opacity-80'
        style={{ height: THUMB_HEIGHT, aspectRatio: picture.width / picture.height, maxWidth: '45%' }}
      >
        <Image source={{ uri: picture.uri }} accessibilityIgnoresInvertColors className='size-full' />
        <View className='absolute right-1 bottom-1 size-6 items-center justify-center rounded-full bg-black/60'>
          <Maximize2 size={13} color='white' strokeWidth={2.5} />
        </View>
      </Pressable>
      <View className='min-w-0 flex-1 items-start gap-2.5'>
        <Text className='text-muted-foreground font-sans text-sm'>{line}</Text>
        <Button testID='take-picture-out' size='sm' variant='outline' className='bg-background' onPress={() => setPictureIn(false)}>
          Take it out
        </Button>
      </View>
      <PictureViewer pictures={[{ uri: picture.uri, label: PICTURE_LABEL }]} isOpen={isFull} onClose={() => setIsFull(false)} />
    </View>
  );
}
