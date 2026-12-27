// What people read calls a notification a notification, never "a note", in every app (the owner, Dec 23: "stop saying
// 'a note' in reference to notifications 😄 remember this for all apps"). "Notified" and "notification" are plain and
// say what happens; "a note" reads as something written down. This scans the words people see in each app's code
// (comments left out) for the ways "note" was used for a notification, and fails on any.
// A real note, something a person writes (a trip note, Helm's notes, a recipe note), is still a note.
// Run: npx tsx scripts/checks/notificationWords.ts (--self-test runs the cases below).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const NOTE_FOR_NOTIFICATION = [
  /\b(?:get|gets|got|getting|send|sends|sent|receive|receives)(?: just)? a (?:(?:quick|short|little|friendly|gentle) )?note\b/i,
  /\ba note when\b/i,
  /\b(?:arrive and leave|arrive & leave|arrive-and-leave|morning) notes?\b/i,
  /\bnote at \$\{/i,
  /\bnotes? in the morning\b/i,
];

const SCANNED = /^(?:src|native|packages|functions\/src)\/.*\.(?:[cm]?[jt]sx?)$|^cloudflare-worker\.js$/;

/** The code with its comments blanked, so only words people may see are left; line numbers stay the same. */
export function withoutComments(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/^(\s*)\/\/.*$/gm, '$1')
    .replace(/(\s)\/\/\s.*$/gm, '$1');
}

export function findNoteWords(code: string): { line: number; text: string }[] {
  return withoutComments(code)
    .split('\n')
    .flatMap((text, index) =>
      NOTE_FOR_NOTIFICATION.some((pattern) => pattern.test(text)) ? [{ line: index + 1, text: text.trim() }] : [],
    );
}

if (process.argv.includes('--self-test')) {
  assert.equal(findNoteWords("body: 'No dot. They get a note when you get home.',").length, 1);
  assert.equal(findNoteWords("'your dot on the map, a note when you arrive or leave'").length, 1);
  assert.equal(findNoteWords("title: 'One morning note names what is due.'").length, 1);
  assert.equal(findNoteWords('? `${days} · note at ${hour}`').length, 1);
  assert.equal(findNoteWords("'Family just gets a note when you get home.'").length, 1);
  assert.equal(findNoteWords("'One note in the morning that names what is due.'").length, 1);
  assert.equal(findNoteWords("body: 'the circles you allow get a quick note, so nobody has to text',").length, 1);
  // A note someone writes stays a note, and comments aren't read.
  assert.deepEqual(findNoteWords("title: 'Trip started. Add a note any time.'"), []);
  assert.deepEqual(findNoteWords("'Note added to the trip.'"), []);
  assert.deepEqual(findNoteWords('// They get a note when you get home.'), []);
  assert.deepEqual(findNoteWords('/** The morning note naming what is due. */'), []);
  assert.deepEqual(findNoteWords("const url = 'https://x.dev/a'; // gets a note when"), []);
  assert.deepEqual(findNoteWords("'They\\'re notified when you get home.'"), []);
  console.log('Notification words: 13 cases pass.');
} else {
  const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
    .split('\n')
    .filter((path) => SCANNED.test(path) && !/node_modules\//.test(path));
  const found = files.flatMap((path) =>
    findNoteWords(readFileSync(path, 'utf8')).map((hit) => `${path}:${hit.line}: ${hit.text}`),
  );
  if (found.length > 0) {
    found.forEach((hit) => console.log(`::error::Say "notified" or "a notification", not "a note": ${hit}`));
    process.exit(1);
  }
  console.log(`Notification words: none of ${files.length} files calls a notification "a note".`);
}
