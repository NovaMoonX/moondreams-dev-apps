// A circle's picture (owner, Dec 25: "We should allow Circles to get a photo. Some default options to select from would
// be nice too"). Checks the pure rules in src/circles/pictureModel.ts, that every ready-made picture is drawn and
// offered, that every place that shows a circle shows its picture, and that an invite never carries it.
// Run by `npm run circle-picture:check` and the Mobile checks workflow; the database rules have rows in check:rtdb-rules.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  canChangePicture,
  PICTURE_CHOICES,
  pictureFromName,
  readCirclePicture,
  samePicture,
  shownPicture,
  toWrite,
} from '../src/circles/pictureModel.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let checks = 0;
const check = (name, run) => {
  try {
    run();
    checks += 1;
  } catch (error) {
    console.error(`FAILED: ${name}`);
    throw error;
  }
};

const jpeg = '/9j/' + 'A'.repeat(100);
const photo = { kind: 'photo', jpeg, by: 'kai' };

check('every suggested circle name starts with a picture of its own', () => {
  const picked = ['Us two', 'Family', 'Friends', 'Roommates'].map(pictureFromName);
  assert.deepEqual(picked, ['pair', 'family', 'friends', 'home']);
});
check('a name gives the same picture however it is typed, and any name gives one that exists', () => {
  assert.equal(pictureFromName('  the  FAMILY '), pictureFromName('The Family'));
  assert.equal(pictureFromName('Lake trip'), 'trip');
  const ids = PICTURE_CHOICES.map(({ id }) => id);
  ['', 'Book club', 'Équipe', '家族', '🦉', 'x'.repeat(60)].forEach((name) => assert.ok(ids.includes(pictureFromName(name))));
});
check('each kind of circle gets a picture for it from its name, and a name that says nothing gets Pip', () => {
  const kinds = {
    pair: 'You & me',
    trip: 'Family trip',
    work: 'Work crew',
    team: 'Family soccer team',
    home: 'Home',
    family: 'The Family',
    siblings: 'Brothers and sisters',
    parents: 'Mom & Dad',
    friends: 'College friends',
    pip: 'Book club',
  };
  Object.entries(kinds).forEach(([id, name]) => assert.equal(pictureFromName(name), id, name));
  assert.equal(pictureFromName('Work team'), 'work');
  // Siblings, friends and home each have a second picture, which only a person picks.
  const picked = PICTURE_CHOICES.map(({ id }) => id).filter((id) => !(id in kinds));
  assert.deepEqual(picked, ['branch', 'ring', 'rooms']);
});
check('what is stored is read back, and anything else counts as nothing', () => {
  assert.deepEqual(readCirclePicture({ pic: 'trip', updatedAt: 1 }), { kind: 'ready', id: 'trip' });
  assert.deepEqual(readCirclePicture({ jpeg, by: 'kai', updatedAt: 1 }), photo);
  [null, 'x', {}, { pic: 'dragon' }, { jpeg: 'iVBOR', by: 'kai' }, { jpeg }].forEach((value) =>
    assert.equal(readCirclePicture(value), null),
  );
});
check('a picture from a newer Waybi shows the one from the name until the app is updated', () => {
  assert.deepEqual(shownPicture(readCirclePicture({ pic: 'dragon', updatedAt: 1 }), 'Family'), { kind: 'ready', id: 'family' });
});
check('what is written is a ready-made name or a photo with who added it, never both', () => {
  assert.deepEqual(toWrite({ kind: 'ready', id: 'trip' }), { pic: 'trip' });
  assert.deepEqual(toWrite(photo), { jpeg, by: 'kai' });
  assert.equal(samePicture(photo, { ...photo }), true);
  assert.equal(samePicture(photo, { kind: 'ready', id: 'trip' }), false);
});
check('only the person who made the circle may change it, on the phone and in the database rules', () => {
  assert.equal(canChangePicture({ createdBy: 'maya' }, 'maya'), true);
  assert.equal(canChangePicture({ createdBy: 'maya' }, 'sam'), false);
  assert.equal(canChangePicture(null, 'maya'), false);
  assert.equal(canChangePicture({ createdBy: '' }, ''), false);
  assert.match(read('src/app/circles/[cid].tsx'), /canChangePicture\(meta, uid\) \? <ChangePicture /);
  const rules = JSON.parse(fs.readFileSync(path.join(ROOT, '../../database.rules.json'), 'utf8')).rules.waybi;
  assert.match(rules.circlePicture.$cid['.write'], /meta\/createdBy'\)\.val\(\) === auth\.uid/);
});

check('the picker offers every drawn picture, and nothing that is not drawn', () => {
  const art = fs.readFileSync(path.join(ROOT, '../../packages/shared/src/waybi/art/circlePictures.ts'), 'utf8');
  const drawn = Array.from(art.matchAll(/^ {2}(\w+): picture\(/gm), (match) => match[1]);
  assert.deepEqual(PICTURE_CHOICES.map(({ id }) => id), drawn);
});
check("every place that shows a circle shows its picture", () => {
  assert.equal((read('src/map/CircleSwitcher.tsx').match(/<Picture circle=/g) ?? []).length, 2);
  ['src/sharing/CircleRow.tsx', 'src/app/circles/[cid].tsx', 'src/app/onboarding/ready.tsx'].forEach((file) =>
    assert.match(read(file), /<CirclePicture /, file),
  );
  ['src/app/circles/[cid].tsx', 'src/app/onboarding/ready.tsx'].forEach((file) => assert.match(read(file), /<ChangePicture /, file));
});
check('with no signal a save sends nothing, says so, and keeps the sheet and the pick', () => {
  // The phone flow can't cover this: CI's phone keeps the database through adb even in airplane mode.
  const save = read('src/data/circlePicture.ts').split('export async function saveCirclePicture')[1];
  assert.ok(save.indexOf('await whenConnected()') > 0 && save.indexOf('await whenConnected()') < save.indexOf('set(pictureRef'));
  const sheet = read('src/circles/CirclePictureSheet.tsx').split('const save = async')[1].split('return (')[0];
  const failed = sheet.split('catch (error)')[1];
  assert.match(failed, /error instanceof OfflineError \? OFFLINE_LINE/);
  assert.doesNotMatch(failed, /close\(\)|setDraft/);
});
check('the two photo buttons share a line, and the phone flow checks the sheet ends above Save', () => {
  // Dec 28: Remove photo on its own line started half under Save on a OnePlus 12 at large text, and the flow passed.
  const sheet = read('src/circles/CirclePictureSheet.tsx');
  const pair = sheet.split("<View className='flex-row flex-wrap gap-2'>")[1]?.split('</View>')[0] ?? '';
  assert.match(pair, /testID='circle-picture-from-phone'[\s\S]*testID='remove-circle-photo'/);
  assert.match(sheet, /testID='circle-picture-end'[^>]*\/>\s*<\/Sheet>/, 'the end marker is the last thing in the sheet');
  const flow = read('.maestro/screens/circle-picture.yaml');
  const endAboveSave = /id: circle-picture-end\n\s+above:\n\s+id: save-circle-picture/g;
  assert.equal(flow.match(endAboveSave)?.length, 2, 'checked as the sheet opens and with a photo');
  assert.match(flow, /assertNotVisible:\n\s+id: remove-circle-photo\n\s+below:\n\s+id: circle-picture-from-phone/);
});
check('only members read it, and an invite never carries it', () => {
  const rules = JSON.parse(fs.readFileSync(path.join(ROOT, '../../database.rules.json'), 'utf8')).rules.waybi;
  assert.match(rules.circlePicture.$cid['.read'], /members\/' \+ auth\.uid\)\.exists\(\)/);
  const functions = path.join(ROOT, '../../functions/src/apps/waybi');
  const inviteFiles = fs.readdirSync(functions).filter((name) => /invite/i.test(name));
  assert.ok(inviteFiles.length > 0);
  inviteFiles.forEach((name) => assert.doesNotMatch(fs.readFileSync(path.join(functions, name), 'utf8'), /circlePicture/, name));
  assert.doesNotMatch(read('src/app/onboarding/join.tsx'), /CirclePicture/);
});

console.log(`Circle pictures: ${checks} checks pass.`);
