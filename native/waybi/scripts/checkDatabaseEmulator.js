// Fails when a development build could crash with "Cannot call useEmulator() after instance has already been
// initialized" (CI's phone, Dec 23). React Native Firebase's connectDatabaseEmulator makes the Realtime Database apply
// the emulator again on every later read, which throws on a native thread once the database is in use (after a
// JavaScript reload). On Android the tracking module applies it once per process instead
// (FirebaseSetup.useDatabaseEmulator), so the app may call connectDatabaseEmulator only in
// src/lib/firebase/emulators.ts, and only where applyDatabaseEmulatorOnce said the phone has no native step (iOS).
// Run: npm run database-emulator:check
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const ALLOWED = 'src/lib/firebase/emulators.ts';
const CALL = /\bconnectDatabaseEmulator\s*\(/;

const listFiles = (dir) =>
  fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return listFiles(rel);
    return /\.(tsx?|jsx?)$/.test(entry.name) ? [rel] : [];
  });

/** What is wrong, as lines; empty when the files (as [path, text]) apply the database emulator safely. */
function problems(files) {
  const found = [];
  files.forEach(([file, text]) => {
    if (CALL.test(text) && file !== ALLOWED)
      found.push(`${file} calls connectDatabaseEmulator; only ${ALLOWED} may, behind applyDatabaseEmulatorOnce.`);
  });
  const own = files.find(([file]) => file === ALLOWED);
  if (!own) found.push(`${ALLOWED} is missing.`);
  else {
    const text = own[1];
    const guard = text.search(/if\s*\(\s*!\s*applyDatabaseEmulatorOnce\s*\(/);
    const call = text.search(CALL);
    if (guard === -1) found.push(`${ALLOWED} must apply the emulator through applyDatabaseEmulatorOnce first.`);
    else if (call !== -1 && call < guard)
      found.push(`${ALLOWED} calls connectDatabaseEmulator before asking applyDatabaseEmulatorOnce.`);
  }
  return found;
}

const selfTest = () => {
  const good = `if (\n    !applyDatabaseEmulatorOnce(HOST, PORT)\n  ) {\n    connectDatabaseEmulator(getDatabase(), HOST, PORT);\n  }`;
  const cases = [
    [[[ALLOWED, good]], 0],
    [[[ALLOWED, 'connectDatabaseEmulator(getDatabase(), HOST, PORT);']], 1],
    [[[ALLOWED, `connectDatabaseEmulator(db, h, p);\n${good}`]], 1],
    [[[ALLOWED, good], ['src/data/photos.ts', 'connectDatabaseEmulator(db, h, p)']], 1],
    [[], 1],
  ];
  cases.forEach(([files, expected], index) => {
    const got = problems(files).length;
    if (got !== expected) throw new Error(`Self-test case ${index + 1}: expected ${expected} problems, got ${got}`);
  });
  return cases.length;
};

const tested = selfTest();
const files = listFiles('src').map((file) => [file, fs.readFileSync(path.join(root, file), 'utf8')]);
const found = problems(files);
if (found.length > 0) {
  found.forEach((line) => console.error(line));
  process.exit(1);
}
console.log(`Database emulator: applied once per process (${tested} self-tests, ${files.length} files).`);
