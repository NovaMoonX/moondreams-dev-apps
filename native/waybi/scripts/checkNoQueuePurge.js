// Fails when native code cancels the database SDK's write queue. The queue is shared with the app's own writes, so
// cancelling it after an upload timed out also dropped a level change or a break made on a weak signal: someone could
// choose Hidden and keep sharing (#1831). Uploads leave a timed-out write queued (core BatchUpload.kt).
const fs = require('fs');
const path = require('path');

const roots = ['../modules', '../android', '../ios'].map((dir) => path.join(__dirname, dir));
const found = [];
const walk = (at) => {
  if (!fs.existsSync(at)) return;
  for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
    const full = path.join(at, entry.name);
    if (entry.isDirectory()) {
      if (!['node_modules', 'build', 'Pods', '.gradle'].includes(entry.name)) walk(full);
    } else if (/\.(kt|java|swift|m|mm)$/.test(entry.name)) {
      fs.readFileSync(full, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (/purgeOutstandingWrites/.test(line) && !/^\s*(\/\/|\*)/.test(line)) found.push(`${path.relative(path.join(__dirname, '..'), full)}:${i + 1}`);
        });
    }
  }
};
roots.forEach(walk);
if (found.length > 0) {
  console.error(`Don't cancel the database's write queue: it holds the app's own writes too.\n  ${found.join('\n  ')}`);
  process.exit(1);
}
console.log('No native code cancels the database write queue.');
