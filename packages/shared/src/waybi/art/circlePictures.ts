import { owl, PIP } from './parts';
import type { Art, ArtNode, Paint } from './types';

// The ready-made pictures a circle can wear (owner, Dec 25: "Some default options to select from would be nice too").
// Each fills a 100 × 100 square that is shown cut to a circle, as small as 30 points on the map's circle button, so
// each has one bold shape and a ground of its own. The colours are fixed, the same in light and dark, as a photo's
// are. Pip's browns and amber stay the owl's alone.

const INK = '#463A5E';
const MIST = '#ECE8F3';
const WHITE = '#FFFFFF';

const ground = (fill: Paint): ArtNode => ({ kind: 'rect', x: 0, y: 0, width: 100, height: 100, fill });
const picture = (about: string, fill: Paint, nodes: ArtNode[]): Art => ({
  about,
  width: 100,
  height: 100,
  card: 'none',
  nodes: [ground(fill), ...nodes],
});
const balloon = (cx: number, cy: number, fill: Paint): ArtNode[] => [
  { kind: 'path', d: `M${cx} ${cy + 19} Q${(cx + 50) / 2} ${cy + 34} 50 86`, fill: 'none', stroke: INK, strokeWidth: 2.2 },
  { kind: 'ellipse', cx, cy, rx: 15.5, ry: 18.5, fill },
  { kind: 'path', d: `M${cx - 4} ${cy + 22.5} L${cx + 4} ${cy + 22.5} L${cx} ${cy + 17} Z`, fill },
  { kind: 'ellipse', cx: cx - 5.5, cy: cy - 7, rx: 3, ry: 4.6, fill: WHITE, opacity: 0.55 },
];

const PLUM_OWL = {
  ...PIP,
  feather: '#6B5A8E',
  wing: '#54457A',
  tuft: '#463A5E',
  face: '#E7E0F2',
  belly: '#F3EFF9',
  chest: '#9C8DBD',
} as const;

/** Every ready-made circle picture, in the order the picker shows them. The keys are what the database stores. */
export const CIRCLE_PICTURES = {
  pip: picture('Pip, on the dusk purple Pip always sits on.', PIP.backdrop, [owl(PIP, 'translate(2 0) scale(0.48)')]),
  nest: picture('A nest with three eggs, for a family.', '#CFE3D4', [
    { kind: 'ellipse', cx: 34, cy: 46, rx: 11.5, ry: 15, fill: WHITE },
    { kind: 'ellipse', cx: 66, cy: 46, rx: 11.5, ry: 15, fill: '#B4A8CC' },
    { kind: 'ellipse', cx: 50, cy: 42, rx: 12.5, ry: 16.5, fill: MIST },
    { kind: 'path', d: 'M14 52 Q50 64 86 52 Q84 84 50 84 Q16 84 14 52 Z', fill: INK },
    { kind: 'path', d: 'M10 58 L26 54 M90 58 L74 54 M13 49 L24 57 M87 49 L76 57', fill: 'none', stroke: INK, strokeWidth: 4, strokeLinecap: 'round' },
    { kind: 'path', d: 'M22 63 L44 70 M36 62 L60 71 M80 61 L56 70 M30 75 L52 79 M71 74 L50 79', fill: 'none', stroke: '#8E7FB0', strokeWidth: 3, strokeLinecap: 'round' },
  ]),
  pair: picture('Pip and a plum owl side by side under a heart, for two people.', '#F1D3DC', [
    owl(PIP, 'translate(1 28) scale(0.3)'),
    owl(PLUM_OWL, 'translate(39 28) scale(0.3)'),
    { kind: 'path', d: 'M50 31 C41 24 38 19 41 14.5 C44 11 48.5 12.5 50 17 C51.5 12.5 56 11 59 14.5 C62 19 59 24 50 31 Z', fill: '#B4506E' },
  ]),
  house: picture('A house with its door and a lit window, for people who live together.', '#F0DEC6', [
    { kind: 'rect', x: 65, y: 21, width: 9, height: 20, rx: 2, fill: INK },
    { kind: 'path', d: 'M50 17 L86 49 L14 49 Z', fill: INK, stroke: INK, strokeWidth: 5, strokeLinejoin: 'round' },
    { kind: 'rect', x: 23, y: 47, width: 54, height: 37, rx: 3, fill: WHITE },
    { kind: 'path', d: 'M32 84 L32 66 A8 8 0 0 1 48 66 L48 84 Z', fill: '#6B5A8E' },
    { kind: 'rect', x: 56, y: 57, width: 14, height: 14, rx: 2.5, fill: '#8FB6D3' },
  ]),
  balloons: picture('Three balloons, for friends.', '#BFDCEC', [
    ...balloon(29, 39, '#5FA482'),
    ...balloon(71, 39, '#DE7F99'),
    ...balloon(50, 30, '#6B5A8E'),
  ]),
  mountains: picture('Two peaks with snow, for a trip.', '#9CC3DD', [
    { kind: 'circle', cx: 26, cy: 27, r: 9, fill: WHITE },
    { kind: 'path', d: 'M34 86 L68 30 L104 86 Z', fill: '#54457A', stroke: '#54457A', strokeWidth: 4, strokeLinejoin: 'round' },
    { kind: 'path', d: 'M68 30 L56.5 49 L63 54 L69 48 L75 54 L80 48.5 Z', fill: WHITE, stroke: WHITE, strokeWidth: 3, strokeLinejoin: 'round' },
    { kind: 'path', d: 'M-6 88 L32 50 L70 88 Z', fill: '#7F9C8B', stroke: '#7F9C8B', strokeWidth: 4, strokeLinejoin: 'round' },
    { kind: 'rect', x: 0, y: 84, width: 100, height: 16, fill: '#5F7F6E' },
  ]),
  moon: picture('A crescent moon and stars, for night owls.', '#5B4B7D', [
    { kind: 'path', d: 'M59 16 A35 35 0 1 0 85 66 A29 29 0 0 1 59 16 Z', fill: '#EDE6FA', stroke: '#EDE6FA', strokeWidth: 2, strokeLinejoin: 'round' },
    { kind: 'path', d: 'M75 22 L77.8 30.2 L86 33 L77.8 35.8 L75 44 L72.2 35.8 L64 33 L72.2 30.2 Z', fill: WHITE },
    { kind: 'circle', cx: 71, cy: 55, r: 3, fill: WHITE },
  ]),
  sprout: picture('A sprout with two leaves, for anyone.', '#D8CFE8', [
    { kind: 'path', d: 'M50 80 Q50 60 50 46', fill: 'none', stroke: '#3F7D5E', strokeWidth: 6, strokeLinecap: 'round' },
    { kind: 'path', d: 'M50 52 C48 30 32 21 13 23 C14 43 28 55 50 52 Z', fill: '#4E9673' },
    { kind: 'path', d: 'M50 45 C50 25 64 15 86 16 C87 36 73 48 50 45 Z', fill: '#76B695' },
    { kind: 'path', d: 'M22 82 Q50 68 78 82 L78 100 L22 100 Z', fill: INK },
  ]),
} as const satisfies Record<string, Art>;

export type CirclePictureId = keyof typeof CIRCLE_PICTURES;
