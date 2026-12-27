import { writeFileSync } from 'node:fs';

import { WAYBI_COPY_FILES } from './copyFiles.ts';

// Writes the files built from Waybi's shared copy. Run after changing it: `npm run make:waybi-copy`.
for (const file of WAYBI_COPY_FILES) {
  writeFileSync(file.path, file.text);
  console.log(`Wrote ${file.path}`);
}
