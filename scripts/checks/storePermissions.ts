// Every permission a native app carries, and every iPhone purpose text, has a row in that app's
// docs/<app>/permissions.md: who asks for a reason, our answer and where the app explains it (the owner, Dec 28:
// "Should always be considered for all future store listings for all apps"; docs/conventions/mobile-release.md
// "Permissions and store forms"). Libraries add permissions too, so every dependency must be listed there with the
// version its manifest was read at, and when node_modules is installed the libraries' own manifests are read as well.
// Run: npx tsx scripts/checks/storePermissions.ts (--self-test runs the cases below).
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Permissions Expo's starting Android template carries unless an app blocks them (expo-template-bare-minimum 58). */
export const EXPO_TEMPLATE_PERMISSIONS = [
  'INTERNET',
  'SYSTEM_ALERT_WINDOW',
  'VIBRATE',
  'READ_EXTERNAL_STORAGE',
  'WRITE_EXTERNAL_STORAGE',
];

/** Plugin options that write an iPhone purpose text when they hold one. */
const PLUGIN_PURPOSE_KEYS: Record<string, string> = {
  photosPermission: 'NSPhotoLibraryUsageDescription',
  cameraPermission: 'NSCameraUsageDescription',
  microphonePermission: 'NSMicrophoneUsageDescription',
  locationAlwaysAndWhenInUsePermission: 'NSLocationAlwaysAndWhenInUseUsageDescription',
  locationWhenInUsePermission: 'NSLocationWhenInUseUsageDescription',
  motionPermission: 'NSMotionUsageDescription',
};

/** Permission names in an Android manifest, short for android.permission.* and in full for anything else. */
export function manifestPermissions(xml: string): string[] {
  const found = new Set<string>();
  for (const [tag] of xml.matchAll(/<uses-permission\b[^>]*>/g)) {
    const name = tag.match(/android:name="([^"]+)"/)?.[1];
    if (!name || /tools:node="remove"/.test(tag)) continue;
    found.add(name.replace(/^android\.permission\./, ''));
  }
  return [...found];
}

/** Purpose texts and blocked permissions written in an app.config.js. */
export function configEntries(config: string): { purposes: string[]; blocked: string[]; permissions: string[] } {
  const purposes = new Set<string>([...config.matchAll(/\b(NS[A-Za-z]+UsageDescription)\b/g)].map((m) => m[1]));
  for (const [option, key] of Object.entries(PLUGIN_PURPOSE_KEYS)) {
    if (new RegExp(`\\b${option}:\\s*['"\`]`).test(config)) purposes.add(key);
  }
  const listed = (name: string) => {
    const block = config.match(new RegExp(`\\b${name}:\\s*\\[([^\\]]*)\\]`));
    return block ? [...block[1].matchAll(/['"]([A-Za-z_.]+)['"]/g)].map((m) => m[1].replace(/^android\.permission\./, '')) : [];
  };
  const blocked = listed('blockedPermissions');
  for (const [option, permission] of [['cameraPermission', 'CAMERA'], ['microphonePermission', 'RECORD_AUDIO']]) {
    if (new RegExp(`\\b${option}:\\s*false`).test(config)) blocked.push(permission);
  }
  return { purposes: [...purposes], blocked, permissions: listed('permissions') };
}

/** Every AndroidManifest.xml under a folder, skipping build output and node_modules. */
function manifestsUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'build' || name.startsWith('.')) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...manifestsUnder(path));
    else if (name === 'AndroidManifest.xml') out.push(path);
  }
  return out;
}

