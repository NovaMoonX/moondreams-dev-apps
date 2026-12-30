// "I only want to see my people" with one-to-one shares still running (src/permissions/stopSharesQuestion.ts): no
// question when none run, one share names its end time, several are named together. Run: npm run -s stop-shares:check
import assert from 'node:assert/strict';

import { namesList, stopSharesQuestion } from '../src/permissions/stopSharesQuestion.ts';

let passed = 0;
const check = (name, fn) => {
  fn();
  passed += 1;
  console.log(`ok   ${name}`);
};

check('no running share asks nothing', () => assert.equal(stopSharesQuestion([]), null));
check('one share names the person and its end', () =>
  assert.deepEqual(stopSharesQuestion([{ name: 'Sam', untilText: '4:30 PM' }]), {
    title: 'Stop sharing with Sam too?',
    message: "You're sharing your location with Sam until 4:30 PM. Your circles see you as Hidden either way.",
  }));
check('two shares', () =>
  assert.equal(stopSharesQuestion([{ name: 'Sam', untilText: '4 PM' }, { name: 'Ana', untilText: '5 PM' }])?.title, 'Stop sharing with Sam and Ana too?'));
check('three names', () => assert.equal(namesList(['Sam', 'Ana', 'Lee']), 'Sam, Ana and Lee'));
check('the words have no dashes', () => {
  const q = stopSharesQuestion([{ name: 'Sam', untilText: '4:30 PM' }]);
  assert.ok(!/[—–]| - /.test(`${q.title} ${q.message}`));
});
console.log(`\n${passed} stop-shares checks passed.`);
