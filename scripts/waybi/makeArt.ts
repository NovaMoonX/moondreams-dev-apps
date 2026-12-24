import { writeFileSync } from 'node:fs';

import { WAYBI_ART_FILES } from './artFiles.ts';

// Writes the image files drawn from Waybi's shared art. Run after changing a drawing: `npm run make:waybi-art`.
for (const file of WAYBI_ART_FILES) {
  writeFileSync(file.path, file.svg);
  console.log(`Wrote ${file.path}`);
}
