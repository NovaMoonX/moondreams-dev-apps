// Point Firebase at the local emulators first (dev only), before anything reads it.
require('./src/lib/firebase/emulators');
// Look now's push data turns Live on even with Waybi closed, so its handler is set before anything else (#1784).
require('./src/look/lookWake').listenForLookWakes();

// The server's silent check on a quiet phone wakes Waybi here, closed or not (src/tracking/quietCheck.ts).
require('./src/tracking/quietCheck');

require('expo-router/entry');
