import fs from 'fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { qrcode } from 'vite-plugin-qrcode';

import { readPictureVersions, withPictureVersions } from './scripts/appWiring/pictureAddress.ts';

// The whole site installs as one PWA (public/manifest-main.json) served by one
// Workbox service worker at scope "/" (see src/main.tsx).
// Registering a second, separate service worker for Firebase Cloud Messaging
// would fight that one for control of the origin, so FCM's background
// message handler is merged into the same worker via `workbox.importScripts`
// instead. This plugin writes the Firebase web config (not secret — same
// values already shipped in the client bundle) into the build output so the
// imported script can call `firebase.initializeApp` without needing its own
// env injection at runtime.
function firebaseMessagingSwConfig(): Plugin {
  // Vite's resolved env merges .env files with process.env, so local builds get the config too.
  let env: Record<string, string> = {};

  return {
    name: 'firebase-messaging-sw-config',
    configResolved(resolvedConfig) {
      env = resolvedConfig.env;
    },
    writeBundle(options) {
      const outDir = options.dir ?? 'dist';
      const config = {
        apiKey: env.VITE_FIREBASE_API_KEY,
        authDomain: env.VITE_FIREBASE_AUTH_DOMAIN_CUSTOM,
        projectId: env.VITE_FIREBASE_PROJECT_ID,
        storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
        messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
        appId: env.VITE_FIREBASE_APP_ID,
      };

      fs.writeFileSync(
        path.resolve(outDir, 'firebase-messaging-sw-config.js'),
        `self.__FIREBASE_CONFIG__ = ${JSON.stringify(config)};\n`,
      );
    },
  };
}

// Names the build being served, published in the same deploy as its files. Not precached, so an open page always reads the live one.
function versionFile(): Plugin {
  return {
    name: 'version-file',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version: process.env.SITE_VERSION ?? 'dev' }),
      });
    },
  };
}

// Gives every picture in public/ an address that changes with it (docs/conventions/brand.md "A new picture gets a new
// address"): the code's through `pictureAddress`, the page's tab and home-screen icons, and the installed site's icons,
// which Chrome downloads again only when their address changes. The dev server keeps plain addresses.
function pictureAddresses(): Plugin {
  const versions = readPictureVersions();

  return {
    name: 'picture-addresses',
    apply: 'build',
    config: () => ({ define: { 'globalThis.__PICTURE_VERSIONS__': JSON.stringify(versions) } }),
    transformIndexHtml: (html) => withPictureVersions(html, versions),
    writeBundle(options) {
      const manifest = path.resolve(options.dir ?? 'dist', 'manifest-main.json');
      fs.writeFileSync(manifest, withPictureVersions(fs.readFileSync(manifest, 'utf8'), versions));
    },
  };
}

// A phone on the same Wi-Fi can only use a private LAN address; VPN and Tailscale interfaces (100.x) get no QR.
function isPrivateLanUrl(url: string) {
  const host = new URL(url).hostname;
  const result = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
  return result;
}

export default defineConfig({
  define: {
    __SITE_VERSION__: JSON.stringify(process.env.SITE_VERSION ?? 'dev'),
  },
  plugins: [
    react(),
    tailwindcss(),
    qrcode({ filter: isPrivateLanUrl }),
    firebaseMessagingSwConfig(),
    versionFile(),
    pictureAddresses(),
    VitePWA({
      injectRegister: null, // Handles registration manually
      manifest: false, // Disables auto single-manifest injection
      workbox: {
        // Activate a new worker without waiting for every window to close, and without reloading the page (that needs registerType 'autoUpdate').
        skipWaiting: true,
        clientsClaim: true,
        // Firebase Hosting serves its auth handler under /__/; the SPA fallback would swallow the sign-in popup.
        navigateFallbackDenylist: [/^\/__\//],
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        // Workbox's own defaults, plus the picture version (`?v=`), so a picture still opens offline from the kept files.
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^v$/],
        // Fetched only when someone turns on the natural voice or offline listening.
        globIgnores: ['**/piperWorker-*.js', '**/speech/asr/**'],
        importScripts: [
          'share-target-sw.js',
          'firebase-messaging-sw-config.js',
          'firebase-messaging-sw-additions.js',
        ],
        runtimeCaching: [
          {
            // Re-uploads overwrite the same path and keep the same download URL, so
            // cache-first would pin a stale file; revalidate in the background instead.
            urlPattern: ({ url }) =>
              url.hostname === 'firebasestorage.googleapis.com' &&
              url.searchParams.get('alt') === 'media',
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'firebase-storage-files',
              // <img> loads are opaque (status 0) since they aren't CORS requests.
              cacheableResponse: { statuses: [0, 200] },
              expiration: {
                maxEntries: 150,
                maxAgeSeconds: 60 * 60 * 24 * 30,
                purgeOnQuotaError: true,
              },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
      '@apps': path.resolve(import.meta.dirname, './src/apps'),
      '@components': path.resolve(import.meta.dirname, './src/components'),
      '@contexts': path.resolve(import.meta.dirname, './src/contexts'),
      '@hooks': path.resolve(import.meta.dirname, './src/hooks'),
      '@lib': path.resolve(import.meta.dirname, './src/lib'),
      '@routes': path.resolve(import.meta.dirname, './src/routes'),
      '@screens': path.resolve(import.meta.dirname, './src/screens'),
      '@store': path.resolve(import.meta.dirname, './src/store'),
      '@styles': path.resolve(import.meta.dirname, './src/styles'),
      '@ui': path.resolve(import.meta.dirname, './src/ui'),
      '@utils': path.resolve(import.meta.dirname, './src/utils'),
      '@shared': path.resolve(import.meta.dirname, './packages/shared/src'),
    },
  },
  optimizeDeps: {
    // Reached only from a lazy worker: left out, the dev server finds them on first use, re-optimizes and reloads the page.
    include: [
      'onnxruntime-web/wasm',
      '@diffusionstudio/piper-wasm/build/piper_phonemize.js',
    ],
  },
  build: {
    chunkSizeWarningLimit: 1000, // in KB. 1000 - 1500 is good for most apps.
  },
});
