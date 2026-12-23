// A Waybi invite, as the app shares it and the web page reads it: one link on the site that opens the app when it's
// installed (Android App Links and iOS universal links) and shows the invite page when it isn't. The link carries the
// code and nothing else, so a forwarded message never shows the circle's name or who is in it (owner, Dec 22).

/** The characters an invite code is made of: no 0, O, 1, I or L, so a code read aloud can't be mistaken. */
export const INVITE_CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** The site that serves invite links, and the path an invite sits under. */
export const INVITE_ORIGIN = 'https://apps.moondreams.dev';
export const INVITE_PATH_PREFIX = '/waybi/join/';

/** The app's own link scheme, which opens the app straight from the invite page's button. */
export const APP_SCHEME_JOIN = 'waybi://join/';

/** Waybi's tagline (owner, Dec 21), for the page's banner text; the banner image carries it too. */
export const WAYBI_TAGLINE = 'Location sharing that feels right.';

/** The app's id on Android and iOS. */
export const WAYBI_APP_ID = 'dev.moondreams.waybi';

const CODE_PATTERN = new RegExp(`^[${INVITE_CODE_CHARS}]{6}$`);

/** An invite code from what a link or a person gave; spaces, dashes and case don't matter. A longer value stays long,
 * so a mistyped link reads as broken rather than as someone else's code. */
export const cleanInviteCode = (value: string) =>
  value.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Whether a cleaned code could be an invite (it may still have run out or never existed). */
export const isInviteCode = (code: string) => CODE_PATTERN.test(code);

/** A code as people read it: K7Q-4MD. */
export const formatInviteCode = (code: string) =>
  code.length === 6 ? `${code.slice(0, 3)}-${code.slice(3)}` : code;

/** The link people share: https://apps.moondreams.dev/waybi/join/K7Q4MD. */
export const inviteUrl = (code: string) =>
  `${INVITE_ORIGIN}${INVITE_PATH_PREFIX}${cleanInviteCode(code)}`;

/** The app link the invite page's button opens. */
export const appJoinLink = (code: string) =>
  `${APP_SCHEME_JOIN}${cleanInviteCode(code)}`;

/**
 * Android's way to open the app from a web page: the app if it's installed, otherwise `fallbackUrl`. Chrome follows
 * an intent link from a tap, where a plain waybi:// link does nothing when the app is missing.
 */
export const androidIntentLink = (code: string, fallbackUrl: string) =>
  `intent://join/${cleanInviteCode(code)}#Intent;scheme=waybi;package=${WAYBI_APP_ID};S.browser_fallback_url=${encodeURIComponent(fallbackUrl)};end`;

/** The message the app shares. Only the circle's name, which the sharer can see, goes in the text, never in the link. */
export const inviteMessage = (circleName: string, code: string) =>
  `Join my circle "${circleName}" on Waybi: ${inviteUrl(code)} (or type the code ${formatInviteCode(cleanInviteCode(code))} in Waybi).`;
