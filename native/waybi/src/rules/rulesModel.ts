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

/** The version agreed to in a record (`waybi/rulesOk/{uid}`, or the phone's copy); 0 when there is none. */
export function agreedVersion(value: unknown): number {
  const version = typeof value === 'object' && value !== null ? (value as { version?: unknown }).version : null;
  return typeof version === 'number' && Number.isInteger(version) && version > 0 ? version : 0;
}

/**
 * What this phone knows of one person: the version saved on it and whether the server has had it, and the server's own,
 * undefined until it answers.
 */
export type Known = { saved: number; wasSent: boolean; server: number | undefined; isTimeUp: boolean };

/** The phone's copy, as it is kept. */
export const toSaved = (version: number, wasSent: boolean) => JSON.stringify({ version, wasSent });
export function fromSaved(text: string | null): Pick<Known, 'saved' | 'wasSent'> {
  try {
    const kept: unknown = JSON.parse(text ?? 'null');
    return { saved: agreedVersion(kept), wasSent: (kept as { wasSent?: unknown } | null)?.wasSent === true };
  } catch {
    return { saved: 0, wasSent: false };
  }
}

/**
 * Where someone stands. A yes saved on the phone is enough, so no signal never holds anyone up. With none, the server is
 * asked first, for a yes given on another phone; when it doesn't answer in time they are asked again, which costs a tap.
 * A yes the server had and has no more went with their account, so it no longer counts.
 */
export function rulesStep({ saved, wasSent, server, isTimeUp }: Known, version: number): RulesStep {
  if ((server ?? 0) >= version) return 'agreed';
  if (saved >= version && !(wasSent && server !== undefined)) return 'agreed';
  return server === undefined && !isTimeUp ? 'checking' : 'needed';
}

/** A yes this phone holds that never reached the server is sent again. */
export const shouldSendAgain = ({ saved, wasSent, server }: Known, version: number) =>
  saved >= version && !wasSent && server !== undefined && server < version;
