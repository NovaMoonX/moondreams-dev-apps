// Point Firebase at the local emulators first (dev only), before anything reads it.
require('./src/lib/firebase/emulators');
// Look now's push data turns Live on even with Waybi closed, so its handler is set before anything else (#1784).
require('./src/look/lookWake').listenForLookWakes();

require('expo-router/entry');
