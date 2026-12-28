// What's new, one release per app version, newest first (docs/conventions/mobile-release.md "Telling people what changed").
// The PR that bumps the version adds its entry, drawn from BETA_UPDATE_NOTES.txt, at most five; the release run stops
// a new version without one. The map's card names the first entry, so the biggest thing goes first. `whoSeesYou` says in
// one true line what changed in what others see of the person (docs/conventions/telling-people.md).
// Kept free of React Native imports: the release check loads it in Node.
import type { WhatsNewEntry as Entry, WhatsNewRelease as Release } from '@shared/whatsNew';

/** The picture beside an entry on the What's new page (src/app/whats-new.tsx draws each one). */
export type NewsIcon =
  | 'break'
  | 'dark'
  | 'eye'
  | 'live'
  | 'map'
  | 'offline'
  | 'people'
  | 'pin'
  | 'place'
  | 'sparkles'
  | 'update';
export type WhatsNewEntry = Entry<NewsIcon>;
export type WhatsNewRelease = Release<NewsIcon>;

export const WHATS_NEW: WhatsNewRelease[] = [
  {
    version: '0.1.7',
    date: '2026-12-28',
    showModal: true,
    whoSeesYou:
      "People in your circles can now choose to be notified when you arrive at or leave a place you share with them. You can turn that off for any place, and they won't be told.",
    entries: [
      {
        emoji: '🔔',
        icon: 'place',
        title: 'Know when they get there',
        description: "On someone's page, tap Alerts to be notified when they arrive at or leave a place your circle saved.",
      },
      {
        emoji: '🦉',
        icon: 'people',
        title: 'A picture for each circle',
        description: 'If you made a circle, pick one of the owls or use a photo of your own for it.',
      },
      {
        emoji: '🖼️',
        icon: 'pin',
        title: 'Photos everywhere',
        description: "A person's photo shows on their pin, in a circle's list, when you join, and on Your account.",
      },
      {
        emoji: '☕',
        icon: 'break',
        title: 'A break while you update',
        description: 'When Waybi needs an update, you can take a break from all your circles right from that screen.',
      },
      {
        emoji: '✨',
        icon: 'sparkles',
        title: "What's new",
        description: "After an update, a small card on the map names what's new. It's always on Your account too.",
      },
    ],
  },
  {
    version: '0.1.6',
    date: '2026-12-28',
    showModal: true,
    whoSeesYou: 'Nothing new is shared about you in this update.',
    entries: [
      {
        emoji: '👀',
        icon: 'map',
        title: 'What each circle sees',
        description: 'The circle button on the map shows what that circle sees of you, like Live or On a break.',
      },
      {
        emoji: '👋',
        icon: 'people',
        title: "Someone's page",
        description: 'Tap someone on the map to see how fresh their spot is, how far away they are, and how to get there.',
      },
      {
        emoji: '☕',
        icon: 'break',
        title: 'Clearer breaks',
        description: 'When someone takes a break with no end time, their circle sees "Taking a break" and no wrong date.',
      },
    ],
  },
  {
    version: '0.1.5',
    date: '2026-12-25',
    showModal: true,
    whoSeesYou: 'Nothing new is shared about you in this update.',
    entries: [
      {
        emoji: '📍',
        icon: 'pin',
        title: 'Find yourself',
        description: "You're at the bottom of the people list on the map. Tap yourself to go to your spot.",
      },
      {
        emoji: '⬆️',
        icon: 'update',
        title: 'Update in one tap',
        description: 'When Waybi needs an update, tap "Update Waybi" to go to Google Play or TestFlight and get it.',
      },
      {
        emoji: '🌙',
        icon: 'dark',
        title: 'Better in dark mode',
        description: "Waybi's drawings look right in dark mode now, so each owl and each road is easy to see.",
      },
    ],
  },
  {
    version: '0.1.4',
    date: '2026-12-25',
    showModal: true,
    whoSeesYou: 'On Android, circles you share Live with keep seeing you move after you close Waybi.',
    entries: [
      {
        emoji: '⚡',
        icon: 'live',
        title: 'Live keeps going',
        description:
          'Live keeps going after you close Waybi, so your circle still sees you move. This works on Android for now.',
      },
      {
        emoji: '☕',
        icon: 'break',
        title: 'A break from one circle',
        description:
          "Take a break from one circle for 1 hour, till morning or till you're back. Your other circles still see you as usual.",
        open: { label: 'See your circles', href: '/circles' },
      },
      {
        emoji: '🏡',
        icon: 'place',
        title: 'Places',
        description:
          'Save places like Home and School, pick how big each one is, and add them to your circles. Nobody sees a place until you add it.',
      },
      {
        emoji: '📶',
        icon: 'offline',
        title: 'Kept with no signal',
        description:
          "A change you make with no signal is kept and sent when you're back online. Until then, the circle's page says what they still see.",
      },
      {
        emoji: '✨',
        icon: 'sparkles',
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
        icon: 'map',
        title: 'Your circle on a map',
        description:
          'Waybi opens on a map of the people who share their spot with you, with how long ago each one was seen. Open a spot in your own maps app to see what is around them.',
      },
      {
        emoji: '👋',
        icon: 'people',
        title: 'Circles',
        description:
          'Start a circle and send your people the link or the six-character code, or join one with a code. You pick what each circle sees.',
      },
      {
        emoji: '⚡',
        icon: 'live',
        title: 'Live',
        description:
          'Choose "Live" for a circle and they see you move on the map as it happens. It uses more battery, so it slows to every few minutes when your battery is low.',
      },
      {
        emoji: '📍',
        icon: 'pin',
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
        icon: 'sparkles',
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
        icon: 'sparkles',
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
        icon: 'sparkles',
        title: 'Waybi is here',
        description:
          'Sign in with Apple or Google and try the first look at sharing where you are with the people you pick.',
      },
    ],
  },
];
