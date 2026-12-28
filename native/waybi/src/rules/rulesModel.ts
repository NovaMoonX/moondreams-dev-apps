// Waybi's rules in the app: what each step shows and when the phone may go on. Pure, with no imports, so
// scripts/checkRules.mjs runs it (`npm run rules:check`). The full words are the shared copy's, at /waybi/rules.

/** `checking`: signed in, and not known yet whether they agreed. */
export type RulesStep = 'checking' | 'needed' | 'agreed';

export type RulesIcon = 'spot' | 'shield' | 'heart' | 'person';

/** The rules screen's points, as in the drawing approved on Dec 28. */
export const RULE_POINTS: { icon: RulesIcon; text: string }[] = [
  { icon: 'spot', text: 'Share your own spot. Never trick or push anyone into sharing theirs.' },
  { icon: 'shield', text: 'Never use Waybi to follow, scare or control someone.' },
  { icon: 'heart', text: 'Keep names, pictures and words kind. Nothing hateful, sexual or violent.' },
  { icon: 'person', text: 'Be yourself, and be 13 or older.' },
];

/** The version agreed to in a stored record (`waybi/rulesOk/{uid}`) or a saved number; 0 when there is none. */
export function agreedVersion(value: unknown): number {
  const version = typeof value === 'object' && value !== null ? (value as { version?: unknown }).version : value;
  const number = typeof version === 'string' ? Number(version) : version;
  return typeof number === 'number' && Number.isInteger(number) && number > 0 ? number : 0;
}

/** What this phone knows of one person: the version saved on it, and the server's, undefined until it answers. */
export type Known = { saved: number; server: number | undefined; isTimeUp: boolean };

/**
 * Where someone stands. A yes saved on the phone is enough, so no signal never holds anyone up. With none, the server is
 * asked first, for a yes given on another phone; when it doesn't answer in time they are asked again, which costs a tap.
 */
export function rulesStep({ saved, server, isTimeUp }: Known, version: number): RulesStep {
  if (saved >= version || (server ?? 0) >= version) return 'agreed';
  return server === undefined && !isTimeUp ? 'checking' : 'needed';
}

/** A yes this phone holds that never reached the server is sent again. */
export const shouldSendAgain = ({ saved, server }: Known, version: number) =>
  saved >= version && server !== undefined && server < version;
