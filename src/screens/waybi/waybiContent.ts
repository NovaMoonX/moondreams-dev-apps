import type { WaybiArtId } from '@shared/waybi/art';

// The brand pieces (tagline, subheadline, support address) come from packages/shared/src/waybi/copy, so the app,
// this page and the store listings can't drift apart; the explaining words below are this page's own and may differ
// from the app's, since the page has more room (owner, Dec 22).
export {
  WAYBI_SUBHEADLINE,
  WAYBI_SUPPORT_EMAIL,
  WAYBI_TAGLINE,
} from '@shared/waybi/copy';

// The words on Waybi's pages, in one place so a review reads them together. They follow the owner's copy rules
// (docs/conventions/product.md): say what a person experiences, never a setting's name, bold another part of the
// app, and give any name from inside the app (a circle such as **Us two**) what it stands for in the same
// sentence or a picture of it (owner, Dec 21: "us two, there's like no context about it").

/** The date the privacy policy last changed; change it with the policy's words. */
export const WAYBI_POLICY_DATE = 'December 23, 2026';

/** A run of text with **bold** names, as in the app's intro. */
export type Rich = string;

export const HOW_IT_WORKS: { art: WaybiArtId; title: string; body: Rich }[] = [
  {
    art: 'circles',
    title: 'Share with the people you choose',
    body: 'Make a circle for each group in your life. **Us two** could be you and your partner, and **Family** your parents and siblings. Only people in your circles can see you, and you decide who joins.',
  },
  {
    art: 'places',
    title: 'Save the places that matter',
    body: 'Add spots like **Home**, **Work** or **School**. When you get there or leave, the circles you allow get a quick note, so nobody has to text "made it".',
  },
  {
    art: 'break',
    title: 'Take a break when you need one',
    body: "Need some space? Pause one circle for a while. They'll see **Taking a break** instead of where you are, and your other circles carry on as usual.",
  },
];

/** What a circle can see, worded as the circle's settings in the app say it. Live joins once it ships. */
export const LEVELS_INTRO: Rich =
  'You pick one of these for each circle, and you can change it any time. Your partner in **Us two** could see your dot on the map, while **Family** just hears when you get home.';

export const LEVELS: { art: WaybiArtId; title: string; body: string }[] = [
  {
    art: 'levelOnMap',
    title: 'They see you on the map',
    body: 'Your dot shows where you are, updated every few minutes.',
  },
  {
    art: 'levelArriveLeave',
    title: 'They hear when you come and go',
    body: "No dot. They're notified when you get to one of your places or leave it.",
  },
  {
    art: 'levelHidden',
    title: "They don't see where you are",
    // Owner, Dec 21: sharing nothing must still say what it gives you, or the level misses the point.
    body: 'You still see where your family or friends are, and your own spot stays with you.',
  },
];
