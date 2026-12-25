import {
  WAYBI_LEVELS,
  WAYBI_NAME,
  WAYBI_PRIVACY_PROMISE,
  WAYBI_SUPPORT_EMAIL,
  WAYBI_TAGLINE,
  WAYBI_URLS,
} from './copy';

// The words of Waybi's Google Play and App Store listings, built from the same pieces as the app and the web page.
// `npm run make:waybi-copy` writes them to docs/waybi/store-listing.md, the text to paste into the stores and into
// the Drive "listing fields" docs; `npm run check:waybi-copy` fails when that file is out of date or a field is over
// its store limit. Words the owner approved on Dec 21 and 22 (Play listing live Dec 21).

export const WAYBI_STORE_LIMITS = {
  name: 30,
  playShortDescription: 80,
  fullDescription: 4000,
  appStoreSubtitle: 30,
  appStorePromotionalText: 170,
  appStoreKeywords: 100,
} as const;

const levelsInStore = (['live', 'onMap', 'arriveLeave', 'nothing'] as const).map(
  (level) => `• ${WAYBI_LEVELS[level].store}`,
);

export const WAYBI_STORE_LISTING = {
  name: WAYBI_NAME,
  playShortDescription: 'Share where you are with the people you pick, and see them on one map.',
  fullDescription: [
    'Waybi keeps an eye out for your people, quietly and privately.',
    "Make a circle for the people you're close to, like your partner or your family, and invite them with a link or a short code. Everyone in a circle can see each other on one map, with a clear sign of how fresh each spot is, so a spot from an hour ago never looks like right now.",
    ['You choose what each circle gets:', ...levelsInStore].join('\n'),
    "Need a breather? Take a break from a circle for a while, and they'll see you're on a break, not that something's wrong.",
    "Waybi checks where you are often when you're on the move and rarely when you're still, so it's light on your battery.",
    // Google asks for this one before its first review (owner, Dec 25: "Okay").
    'Waybi uses your location in the background, even when the app is closed, so your circles stay up to date. You can hide from any circle, take a break or stop sharing whenever you like.',
    WAYBI_PRIVACY_PROMISE,
  ].join('\n\n'),
  appStoreSubtitle: 'Location sharing, your way',
  appStorePromotionalText: `${WAYBI_TAGLINE} Pick what each circle sees, from Live to Hidden, and still see your people on one map.`,
  appStoreKeywords:
    'family,locator,circle,map,friends,partner,home,arrive,leave,safety,live,find,check in,places,privacy',
  contactEmail: WAYBI_SUPPORT_EMAIL,
  website: WAYBI_URLS.home,
  privacyPolicy: WAYBI_URLS.privacy,
} as const;

/** The paste-ready text for docs/waybi/store-listing.md. */
export function storeListingMarkdown(): string {
  const listing = WAYBI_STORE_LISTING;
  const field = (title: string, text: string, limit?: number) =>
    [`## ${title}${limit ? ` (${text.length} of ${limit} characters)` : ''}`, '', '```text', text, '```', ''].join(
      '\n',
    );
  return [
    '# Waybi store listing text',
    '',
    'Written by `npm run make:waybi-copy` from `packages/shared/src/waybi/copy/`; edit the source, never this file.',
    'Paste each box into Google Play Console and App Store Connect, and into the Drive "listing fields" docs in the',
    'same step (`.claude/rules/waybi.md` "One source for shared words and pictures").',
    '',
    field('Name', listing.name, WAYBI_STORE_LIMITS.name),
    field('Google Play short description', listing.playShortDescription, WAYBI_STORE_LIMITS.playShortDescription),
    field('Full description (Google Play and App Store)', listing.fullDescription, WAYBI_STORE_LIMITS.fullDescription),
    field('App Store subtitle', listing.appStoreSubtitle, WAYBI_STORE_LIMITS.appStoreSubtitle),
    field('App Store promotional text', listing.appStorePromotionalText, WAYBI_STORE_LIMITS.appStorePromotionalText),
    field('App Store keywords', listing.appStoreKeywords, WAYBI_STORE_LIMITS.appStoreKeywords),
    field('Contact email', listing.contactEmail),
    field('Website and support URL', listing.website),
    field('Privacy policy URL', listing.privacyPolicy),
  ].join('\n');
}
