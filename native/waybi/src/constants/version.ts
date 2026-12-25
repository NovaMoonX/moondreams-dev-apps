// Moves with `version` in app.config.js, in the PR that releases it; the release run fails when the two differ.
export const APP_VERSION = '0.1.5';

// Whether this release locks older versions out with "Time for an update". A locked phone keeps sharing where it is but
// can't change its level, take a break or go Hidden until it updates, so a release locks only when it has to (a database
// rule or server change older versions can't live with). Set in the release PR; read by the release (publishGate.ts).
export const LOCK_OLDER_VERSIONS = false;
