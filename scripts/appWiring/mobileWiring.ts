import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// What a phone app (a registry entry with 'mobile' in `platforms`) must have, checked by `npm run check:apps`.
// The steps behind each piece are docs/conventions/new-app.md "A mobile app"; the release pieces are
// docs/conventions/mobile-release.md. `root` is the repo root, or a fixture folder in scripts/checks/fixtures/appWiring.
export function mobileWiringProblems(id: string, root = '.'): string[] {
  const appDir = join(root, 'native', id);
  if (!existsSync(appDir)) return [`${id}: no app folder at native/${id}/ (a mobile app lives there)`];

  const has = (file: string) => existsSync(join(appDir, file));
  const rulesPath = join(root, '.claude', 'rules', `${id}.md`);
  const rules = existsSync(rulesPath) ? readFileSync(rulesPath, 'utf8') : null;
  const appConfig = has('app.config.js') ? readFileSync(join(appDir, 'app.config.js'), 'utf8') : '';
  const scripts = has('package.json') ? Object.keys(JSON.parse(readFileSync(join(appDir, 'package.json'), 'utf8')).scripts ?? {}) : [];
  const rulesFile = join(root, 'firestore.rules');
  const firestoreRules = existsSync(rulesFile) ? readFileSync(rulesFile, 'utf8') : '';

  return [
    has('package.json') ? null : `${id}: missing native/${id}/package.json (each mobile app installs on its own)`,
    has('package-lock.json') ? null : `${id}: missing native/${id}/package-lock.json`,
    rules === null
      ? `${id}: missing .claude/rules/${id}.md (paths: native/${id}/**)`
      : rules.includes(`native/${id}/`)
        ? null
        : `${id}: .claude/rules/${id}.md does not load for native/${id}/** (add it to its paths)`,
    has('app.config.js') ? null : `${id}: missing release config native/${id}/app.config.js`,
    has('eas.json') ? null : `${id}: missing release config native/${id}/eas.json (build and submit profiles)`,
    has('fingerprint.config.js') ? null : `${id}: missing release config native/${id}/fingerprint.config.js`,
    !has('app.config.js') || /runtimeVersion[\s\S]{0,40}fingerprint/.test(appConfig.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''))
      ? null
      : `${id}: native/${id}/app.config.js does not set runtimeVersion { policy: 'fingerprint' } (mobile-release.md)`,
    ...['src/constants/version.ts', 'src/constants/whatsNew.ts', 'BETA_UPDATE_NOTES.txt'].map((file) =>
      has(file) ? null : `${id}: missing native/${id}/${file} (the release run reads it, mobile-release.md)`,
    ),
    ...['release:setup', 'release:check'].map((script) =>
      scripts.includes(script) ? null : `${id}: native/${id}/package.json has no ${script} script (the app's release setup)`,
    ),
    /match \/appConfig\/\{/.test(firestoreRules) ? null : `${id}: firestore.rules has no appConfig/{appId} rule, so the version gate can't be read`,
    // Tracked files only: the owner keeps local copies in the app folder to build on their machine, and git ignores them.
    trackedFirebaseConfig(appDir)
      ? `${id}: a Firebase config file is committed under native/${id}/; it comes from an EAS file variable`
      : null,
  ].filter((problem): problem is string => problem !== null);
}

function trackedFirebaseConfig(appDir: string): boolean {
  const tracked = execFileSync('git', ['ls-files', '--', 'google-services*.json', 'GoogleService-Info*.plist'], {
    cwd: appDir,
    encoding: 'utf8',
  });
  return tracked.trim() !== '';
}
