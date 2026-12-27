// The version gate's decision (src/versionGate/required.ts), with Google Play's answer made up (#1935): the store-wide
// version asks at once, the Play version only when Play has the update, and no answer never blocks.
import assert from 'node:assert/strict';

const { requiredVersion, isOlder } = await import('../src/versionGate/required.ts');

const play = (availability) => async () => (availability === null ? null : { availability, versionCode: 42 });
const cases = [
  ['older than androidVersion asks at once', 'android', '0.1.5', { androidVersion: '0.1.6' }, play('none'), '0.1.6'],
  ['up to date asks nothing', 'android', '0.1.6', { androidVersion: '0.1.6' }, play('available'), null],
  ['Play version, Play has it', 'android', '0.1.5', { androidPlayVersion: '1.0.0' }, play('available'), '1.0.0'],
  ['Play version, still in review', 'android', '0.1.5', { androidPlayVersion: '1.0.0' }, play('none'), null],
  ['Play version, Play cannot answer', 'android', '0.1.5', { androidPlayVersion: '1.0.0' }, play('unknown'), null],
  ['Play version, no module', 'android', '0.1.5', { androidPlayVersion: '1.0.0' }, play(null), null],
  ['Play version means nothing on iPhone', 'ios', '0.1.5', { androidPlayVersion: '1.0.0' }, play('available'), null],
  ['iPhone keeps iosVersion', 'ios', '0.1.5', { iosVersion: '0.1.6' }, play(null), '0.1.6'],
  ['already on the Play version', 'android', '1.0.0', { androidPlayVersion: '1.0.0' }, play('available'), null],
];
for (const [title, os, installed, data, ask, want] of cases) {
  assert.equal(await requiredVersion(os, installed, data, ask), want, title);
}
assert.equal(isOlder('0.9.3', '0.10.0'), true);
console.log(`version gate checks passed (${cases.length + 1})`);