/** What one app's permissions.md is missing: permissions, purpose texts and libraries. */
export function missingRows(app: {
  doc: string;
  config: string;
  ownManifests: string[];
  libraryManifests: string[];
  dependencies: Record<string, string>;
}): string[] {
  const { purposes, blocked, permissions } = configEntries(app.config);
  const carried = new Set([
    ...EXPO_TEMPLATE_PERMISSIONS,
    ...permissions,
    ...app.ownManifests.flatMap(manifestPermissions),
    ...app.libraryManifests.flatMap(manifestPermissions),
  ]);
  const named = (name: string) => app.doc.includes(`\`${name}\``);
  const missing: string[] = [];
  for (const permission of carried) {
    if (!named(permission)) missing.push(`permission ${permission}${blocked.includes(permission) ? ' (blocked: say so)' : ''}`);
  }
  for (const key of purposes) if (!named(key)) missing.push(`iPhone purpose text ${key}`);
  for (const [name, version] of Object.entries(app.dependencies)) {
    if (!named(`${name}@${version}`)) missing.push(`library ${name}@${version} (read its Android manifest, then list it)`);
  }
  return missing;
}

function selfTest() {
  assert.deepEqual(
    manifestPermissions('<uses-permission android:name="android.permission.CAMERA" /><uses-permission android:name="com.x.Y" />'),
    ['CAMERA', 'com.x.Y'],
  );
  assert.deepEqual(manifestPermissions('<uses-permission android:name="android.permission.CAMERA" tools:node="remove" />'), []);
  const config = "NSMotionUsageDescription: 'x', ['expo-image-picker', { photosPermission: 'y', cameraPermission: false }]";
  assert.deepEqual(configEntries(config).purposes.sort(), ['NSMotionUsageDescription', 'NSPhotoLibraryUsageDescription']);
  assert.deepEqual(configEntries(config).blocked, ['CAMERA']);
  const base = { config: '', ownManifests: [], libraryManifests: [], dependencies: {} };
  const allTemplate = EXPO_TEMPLATE_PERMISSIONS.map((p) => `\`${p}\``).join(' ');
  assert.deepEqual(missingRows({ ...base, doc: allTemplate }), []);
  assert.deepEqual(
    missingRows({ ...base, doc: allTemplate, ownManifests: ['<uses-permission android:name="android.permission.CAMERA"/>'] }),
    ['permission CAMERA'],
  );
  assert.deepEqual(missingRows({ ...base, doc: allTemplate, dependencies: { a: '1.0.0' } }), [
    'library a@1.0.0 (read its Android manifest, then list it)',
  ]);
  assert.deepEqual(missingRows({ ...base, doc: allTemplate, config: "NSCameraUsageDescription: 'x'" }), [
    'iPhone purpose text NSCameraUsageDescription',
  ]);
  console.log('Store permissions: 6 cases pass.');
}

function run() {
  let failed = false;
  for (const app of readdirSync('native')) {
    const configPath = join('native', app, 'app.config.js');
    if (!existsSync(configPath)) continue;
    const docPath = join('docs', app, 'permissions.md');
    if (!existsSync(docPath)) {
      console.error(`${app}: add ${docPath} (docs/conventions/mobile-release.md "Permissions and store forms").`);
      failed = true;
      continue;
    }
    const pkg = JSON.parse(readFileSync(join('native', app, 'package.json'), 'utf8'));
    const dependencies: Record<string, string> = pkg.dependencies ?? {};
    const modules = join('native', app, 'node_modules');
    const libraryManifests = existsSync(modules)
      ? Object.keys(dependencies).flatMap((dep) => manifestsUnder(join(modules, dep, 'android')))
      : [];
    const missing = missingRows({
      doc: readFileSync(docPath, 'utf8'),
      config: readFileSync(configPath, 'utf8'),
      ownManifests: manifestsUnder(join('native', app, 'modules')).map((p) => readFileSync(p, 'utf8')),
      libraryManifests: libraryManifests.map((p) => readFileSync(p, 'utf8')),
      dependencies,
    });
    if (missing.length) {
      failed = true;
      console.error(`${app}: ${docPath} has no row for:\n${missing.map((m) => `  - ${m}`).join('\n')}`);
    } else {
      console.log(`${app}: every permission, purpose text and library has its row${existsSync(modules) ? '' : " (libraries' manifests not installed, so read from the list)"}.`);
    }
  }
  if (failed) process.exit(1);
}

if (process.argv.includes('--self-test')) selfTest();
else run();
