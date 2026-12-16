import { useEffect, useRef, useState } from 'react';
import { getBytes, ref } from 'firebase/storage';

import { storage } from '@lib/firebase/config';

import { useAuth } from '@/hooks/useAuth';

const MAX_REMEMBERED_OBJECTS = 100;
const remembered = new Map<string, Promise<Blob>>();
const owner = { uid: null as string | null };

/** Drops one sealed object's opened bytes (and any variant whose id starts `{id}.`) from this device's memory. */
export function forgetSealedObject(id: string) {
  Array.from(remembered.keys())
    .filter((key) => {
      const rest = key.slice(key.indexOf(':') + 1);
      return rest === id || rest.startsWith(`${id}.`);
    })
    .forEach((key) => remembered.delete(key));
}

export interface SealedObject {
  id: string;
  path: string;
  nonce: string;
  contentType: string;
  open: (bytes: Uint8Array, nonce: string) => Promise<Uint8Array>;
}

const fetchAndOpen = async (object: SealedObject) => {
  const sealed = await getBytes(ref(storage, object.path));
  const bytes = await object.open(new Uint8Array(sealed), object.nonce);
  return new Blob([bytes as BlobPart], { type: object.contentType });
};

const openObject = (uid: string, object: SealedObject) => {
  if (owner.uid !== uid) {
    remembered.clear();
    owner.uid = uid;
  }
  const key = `${uid}:${object.id}`;
  const known = remembered.get(key);
  if (known) {
    remembered.delete(key);
    remembered.set(key, known);
    return known;
  }
  const oldest = remembered.keys().next().value;
  if (remembered.size >= MAX_REMEMBERED_OBJECTS && oldest !== undefined) {
    remembered.delete(oldest);
  }
  const opening = fetchAndOpen(object);
  remembered.set(key, opening);
  opening.catch(() => remembered.delete(key));
  return opening;
};

interface SealedObjectUrlState {
  id: string;
  url: string | null;
}

interface UseSealedObjectUrlOptions {
  /** Names the object in the session's memory; a different object never shares an id. */
  id: string;
  path: string;
  nonce: string;
  contentType: string;
  /** Opens the sealed bytes; may read its key from wherever the caller keeps it. */
  open: (bytes: Uint8Array, nonce: string) => Promise<Uint8Array>;
  /** While false nothing is fetched or opened. */
  isEnabled: boolean;
}

/** An object URL for a sealed Storage object once it is fetched and opened on this device, or `null` while it opens, when it cannot be opened and while `isEnabled` is false. Opened objects are remembered for the session (the most recent hundred, for the signed-in person only) and the URL is revoked when it changes or the component unmounts. */
export function useSealedObjectUrl({
  id,
  path,
  nonce,
  contentType,
  open,
  isEnabled,
}: UseSealedObjectUrlOptions): { url: string | null; isFailed: boolean } {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const [state, setState] = useState<SealedObjectUrlState | null>(null);
  const openRef = useRef(open);

  useEffect(() => {
    openRef.current = open;
  });

  useEffect(() => {
    if (!uid) {
      remembered.clear();
      owner.uid = null;
    }
    if (!uid || !isEnabled) return;
    const run = { isCurrent: true, url: null as string | null };
    openObject(uid, {
      id,
      path,
      nonce,
      contentType,
      open: (bytes, bytesNonce) => openRef.current(bytes, bytesNonce),
    })
      .then((blob) => {
        if (!run.isCurrent) return;
        run.url = URL.createObjectURL(blob);
        setState({ id, url: run.url });
      })
      .catch((error) => {
        console.error('A sealed object did not open', error);
        if (run.isCurrent) setState({ id, url: null });
      });
    return () => {
      run.isCurrent = false;
      if (run.url) URL.revokeObjectURL(run.url);
    };
  }, [uid, isEnabled, id, path, nonce, contentType]);

  const isCurrent = isEnabled && state?.id === id;
  return {
    url: isCurrent ? (state?.url ?? null) : null,
    isFailed: isCurrent && state?.url === null,
  };
}

type SealedObjectUrls = Record<
  string,
  { url: string | null; isFailed: boolean }
>;

interface UrlsRun {
  isCurrent: boolean;
  urls: string[];
}

/** Object URLs for several sealed Storage objects (a full-screen viewer stepping through a record's pictures), keyed by id: `url` null while one opens or when it can't. They open one after another in the order given, so a caller puts the one shown first and its neighbours next. Shares the session's memory with `useSealedObjectUrl`, so a picture already shown opens at once. */
export function useSealedObjectUrls(
  objects: SealedObject[],
  isEnabled: boolean,
): SealedObjectUrls {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const [state, setState] = useState<{
    run: UrlsRun | null;
    urls: SealedObjectUrls;
  }>({ run: null, urls: {} });
  const objectsRef = useRef(objects);
  const key = objects
    .map((object) => `${object.id}|${object.path}|${object.nonce}`)
    .join(',');

  useEffect(() => {
    objectsRef.current = objects;
  });

  useEffect(() => {
    if (!uid || !isEnabled) return;
    const run: UrlsRun = { isCurrent: true, urls: [] };
    const record = (id: string, url: string | null) =>
      setState((current) => ({
        run,
        urls: {
          ...(current.run === run ? current.urls : {}),
          [id]: { url, isFailed: url === null },
        },
      }));
    void objectsRef.current.reduce(
      (previous, object) =>
        previous.then(async () => {
          if (!run.isCurrent) return;
          try {
            const blob = await openObject(uid, object);
            if (!run.isCurrent) return;
            const url = URL.createObjectURL(blob);
            run.urls.push(url);
            record(object.id, url);
          } catch (error) {
            console.error('A sealed object did not open', error);
            if (run.isCurrent) record(object.id, null);
          }
        }),
      Promise.resolve(),
    );
    return () => {
      run.isCurrent = false;
      run.urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [uid, isEnabled, key]);

  return isEnabled && state.run?.isCurrent ? state.urls : {};
}
