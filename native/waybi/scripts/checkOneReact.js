// Fails when this app's install holds more than one React (native/README.md "Not a root npm workspace").
// `npm ls react` lists every copy with its path; one version, every other entry deduped, is the pass.
const { execFileSync } = require('child_process');

const tree = JSON.parse(execFileSync('npm', ['ls', 'react', '--all', '--json'], { cwd: __dirname + '/..', encoding: 'utf8' }));
const versions = new Set();
const walk = (deps = {}) =>
  Object.entries(deps).forEach(([name, dep]) => {
    if (name === 'react' && dep.version) versions.add(dep.version);
    walk(dep.dependencies);
  });
walk(tree.dependencies);
if (versions.size !== 1) {
  console.error(`Expected one React, found ${versions.size}: ${[...versions].join(', ') || 'none'}`);
  process.exit(1);
}
console.log(`One React: ${[...versions][0]}`);
