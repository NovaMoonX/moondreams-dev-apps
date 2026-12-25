import { createRequire } from 'node:module';

// Server rendering refuses a store read with no server snapshot, and the app is only ever drawn in a browser.
// Patched before anything imports React, so the copy every module takes is this one.
const react = createRequire(import.meta.url)('react') as typeof import('react');
const { useSyncExternalStore } = react;
react.useSyncExternalStore = (subscribe, read, readOnServer = read) =>
  // eslint-disable-next-line react-hooks/rules-of-hooks -- it stands in for the hook itself.
  useSyncExternalStore(subscribe, read, readOnServer);
