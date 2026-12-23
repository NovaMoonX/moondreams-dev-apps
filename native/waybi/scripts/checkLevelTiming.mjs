// Every "how often" the sharing levels promise matches what the tracker does (owner, Dec 23: "is 'every few
// minutes' accurate? My partner had it enabled and their location said it was from 7 minutes prior"). The level
// copy names the minutes; this reads them back from the tracker's own settings and fails when they drift apart.
// While moving, kept points wait for a batched upload (SyncWorker's BATCHED delay); staying put, one point is kept
// per heartbeat (TrackingConfig.heartbeatMs). Run: npm run -s level-timing:check
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const minutes = (source, pattern, what) => {
  const match = source.match(pattern);
  if (!match) throw new Error(`Couldn't find ${what}`);
  return Number(match[1].replaceAll('_', '')) / 60_000;
};

const config = read('modules/waybi-tracking/core/src/commonMain/kotlin/dev/moondreams/waybi/tracking/TrackingConfig.kt');
const sync = read('modules/waybi-tracking/android/src/main/java/dev/moondreams/waybi/tracking/android/SyncWorker.kt');
const moving = minutes(sync, /SyncUrgency\.BATCHED\s*->\s*([\d_]+)L/, "SyncWorker's BATCHED delay");
const still = minutes(config, /val heartbeatMs: Long = ([\d_]+)/, 'TrackingConfig.heartbeatMs');

// Every file that tells people how often "On the map" (level `live`) updates.
const files = ['src/data/circles.ts', 'src/app/onboarding/ready.tsx', 'src/app/dev/sharing-choices.tsx'];
let failed = 0;
for (const file of files) {
  const text = read(file);
  const said = [...text.matchAll(/every (\d+)(?: minutes| min)?(?: while you move)?/g)].map((m) => Number(m[1]));
  const wrong = said.filter((n) => n !== moving && n !== still);
  if (text.includes('every few minutes') || text.includes('whenever they look')) {
    console.log(`FAIL ${file}: says "every few minutes" or "whenever they look"; name the minutes (${moving} moving, ${still} still)`);
    failed += 1;
  } else if (wrong.length) {
    console.log(`FAIL ${file}: says every ${wrong.join(', ')} minutes; the tracker sends about every ${moving} while moving and ${still} staying put`);
    failed += 1;
  } else console.log(`ok   ${file}`);
}
// Each level says its battery cost on its own line, and Live's stands out (owner, Dec 23: "They should stand out so
// users are clear of the battery commitment for levels where it's relevant").
const circles = read('src/data/circles.ts');
const batteries = [...circles.matchAll(/battery: \{ line: '([^']+)', more: (true|false) \}/g)];
const liveBattery = circles.match(/chip: 'Live',\s*battery: \{ line: '[^']+', more: true \}/);
if (batteries.length !== 4 || !liveBattery) {
  console.log(`FAIL src/data/circles.ts: every level needs a battery line, and Live's must stand out (found ${batteries.length})`);
  failed += 1;
} else console.log('ok   battery line on every level, Live stands out');
if (failed) process.exit(1);
