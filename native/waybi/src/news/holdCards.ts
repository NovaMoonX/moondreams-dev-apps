import { createHold } from '@/arrivals/hold';

import { news } from './news';

/** Keeps the question about arrivals off this visit (src/arrivals/ask.ts); What's new has its own. */
export const arrivalsHold = createHold();

/** The person came for something else, or was just asked something bigger: no card shows on the map on this visit. */
export function holdCards(): void {
  arrivalsHold.hold();
  news.hold();
}
