// React Native Firebase's Realtime Database (27.2) applies the emulator again inside every native database call
// (UniversalFirebaseDatabaseCommon.getDatabaseForApp). The Firebase SDK throws "Cannot call useEmulator() after
// instance has already been initialized" when two calls race at start-up and the second reaches an instance the first
// has just started. That throw happens on a native thread, so it crashes a development build (CI's phone, Dec 23:
// #1773 and #1778 each hit it once). This catches that one exception: the instance has already started, against the
// emulator the first call applied. Release builds never register an emulator, so for them nothing changes.
//
// It also keeps the one instance it set up. Pointing an instance at the emulator changes the address the Firebase SDK
// files it under, so the next FirebaseDatabase.getInstance() hands back a fresh one, and every read in the app had a
// connection of its own. The one behind `.info/connected` had nothing to read, so after a minute the SDK closed it as
// idle and Waybi said it was offline, on the phone checks only (#1940's block flow, Dec 28). The tracking service
// keeps its instance for the same reason (FirebaseSetup.kt, #1830). A release build has one connection for everything.
//
// Runs after every install (postinstall). `--check` fails when the patch isn't applied, for Mobile checks.
// When React Native Firebase is upgraded and the line moves, this fails loudly so the patch is looked at again.
const fs = require('fs');
const path = require('path');

const FILE = path.join(
  __dirname,
  '..',
  'node_modules/@react-native-firebase/database/android/src/main/java/io/invertase/firebase/database/UniversalFirebaseDatabaseCommon.java',
);
const MARK = '// Waybi patch: one instance for the emulator (scripts/patchRnfbDatabaseEmulator.js).';
const FIELD_BEFORE = `  private static HashMap<String, HashMap<String, Object>> emulatorConfigs = new HashMap<>();
`;
const FIELD_AFTER = `${FIELD_BEFORE}  ${MARK}
  private static final HashMap<String, FirebaseDatabase> emulatorDatabases = new HashMap<>();
`;
const BEFORE = `    if (emulatorConfig != null) {
      firebaseDatabase.useEmulator(
          (String) emulatorConfig.get("host"), (Integer) emulatorConfig.get("port"));
    }`;
const AFTER = `    if (emulatorConfig != null) {
      synchronized (emulatorDatabases) {
        FirebaseDatabase kept = emulatorDatabases.get(appName + dbURL);
        if (kept != null) return kept;
        try {
          firebaseDatabase.useEmulator(
              (String) emulatorConfig.get("host"), (Integer) emulatorConfig.get("port"));
        } catch (IllegalStateException alreadyStarted) {
          // Started by the tracking service, with the same emulator.
        }
        emulatorDatabases.put(appName + dbURL, firebaseDatabase);
      }
    }`;
// What this script wrote before Dec 28, on a computer that installed then: replaced the same way.
const OLD_AFTER = `    if (emulatorConfig != null) {
      // Waybi patch: a racing call may already have started this instance (scripts/patchRnfbDatabaseEmulator.js).
      try {
        firebaseDatabase.useEmulator(
            (String) emulatorConfig.get("host"), (Integer) emulatorConfig.get("port"));
      } catch (IllegalStateException alreadyStarted) {
        // Started by the call that raced this one, with the same emulator.
      }
    }`;

/** The file's text with the patch applied; throws when the original lines aren't there to patch. */
function patched(text) {
  if (text.includes(MARK)) return text;
  const call = [BEFORE, OLD_AFTER].find((lines) => text.includes(lines));
  if (!call || !text.includes(FIELD_BEFORE))
    throw new Error(
      'React Native Firebase changed getDatabaseForApp: look at scripts/patchRnfbDatabaseEmulator.js again before upgrading.',
    );
  return text.replace(FIELD_BEFORE, FIELD_AFTER).replace(call, AFTER);
}

const selfTest = () => {
  const original = `${FIELD_BEFORE}  static FirebaseDatabase getDatabaseForApp(String appName, String dbURL) {\n${BEFORE}\n    return firebaseDatabase;\n  }`;
  const once = patched(original);
  if (!once.includes(MARK) || once.includes(BEFORE)) throw new Error('Self-test: the patch was not applied.');
  if (patched(once) !== once) throw new Error('Self-test: patching twice changed the file again.');
  if (patched(original.replace(BEFORE, OLD_AFTER)) !== once)
    throw new Error('Self-test: a file with the older patch did not end up the same.');
  let threw = false;
  try {
    patched('static FirebaseDatabase getDatabaseForApp() { firebaseDatabase.useEmulator(host, port); }');
  } catch {
    threw = true;
  }
  if (!threw) throw new Error('Self-test: changed code was patched without a word.');
  return 4;
};

const tested = selfTest();
if (!fs.existsSync(FILE)) {
  // An install without the database module (a web-only install) has nothing to patch.
  if (process.argv.includes('--check')) {
    console.error(`Missing ${FILE}: run npm ci in native/waybi first.`);
    process.exit(1);
  }
  process.exit(0);
}
const text = fs.readFileSync(FILE, 'utf8');
if (process.argv.includes('--check')) {
  if (!text.includes(MARK)) {
    console.error('React Native Firebase database is not patched: run node scripts/patchRnfbDatabaseEmulator.js.');
    process.exit(1);
  }
  console.log(`React Native Firebase database emulator patch is in place (${tested} self-tests).`);
  process.exit(0);
}
fs.writeFileSync(FILE, patched(text));
console.log('Patched React Native Firebase database: a development build keeps one connection to the emulator.');
