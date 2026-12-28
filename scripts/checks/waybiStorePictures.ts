import { existsSync, readFileSync } from 'node:fs';

import { fromApp } from '../waybi/storePictures/sources.ts';

// Waybi's store pictures show today's app (owner, Dec 25: a park on both sides of a street in the drawings was in the
// store pictures too, which also said "a note", "Nothing" and tabs the app doesn't have). Their words come from the
// app: its own functions word the times and places, and the rest are looked up in its files, so one the app has dropped
// stops them being built; and docs/waybi/store-pictures.md holds
// what each draws, so a changed word, colour or drawing says which pictures to make again. Their maps are checked with
// every other drawing (`npm run check:drawings`).
//
// Run: npm run check:waybi-store-pictures

const throws = (run: () => unknown) => {
  try {
    run();
    return false;
  } catch {
    return true;
  }
};
const problems = [
  throws(() => fromApp('app/welcome.tsx', '**Family** just gets a note when you get home'))
    ? null
    : "Self-test: the check passes words the app doesn't say",
  throws(() => fromApp('data/freshness.ts', 'export function formatAge'))
    ? 'Self-test: the check fails words the app does say'
    : null,
  await import('../waybi/storePictures/record.ts').then(
    ({ STORE_RECORD_PATH, storeRecord }) =>
      existsSync(STORE_RECORD_PATH) && readFileSync(STORE_RECORD_PATH, 'utf8') === storeRecord()
        ? null
        : `${STORE_RECORD_PATH} is out of date: something the store pictures draw has changed. Run npm run make:waybi-store-record; each line that changes is a picture to make again and show the owner before the release`,
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  ),
].filter((problem): problem is string => problem !== null);
if (problems.length > 0) {
  console.error(`Waybi store pictures check failed:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log("Waybi store pictures OK: they say and look like today's app.");
