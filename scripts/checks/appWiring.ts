import { mobileWiringProblems } from '../appWiring/mobileWiring.ts';
import {
  bareSitePictures,
  missingSitePictures,
  staleFullAddresses,
  withFullAddresses,
  withPictureVersions,
} from '../appWiring/pictureAddress.ts';

// Proves the mobile half of `npm run check:apps` on fixtures (scripts/checks/fixtures/appWiring): a complete phone
// app passes, and one missing its release config (version, What's new, setup scripts, the gate's rule) fails with a message naming each missing piece.
const FIXTURES = 'scripts/checks/fixtures/appWiring';

const cases: { name: string; root: string; want: string[] }[] = [
  { name: 'a complete phone app', root: `${FIXTURES}/complete`, want: [] },
  {
    name: 'a phone app with no release config',
    root: `${FIXTURES}/no-release-config`,
    want: [
      'demo-phone: missing release config native/demo-phone/app.config.js',
      'demo-phone: missing release config native/demo-phone/eas.json (build and submit profiles)',
      'demo-phone: missing release config native/demo-phone/fingerprint.config.js',
      'demo-phone: missing native/demo-phone/src/constants/version.ts (the release run reads it, mobile-release.md)',
      'demo-phone: missing native/demo-phone/src/constants/whatsNew.ts (the release run reads it, mobile-release.md)',
      'demo-phone: missing native/demo-phone/BETA_UPDATE_NOTES.txt (the release run reads it, mobile-release.md)',
      "demo-phone: native/demo-phone/package.json has no release:setup script (the app's release setup)",
      "demo-phone: native/demo-phone/package.json has no release:check script (the app's release setup)",
      "demo-phone: firestore.rules has no appConfig/{appId} rule, so the version gate can't be read",
    ],
  },
  {
    name: 'a phone app whose runtimeVersion is only in a comment',
    root: `${FIXTURES}/commented-runtime`,
    want: [
      "demo-phone: native/demo-phone/app.config.js does not set runtimeVersion { policy: 'fingerprint' } (mobile-release.md)",
    ],
  },
  {
    name: 'a phone app with no folder',
    root: `${FIXTURES}/no-such-root`,
    want: ['demo-phone: no app folder at native/demo-phone/ (a mobile app lives there)'],
  },
];

const failures = cases.flatMap(({ name, root, want }) => {
  const got = mobileWiringProblems('demo-phone', root);
  return JSON.stringify(got) === JSON.stringify(want)
    ? []
    : [`${name}:\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`];
});

// The picture address rules: what gets a version, what is left alone, and what each mistake is caught as.
const versions = { '/logos/a.svg': '11111111', '/banners/b.png': '22222222' };
const SITE = 'https://moondreams-dev-apps.web.app';
const readThrown = (run: () => unknown) => {
  try {
    return run();
  } catch (error) {
    return (error as Error).message;
  }
};
const pictureCases: { name: string; got: unknown; want: unknown }[] = [
  { name: 'a page icon', got: withPictureVersions('<link href="/logos/a.svg" /> /assets/x.js', versions), want: '<link href="/logos/a.svg?v=11111111" /> /assets/x.js' },
  { name: 'a page icon that is missing', got: readThrown(() => withPictureVersions('"/logos/gone.png"', versions)), want: '/logos/gone.png is not a picture in public/' },
  { name: 'a written-out address', got: withFullAddresses(`'${SITE}/banners/b.png' '${SITE}/banners/b.png?v=old1' 'https://other.example/banners/b.png'`, versions), want: `'${SITE}/banners/b.png?v=22222222' '${SITE}/banners/b.png?v=22222222' 'https://other.example/banners/b.png'` },
  { name: 'an old, a bare, a missing and a current address', got: staleFullAddresses(`${SITE}/logos/a.svg?v=old1 https://apps.moondreams.dev/logos/a.svg ${SITE}/logos/gone.png?v=1 ${SITE}/logos/a.svg?v=11111111`, versions).length, want: 3 },
  { name: 'code that skips the helper', got: bareSitePictures("src='/logos/a.svg' src={`/logos/${id}.svg`} pictureAddress('/logos/a.svg') pictureAddress(`/logos/${id}.svg`) fetch(`/favicon.svg?probe=${n}`)"), want: ['/logos/a.svg', '/logos/${id}.svg'] },
  {
    name: 'code that builds an address some other way',
    got: bareSitePictures("`/logos/${app.id}/${isDark ? 'dark' : 'light'}.svg` '/logos/' + id + '.svg' `url(/by-app/x.webp)` `${ORIGIN}/banners/b.png`").length,
    want: 4,
  },
  {
    name: 'a wrapped choice, a comment, a file path and a full address',
    got: bareSitePictures(`isDark ? pictureAddress('/logos/a.svg') : pictureAddress(\n'/logos/' + id) // '/logos/a.svg'\n/* /logos/ */ 'public/logos/a.svg' '${SITE}/logos/a.svg?v=11111111'`),
    want: [],
  },
  { name: 'code that names a missing picture', got: missingSitePictures("pictureAddress('/logos/a.svg') pictureAddress('/logos/gone.svg')", versions), want: ['/logos/gone.svg'] },
];
failures.push(
  ...pictureCases
    .filter(({ got, want }) => JSON.stringify(got) !== JSON.stringify(want))
    .map(({ name, got, want }) => `${name}:\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`),
);

if (failures.length > 0) {
  console.error(`App wiring check is wrong:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Mobile app wiring check OK on ${cases.length} fixtures, picture addresses on ${pictureCases.length} cases.`);
