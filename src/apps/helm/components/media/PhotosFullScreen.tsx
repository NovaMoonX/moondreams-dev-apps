import ImageViewer from '@/components/ImageViewer';
import { HELM_COPY } from '@apps/helm/constants';
import { useMediaUrls } from '@apps/helm/hooks/useMediaUrl';
import type { OpenMedia } from '@apps/helm/types';

interface PhotosFullScreenProps {
  photos: OpenMedia[];
  startId: string;
  captionOf: (photo: OpenMedia, index: number) => string;
  /** Called with the photo that was showing. */
  onClose: (photoId: string | null) => void;
}

/** A record's photos full screen, starting at the one tapped; a swipe or the arrows step between them, the tapped one opening first and then its neighbours outward. */
function PhotosFullScreen({
  photos,
  startId,
  captionOf,
  onClose,
}: PhotosFullScreenProps) {
  const start = Math.max(
    0,
    photos.findIndex((photo) => photo.id === startId),
  );
  const byNearness = photos
    .map((photo, index) => ({ photo, distance: Math.abs(index - start) }))
    .sort((a, b) => a.distance - b.distance)
    .map(({ photo }) => photo);
  const urls = useMediaUrls(byNearness);
  return (
    <ImageViewer
      startIndex={start}
      label={HELM_COPY.photoViewerLabel}
      slides={photos.map((photo, index) => ({
        caption: captionOf(photo, index),
        pictures: [
          {
            src: urls[photo.id]?.url ?? null,
            isFailed: photo.isUnreadable || (urls[photo.id]?.isFailed ?? false),
            label: null,
          },
        ],
      }))}
      onClose={(index) => onClose(photos[index]?.id ?? null)}
    />
  );
}

export default PhotosFullScreen;
