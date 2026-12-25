import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';

import { PHOTO_QUALITIES, PHOTO_SIZE, photoFits } from '@/photos/photoModel';

/** Thrown when the picked picture couldn't be made small enough to save. */
export class PhotoTooLargeError extends Error {}

/**
 * Opens the phone's photo picker with a square crop and returns the picked photo as a small base64 JPEG, or null when
 * the person backed out. No permission is asked on Android (its own photo picker); iPhone asks once.
 */
export async function pickPhoto(): Promise<string | null> {
  const picked = await launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  if (picked.canceled || !picked.assets[0]) return null;
  return shrink(picked.assets[0].uri, PHOTO_QUALITIES);
}

/** However big the photo, it comes down to the same small square; a very detailed one is tried again, softer. */
async function shrink(uri: string, [quality, ...softer]: readonly number[]): Promise<string> {
  const small = await manipulateAsync(uri, [{ resize: { width: PHOTO_SIZE, height: PHOTO_SIZE } }], {
    compress: quality,
    format: SaveFormat.JPEG,
    base64: true,
  });
  const jpeg = small.base64 ?? '';
  if (photoFits(jpeg)) return jpeg;
  if (softer.length > 0) return shrink(uri, softer);
  throw new PhotoTooLargeError(`Photo is ${jpeg.length} characters after resizing`);
}
