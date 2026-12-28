// Point Firebase at the local emulators first (dev only), before anything reads it.
require('./src/lib/firebase/emulators');

require('expo-router/entry');
