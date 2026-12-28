import type { RichText } from './copy';

// Waybi's rules, the words the owner approved on Dec 28 (no lawyer has checked them). The page at /waybi/rules shows
// them whole; the app's rules screen has its own short points and links here. A change that matters gets a new
// WAYBI_RULES_VERSION, and then everyone is asked again.

/** What people agree to, as a number: the app stores it with their yes (`waybi/rulesOk/{uid}`). */
export const WAYBI_RULES_VERSION = 1;

/** The day this version was written; change it with the words. */
export const WAYBI_RULES_DATE = 'December 28, 2026';

export const WAYBI_RULES_INTRO: RichText =
  'Waybi is for sharing where you are with people you pick. These rules keep it kind and safe.';

export const WAYBI_RULES: { title: string; body: RichText }[] = [
  {
    title: 'Your own spot, your own choice.',
    body: "Share only your own location. Never trick, push or force someone to share theirs. Never put Waybi on someone's phone without them knowing.",
  },
  {
    title: 'No following, scaring or controlling.',
    body: "Don't use Waybi to stalk, threaten, bully or control anyone.",
  },
  {
    title: 'Keep it kind.',
    body: "Names, pictures, places and notes can't be hateful, sexual, violent, threatening or against the law. Don't share someone's private details to hurt them.",
  },
  {
    title: 'Be yourself.',
    body: "Don't pretend to be someone else. Waybi is for people 13 and older.",
  },
  {
    title: "We don't allow abuse.",
    body: 'You can block or report anyone from their page. We read every report. We can take down what breaks a rule, and we can close the account.',
  },
  {
    title: "Waybi isn't for emergencies.",
    body: 'A spot can be late, wrong or missing. In danger, call 911 or your local emergency number.',
  },
  {
    title: 'Your account.',
    body: 'You can delete it any time in **Your account**. What we keep is in the privacy policy.',
  },
  {
    title: 'Changes.',
    body: 'If these rules change in a way that matters, Waybi asks you again.',
  },
];
