// Holds that the short Live lease for the phone checks can only ever reach a development build on the test database
// (src/live/liveLease.ts and LiveCheck.kt): a release build keeps Live for a day with Waybi closed, as owner Dec 23.
// Fails if the short value is used anywhere else, or if either switch stops depending on a development build.
// Run by `npm run live-lease:check` and the Mobile checks workflow.
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const problems = [];

// The app: TEST_LIVE_LEASE_MS appears only where it's defined and in liveLease.ts, behind USE_FIREBASE_EMULATORS.
const walk = (dir) =>
  fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(path.join(dir, d.name)) : /\.(ts|tsx)$/.test(d.name) ? [path.join(dir, d.name)] : [],
  );
for (const file of walk('src')) {
  const text = read(file);
  if (!text.includes('TEST_LIVE_LEASE_MS')) continue;
  if (file.endsWith(path.join('live', 'liveState.ts')) || file.endsWith(path.join('live', 'liveLease.ts'))) continue;
  problems.push(`${file} uses TEST_LIVE_LEASE_MS; only src/live/liveLease.ts may pick it.`);
}
const lease = read('src/live/liveLease.ts');
if (!/USE_FIREBASE_EMULATORS\s*&&[^?]*\?\s*TEST_LIVE_LEASE_MS\s*:\s*LIVE_LEASE_MS/.test(lease))
  problems.push('src/live/liveLease.ts must pick TEST_LIVE_LEASE_MS only when USE_FIREBASE_EMULATORS is true.');
const emulators = read('src/lib/firebase/emulators.ts');
if (!/USE_FIREBASE_EMULATORS\s*=\s*__DEV__\s*&&/.test(emulators))
  problems.push('USE_FIREBASE_EMULATORS must start with __DEV__, so a release build is never on the test database.');
const driver = read('src/live/useLiveDriver.ts');
if (!/planLiveCall\(inputs,\s*liveLeaseMs\(\)\)/.test(driver))
  problems.push('useLiveDriver must pass liveLeaseMs() to planLiveCall.');

// The tracking service: TEST_ timings are picked only by FirebaseSetup.usesEmulator, which needs a debuggable build.
const A = 'modules/waybi-tracking/android/src/main/java/dev/moondreams/waybi/tracking/android/';
const check = read(A + 'LiveCheck.kt');
for (const name of ['TEST_LEASE_MS', 'TEST_CHECK_EVERY_MS']) {
  const uses = check.split('\n').filter((line) => line.includes(name) && !line.includes('const val'));
  if (uses.length === 0 || uses.some((line) => !/if \(test\)/.test(line)))
    problems.push(`LiveCheck.kt may use ${name} only as "if (test) ${name} else ..."`);
}
if (!/val test = FirebaseSetup\.usesEmulator\(context\)/.test(check))
  problems.push('LiveCheck.kt must decide "test" with FirebaseSetup.usesEmulator(context).');
const setup = read(A + 'FirebaseSetup.kt');
const usesEmulator = setup.slice(setup.indexOf('fun usesEmulator'), setup.indexOf('fun ensure'));
if (!usesEmulator.includes('FLAG_DEBUGGABLE') || !/return debuggable &&/.test(usesEmulator))
  problems.push('FirebaseSetup.usesEmulator must be false in a build that is not debuggable.');
const otherKt = fs.readdirSync(path.join(root, A)).filter((f) => f.endsWith('.kt') && f !== 'LiveCheck.kt');
for (const f of otherKt) if (/TEST_(LEASE|CHECK_EVERY)_MS/.test(read(A + f))) problems.push(`${f} uses LiveCheck's test timings.`);

if (problems.length > 0) {
  for (const p of problems) console.error(`FAIL ${p}`);
  process.exit(1);
}
console.log('Live lease: the short test lease can only reach a development build on the test database.');
