// Your photo (owner, Dec 22: photo upload in 0.1.4, a skippable step after the first circle and in Your account, the
// photo replacing your initial on your own pin). Checks the pure rules in src/photos/photoModel.ts and that the screens use them:
// the first circle leads to the photo step, Your account has the photo row, the map draws photos, and the root keeps the
// circles' copies in step. The database rules have their own rows in the root's check:rtdb-rules.
// Run by `npm run photo:check` and the Mobile checks workflow.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  circlesToUpdate,
  photoFits,
  PHOTO_MAX_CHARS,
  readCirclePhotos,
  readPhoto,
} from '../src/photos/photoModel.ts';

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
check('a stored photo is read only when it is a JPEG with a time', () => {
  assert.deepEqual(readPhoto({ jpeg, updatedAt: 5 }), { jpeg, updatedAt: 5 });
  assert.equal(readPhoto({ jpeg: 'iVBOR', updatedAt: 5 }), null);
  assert.equal(readPhoto({ jpeg }), null);
  assert.equal(readPhoto(null), null);
});
check("a circle's photos skip anything that isn't one", () => {
  assert.deepEqual(
    Object.keys(
      readCirclePhotos({ a: { jpeg, updatedAt: 1 }, b: 'x', c: null }),
    ),
    ['a'],
  );
});
check("a photo over the rules' limit is refused on the phone first", () => {
  assert.equal(photoFits(jpeg), true);
  assert.equal(photoFits('/9j/' + 'A'.repeat(PHOTO_MAX_CHARS)), false);
  assert.equal(photoFits('iVBOR'), false);
});
check(
  'a circle you join gets your photo, and one with an older copy gets the new one',
  () => {
    const mine = { jpeg, updatedAt: 10 };
    assert.deepEqual(circlesToUpdate(mine, { new: null, old: 5, same: 10 }), {
      add: ['new', 'old'],
      remove: [],
    });
  },
);
check(
  'removing your photo takes it out of every circle that still has it',
  () => {
    assert.deepEqual(circlesToUpdate(null, { a: 5, b: null }), {
      add: [],
      remove: ['a'],
    });
  },
);

check('the first circle leads to the photo step, then the phone number', () => {
  const ready = read('src/app/onboarding/ready.tsx');
  // Since day history (#2111), Share your day comes first and hands on to the photo step, then the phone number.
  assert.match(
    ready,
    /first && !photo\s*\? '\/onboarding\/photo'\s*: first && !user\?\.phoneNumber\s*\? '\/add-phone\?from=onboarding'/,
  );
  assert.match(
    ready,
    /if \(first\)\s*router\.push\(\{ pathname: '\/share-day', params: next \? \{ next \} : \{\} \}\)/,
  );
  assert.match(
    read('src/app/share-day.tsx'),
    /next \? router\.replace\(next as Href\)/,
  );
  assert.match(read('src/app/onboarding/photo.tsx'), /Not now/);
  assert.match(
    read('src/app/_layout.tsx'),
    /<Stack\.Screen name='onboarding\/photo' \/>/,
  );
});
check(
  'Your account has the photo row, the map draws photos, and the root keeps the copies in step',
  () => {
    assert.match(read('src/app/account.tsx'), /<YourPhotoRow \/>/);
    const map = read('src/app/(tabs)/map.tsx');
    assert.match(map, /useCirclePhotos\(circle\?\.cid/);
    // Your own pin shows your photo: drawn by MyPin, which the map gives it to.
    assert.match(
      map,
      /<MyPin uid=\{[^}]*\} name=\{[^}]*\} photo=\{myPhoto\} \/>/,
    );
    assert.match(read('src/map/MyPin.tsx'), /photo=\{photo\}/);
    // The photo is drawn over the initial once it loads (src/components/PersonPicture.tsx).
    assert.match(read('src/components/PersonPicture.tsx'), /onLoad=/);
    assert.match(
      read('src/app/_layout.tsx'),
      /useKeepPhotoInCircles\(user\?\.uid/,
    );
  },
);
check('the database rules keep photos to their owner and their circles', () => {
  const rules = JSON.parse(
    fs.readFileSync(path.join(ROOT, '../../database.rules.json'), 'utf8'),
  ).rules.waybi;
  assert.equal(
    rules.myPhoto.$uid['.read'],
    'auth != null && auth.uid === $uid',
  );
  assert.match(
    rules.circlePhotos.$cid['.read'],
    /members\/' \+ auth\.uid\)\.exists\(\)/,
  );
});

console.log(`Your photo: ${checks} checks pass.`);
