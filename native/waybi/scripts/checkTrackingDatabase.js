// Fails when the tracking service gets its database anywhere but FirebaseSetup.database(context). A fresh
// FirebaseDatabase.getInstance() after the emulator was set up points at the real database, so in a test build the
// service's Live writes, uploads and Live checks never arrive (#1817). Run by `npm run tracking-database:check`.
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '../modules/waybi-tracking/android/src/main/java');
const files = [];
const walk = (at) =>
  fs.readdirSync(at, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(at, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.kt')) files.push(full);
  });
walk(dir);

const offenders = files
  .filter((file) => path.basename(file) !== 'FirebaseSetup.kt')
  .flatMap((file) =>
    fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .map((line, i) => [line, i + 1])
      .filter(([line]) => /FirebaseDatabase\s*\.\s*getInstance\s*\(/.test(line))
      .map(([, n]) => `${path.relative(dir, file)}:${n}`),
  );
if (files.length < 5) {
  console.error(`Found only ${files.length} Kotlin files in the tracking module: the path is wrong.`);
  process.exit(1);
}
if (offenders.length > 0) {
  console.error(`Use FirebaseSetup.database(context), not FirebaseDatabase.getInstance():\n  ${offenders.join('\n  ')}`);
  process.exit(1);
}
console.log(`Tracking database: ${files.length} Kotlin files, only FirebaseSetup gets the database itself.`);
