const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const appRoot = __dirname;
const repoRoot = path.resolve(appRoot, '../..');
const config = getDefaultConfig(appRoot);

// Shared TypeScript lives in packages/shared (native/README.md); Metro watches it so the app can import it.
config.watchFolders = [path.join(repoRoot, 'packages/shared')];
config.resolver.nodeModulesPaths = [path.join(appRoot, 'node_modules')];
// Added to Expo's own list (which keeps Metro out of ios/Pods and the Android build folders), never in place of it.
config.resolver.blockList = [].concat(config.resolver.blockList ?? [], /[/\\]\.expo[/\\].*/);

// One copy of React: `react` and `react-native` (and their subpaths, such as react/jsx-runtime) always resolve from
// this app's node_modules, even from a file under packages/, so the site's React at the repo root never reaches
// this bundle. `npm run react:check` checks the install holds one React.
const ONE_COPY = /^(react|react-native|react-dom)(\/.*)?$/;
const defaultResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = defaultResolve ?? context.resolveRequest;
  if (ONE_COPY.test(moduleName)) {
    return resolve({ ...context, originModulePath: path.join(appRoot, 'index.js') }, moduleName, platform);
  }
  return resolve(context, moduleName, platform);
};

module.exports = config;
