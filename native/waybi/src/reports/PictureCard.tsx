import { Button } from '@moondreams/native-ui';
import { Image, Text, View } from 'react-native';

import { setPictureIn, type ReportDraft } from './draft';
import { pictureLine } from './sentCopy';

const THUMB_HEIGHT = 124;

/** The picture of the screen: out of the report until the person adds it, and never shown before that. */
export function PictureCard({ draft }: { draft: ReportDraft }) {
  const { picture, isPictureIn, about } = draft;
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
      <Image
        testID='picture-in'
        source={{ uri: picture.uri }}
        accessibilityLabel='The picture of your screen'
        className='border-border rounded-xl border'
        style={{ height: THUMB_HEIGHT, aspectRatio: picture.width / picture.height, maxWidth: '45%' }}
      />
      <View className='min-w-0 flex-1 items-start gap-2.5'>
        <Text className='text-muted-foreground font-sans text-sm'>{line}</Text>
        <Button testID='take-picture-out' size='sm' variant='outline' className='bg-background' onPress={() => setPictureIn(false)}>
          Take it out
        </Button>
      </View>
    </View>
  );
}
