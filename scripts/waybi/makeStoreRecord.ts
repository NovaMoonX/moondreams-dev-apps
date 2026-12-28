import { writeFileSync } from 'node:fs';

import { STORE_RECORD_PATH, storeRecord } from './storePictures/record.ts';

// Writes the list of store pictures. Run after changing what one draws: `npm run make:waybi-store-record`.
writeFileSync(STORE_RECORD_PATH, storeRecord());
console.log(`Wrote ${STORE_RECORD_PATH}`);
