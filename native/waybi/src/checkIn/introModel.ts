// The words before someone's first ask (Nova, Dec 31, on Check in: "The first time user clicks it, a modal should
// appear to pretty much give you like a quick briefing of how the feature works and what it is"). Pure, so
// scripts/checkCheckIns.mjs runs it.

/** What a tap on **Check in** does: explains first until it was explained on this phone, an unread answer included. */
export const checkInTap = (explained: boolean | null): 'explain' | 'ask' => (explained === true ? 'ask' : 'explain');

export type IntroPoint = { icon: 'notified' | 'answer' | 'same'; text: string };

/** Three facts: who hears of it, what they can answer, and that asking alone shows nothing more. */
export const checkInPoints = (name: string): IntroPoint[] => [
  { icon: 'notified', text: `${name} is notified that you're asking how they are.` },
  { icon: 'answer', text: "They can say they're OK, or go Live with only you for 1 hour." },
  { icon: 'same', text: 'Until they answer, you see the same as now.' },
];
