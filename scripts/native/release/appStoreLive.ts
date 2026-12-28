import { readApp } from './app.ts';

// Whether the App Store shows APP_VERSION of the app yet, from Apple's public lookup (no key needed). Exit 0: it does;
// 3: not yet (still in review, or released to nobody yet); 1: the lookup failed. The version gate asks iPhones to update
// only after 0, when the app is on the App Store rather than TestFlight (store-tracks.json "ios": "appstore").
const app = readApp();
const version = process.env.APP_VERSION ?? '';
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Set APP_VERSION to a version like 1.0.0 (got "${version}").`);

const url = `https://itunes.apple.com/lookup?bundleId=${encodeURIComponent(app.bundleId)}&country=${process.env.APP_STORE_COUNTRY ?? 'us'}`;
const response = await fetch(url, { headers: { 'Cache-Control': 'no-cache' } }).catch((error: unknown) => {
  console.log(`App Store lookup failed: ${String(error)}`);
  process.exit(1);
});
if (!response.ok) {
  console.log(`App Store lookup failed: HTTP ${response.status}`);
  process.exit(1);
}
const body = (await response.json()) as { results?: { version?: string }[] };
const live = body.results?.[0]?.version ?? null;
if (live === version) {
  console.log(`The App Store shows ${app.name} ${version}.`);
  process.exit(0);
}
console.log(`The App Store shows ${live === null ? 'no version' : live} of ${app.name}, not ${version} yet.`);
process.exit(3);
