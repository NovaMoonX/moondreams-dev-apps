import { useState } from 'react';
import { Image, Text, View } from 'react-native';

import { cn } from '@moondreams/native-ui';

import { photoUri, type StoredPhoto } from '@/photos/photoModel';

// A person's face inside a map pin: their initial, with their photo over it once it has loaded.
//
// Android draws each map pin into the map as a picture of its view, taken only when the view's size changes
// (MLRNPointAnnotation.onLayoutChange in @maplibre/maplibre-react-native 11). A photo still loading when that picture
// was taken stayed blank and nothing took it again, so Nova's pin was an empty circle though she had set a photo
// (Dec 25), and anyone's photo could do the same. Now the initial sits under the photo, so the first picture shows the
// initial, and once the photo loads the whole pin grows by one pixel (`onLoaded`, PersonAvatar), which makes Android
// take the picture again with it.

export function PinPhoto({
  photo,
  initial,
  initialClass,
  imageClass,
  onLoaded,
}: {
  photo: StoredPhoto | null;
  initial: string;
  initialClass: string;
  imageClass?: string;
  /** Called once the photo has loaded, so the whole pin can grow by a pixel (see above). */
  onLoaded: (uri: string) => void;
}) {
  const [shown, setShown] = useState<{ uri: string; state: 'loaded' | 'failed' } | null>(null);
  const uri = photo ? photoUri(photo) : null;
  const state = uri && shown?.uri === uri ? shown.state : null;
  return (
    <View className='h-full w-full items-center justify-center'>
      <Text className={initialClass}>{initial}</Text>
      {uri && state !== 'failed' ? (
        <Image
          source={{ uri }}
          accessibilityIgnoresInvertColors
          onLoad={() => {
            setShown({ uri, state: 'loaded' });
            onLoaded(uri);
          }}
          onError={() => setShown({ uri, state: 'failed' })}
          className={cn('absolute inset-0 h-full w-full rounded-full', imageClass)}
        />
      ) : null}
    </View>
  );
}
