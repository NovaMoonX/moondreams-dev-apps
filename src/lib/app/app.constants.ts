export const APP_TITLE = 'MoonDreams App';
export const APP_DESCRIPTION =
  'A collection of beta apps built to fit whatever felt useful, fun, or simply interesting during a particular moment in life.';

export const ADMIN_EMAIL = 'nova@moondreams.dev';

/** How copy names the site's admin to members ("Ask Nova"). */
export const ADMIN_NAME = 'Nova';

// Site-wide version, shared across every app. The merge workflow works it out and injects it at build time; local builds read 'dev'.
export const SITE_VERSION =
  typeof __SITE_VERSION__ === 'string' ? __SITE_VERSION__ : 'dev';

export const APPS_UNREAD_NOTE =
  'Couldn’t load your apps. They’ll show here once the connection is back.';
