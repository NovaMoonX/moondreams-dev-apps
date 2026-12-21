import { setGlobalOptions } from 'firebase-functions/v2';

// Imported first by index.ts: options are read when each function is defined.
// An uncapped function claims Cloud Run's default of 100 copies against the
// region's CPU quota, and new revisions are refused once the claims fill it.
setGlobalOptions({ maxInstances: 10 });
