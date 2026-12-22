import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { noteNewBuild, watchForAppUpdates } from './lib/app/appUpdate';
import { reloadOnFirestoreReset } from './lib/firebase/localData';
import { sweepFormDrafts } from './lib/app/formDrafts';
import { installEmptyDateInputs } from './lib/app/emptyDateInputs';
import { installVersionPeek } from './lib/app/versionPeek';
import { IS_INSTALLED_APP } from '@utils/pwaUtils';
import './index.css';

// Ensures a single Service Worker handles caching for the entire origin,
// which installs as one app through manifest-main.json.
// Without onNeedReload the register helper reloads the page itself when an update takes over, wiping typed work;
// watchForAppUpdates sees the same takeover and offers the update.
registerSW({ immediate: true, onNeedReload: () => undefined });
document.documentElement.toggleAttribute('data-installed-app', IS_INSTALLED_APP);
watchForAppUpdates();

// A tab opened before a deploy can't fetch the new build's lazy chunks: raise the update offer, and the error screen reloads once into the new build. Offline is not a new version.
window.addEventListener('vite:preloadError', () => {
  if (navigator.onLine) void noteNewBuild();
});
installVersionPeek();
installEmptyDateInputs();
reloadOnFirestoreReset();
sweepFormDrafts();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
