// Waybi's Expo config. The iOS bundle id and Android package can't change once the App Store and Play records
// exist; the display name can. Release rules: docs/conventions/mobile-release.md.
const APP_ID = 'dev.moondreams.waybi';

// Firebase config files are never committed: they are gitignored copies in this folder, always at these two paths, so
// the config (and the fingerprint made from it) is the same on a laptop, in CI and on EAS. EAS builds copy them here from
// the GOOGLE_SERVICES_JSON and GOOGLE_SERVICE_INFO_PLIST file variables (scripts/easPreInstall.sh).
const googleServicesFile = './google-services.json';
const googleServiceInfoPlist = './GoogleService-Info.plist';

// Google sign-in reads two ids from those same files, so neither is ever typed into source: the web client id
// (google-services.json's OAuth client of type 3), which Firebase checks Google's token against, and the iOS URL
// scheme (the plist's REVERSED_CLIENT_ID), which brings Google's sign-in page back to the app. Missing files
// leave them empty: the app still builds and says Google sign-in isn't set up.
const fs = require('fs');
const path = require('path');
const readIfThere = (file) => {
  try {
    return fs.readFileSync(path.resolve(__dirname, file), 'utf8');
  } catch {
    return null;
  }
};
const googleServices = readIfThere(googleServicesFile);
const googleWebClientId = googleServices
  ? (JSON.parse(googleServices).client ?? []).flatMap((client) => client.oauth_client ?? []).find((oauth) => oauth.client_type === 3)?.client_id
  : undefined;
const iosUrlScheme = readIfThere(googleServiceInfoPlist)?.match(/<key>REVERSED_CLIENT_ID<\/key>\s*<string>([^<]+)<\/string>/)?.[1];

// The EAS project (@novamoon/waybi) is linked by `npm run release:setup`, which writes its id to eas-project.json
// (an id, not a secret, so it is committed). Until then builds and updates have no project to go to.
const easProjectId = JSON.parse(readIfThere('./eas-project.json') ?? '{}').projectId;

/** @type {{ expo: import('expo/config').ExpoConfig }} */
module.exports = {
  expo: {
    name: 'Waybi',
    slug: 'waybi',
    owner: 'novamoon',
    // Moves with APP_VERSION in src/constants/version.ts; a new version here is a store release (mobile-release.md).
    version: '0.1.3',
    orientation: 'portrait',
    scheme: 'waybi',
    userInterfaceStyle: 'automatic',
    // Pip on the dusk purple, with a dark iOS variant and an Android themed (monochrome) one.
    icon: './assets/icon.png',
    // An update only reaches builds with the same native surface (fingerprint.config.js says what's left out).
    runtimeVersion: { policy: 'fingerprint' },
    ...(easProjectId ? { updates: { url: `https://u.expo.dev/${easProjectId}` } } : {}),
    ios: {
      bundleIdentifier: APP_ID,
      icon: { light: './assets/icon.png', dark: './assets/icon-dark.png' },
      supportsTablet: false,
      googleServicesFile: googleServiceInfoPlist,
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        // Background tracking (modules/waybi-tracking): location all the time, and motion to tell still from moving.
        UIBackgroundModes: ['location'],
        NSLocationWhenInUseUsageDescription: 'Waybi shares where you are with the people you pick.',
        NSLocationAlwaysAndWhenInUseUsageDescription:
          'Waybi keeps sharing where you are with the people you pick when the app is closed, checking only as often as it needs to.',
        NSMotionUsageDescription: 'Waybi uses motion to tell when you are still, so it checks your location less and saves battery.',
      },
      usesAppleSignIn: true,
      // Invite links open the app once the site serves /.well-known/apple-app-site-association for this app id.
      associatedDomains: ['applinks:apps.moondreams.dev'],
      entitlements: {
        // App Check's App Attest needs this entitlement (and App Attest on the app id in Apple's developer portal),
        // or release iPhones get no token once enforcement is on.
        'com.apple.developer.devicecheck.appattest-environment': 'production',
        // Push messages (#1606): Push Notifications is on for the app id (owner, Dec 22). Every EAS profile signs
        // with an ad hoc or App Store profile, which both take production. A native change: it reaches iPhones only
        // with the next iOS build (docs/waybi/push-setup.md).
        'aps-environment': 'production',
      },
    },
    android: {
      package: APP_ID,
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        monochromeImage: './assets/adaptive-monochrome.png',
        backgroundColor: '#B4A8CC',
      },
      googleServicesFile,
      // An invite link (the site's /waybi/join/K7Q4MD, packages/shared/src/waybi/invite.ts) opens the
      // app straight away once Android verifies the site's /.well-known/assetlinks.json; until then it opens the page.
      intentFilters: [
        {
          action: 'VIEW',
          autoVerify: true,
          data: [{ scheme: 'https', host: 'apps.moondreams.dev', pathPrefix: '/waybi/join/' }],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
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
      '@react-native-firebase/auth',
      '@react-native-firebase/app-check',
      // No notification icon yet: the plugin's icon option points at a drawable only expo-notifications makes, so the
      // white status-bar icon comes with the first alert, with a build to check it (#1606).
      '@react-native-firebase/messaging',
      'expo-apple-authentication',
      ...(iosUrlScheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme }]] : []),
      '@react-native-firebase/app',
      // The map (docs/decisions/2026-12-21-waybi-map.md): MapLibre's native SDKs, pulled in by its own plugin.
      '@maplibre/maplibre-react-native',
      // Your photo (Your account and the step after your first circle): picked from the photo library only, never the
      // camera, so Android uses its own photo picker and asks for no permission.
      [
        'expo-image-picker',
        {
          photosPermission: 'Waybi uses the photo you pick so the people in your circles know your pin is you.',
          cameraPermission: false,
          microphonePermission: false,
        },
      ],
      [
        'expo-build-properties',
        {
          // React Native Firebase 22+ pulls the Firebase iOS SDK through Swift Package Manager, which needs dynamic
          // frameworks: with static ones each Firebase pod embeds its own copy and the link fails (rnfirebase.io/ios-spm).
          ios: { useFrameworks: 'dynamic' },
          // Firebase's Android SDK (auth 25, BoM 35) is compiled with Kotlin 2.4, which Expo's default 2.2 can't read.
          android: { minSdkVersion: 24, kotlinVersion: '2.3.21' },
        },
      ],
    ],
    // tsconfigPaths off: metro.config.js resolves the aliases itself (see its ALIASES).
    experiments: { typedRoutes: true, tsconfigPaths: false },
    extra: { googleWebClientId, ...(easProjectId ? { eas: { projectId: easProjectId } } : {}) },
  },
};
