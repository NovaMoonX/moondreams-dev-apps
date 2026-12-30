import {
  WAYBI_APP_LABELS,
  WAYBI_PATHS,
  WAYBI_RULES_INTRO,
  WAYBI_SUBHEADLINE,
  WAYBI_TAGLINE,
} from '../../packages/shared/src/waybi/copy';

// The site's pages that must read without scripts: Google Play's privacy and deletion links, search engines and
// anyone with scripts off get the page's own words, not the site's empty app shell. scripts/prerenderPages.mjs
// renders each into dist/ after `vite build` (from src/prerender/waybiPages.tsx), firebase.json serves the file for
// its path, and `check:serving` holds both: the rewrite before the app's catch-all, and with --live, each page's
// words in the HTML the site returns.

export type PrerenderedPage = {
  path: string;
  /** Under dist/, served for `path` by a rewrite in firebase.json. */
  file: string;
  title: string;
  description: string;
  /** Words the page must contain, or the build fails. */
  mustSay: string[];
};

export const PRERENDERED_PAGES: PrerenderedPage[] = [
  {
    path: WAYBI_PATHS.home,
    file: 'prerendered/waybi.html',
    title: `Waybi: ${WAYBI_TAGLINE}`,
    description: WAYBI_SUBHEADLINE,
    mustSay: [WAYBI_TAGLINE, 'Privacy'],
  },
  {
    path: WAYBI_PATHS.privacy,
    file: 'prerendered/waybi-privacy.html',
    title: 'Waybi privacy policy',
    description: 'What Waybi collects, who sees it, and how to remove it.',
    mustSay: ['Privacy policy', 'What Waybi collects', 'Keeping and deleting'],
  },
  {
    path: WAYBI_PATHS.rules,
    file: 'prerendered/waybi-rules.html',
    title: "Waybi's rules",
    description: 'What everyone in Waybi agrees to, to keep it kind and safe.',
    mustSay: [WAYBI_RULES_INTRO, 'Keep it kind.', 'We read every report.'],
  },
  {
    path: WAYBI_PATHS.deleteAccount,
    file: 'prerendered/waybi-delete-account.html',
    title: 'Delete your Waybi account',
    description: 'How to delete your Waybi account and what is removed.',
    mustSay: [
      'Delete your account',
      WAYBI_APP_LABELS.deleteAccount,
      WAYBI_APP_LABELS.cancelDeletion,
    ],
  },
];
