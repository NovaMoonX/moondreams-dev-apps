// Merged into the site's one Workbox worker via `workbox.importScripts` (vite.config.ts), ahead of its own handlers.
// The phone's share sheet POSTs the shared files to /share-target; a page can't read a POST body,
// so the worker keeps them in Cache Storage and sends the page on to /share with the id.
const SHARED_FILES_CACHE = 'shared-files';

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.pathname !== '/share-target') return;
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData();
        const files = form.getAll('files').filter((entry) => entry instanceof File);
        // A worker only runs on a secure origin, where randomUUID always exists.
        const id = self.crypto.randomUUID();
        const cache = await caches.open(SHARED_FILES_CACHE);
        await Promise.all(
          files.map((file, index) =>
            cache.put(
              `/shared-files/${id}/${index}`,
              new Response(file, {
                headers: {
                  'content-type': file.type || 'application/octet-stream',
                  'x-file-name': encodeURIComponent(file.name || `shared-${index + 1}`),
                },
              }),
            ),
          ),
        );
        await cache.put(
          `/shared-files/${id}/meta`,
          new Response(JSON.stringify({ count: files.length, createdAt: Date.now() }), {
            headers: { 'content-type': 'application/json' },
          }),
        );
        return Response.redirect(`/share?id=${id}`, 303);
      } catch (error) {
        console.error('A shared file could not be kept', error);
        return Response.redirect('/share?failed=1', 303);
      }
    })(),
  );
});
