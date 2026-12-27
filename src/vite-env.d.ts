/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __SITE_VERSION__: string | undefined;

// eslint-disable-next-line no-var -- only a var is readable through globalThis
declare var __PICTURE_VERSIONS__: Record<string, string> | undefined;
