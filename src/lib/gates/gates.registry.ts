import type { AppId } from '@lib/types/appCatalog';

import type { GateRollout } from './featureGates';

export interface FeatureGateEntry {
  id: string;
  appId: AppId;
  label: string;
  description: string;
  /** The rollout before the admin has set one; a feature already shipped to everyone stays `everyone`. */
  defaultRollout: GateRollout;
  /** The write the switch guards is refused by `isGateOpen` in `firestore.rules` too; `npm run check:gates` keeps the two in step. */
  isServerEnforced: boolean;
  /** A caution the admin reads before changing who has it, shown on its row and in its sheet; null when there is none. */
  warning: string | null;
}

/* Every switch the admin's Features tab offers. A switch stays while anyone is kept
   out of it; remove its entry (and the code reading it) only once it is on for
   everyone with no one kept out. */
export const FEATURE_GATES: FeatureGateEntry[] = [
  {
    id: 'archive',
    appId: 'a-list',
    label: 'Archive movies',
    description:
      'Someone kept out sees their archived movies back on the main list, with no Archive button. Everyone else can move a movie off the list with a reason and find it under Archived.',
    defaultRollout: 'everyone',
    isServerEnforced: false,
    warning: null,
  },
  {
    id: 'calendar-releases',
    appId: 'a-list',
    label: 'Release days on the calendar',
    description:
      'Someone kept out sees only what they planned on their calendar, with no setting for release days. Everyone else sees the day a watchlist movie opens outlined in gold, and can hide it in Membership settings.',
    defaultRollout: 'everyone',
    isServerEnforced: false,
    warning: null,
  },
  {
    id: 'friend-day-stars',
    appId: 'a-list',
    label: "Friends' days as stars",
    description:
      "Someone without it sees a small mark in the corner of a day when friends have plans. Someone with it sees that day's number inside a light purple star instead.",
    defaultRollout: 'off',
    isServerEnforced: false,
    warning: null,
  },
  {
    id: 'create-trips',
    appId: 'waypoint',
    label: 'Create trips',
    description:
      'Someone kept out sees the Create trip button locked. Trips they already made, and trips they join with a code or an invite, work as normal. Everyone else can start new trips.',
    defaultRollout: 'everyone',
    isServerEnforced: true,
    warning: null,
  },
  {
    id: 'easier-planning',
    appId: 'waypoint',
    label: 'Easier planning',
    description:
      "Someone kept out sees Waypoint as it is today. Everyone else sees the new planning screens as they arrive, starting with icons in place of Waypoint's own emoji.",
    defaultRollout: 'testing',
    isServerEnforced: false,
    warning: null,
  },
  {
    id: 'wallet-card',
    appId: 'waypoint',
    label: 'Wallet card',
    description:
      "Someone kept out sees no Wallet offer and no Add to Wallet in the trip menu. Everyone else can keep their trip on the phone's lock screen in Apple Wallet or Google Wallet.",
    defaultRollout: 'testing',
    isServerEnforced: false,
    warning: null,
  },
  {
    id: 'create-sales',
    appId: 'going-once',
    label: 'Start sales',
    description:
      'Someone kept out sees the Start a sale button locked. Sales they are already in work as normal. Everyone else can start new sales.',
    defaultRollout: 'everyone',
    isServerEnforced: true,
    warning: null,
  },
  {
    id: 'link-banks',
    appId: 'runway',
    label: 'Link banks',
    description:
      'Someone without it never sees a way to link a bank, and adds cards and accounts by hand as before. Someone with it can sign in at their bank through Plaid and bring in its accounts, balances and purchases.',
    defaultRollout: 'off',
    isServerEnforced: false,
    warning:
      "Runway is on Plaid's Trial plan: 10 bank sign-ins in total for everyone, and one removed never frees its slot. Give this to its one tester only, until full production access is set up.",
  },
  {
    id: 'amc-emails',
    appId: 'a-list',
    label: 'AMC emails',
    description:
      "Someone without it never sees a forwarding address, and anything sent to an old one is dropped. Someone with it gets a private address to forward AMC's emails to: each reservation goes on the calendar with its ticket, and each cancellation takes its showing off.",
    defaultRollout: 'off',
    isServerEnforced: true,
    warning:
      'An AMC email whose layout the reader does not know is sent to Gemini to read.',
  },
  {
    id: 'email-purchases',
    appId: 'runway',
    label: 'Purchases from email',
    description:
      "Someone without it never sees a forwarding address, and anything sent to an old one is dropped. Someone with it gets a private address to forward their bank's purchase alerts to, and each alert becomes a purchase in Runway within seconds.",
    defaultRollout: 'off',
    isServerEnforced: true,
    warning:
      'Each alert the patterns cannot read is sent to Claude (Anthropic) to read, and so is an email the person adds as a purchase. Give it to people who track purchases in Runway.',
  },
  {
    id: 'google-mail-and-drive',
    appId: 'helm',
    label: 'Gmail and Drive',
    description:
      'Someone kept out sees no Gmail or Drive switch on their Google account, and a connect link they already hold is refused. Someone with it can let the assistant look in their Gmail and Drive when a question needs it.',
    defaultRollout: 'testing',
    isServerEnforced: false,
    warning:
      'Google lets only the people on its test-user list connect these until the app passes its review.',
  },
  {
    id: 'helm-assistants',
    appId: 'helm',
    label: 'Connected assistants',
    description:
      "Someone kept out sees no Connected assistants in Helm's settings, and an assistant they connected earlier is turned away. Someone with it can connect Claude or Gemini to Helm, so that assistant can read their Helm and, if they allow it, add things to it.",
    defaultRollout: 'off',
    isServerEnforced: false,
    warning:
      "Whatever the assistant reads from Helm is sent to that company and handled under its own terms, outside Helm's private storage.",
  },
  {
    id: 'pepper',
    appId: 'pinch',
    label: 'Pepper',
    description:
      'Someone kept out talks to cooking mode with the set commands as before, heard on their device. Someone with it can say "Hey Pepper" and ask anything while they cook: Pepper answers in a natural voice, keeps notes and the shopping list, and looks up exact facts on the web.',
    defaultRollout: 'testing',
    isServerEnforced: false,
    warning:
      'Each question is sent to Deepgram to hear, to Claude to answer and to Google to speak, and each costs a little. Web lookups are capped at 50 a day per person.',
  },
  {
    id: 'pepper-edits',
    appId: 'pinch',
    label: 'Change a recipe with Pepper',
    description:
      'Someone without it edits recipes by hand as before. Someone with it can open a recipe, say or type what to change ("make it spicier", "swap the butter for olive oil"), and see Pepper\'s version in the recipe form, marked, before they save it.',
    defaultRollout: 'off',
    isServerEnforced: false,
    warning:
      'Each change asked for sends the recipe and the request to Claude to change, which may search the web for a link, and costs a little. Spoken requests are heard by Deepgram, or by the browser’s own recognition when that can’t start; Pinch keeps nothing that is spoken.',
  },
];

export function getAppFeatureGates(appId: string) {
  return FEATURE_GATES.filter((gate) => gate.appId === appId);
}
