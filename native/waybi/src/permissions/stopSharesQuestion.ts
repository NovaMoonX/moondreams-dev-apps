// The question "I only want to see my people" asks when one-to-one shares are still running (src/permissions/
// useWatchOnlyChoice.ts). Kept apart from the screen, with no imports, so scripts/checkStopSharesQuestion.mjs can run it.

/** A running share: the viewer's name and when it ends, as the clock shows it ("4:30 PM"). */
type Share = { name: string; untilText: string };

/** The names in "Sam", "Sam and Ana", "Sam, Ana and Lee". */
export function namesList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The question asked when one-to-one shares are running, or null when none are. */
export function stopSharesQuestion(shares: Share[]): { title: string; message: string } | null {
  if (shares.length === 0) return null;
  const names = namesList(shares.map((share) => share.name));
  const message =
    shares.length === 1
      ? `You're sharing your location with ${names} until ${shares[0].untilText}. Your circles see you as Hidden either way.`
      : `You're sharing your location with ${names}. Your circles see you as Hidden either way.`;
  return { title: `Stop sharing with ${names} too?`, message };
}

