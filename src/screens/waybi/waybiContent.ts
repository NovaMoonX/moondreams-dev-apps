import type { WaybiArtId } from '@shared/waybi/art';

// The words on Waybi's pages, in one place so a review reads them together. They follow the owner's copy rules
// (docs/conventions/product.md): say what a person experiences, never a setting's name, bold another part of the
// app, and give any name from inside the app (a circle such as **Us two**) what it stands for in the same
// sentence or a picture of it (owner, Dec 21: "us two, there's like no context about it").

/** The support address: a Google Workspace alias of the owner's (owner, Dec 21). */
export const WAYBI_SUPPORT_EMAIL = 'waybi-support@moondreams.dev';

/** The tagline the owner picks from the mockup; 36 characters at most, like every app's. */
export const WAYBI_TAGLINE = 'See your people, only when you want.';

/** The date the privacy policy last changed; change it with the policy's words. */
export const WAYBI_POLICY_DATE = 'December 21, 2026';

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
    art: 'levels',
    title: 'Each circle sees only what you choose',
    body: 'Your partner in **Us two** can watch your dot move on the map, while **Family** just gets a note when you get home. You can change it any time.',
  },
  {
    art: 'break',
    title: 'Take a break when you need one',
    body: "Need some space? Pause one circle for a while. They'll see **Taking a break** instead of where you are, and your other circles carry on as usual.",
  },
];

/** What a circle can see, worded as the circle's settings in the app say it. Live joins once it ships. */
export const LEVELS: { art: WaybiArtId; title: Rich; body: string }[] = [
  {
    art: 'levelOnMap',
    title: 'They see you on the map',
    body: 'Your dot shows where you are, updated every few minutes.',
  },
  {
    art: 'levelArriveLeave',
    title: 'They hear when you come and go',
    body: 'No dot, just a note when you get to one of your places or leave it.',
  },
  {
    art: 'levelHidden',
    title: "They don't see where you are",
    body: "They know you're in the circle, and nothing more.",
  },
];
