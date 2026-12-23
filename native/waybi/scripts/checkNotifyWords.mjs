// A notification is never "a note" (owner, Dec 23, for every app: "stop saying 'a note' in reference to
// notifications"). Fails on app copy that says someone gets, is sent or will get a note; a trip note or a note someone
// writes is still a note. Run: npm run -s notify-words:check
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../src/', import.meta.url).pathname;
const pattern = /\b(?:get|gets|getting|got|sends?|sent|receive|receives)\s+(?:you\s+|them\s+)?a note\b/i;
const hits = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(ts|tsx)$/.test(name))
      readFileSync(path, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (pattern.test(line)) hits.push(`${path.slice(root.length)}:${i + 1}: ${line.trim()}`);
        });
  }
};
walk(root);
if (hits.length) {
  console.log('A notification is "notified", never "a note":');
  hits.forEach((hit) => console.log(`FAIL src/${hit}`));
  process.exit(1);
}
console.log('Notification words OK: nothing says someone gets a note.');
