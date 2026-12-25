import { useState } from 'react';
import { Image, Text, View } from 'react-native';

import { cn } from '@moondreams/native-ui';

import { usePinRefresh } from '@/map/pinRefresh';
import { photoUri, type StoredPhoto } from '@/photos/photoModel';

// A person's face inside a map pin: their initial, with their photo over it once it has loaded. Android pictures the pin
// before a photo has loaded, so the photo asks the pin to be pictured again once it has (src/map/pinRefresh.tsx).

export function PinPhoto({
  photo,
  initial,
  initialClass,
  imageClass,
}: {
  photo: StoredPhoto | null;
  initial: string;
  initialClass: string;
  imageClass?: string;
}) {
  const refresh = usePinRefresh();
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
            refresh();
          }}
          onError={() => {
            setShown({ uri, state: 'failed' });
            refresh();
          }}
          className={cn('absolute inset-0 h-full w-full rounded-full', imageClass)}
        />
      ) : null}
    </View>
  );
}
