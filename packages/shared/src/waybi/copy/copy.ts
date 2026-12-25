// Waybi's key words, the ones that must read the same everywhere: the brand (name, tagline, subheadline), the
// support address and page links, the privacy promise, the sharing levels' names, the button names the deletion
// page's steps point to, and the store listing text. The app, the web page (apps.moondreams.dev/waybi) and the
// store listings read them from here, and `npm run check:waybi-copy` fails when one is written out anywhere else.
// Explaining words (the intro's pages, a level's longer description) are each place's own and may differ, since
// the web page has more room (owner, Dec 22: "all of that exact copy doesn't need to be the same. We're thinking
// about key assets like the brand, the tagline, the images, any documents").

/** A run of text with **bold** names of other parts of the app. */
export type RichText = string;

export const WAYBI_NAME = 'Waybi';

/** The tagline the owner locked on Dec 21; 36 characters at most (docs/conventions/brand.md "Writing a tagline"). */
export const WAYBI_TAGLINE = 'Location sharing that feels right.';

/** The line under the tagline, carrying its proof; the owner kept this one on Dec 21. */
export const WAYBI_SUBHEADLINE =
  'Invite your people into private circles. Each circle sees as much as you choose: your dot on the map, a notification when you arrive or leave, or a pause while you take a break.';

/** The support address, a Google Workspace alias of the owner's (Dec 21). */
export const WAYBI_SUPPORT_EMAIL = 'waybi-support@moondreams.dev';

/** The one-line privacy promise, under the sign-in buttons and at the end of the store description. */
export const WAYBI_PRIVACY_PROMISE = 'Only the people you add to a circle can see where you are.';

/** Waybi's pages on the site, as paths for the site's own links. */
export const WAYBI_PATHS = {
  home: '/waybi',
  privacy: '/waybi/privacy',
  deleteAccount: '/waybi/delete-account',
} as const;

/** The same pages as full links, for the stores and the app. */
export const WAYBI_URLS = {
  home: `https://apps.moondreams.dev${WAYBI_PATHS.home}`,
  privacy: `https://apps.moondreams.dev${WAYBI_PATHS.privacy}`,
  deleteAccount: `https://apps.moondreams.dev${WAYBI_PATHS.deleteAccount}`,
} as const;

/** Names of the app's own screens and buttons that the web page's steps point to. */
export const WAYBI_APP_LABELS = {
  yourAccount: 'Your account',
  deleteAccount: 'Delete account',
  deleteConfirm: 'Delete my account',
  cancelDeletion: 'Cancel deletion',
} as const;



/**
 * The sharing levels: `chip` is the level's name wherever the app, the web page or the store listings name it, and
 * `store` its bullet in the store listings. The stored level for Watch only is still `nothing` (`database.rules.json`),
 * as Live's is `stream`. Watch only always says what you still get (owner, Dec 21, `.claude/rules/waybi.md` "Watch
 * only still shows what you get"). Named Hidden on Dec 22, then Watch only on Dec 23, in the same plain tone as Live
 * and Arrive & leave (owner: "They should all have the same tone").
 */
/** How often the Every 5-15 min level updates, said the same way in the app and the store listings (owner, Dec 25). */
export const WAYBI_EVERY_5_15_PACE =
  "about every 5 min on the move and every 15 min when you're still. Some phones update less often when they're still.";

export const WAYBI_LEVELS = {
  live: {
    chip: 'Live',
    store:
      'Live: they see you move in real time, for a hike, a run or the walk home. Live uses more battery, and everyone sees when it slows down to save yours.',
  },
  onMap: {
    // Owner, Dec 25: the name says how often, so nobody reads "every few minutes" as 3 or 4.
    chip: 'Every 5-15 min',
    store:
      `Every 5-15 min: they see where you are, ${WAYBI_EVERY_5_15_PACE}`,
  },
  arriveLeave: {
    chip: 'Arrive & leave',
    store:
      "Arrive & leave: they hear when you get to or leave a place you've saved, like home, school or work, without seeing where you are in between.",
  },
  nothing: {
    chip: 'Watch only',
    store:
      "Watch only: you still see where your family or friends are, and they don't see where you are. You stay close without sharing your own location.",
  },
} as const;

export type WaybiLevel = keyof typeof WAYBI_LEVELS;
