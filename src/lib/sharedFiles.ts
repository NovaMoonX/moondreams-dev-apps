const SHARED_FILES_CACHE = 'shared-files';
const KEEP_MS = 24 * 60 * 60 * 1000;

export interface SharedFiles {
  id: string;
  files: File[];
  createdAt: number;
}

interface SharedMeta {
  count: number;
  createdAt: number;
}

const entryUrl = (id: string, part: string) => `/shared-files/${id}/${part}`;

const isSafeId = (id: string) => /^[a-z0-9-]{8,64}$/i.test(id);

const readMeta = async (
  cache: Cache,
  id: string,
): Promise<SharedMeta | null> => {
  const response = await cache.match(entryUrl(id, 'meta'));
  if (!response) return null;
  const meta = (await response.json()) as Partial<SharedMeta>;
  return typeof meta.count === 'number' && typeof meta.createdAt === 'number'
    ? { count: meta.count, createdAt: meta.createdAt }
    : null;
};

const toFile = async (response: Response, index: number) => {
  const blob = await response.blob();
  const name = response.headers.get('x-file-name');
  return new File(
    [blob],
    name ? decodeURIComponent(name) : `shared-${index + 1}`,
    { type: blob.type || response.headers.get('content-type') || '' },
  );
};

/** The files the phone's share sheet handed the site under this id, as the service worker kept them; null when they are gone or never arrived. Device only. */
export async function readSharedFiles(id: string): Promise<SharedFiles | null> {
  if (!isSafeId(id) || !('caches' in window)) return null;
  const cache = await caches.open(SHARED_FILES_CACHE);
  const meta = await readMeta(cache, id);
  if (meta === null) return null;
  const responses = await Promise.all(
    Array.from({ length: meta.count }, (_, index) =>
      cache.match(entryUrl(id, String(index))),
    ),
  );
  const files = await Promise.all(
    responses.flatMap((response, index) =>
      response ? [toFile(response, index)] : [],
    ),
  );
  return { id, files, createdAt: meta.createdAt };
}

/** Forgets one share once it has been used or turned down. */
export async function removeSharedFiles(id: string): Promise<void> {
  if (!isSafeId(id) || !('caches' in window)) return;
  const cache = await caches.open(SHARED_FILES_CACHE);
  const keys = await cache.keys();
  const prefix = `/shared-files/${id}/`;
  await Promise.all(
    keys
      .filter((request) => new URL(request.url).pathname.startsWith(prefix))
      .map((request) => cache.delete(request)),
  );
}

/** Forgets shares left unused for a day, so a picture never lingers on the device. */
export async function pruneSharedFiles(now = Date.now()): Promise<void> {
  if (!('caches' in window)) return;
  const cache = await caches.open(SHARED_FILES_CACHE);
  const keys = await cache.keys();
  const ids = Array.from(
    new Set(
      keys.flatMap((request) => {
        const match = /^\/shared-files\/([^/]+)\//.exec(
          new URL(request.url).pathname,
        );
        return match ? [match[1]] : [];
      }),
    ),
  );
  await Promise.all(
    ids.map(async (id) => {
      const meta = await readMeta(cache, id).catch((error: unknown) => {
        console.error('Reading a shared file’s details failed', error);
        return null;
      });
      if (meta === null || now - meta.createdAt > KEEP_MS) {
        await removeSharedFiles(id);
      }
    }),
  );
}

/** The query parameter an app reads the share's id from, the same for every app. */
export const SHARED_PARAM = 'shared';
