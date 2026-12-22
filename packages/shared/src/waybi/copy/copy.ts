import type { WaybiArtId } from '../art';

// Every piece of Waybi's words that shows in more than one place lives here once: the app, the web page
// (apps.moondreams.dev/waybi) and the store listings read it from this file, and `npm run check:waybi-copy` fails
// when a copy of any of it turns up anywhere else (owner, Dec 22: "ensure no drifting ... of any of our assets, key
// copy"). Words follow the owner's copy rules: what a person experiences, never a setting's name, and the names of
// other parts of the app in **bold**.

/** A run of text with **bold** names of other parts of the app. */
export type RichText = string;

export const WAYBI_NAME = 'Waybi';

/** The tagline the owner locked on Dec 21; 36 characters at most (docs/conventions/brand.md "Writing a tagline"). */
export const WAYBI_TAGLINE = 'Location sharing that feels right.';

/** The line under the tagline, carrying its proof; the owner kept this one on Dec 21. */
export const WAYBI_SUBHEADLINE =
  'Invite your people into private circles. Each circle sees as much as you choose: your dot on the map, a note when you arrive or leave, or a pause while you take a break.';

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
 * The intro's four pages, shown in the app before sign-in and as "How Waybi works" on the web page. One wording for
 * both: a name from inside the app comes with what it means (docs/conventions/product.md), so **Us two** says who
 * it could be (owner, Dec 21).
 */
export const WAYBI_INTRO: {
  id: 'circles' | 'places' | 'levels' | 'break';
  art: WaybiArtId;
  title: string;
  body: RichText;
}[] = [
  {
    id: 'circles',
    art: 'circles',
    title: 'Share with the people you choose',
    body: 'Make a circle for each group in your life. **Us two** could be you and your partner, and **Family** your parents and siblings. Only people in your circles can see you, and you decide who joins.',
  },
  {
    id: 'places',
    art: 'places',
    title: 'Save the places that matter',
    body: 'Add spots like **Home**, **Work** and **School**, or even **The good taco place**. Your circles can get a note when you arrive or leave, so no one has to text you "are you home yet?"',
  },
  {
    id: 'levels',
    art: 'levels',
    title: 'Each circle sees only what you choose',
    body: '**Us two** can see your dot on the map, while **Family** just gets a note when you get home. You can change it any time.',
  },
  {
    id: 'break',
    art: 'break',
    title: 'Take a break when you need one',
    body: "Need some space? Pause one circle for a while. They'll see **Taking a break** instead of where you are, and your other circles carry on as usual.",
  },
];

/** The two example rows under the intro's levels page. */
export const WAYBI_LEVEL_EXAMPLES = {
  onMap: '**Us two** sees your dot on the map',
  arriveLeave: '**Family** hears when you get home',
} as const;

/**
 * What a circle can see. `title` is the choice as circle settings and the web page word it (Live has none yet, since it isn't built), `chip` its short name,
 * `body` the line under it on the web page, and `store` its bullet in the store listings. Sharing nothing always says
 * what you still get (owner, Dec 21, `.claude/rules/waybi.md` "Sharing nothing still shows what you get").
 */
export const WAYBI_LEVELS = {
  live: {
    chip: 'Live',
    store:
      'Live: they see you move in real time, for a hike, a run or the walk home. Live uses more battery, and everyone sees when it slows down to save yours.',
  },
  onMap: {
    chip: 'On the map',
    title: 'They see you on the map',
    body: 'Your dot shows where you are, updated every few minutes.',
    store: 'On the map: they see where you are, updated every few minutes.',
  },
  arriveLeave: {
    chip: 'Arrive & leave',
    title: 'They hear when you come and go',
    body: 'No dot, just a note when you get to one of your places or leave it.',
    store:
      "Arrive & leave: they hear when you get to or leave a place you've saved, like home, school or work, without seeing where you are in between.",
  },
  nothing: {
    chip: 'Nothing',
    title: "They don't see where you are",
    body: 'You still see where your family or friends are, and your own spot stays with you.',
    store:
      "Nothing: you still see where your family or friends are, and they don't see where you are. You stay close without sharing your own location.",
  },
} as const;

export type WaybiLevel = keyof typeof WAYBI_LEVELS;

/** The levels the web page shows today, in order. Live gets a title and a line here once it ships. */
export const WAYBI_LEVELS_SHOWN = ['onMap', 'arriveLeave', 'nothing'] as const satisfies readonly WaybiLevel[];

/** The intro line above the levels on the web page. */
export const WAYBI_LEVELS_INTRO: RichText =
  'You pick one of these for each circle, and you can change it any time. Your partner in **Us two** could see your dot on the map, while **Family** just hears when you get home.';
