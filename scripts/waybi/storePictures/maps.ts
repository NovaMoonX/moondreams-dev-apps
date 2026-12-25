import type { Art, ArtNode } from '../../../packages/shared/src/waybi/art/index.ts';

// The maps in the store pictures, as drawings of the same kind as the app's (packages/shared/src/waybi/art), so
// `npm run check:drawings` holds them to the same rules: roads that show in light and dark, and no park on a road.
// Parks fill part of one block, set back from the roads around it. Every road runs off the edge or ends on another.

const road = (d: string, strokeWidth: number): ArtNode => ({
  kind: 'path',
  d,
  stroke: 'road',
  strokeWidth,
  fill: 'none',
});
const park = (x: number, y: number, width: number, height: number): ArtNode => ({
  kind: 'rect',
  x,
  y,
  width,
  height,
  rx: 14,
  fill: 'park',
});

/** Behind the people on the map screen; the sheet covers what is below 337. */
export const PHONE_MAP: Art = {
  about: 'A few streets with two parks, each inside its own block.',
  width: 390,
  height: 372,
  card: 'tint',
  nodes: [
    park(12, 102, 68, 52),
    park(262, 180, 54, 66),
    road('M-10 74 Q195 62 400 70', 8),
    road('M-10 268 Q195 254 400 262', 8),
    road('M94 -10 Q100 180 86 382', 8),
    road('M330 -10 Q326 180 340 382', 8),
    road('M-10 172 Q195 150 400 164', 16),
    road('M238 -10 Q230 170 248 382', 14),
  ],
};

/** The square map card in the App Store's search picture, with room beside each pin for its label. */
export const CARD_MAP: Art = {
  about: 'Two main streets meeting, a side street and one park in the corner block.',
  width: 400,
  height: 400,
  card: 'tint',
  nodes: [
    park(18, 30, 102, 128),
    road('M-10 302 Q200 294 410 304', 9),
    road('M146 -10 Q140 100 146 196', 14),
    road('M-10 204 Q200 186 410 198', 18),
  ],
};

export const STORE_MAPS = { PHONE_MAP, CARD_MAP } as const;
