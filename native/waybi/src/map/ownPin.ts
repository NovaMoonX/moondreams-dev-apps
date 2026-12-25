// Your own pin stays on top of everyone else's (Nova, Dec 25, on 0.1.4: "since updating the app, I don't see myself on
// the map"). Each map pin is a view annotation, drawn in the order it was added. A person's pin is made again whenever
// its look changes (`pinLook`: a spot turning to "Last seen", a slowed badge, the theme), and a pin made again is added
// last, so it was drawn over yours. Standing at the same spot, their bigger pin covered yours completely. Your pin is now
// made again whenever anyone's is, so it is always the last one added and always drawn on top.

/** The key of your own pin: it changes with the theme and with every other pin's look, so yours is re-added last. */
export function ownPinKey(pinsKey: string, otherLooks: readonly string[]): string {
  return `me${pinsKey}|${otherLooks.join(',')}`;
}
