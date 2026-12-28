// Reporting a person: the reasons and words of the approved drawings (Dec 28), and what such a report carries. It goes the
// way a problem does (outbox.ts, functions/src/apps/waybi/problemReports.ts) with nothing about the phone in it. Pure:
// `npm run reports:check` runs it.

export type PersonReason = 'words' | 'scared' | 'stranger' | 'other';

/** In the order the form lists them; the server keeps the same words (functions/src/apps/waybi/personReports.ts). */
export const REASONS: { reason: PersonReason; label: string }[] = [
  { reason: 'words', label: 'Their name, picture or words' },
  { reason: 'scared', label: 'They scare me or follow me' },
  { reason: 'stranger', label: 'I don’t know them' },
  { reason: 'other', label: 'Something else' },
];

export const reasonLabel = (reason: PersonReason): string => REASONS.find((each) => each.reason === reason)?.label ?? '';
export const isReason = (value: unknown): value is PersonReason => REASONS.some(({ reason }) => reason === value);

/** Who a report is about. The name is only for when the two share no circle any more: the server looks it up first. */
export type AboutPerson = { uid: string; name: string | null; reason: PersonReason };

/** What stands in for the words of a report about a person in **Your reports**: no name, in case someone else looks. */
export const ABOUT_A_PERSON = 'About a person';

const them = (name: string | null) => name?.trim() || 'this person';
const possessive = (name: string | null) => (name?.trim() ? `${name.trim()}’s` : 'Their');

/** Everything in the report, a row each, for its own **What’s sent**. */
export const personSentRows = (
  from: string | null,
  name: string | null,
  reason: PersonReason | null,
  hasWords: boolean,
): { label: string; value: string }[] => [
  { label: 'From', value: from ?? 'You' },
  { label: 'About', value: name?.trim() || 'This person' },
  { label: 'What’s wrong', value: reason === null ? 'What you pick' : reasonLabel(reason) },
  { label: 'Your words', value: hasWords ? 'As you typed them' : 'None yet' },
  { label: `${possessive(name)} name and picture`, value: 'As they are now' },
];

export const personLeftOut = (name: string | null) =>
  `Waybi doesn’t add where you are, where ${them(name)} is, or who else is in your circles.`;

export const reportTitle = (name: string | null) => `Report ${them(name)}`;
export const notToldLine = (name: string | null) => `We don’t tell ${them(name)}.`;
export const blockTooLabel = (name: string | null) => `Block ${them(name)} too`;

/** Where the report just made is: with Waybi, on its way, waiting for a signal, or turned away for good. */
export type Arrival = 'here' | 'sending' | 'waiting' | 'stuck';

/** The screen after Send. It says thanks only once the server has the report. */
export const AFTER_SEND: Record<Arrival, { title: string; body: string }> = {
  here: {
    title: 'Thanks. We got it.',
    body: 'We read every report, most within a day. You can see yours in **Your reports**.',
  },
  sending: { title: 'It’s on its way', body: 'Your report is saved on your phone. You can see it in **Your reports**.' },
  waiting: {
    title: 'It goes out when you’re back online',
    body: 'Your report is saved on your phone. You can see it in **Your reports**.',
  },
  stuck: { title: 'It didn’t go out', body: 'It’s still on your phone. Try again from **Your reports**.' },
};
/** Send turned away because the person reported deleted their account. It says what Waybi can still do, not that it's over. */
export const PERSON_GONE = {
  title: 'They deleted their Waybi account',
  description: (email: string) =>
    `So we can’t take a report about them in the app. If something serious happened, write to us at ${email}.`,
  button: 'Email us',
};
export const DANGER_LINE = 'In danger right now? Call 911 or your local emergency number.';
