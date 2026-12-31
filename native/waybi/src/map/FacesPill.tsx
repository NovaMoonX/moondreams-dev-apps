import { cn } from '@moondreams/native-ui';
import { StyleSheet, Text, View } from 'react-native';

import { PersonPicture } from '@/components/PersonPicture';
import { COUNT_LINE_PT, FACE_GAP_PT, groupShape, rowsOf, SHAPE_PAD_PT } from '@/map/groupShape';
import type { StoredPhoto } from '@/photos/photoModel';

export type PillFace = { uid: string; name: string | null; photo: StoredPhoto | null; live: boolean };

/**
 * The people at one spot, side by side in one white shape (Nova, Dec 28: "I like the white pill because it contains
 * it"; Dec 31: people are never stacked or left out), in the order given (Live first, you last), every picture whole.
 * Used for people at one spot on the map and for people off the map at its edge, so the two look the same. Its size is
 * worked out before it's drawn (src/map/groupShape.ts), so the map knows what it covers.
 */
export function FacesPill({ faces }: { faces: PillFace[] }) {
  const { face: size, count, width, height } = groupShape(faces.length);
  return (
    <View className='bg-popover items-center' style={[styles.shape, { width, height, borderRadius: size / 2 + SHAPE_PAD_PT }]}>
      {rowsOf(faces).map((row) => (
        <View key={row[0].uid} className='flex-row' style={styles.row}>
          {row.map((face) => (
            <View key={face.uid} className={cn('rounded-full border-2', face.live ? 'border-live' : 'border-popover')}>
              <PersonPicture uid={face.uid} name={face.name} photo={face.photo} size={size - 4} />
            </View>
          ))}
        </View>
      ))}
      {count ? (
        <Text allowFontScaling={false} className='font-sans-extrabold text-foreground text-[13px]' style={styles.count}>
          {count}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  shape: {
    paddingTop: SHAPE_PAD_PT,
    rowGap: FACE_GAP_PT,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  row: { columnGap: FACE_GAP_PT },
  count: { lineHeight: COUNT_LINE_PT - FACE_GAP_PT },
});
