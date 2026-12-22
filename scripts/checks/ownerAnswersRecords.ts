// The owner's answer records on the Firestore emulator: a write and its undo put a record back exactly as it was, a
// reopen and its undo too, and a pull request with more records than one read returns reads as an error, never short.
// Run by `npm run check:owner-answers-rules`, inside the emulator, with the functions' own firebase-admin.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

import {
  MAX_LISTED,
  forgetOwnerRecords,
  readAnsweredIds,
  writeOwnerRecords,
} from '../../functions/src/pipeline/ownerAnswers.ts';
import { toAnswerId } from '../../functions/src/pipeline/ownerItemKey.ts';

assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Run inside the Firestore emulator.');
// The functions' own copy of firebase-admin, the one their default app lives in.
const { getFirestore } = (await import(
  createRequire(new URL('../../functions/package.json', import.meta.url)).resolve('firebase-admin/firestore')
)) as typeof import('firebase-admin/firestore');
const pr = 900_000 + Math.floor(Math.random() * 1000);
const doc = (key: string) => getFirestore().doc(`pipeline/ownerAnswers/prs/${pr}/items/${toAnswerId(key)}`);

// A new record, taken back, is gone again.
const undoNew = await writeOwnerRecords(pr, ['should the map update live?'], 'answered', 'admin-uid');
assert.equal((await doc('should the map update live?').get()).get('kind'), 'answered');
assert.deepEqual(await readAnsweredIds(pr), new Set([toAnswerId('should the map update live?')]));
await undoNew();
assert.equal((await doc('should the map update live?').get()).exists, false);

// A record changed (answered, then done), taken back, is the earlier record again.
await writeOwnerRecords(pr, ['make the key'], 'answered', 'admin-uid');
const before = (await doc('make the key').get()).data();
const undoDone = await writeOwnerRecords(pr, ['make the key'], 'done', 'admin-uid');
assert.equal((await doc('make the key').get()).get('kind'), 'done');
await undoDone();
assert.deepEqual((await doc('make the key').get()).data(), before);

// A reopen removes the record first; taken back, it is there as it was.
const undoForget = await forgetOwnerRecords(pr, ['make the key']);
assert.equal((await doc('make the key').get()).exists, false);
await undoForget();
assert.deepEqual((await doc('make the key').get()).data(), before);

// Nothing to record writes nothing.
await (await writeOwnerRecords(pr, [], 'answered', 'admin-uid'))();

// One read takes MAX_LISTED; more fails, so the check counts every line as waiting rather than some as answered.
const many = Array.from({ length: MAX_LISTED }, (_, index) => `item ${index}`);
await writeOwnerRecords(pr + 1, many, 'answered', 'admin-uid');
assert.equal((await readAnsweredIds(pr + 1)).size, MAX_LISTED);
await writeOwnerRecords(pr + 1, ['one more'], 'answered', 'admin-uid');
await assert.rejects(readAnsweredIds(pr + 1), /more than 100 answers/);

console.log('owner answer records OK.');
