import {
  get,
  getDatabase,
  onValue,
  ref,
  serverTimestamp,
  update,
} from '@react-native-firebase/database';
import { useCallback, useEffect, useState } from 'react';

import { useMyCircleIds } from '@/data/circles';
import {
  circlesToUpdate,
  readCirclePhotos,
  readPhoto,
  type StoredPhoto,
} from '@/photos/photoModel';

// Your photo in the Realtime Database (src/photos/photoModel.ts has the shape and why it's kept per circle). A save or
// a removal writes your own copy and every circle's in one update, and `useKeepPhotoInCircles` copies it into a circle
// you join or make later.

type Unsubscribe = () => void;

const send = (writes: Record<string, unknown>) => update(ref(getDatabase(), 'waybi'), writes);

/** Saves your photo, in your own copy and in each circle you're in. */
export function saveMyPhoto(uid: string, jpeg: string, cids: string[]) {
  const photo = { jpeg, updatedAt: serverTimestamp() };
  return send({
    [`myPhoto/${uid}`]: photo,
    ...Object.fromEntries(cids.map((cid) => [`circlePhotos/${cid}/${uid}`, photo])),
  });
}

/** Removes your photo everywhere; Pip and your initial come back. */
export function removeMyPhoto(uid: string, cids: string[]) {
  return send({
    [`myPhoto/${uid}`]: null,
    ...Object.fromEntries(cids.map((cid) => [`circlePhotos/${cid}/${uid}`, null])),
  });
}

export const watchMyPhoto = (
  uid: string,
  onChange: (photo: StoredPhoto | null) => void,
  onError: (error: Error) => void,
): Unsubscribe =>
  onValue(ref(getDatabase(), `waybi/myPhoto/${uid}`), (snapshot) => onChange(readPhoto(snapshot.val())), onError);

export const watchCirclePhotos = (
  cid: string,
  onChange: (photos: Record<string, StoredPhoto>) => void,
  onError: (error: Error) => void,
): Unsubscribe =>
  onValue(
    ref(getDatabase(), `waybi/circlePhotos/${cid}`),
    (snapshot) => onChange(readCirclePhotos(snapshot.val())),
    onError,
  );

/** Your own photo, live; `loaded` stays false until the first answer. */
export function useMyPhoto(uid: string | null): { photo: StoredPhoto | null; loaded: boolean } {
  const [state, setState] = useState<{ uid: string | null; photo: StoredPhoto | null }>({ uid: null, photo: null });
  useEffect(() => {
    if (!uid) return undefined;
    return watchMyPhoto(
      uid,
      (photo) => setState({ uid, photo }),
      (error) => console.warn('Waybi could not read your photo', error),
    );
  }, [uid]);
  if (!uid || state.uid !== uid) return { photo: null, loaded: false };
  return { photo: state.photo, loaded: true };
}

/** The photos of a circle's members, by uid; empty until they arrive or for a circle you can't read. */
export function useCirclePhotos(cid: string | null): Record<string, StoredPhoto> {
  const [state, setState] = useState<{ cid: string | null; photos: Record<string, StoredPhoto> }>({
    cid: null,
    photos: {},
  });
  useEffect(() => {
    if (!cid) return undefined;
    return watchCirclePhotos(
      cid,
      (photos) => setState({ cid, photos }),
      (error) => console.warn('Waybi could not read the circle photos', error),
    );
  }, [cid]);
  return state.cid === cid ? state.photos : {};
}

export type PhotoOf = (uid: string) => StoredPhoto | null;

/**
 * Looks up anyone's photo in a circle, for a screen that lists its people. Yours comes from your own copy, so it shows
 * even before the circle has it.
 */
export function usePhotosIn(cid: string | null, myUid: string | null): PhotoOf {
  const photos = useCirclePhotos(cid);
  const { photo: mine, loaded } = useMyPhoto(myUid);
  return useCallback((uid) => (uid === myUid && loaded ? mine : (photos[uid] ?? null)), [photos, mine, loaded, myUid]);
}

/**
 * Keeps every circle you're in holding the same photo as your own copy: a circle you join or make gets it, and one
 * you removed it from loses it. Runs once at the root while signed in.
 */
export function useKeepPhotoInCircles(uid: string | null) {
  const { photo, loaded } = useMyPhoto(uid);
  const { cids } = useMyCircleIds(uid);
  const key = (cids ?? []).slice().sort().join(',');
  useEffect(() => {
    if (!uid || !loaded || cids === null) return;
    let current = true;
    (async () => {
      const db = getDatabase();
      const stamps = await Promise.all(
        cids.map((cid) => get(ref(db, `waybi/circlePhotos/${cid}/${uid}/updatedAt`)).then((snap) => snap.val())),
      );
      if (!current) return;
      const copies = Object.fromEntries(cids.map((cid, i) => [cid, typeof stamps[i] === 'number' ? stamps[i] : null]));
      const { add, remove } = circlesToUpdate(photo, copies);
      if (add.length === 0 && remove.length === 0) return;
      await send({
        ...Object.fromEntries(add.map((cid) => [`circlePhotos/${cid}/${uid}`, photo && { jpeg: photo.jpeg, updatedAt: serverTimestamp() }])),
        ...Object.fromEntries(remove.map((cid) => [`circlePhotos/${cid}/${uid}`, null])),
      });
    })().catch((error) => console.warn('Waybi could not copy your photo to your circles', error));
    return () => {
      current = false;
    };
    // `key` stands for the circle list's contents.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, loaded, photo?.updatedAt, key]);
}
