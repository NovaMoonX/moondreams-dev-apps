// The update screen always has a button that opens the store (owner, Dec 25: "Keep these screens actionable"; on
// 0.1.4's prompt her OnePlus showed "Time for an update" with no button, since no release had published a store link).
// Checks the link it opens with and without a published one, that the screen's button isn't conditional, and that the
// release's update prompt publishes both store links. Run by `npm run update-screen:check` and the Mobile checks workflow.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { PLAY_PAGE, storeLinkFor, TESTFLIGHT_APP, webFallbackFor } from '../src/versionGate/storeLink.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const ID = 'dev.moondreams.waybi';

// With nothing published, each platform still gets a way to update.
assert.equal(storeLinkFor('android', undefined, ID), `${PLAY_PAGE}${ID}`);
assert.equal(storeLinkFor('ios', undefined, ID), TESTFLIGHT_APP);
assert.equal(storeLinkFor('android', '', ID), `${PLAY_PAGE}${ID}`);
// A published link wins, but only a real store or web link.
assert.equal(storeLinkFor('android', `${PLAY_PAGE}x.y`, ID), `${PLAY_PAGE}x.y`);
assert.equal(storeLinkFor('ios', 'https://apps.apple.com/app/id1', ID), 'https://apps.apple.com/app/id1');
assert.equal(storeLinkFor('android', 'javascript:alert(1)', ID), `${PLAY_PAGE}${ID}`);
assert.equal(storeLinkFor('android', 42, ID), `${PLAY_PAGE}${ID}`);
assert.match(webFallbackFor('ios', ID), /^https:\/\//);
assert.match(webFallbackFor('android', ID), /^https:\/\//);

// The screen draws its button every time: no condition in front of it, and the gate never hands it an empty link.
const screen = read('src/versionGate/UpdateRequired.tsx');
const footer = screen.slice(screen.indexOf('footer={'), screen.indexOf('Update Waybi'));
assert.ok(footer.includes('<Button'), 'UpdateRequired has no Update Waybi button in its footer');
assert.ok(!/\?\s*\(?\s*<Button/.test(footer) && !/&&\s*\(?\s*<Button/.test(footer), 'The Update Waybi button is conditional');
assert.ok(read('src/versionGate/versionGate.ts').includes('storeLinkFor('), 'The version gate doesn\'t use storeLinkFor');

// Every update prompt the release publishes writes both store links.
const repo = path.join(ROOT, '..', '..');
const publish = fs.readFileSync(path.join(repo, 'scripts/native/release/publishGate.ts'), 'utf8');
assert.ok(publish.includes('...storeLinks(app)'), 'publishGate.ts doesn\'t publish the store links');
const app = fs.readFileSync(path.join(repo, 'scripts/native/release/app.ts'), 'utf8');
assert.match(app, /androidStoreUrl: `https:\/\/play\.google\.com\/store\/apps\/details\?id=\$\{app\.bundleId\}`/);
assert.match(app, /iosStoreUrl: '/);

console.log('Update screen: always a button, and every update prompt publishes both store links.');
