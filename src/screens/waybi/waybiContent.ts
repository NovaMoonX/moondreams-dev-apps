import type { WaybiArtId } from '@shared/waybi/art';
import {
  WAYBI_INTRO,
  WAYBI_LEVELS,
  WAYBI_LEVELS_INTRO,
  WAYBI_LEVELS_SHOWN,
  type RichText,
} from '@shared/waybi/copy';

// The words on Waybi's pages. Anything the app or the store listings also say comes from packages/shared/src/waybi/copy
// (`npm run check:waybi-copy` fails on a copy anywhere else); only words that exist on the web alone live here.

export {
  WAYBI_SUBHEADLINE,
  WAYBI_SUPPORT_EMAIL,
  WAYBI_TAGLINE,
} from '@shared/waybi/copy';

/** The date the privacy policy last changed; change it with the policy's words. */
export const WAYBI_POLICY_DATE = 'December 22, 2026';

/** A run of text with **bold** names, as in the app's intro. */
export type Rich = RichText;

/** How Waybi works: the app's intro pages, without the levels page, which the web page shows as its own section. */
export const HOW_IT_WORKS: { art: WaybiArtId; title: string; body: Rich }[] =
  WAYBI_INTRO.filter((page) => page.id !== 'levels');

export const LEVELS_INTRO: Rich = WAYBI_LEVELS_INTRO;

const LEVEL_ART = {
  onMap: 'levelOnMap',
  arriveLeave: 'levelArriveLeave',
  nothing: 'levelHidden',
} as const;

/** What a circle can see, worded as the circle's settings in the app say it. */
export const LEVELS: { art: WaybiArtId; title: string; body: string }[] =
  WAYBI_LEVELS_SHOWN.map((level) => ({
    art: LEVEL_ART[level],
    title: WAYBI_LEVELS[level].title,
    body: WAYBI_LEVELS[level].body,
  }));
