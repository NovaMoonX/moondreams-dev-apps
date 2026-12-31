import { cn } from '@moondreams/native-ui';
import { StyleSheet, Text, View } from 'react-native';

import { PersonPicture } from '@/components/PersonPicture';
import { PILL_FACE_PT, PILL_HEIGHT_PT, PILL_STEP_PT, pileFaces } from '@/map/pinPiles';
import type { StoredPhoto } from '@/photos/photoModel';

export type PillFace = { uid: string; name: string | null; photo: StoredPhoto | null; live: boolean; faded: boolean };

/**
 * A white pill of people's faces (Nova, Dec 28: "I like the white pill because it contains it"), in the order given
 * (Live first, you last): up to four, then "+N", never "+1", and the words beside them when there are any. Used for
 * people at one spot on the map and for people off the map at its edge, so the two look the same.
 */
export function FacesPill({ faces: people, words }: { faces: PillFace[]; words: string | null }) {
  const { faces, more } = pileFaces(people.length);
  const shown = people.slice(0, faces);
  return (
    <View className='bg-popover flex-row items-center rounded-full p-1' style={styles.pill}>
      {shown.map((face, i) => (
        <View
          key={face.uid}
          className={cn('bg-popover rounded-full border-2', face.live ? 'border-live' : 'border-popover')}
          style={{ marginLeft: i === 0 ? 0 : PILL_STEP_PT - PILL_FACE_PT, zIndex: faces - i }}
        >
          {/* A faded face fades on a solid circle, so the map and the face behind it never show through. */}
          <View className={cn('rounded-full', face.faded && 'opacity-60')}>
            <PersonPicture uid={face.uid} name={face.name} photo={face.photo} size={PILL_FACE_PT - 4} />
          </View>
        </View>
      ))}
      {more > 0 ? (
        <View
          className='bg-foreground border-popover items-center justify-center rounded-full border-2'
          style={{ marginLeft: PILL_STEP_PT - PILL_FACE_PT, width: PILL_FACE_PT, height: PILL_FACE_PT }}
        >
          <Text maxFontSizeMultiplier={1.3} className='font-sans-extrabold text-popover text-sm'>{`+${more}`}</Text>
        </View>
      ) : null}
      {words ? (
        <Text numberOfLines={1} maxFontSizeMultiplier={1.3} className='font-sans-bold text-foreground ml-2 mr-2 text-sm' style={styles.words}>
          {words}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    height: PILL_HEIGHT_PT,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  // Long names are cut short in the words (shortName), and the line never runs past this.
  words: { maxWidth: 160 },
});
