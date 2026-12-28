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
    version: '0.1.6',
    date: '2026-12-28',
    showModal: true,
    entries: [
      {
        emoji: '👀',
        title: 'What each circle sees',
        description: 'The circle button on the map shows what that circle sees of you, like Live or On a break.',
      },
      {
        emoji: '👋',
        title: "Someone's page",
        description: 'Tap someone on the map to see how fresh their spot is, how far away they are, and how to get there.',
      },
      {
        emoji: '☕',
        title: 'Clearer breaks',
        description: 'When someone takes a break with no end time, their circle sees "Taking a break" and no wrong date.',
      },
    ],
  },
  {
    version: '0.1.5',
    date: '2026-12-25',
    showModal: true,
    entries: [
      {
        emoji: '📍',
        title: 'Find yourself',
        description: "You're at the bottom of the people list on the map. Tap yourself to go to your spot.",
      },
      {
        emoji: '⬆️',
        title: 'Update in one tap',
        description: 'When Waybi needs an update, Update Waybi opens Google Play or TestFlight so you can get it.',
      },
      {
        emoji: '🌙',
        title: 'Better in dark mode',
        description: "Waybi's drawings look right in dark mode now, so each owl and each road is easy to see.",
      },
    ],
  },
  {
    version: '0.1.4',
    date: '2026-12-25',
    showModal: true,
    entries: [
      {
        emoji: '⚡',
        title: 'Live keeps going',
        description:
          'Live keeps going after you close Waybi, so your circle still sees you move. This works on Android for now.',
      },
      {
        emoji: '☕',
        title: 'A break from one circle',
        description:
          "Take a break from one circle for 1 hour, till morning or till you're back. Your other circles still see you as usual.",
      },
      {
        emoji: '🏡',
        title: 'Places',
        description:
          'Save places like Home and School, pick how big each one is, and add them to your circles. Nobody sees a place until you add it.',
      },
      {
        emoji: '📶',
        title: 'Kept with no signal',
        description:
          "A change you make with no signal is kept and sent when you're back online. Until then, the circle's page says what they still see.",
      },
      {
        emoji: '✨',
        title: 'Smaller touches',
        description:
          'Your photo on your pin, where each person is under their name, invite links that open Waybi, and Delete account with 14 days to change your mind.',
      },
    ],
  },
  {
    version: '0.1.3',
    date: '2026-12-22',
    showModal: true,
    entries: [
      {
        emoji: '🗺️',
        title: 'Your circle on a map',
        description:
          'Waybi opens on a map of the people who share their spot with you, with how long ago each one was seen. Open a spot in your own maps app to see what is around them.',
      },
      {
        emoji: '👋',
        title: 'Circles',
        description:
          'Start a circle and send your people the link or the six-character code, or join one with a code. You pick what each circle sees.',
      },
      {
        emoji: '⚡',
        title: 'Live',
        description:
          'Choose "Live" for a circle and they see you move on the map as it happens. It uses more battery, so it slows to every few minutes when your battery is low.',
      },
      {
        emoji: '📍',
        title: 'Sharing that keeps going',
        description:
          'If your phone stops Waybi in the background, your spot keeps updating. If location is turned off, Waybi pauses sharing, tells your circles why and shows how to turn it back on.',
      },
    ],
  },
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
