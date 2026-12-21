import { mobileWiringProblems } from '../appWiring/mobileWiring.ts';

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

if (failures.length > 0) {
  console.error(`Mobile app wiring check is wrong:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log(`Mobile app wiring check OK on ${cases.length} fixtures.`);
