// Point Firebase at the local emulators first (dev only), before anything reads it.
require('./src/lib/firebase/emulators');

// The server's silent check on a quiet phone wakes Waybi here, closed or not (src/tracking/quietCheck.ts).
require('./src/tracking/quietCheck');

require('expo-router/entry');
