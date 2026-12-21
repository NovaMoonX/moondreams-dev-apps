// What counts as a native change for the fingerprint runtime version (app.config.js). An over-the-air update reaches
// only builds whose fingerprint matches (docs/conventions/mobile-release.md "What can't go over the air").
//
// eas.json is left out: the release workflow may rewrite it before a build, and nothing in it changes native code.
// npm scripts and .gitignore are left out: editing a script or an ignore line changes no native code.
// The app version stays in on purpose: an update must never reach a build with an older version.
/** @type {import('@expo/fingerprint').Config} */
module.exports = {
  ignorePaths: ['eas.json'],
  sourceSkips: ['PackageJsonScriptsAll', 'GitIgnore'],
};
