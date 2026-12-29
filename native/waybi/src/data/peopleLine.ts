// How many people are in a circle, always counting you, so the map's list, the list its circle button opens and a
// circle's page say the same number (the map left you out until Dec 27, though its list ends with **You**).

/** "7 people", or "Just you" in a circle nobody has joined yet. */
export const peopleCount = (members: readonly unknown[]): string =>
  members.length <= 1 ? 'Just you' : `${members.length} people`;

/** The same with a name where there's room: "You and Ash", "7 people". */
export function peopleLine(members: readonly { uid: string; name: string | null }[], myUid: string): string {
  const other = members.length === 2 ? members.find((member) => member.uid !== myUid) : undefined;
  return other?.name ? `You and ${other.name}` : peopleCount(members);
}
