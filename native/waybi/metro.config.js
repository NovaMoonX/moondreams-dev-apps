const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { withUniwindConfig } = require('uniwind/metro');

const appRoot = __dirname;
const repoRoot = path.resolve(appRoot, '../..');
const packagesRoot = path.join(repoRoot, 'packages');
const config = getDefaultConfig(appRoot);

// Shared code lives in packages/ (native/README.md): types in packages/shared, components in packages/native-ui.
// Metro watches both so the app can import them.
config.watchFolders = [path.join(packagesRoot, 'shared'), path.join(packagesRoot, 'native-ui')];
config.resolver.nodeModulesPaths = [path.join(appRoot, 'node_modules')];
// Added to Expo's own list (which keeps Metro out of ios/Pods and the Android build folders), never in place of it.
config.resolver.blockList = [].concat(config.resolver.blockList ?? [], /[/\\]\.expo[/\\].*/);

// One copy of everything: a package import from a file under packages/ resolves from this app's node_modules (the
// shared packages declare their libraries as peers and install nothing), and `react`, `react-native` and
// `react-dom` (with subpaths such as react/jsx-runtime) always do, from anywhere, so the site's React at the repo
// root never reaches this bundle. `npm run react:check` checks the install holds one React.
const ONE_COPY = /^(react|react-native|react-dom)(\/.*)?$/;
const isPackageImport = (name) => !name.startsWith('.') && !path.isAbsolute(name);
// The import aliases, the same as tsconfig.json's paths. Metro reads them here, not from tsconfig.json
// (app.config.js turns that off), because tsconfig.json also points the shared packages at this app's types.
const ALIASES = [
  [/^@\/(.*)$/, (rest) => path.join(appRoot, 'src', rest)],
  [/^@shared\/(.*)$/, (rest) => path.join(packagesRoot, 'shared', 'src', rest)],
  [/^@moondreams\/native-ui$/, () => path.join(packagesRoot, 'native-ui', 'src', 'index.ts')],
];
const defaultResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = defaultResolve ?? context.resolveRequest;
  for (const [pattern, target] of ALIASES) {
    const match = moduleName.match(pattern);
    if (match) return resolve(context, target(match[1]), platform);
  }
  const fromPackages = context.originModulePath.startsWith(packagesRoot + path.sep);
  if (ONE_COPY.test(moduleName) || (fromPackages && isPackageImport(moduleName))) {
    return resolve({ ...context, originModulePath: path.join(appRoot, 'index.js') }, moduleName, platform);
  }
  return resolve(context, moduleName, platform);
};

// Tailwind classes, compiled at build time (docs/decisions/2026-12-18-mobile-styling-uniwind.md).
module.exports = withUniwindConfig(config, { cssEntryFile: './global.css', dtsFile: './uniwind-types.d.ts' });
