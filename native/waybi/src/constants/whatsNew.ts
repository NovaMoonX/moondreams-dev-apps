// What's new, one release per app version, newest first (docs/conventions/mobile-release.md "Telling people what changed").
// The PR that bumps the version adds its entry, drawn from BETA_UPDATE_NOTES.txt, at most five; the release run stops
// a new version without one. Kept free of React Native imports: the release check loads it in Node.
export type WhatsNewEntry = {
  emoji: string;
  title: string;
  description: string;
};
export type WhatsNewRelease = {
  version: string;
  date: string;
  showModal: boolean;
  entries: WhatsNewEntry[];
};

export const WHATS_NEW: WhatsNewRelease[] = [
  {
    version: '0.1.2',
    date: '2026-12-22',
    showModal: false,
    entries: [
      {
        emoji: '🦉',
        title: 'A proper welcome',
        description:
          "Opening Waybi for the first time starts with Pip's welcome, and signing back in by phone always lands on Home.",
      },
    ],
  },
  {
    version: '0.1.1',
    date: '2026-12-21',
    showModal: false,
    entries: [
      {
        emoji: '🛠️',
        title: 'Fixes',
        description:
          'Questions like "Sign out?" open every time, a way in you add shows on "Your account" right away, and a phone number finishes by itself when your phone reads the text.',
      },
    ],
  },
  {
    version: '0.1.0',
    date: '2026-12-20',
    showModal: false,
    entries: [
      {
        emoji: '🦉',
        title: 'Waybi is here',
        description:
          'Sign in with Apple or Google and try the first look at sharing where you are with the people you pick.',
      },
    ],
  },
];
