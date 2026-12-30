// The words on the last step of adding a place from where someone is now (src/app/places/from-spot.tsx). Pure, so
// scripts/checkAlerts.mjs runs it with Node.

/** What adding it does, said before it's done: who sees it, and that the person is notified. */
export const fromSpotLine = (person: string, circle: string, place: string, hasAddress: boolean) =>
  `Everyone in **${circle}** sees **${place}** and ${hasAddress ? 'its address' : 'where it is'}, and can choose to be notified there. ${person} is notified that you added it.`;

/**
 * What to say when the server refuses it (placeFromSpot.ts `SpotPlaceRefusal`), or null to say it couldn't be saved.
 * Hidden, a break and a block all come back as `not-seen`, so these words can't tell them apart either.
 */
export function refusalLine(
  reason: unknown,
  person: string,
  circle: string,
  most: { inCircle: number; own: number },
): string | null {
  switch (reason) {
    case 'not-seen':
      return `You can't see where ${person} is right now, so this wasn't added.`;
    case 'not-there':
      return `${person} isn't there now, so this wasn't added. If you moved the pin, move it closer to them.`;
    case 'circle-full':
      return `${circle} has ${most.inCircle} places, the most a circle can hold.`;
    case 'too-many':
      return `You have ${most.own} places, the most Waybi keeps for one person. Remove one to add another.`;
    default:
      return null;
  }
}
