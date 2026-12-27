// Fails when the reasons a stopped spot can carry (`waybi/live/{uid}/stopped`) differ between the database rules,
// the app's type and the two trackers' lists. A reason the rules don't know refuses the tracker's whole upload, and
// every point after it waits, so the four lists must stay one.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const quoted = (text) => [...text.matchAll(/['"]([a-z-]+)['"]/g)].map((match) => match[1]).sort();

const rules = JSON.parse(read('../../database.rules.json')).rules.waybi.live.$uid.stopped['.validate'];
const sources = {
  'database.rules.json': quoted(rules.replace('newData.isString()', '')),
  'modules/waybi-tracking/index.ts': quoted(read('modules/waybi-tracking/index.ts').match(/type StoppedReason =([^;]+);/)[1]),
  'TrackingController.kt': quoted(
    read('modules/waybi-tracking/android/src/main/java/dev/moondreams/waybi/tracking/android/TrackingController.kt').match(
      /STOPPED_REASONS = setOf\(([^)]+)\)/,
    )[1],
  ),
  'TrackingController.swift': quoted(
    read('modules/waybi-tracking/ios/TrackingController.swift').match(/stoppedReasons: Set<String> = \[([^\]]+)\]/)[1],
  ),
};
const [first, ...rest] = Object.values(sources);
const same = first.length > 0 && rest.every((list) => list.join() === first.join());
if (!same) {
  Object.entries(sources).forEach(([file, list]) => console.error(`${file}: ${list.join(', ') || 'none found'}`));
  console.error('The stopped reasons differ: change all four together.');
  process.exit(1);
}
console.log(`Stopped reasons match in all four places: ${first.join(', ')}`);
