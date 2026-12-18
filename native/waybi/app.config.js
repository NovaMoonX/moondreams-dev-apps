// Waybi's Expo config. The iOS bundle id and Android package can't change once the App Store and Play records
// exist; the display name can. Release rules: docs/conventions/mobile-release.md.
const APP_ID = 'dev.moondreams.waybi';

// Firebase config files are never committed. EAS builds get their paths from file environment variables
// (GOOGLE_SERVICES_JSON, GOOGLE_SERVICE_INFO_PLIST); a local build reads gitignored copies in this folder.
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON || './google-services.json';
const googleServiceInfoPlist = process.env.GOOGLE_SERVICE_INFO_PLIST || './GoogleService-Info.plist';

/** @type {{ expo: import('expo/config').ExpoConfig }} */
module.exports = {
  expo: {
    name: 'Waybi',
    slug: 'waybi',
    version: '0.1.0',
    orientation: 'portrait',
    scheme: 'waybi',
    userInterfaceStyle: 'automatic',
    // Pip on the dusk purple, with a dark iOS variant and an Android themed (monochrome) one.
    icon: './assets/icon.png',
    // An update only reaches builds with the same native surface (fingerprint.config.js says what's left out).
    runtimeVersion: { policy: 'fingerprint' },
    ios: {
      bundleIdentifier: APP_ID,
      icon: { light: './assets/icon.png', dark: './assets/icon-dark.png' },
      supportsTablet: false,
      googleServicesFile: googleServiceInfoPlist,
      infoPlist: { ITSAppUsesNonExemptEncryption: false },
    },
    android: {
      package: APP_ID,
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        monochromeImage: './assets/adaptive-monochrome.png',
        backgroundColor: '#B4A8CC',
      },
      googleServicesFile,
    },
    plugins: [
      'expo-router',
      [
        // Pip on the dusk purple, on the theme's background, until the fonts are loaded (src/app/_layout.tsx).
        'expo-splash-screen',
        {
          image: './assets/splash-icon.png',
          imageWidth: 160,
          resizeMode: 'contain',
          backgroundColor: '#FFFFFF',
          dark: { image: './assets/splash-icon.png', backgroundColor: '#16131D' },
        },
      ],
      'expo-font',
      '@react-native-firebase/app',
      [
        'expo-build-properties',
        {
          // React Native Firebase 22+ pulls the Firebase iOS SDK through Swift Package Manager, which needs dynamic
          // frameworks: with static ones each Firebase pod embeds its own copy and the link fails (rnfirebase.io/ios-spm).
          ios: { useFrameworks: 'dynamic' },
          android: { minSdkVersion: 24 },
        },
      ],
    ],
    // tsconfigPaths off: metro.config.js resolves the aliases itself (see its ALIASES).
    experiments: { typedRoutes: true, tsconfigPaths: false },
  },
};
