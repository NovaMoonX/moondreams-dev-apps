import { cn } from '@moondreams/native-ui';
import { Image, View } from 'react-native';

import { CirclePictureArt } from '@/art/WaybiArt';
import { shownPicture, type StoredPicture } from '@/circles/pictureModel';
import { useStoredPicture } from '@/data/circlePicture';

/** A picture cut to a circle, `size` points across. Decoration: the circle's name beside it says which one it is. */
export function PictureDisc({ picture, size, className }: { picture: StoredPicture | null; size: number; className?: string }) {
  return (
    <View
      className={cn('bg-secondary overflow-hidden rounded-full', className)}
      style={{ width: size, height: size }}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      {picture === null ? null : picture.kind === 'photo' ? (
        <Image
          source={{ uri: `data:image/jpeg;base64,${picture.jpeg}` }}
          accessibilityIgnoresInvertColors
          style={{ width: size, height: size }}
        />
      ) : (
        <CirclePictureArt id={picture.id} />
      )}
    </View>
  );
}

/**
 * A circle's own picture wherever the circle is shown: the photo or ready-made picture someone in it picked, or the one
 * from its name. A quiet disc stands in until both are read, so a photo never flashes in over another picture.
 */
export function CirclePicture({ cid, name, size }: { cid: string; name: string | null; size: number }) {
  const { stored, loaded } = useStoredPicture(cid);
  return <PictureDisc picture={loaded && name !== null ? shownPicture(stored, name) : null} size={size} />;
}
