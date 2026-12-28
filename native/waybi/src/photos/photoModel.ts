// Your photo: a small square JPEG (256 px, about 15 to 30 KB as base64) that takes Pip's place on your own pin and your
// initial's place for the people in your circles. Kept twice in the Realtime Database: your own copy at
// `waybi/myPhoto/{uid}`, which only you read, and a copy in each circle you're in at `waybi/circlePhotos/{cid}/{uid}`,
// which only that circle's members read (the rules can check circle membership there, and a copy leaves with you).
// Pure: `npm run photo:check` runs it. No imports.

/** The side of the square photo, in pixels. */
export const PHOTO_SIZE = 256;
/** JPEG quality for the saved photo; each softer one is tried only when the photo is still over the limit below. */
export const PHOTO_QUALITIES = [0.7, 0.5, 0.35] as const;
/** The rules' limit on the base64 text, so a photo that came out large is refused here first with a plain line. */
export const PHOTO_MAX_CHARS = 60000;

export type StoredPhoto = { jpeg: string; updatedAt: number };

/** A stored photo, or null when it's missing or not one (a base64 JPEG starts with "/9j/"). */
export function readPhoto(value: unknown): StoredPhoto | null {
  if (typeof value !== 'object' || value === null) return null;
  const { jpeg, updatedAt } = value as Record<string, unknown>;
  if (typeof jpeg !== 'string' || !jpeg.startsWith('/9j/') || typeof updatedAt !== 'number') return null;
  return { jpeg, updatedAt };
}

/** Each member's photo in a circle, by uid. */
export function readCirclePhotos(value: unknown): Record<string, StoredPhoto> {
  if (typeof value !== 'object' || value === null) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).flatMap(([uid, photo]) => {
      const read = readPhoto(photo);
      return read ? [[uid, read]] : [];
    }),
  );
}

/** The picture source React Native draws from a stored photo. */
export const photoUri = (photo: StoredPhoto) => `data:image/jpeg;base64,${photo.jpeg}`;

/** Whether a picked photo fits the rules once encoded. */
export const photoFits = (jpeg: string) => jpeg.startsWith('/9j/') && jpeg.length <= PHOTO_MAX_CHARS;

/**
 * The circles whose copy of your photo is missing or older than your own, or that still hold one after you removed
 * yours: what the phone writes to bring every circle in line with your own copy.
 */
export function circlesToUpdate(
  mine: StoredPhoto | null,
  copies: Record<string, number | null>,
): { add: string[]; remove: string[] } {
  const cids = Object.keys(copies).sort();
  if (mine === null) return { add: [], remove: cids.filter((cid) => copies[cid] !== null) };
  return { add: cids.filter((cid) => (copies[cid] ?? 0) < mine.updatedAt), remove: [] };
}
