import { useCallback, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { photoUri, type StoredPhoto } from '@/photos/photoModel';

// Android draws each map pin into the map as a picture of its view (src/map/pinRefresh.tsx). A photo inside a pin is
// loaded by a view that isn't on screen, so its load can come after that picture, or not at all, and the pin kept the
// person's initial though the corner button and the list showed their photo (#2008's pictures, Dec 28). Here each photo
// is loaded first by a hidden image in the map screen's own views, and only then does the pin say "photo ready" in its
// look (`pinLook`), so it is made again with the photo already in memory.

/** What a person's photo means for their pin's picture: none, still loading, or ready to draw. */
export type PinPhoto = 'none' | 'loading' | 'ready';

/** One photo's state for its pin, from whether it has a photo and whether that photo has loaded. */
export function pinPhotoState(photo: StoredPhoto | null, readyUris: ReadonlySet<string>): PinPhoto {
  if (!photo) return 'none';
  return readyUris.has(photoUri(photo)) ? 'ready' : 'loading';
}

/**
 * Loads each photo once in hidden images on the map screen, and says which have loaded. Put `warmers` anywhere in the
 * map screen's views (not inside the map).
 */
export function usePhotosReady(photos: (StoredPhoto | null | undefined)[]) {
  const [ready, setReady] = useState<ReadonlySet<string>>(() => new Set());
  const uris = [...new Set(photos.filter((photo): photo is StoredPhoto => !!photo).map(photoUri))];
  const mark = useCallback(
    (uri: string) => setReady((was) => (was.has(uri) ? was : new Set([...was, uri]))),
    [],
  );
  const warmers = (
    <View pointerEvents='none' style={styles.warmers} accessibilityElementsHidden importantForAccessibility='no-hide-descendants'>
      {uris
        .filter((uri) => !ready.has(uri))
        .map((uri) => (
          <Image key={uri.slice(-48)} source={{ uri }} style={styles.warmer} onLoad={() => mark(uri)} />
        ))}
    </View>
  );
  return { ready, warmers };
}

const styles = StyleSheet.create({
  warmers: { position: 'absolute', left: 0, top: 0, width: 2, height: 2, opacity: 0.01, overflow: 'hidden' },
  warmer: { width: 2, height: 2 },
});
