// A release locks older versions out with "Time for an update" only when the app says so (Dec 25: a locked Waybi
// keeps sharing where the person is, but they can't change their level, take a break or go Hidden until they update).
// Checks the reading of LOCK_OLDER_VERSIONS (an app that doesn't say keeps locking, as before), and that publishGate.ts
// stops before it reaches Firestore when the app says no. Offline; run by `npm run check:mobile-lock-older`.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readApp, readLockOlder } from '../native/release/app.ts';

const app = (version: string | null) => {
  const dir = mkdtempSync(join(tmpdir(), 'lock-older-'));
  if (version !== null) {
    mkdirSync(join(dir, 'src', 'constants'), { recursive: true });
    writeFileSync(join(dir, 'src', 'constants', 'version.ts'), version);
  }
  return dir;
};

assert.equal(readLockOlder(app(null)), true, 'an app with no version.ts keeps locking');
assert.equal(readLockOlder(app("export const APP_VERSION = '1.0.0';\n")), true, 'an app that says nothing keeps locking');
assert.equal(readLockOlder(app('export const LOCK_OLDER_VERSIONS = true;\n')), true);
assert.equal(readLockOlder(app('export const LOCK_OLDER_VERSIONS = false;\n')), false);
assert.equal(readLockOlder(app('export const LOCK_OLDER_VERSIONS: boolean = false;\n')), false);
assert.equal(typeof readApp('waybi').lockOlderVersions, 'boolean');

// The early stop sits before Firestore is touched, so a "no" can never write the lock.
const publish = readFileSync(join(import.meta.dirname, '..', 'native', 'release', 'publishGate.ts'), 'utf8');
const stop = publish.indexOf('if (!app.lockOlderVersions)');
assert.ok(stop > 0, 'publishGate.ts no longer checks lockOlderVersions');
assert.ok(stop < publish.indexOf('initializeApp('), 'publishGate.ts checks lockOlderVersions after reaching Firestore');

console.log(`Lock older versions: read right (waybi: ${readApp('waybi').lockOlderVersions}), and a "no" never reaches Firestore.`);
