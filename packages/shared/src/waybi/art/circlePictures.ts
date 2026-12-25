import { owl, type OwlColours, PIP } from './parts';
import type { Art, ArtNode, Paint } from './types';

// The ready-made pictures a circle can wear, one for each kind of circle people make (owner, Dec 25: "a circle for a
// couple, for a family, for a friend group, a work group"), and Pip for any other. None says who is in a family or a
// couple. Each fills a 100 × 100 square that is shown cut to a circle, as small as 34 points on the map's circle
// button, so each has one bold shape and a ground of its own. The colours are fixed, the same in light and dark, as a
// photo's are. Pip's browns and amber stay the owl's alone. Shapes that meet are drawn one behind the other, never
// edge to edge, so no gap or spill shows when a picture is large.

const INK = '#463A5E';
const PLUM = '#6B5A8E';
const DUSK = '#5B4B7D';
const LILAC = '#B4A8CC';
const MIST = '#ECE8F3';
const WHITE = '#FFFFFF';
const ROSE = '#DE7F99';
const GRASS = '#5F8F73';

const ground = (fill: Paint): ArtNode => ({ kind: 'rect', x: 0, y: 0, width: 100, height: 100, fill });
const picture = (about: string, fill: Paint, nodes: ArtNode[]): Art => ({
  about,
  width: 100,
  height: 100,
  card: 'none',
  nodes: [ground(fill), ...nodes],
});
const line = (d: string, stroke: Paint, strokeWidth: number): ArtNode => ({
  kind: 'path',
  d,
  fill: 'none',
  stroke,
  strokeWidth,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
});

/** Pip's friends: the same owl in other feathers, so nobody is the small one or the grown-up. */
const PLUM_OWL: OwlColours = {
  ...PIP,
  feather: PLUM,
  wing: '#54457A',
  tuft: INK,
  face: '#E7E0F2',
  belly: '#F3EFF9',
  chest: '#9C8DBD',
};
const SAGE_OWL: OwlColours = {
  ...PIP,
  feather: '#5E8F86',
  wing: '#477269',
  tuft: '#3A5F57',
  face: '#DCEBE6',
  belly: '#EDF5F2',
  chest: '#8DB3AB',
};

/** The owl with its ears a touch lower, so they meet the head: this large, the canvas's small gap under them shows. */
const EARS = ['M61 60 Q53 28 81 44 Z', 'M139 60 Q147 28 119 44 Z'] as const;
const settledOwl = (colours: OwlColours, transform: string) => owl(colours, transform, EARS);

/** A mug around (0, 0) with its handle on the left; `flip` puts it on the right. */
const mug = (transform: string, body: Paint, band: Paint, flip = 1): ArtNode => ({
  kind: 'group',
  transform,
  children: [
    line(`M${-10 * flip} -8 L${-17 * flip} -8 Q${-23 * flip} -8 ${-23 * flip} -1 Q${-23 * flip} 7 ${-15 * flip} 7 L${-10 * flip} 7`, body, 5),
    { kind: 'rect', x: -14, y: -18, width: 28, height: 36, rx: 6, fill: body },
    { kind: 'rect', x: -14, y: -4, width: 28, height: 9, fill: band },
  ],
});

/** A balloon with its string running down to the knot at (50, 82). */
const balloonString = (cx: number, cy: number): ArtNode => line(`M${cx} ${cy + 17} Q${(cx * 2 + 50) / 3} ${cy + 32} 50 82`, INK, 2.4);
const balloon = (cx: number, cy: number, fill: Paint): ArtNode[] => [
  { kind: 'path', d: `M${cx} ${cy + 14} L${cx + 4} ${cy + 21} L${cx - 4} ${cy + 21} Z`, fill, stroke: fill, strokeWidth: 1.5, strokeLinejoin: 'round' },
  { kind: 'ellipse', cx, cy, rx: 14, ry: 17, fill },
  { kind: 'ellipse', cx: cx - 5, cy: cy - 6, rx: 2.8, ry: 4.4, fill: WHITE, opacity: 0.6 },
];

/** Every ready-made circle picture, in the order the picker shows them. The keys are what the database stores. */
export const CIRCLE_PICTURES = {
  pair: picture('Two owls side by side under a heart, for a couple or any two people.', '#F1D3DC', [
    settledOwl(PIP, 'translate(-2.5 27) scale(0.31)'),
    settledOwl(PLUM_OWL, 'translate(40.5 27) scale(0.31)'),
    { kind: 'path', d: 'M50 31 C41 24.5 36 20 36 14.5 A7 7 0 0 1 50 14.5 A7 7 0 0 1 64 14.5 C64 20 59 24.5 50 31 Z', fill: '#B4506E' },
  ]),
  family: picture('Three owls of one size together in a nest, for a family of any kind.', '#CFE3D4', [
    settledOwl(PLUM_OWL, 'translate(-6 17) scale(0.27)'),
    settledOwl(SAGE_OWL, 'translate(52 17) scale(0.27)'),
    settledOwl(PIP, 'translate(23 15) scale(0.27)'),
    { kind: 'path', d: 'M11 60 Q50 73 89 60 Q86 90 50 90 Q14 90 11 60 Z', fill: INK },
    line('M6 58 Q50 72 94 58', INK, 6),
    line('M20 71 L40 76 M62 71 L46 82 M80 70 L68 74 M31 81 L38 83 M73 78 L57 85', '#9484B8', 3),
  ]),
  friends: picture('Two mugs raised together, for friends.', '#BFDCEC', [
    mug('translate(33.8 58) rotate(14)', WHITE, ROSE),
    mug('translate(66.2 58) rotate(-14)', PLUM, LILAC, -1),
    line('M50 31 L50 21 M40 33 L34 25 M60 33 L66 25', INK, 4),
  ]),
  home: picture('A house with its door and a lit window, for people who live together.', '#F0DEC6', [
    { kind: 'rect', x: 64, y: 22, width: 10, height: 26, rx: 2, fill: PLUM },
    { kind: 'rect', x: 24, y: 44, width: 52, height: 42, fill: WHITE },
    { kind: 'path', d: 'M50 18 L86 49 L14 49 Z', fill: INK, stroke: INK, strokeWidth: 6, strokeLinejoin: 'round' },
    { kind: 'path', d: 'M32 86 L32 69 A8 8 0 0 1 48 69 L48 86 Z', fill: PLUM },
    { kind: 'rect', x: 55, y: 60, width: 14, height: 14, rx: 2.5, fill: '#7FB0D0' },
    { kind: 'rect', x: 0, y: 83, width: 100, height: 17, fill: '#8DB39A' },
  ]),
  work: picture('A briefcase, for people who work together.', DUSK, [
    line('M37 42 L37 33 Q37 27 43 27 L57 27 Q63 27 63 33 L63 42', LILAC, 5.5),
    { kind: 'rect', x: 17, y: 37, width: 66, height: 43, rx: 7, fill: '#C3B8DA' },
    { kind: 'path', d: 'M24 37 L76 37 A7 7 0 0 1 83 44 L83 53 Q50 66 17 53 L17 44 A7 7 0 0 1 24 37 Z', fill: MIST },
    { kind: 'rect', x: 44, y: 54, width: 12, height: 13, rx: 3, fill: INK },
  ]),
  school: picture('A graduation cap with its tassel, for people from school or college.', '#9ED0C4', [
    { kind: 'path', d: 'M28 46 L28 67 Q50 82 72 67 L72 46 Z', fill: PLUM, stroke: PLUM, strokeWidth: 3, strokeLinejoin: 'round' },
    { kind: 'path', d: 'M50 24 L89 42 L50 60 L11 42 Z', fill: INK, stroke: INK, strokeWidth: 4, strokeLinejoin: 'round' },
    line('M50 42 L82 46 L82 66', WHITE, 3),
    { kind: 'rect', x: 78, y: 63, width: 8, height: 13, rx: 2.5, fill: WHITE },
    { kind: 'circle', cx: 50, cy: 42, r: 3.5, fill: WHITE },
  ]),
  team: picture('A soccer ball on the grass, for a team or a sports club.', GRASS, [
    { kind: 'circle', cx: 50, cy: 50, r: 31.5, fill: WHITE, stroke: INK, strokeWidth: 2.5 },
    {
      kind: 'path',
      // The pattern of a real ball seen straight on, worked out from its twelve patches.
      d: 'M50 39.4 L60.1 46.7 L56.3 58.6 L43.7 58.6 L39.9 46.7 Z M50 28.7 L60.1 25.4 L56.3 20.1 A30.5 30.5 0 0 0 43.7 20.1 L39.9 25.4 Z M70.2 43.4 L76.5 52 L80.4 46.7 A30.5 30.5 0 0 0 76.5 34.8 L70.2 32.8 Z M62.5 67.2 L56.3 75.8 L62.5 77.9 A30.5 30.5 0 0 0 72.6 70.5 L72.6 63.9 Z M37.5 67.2 L27.4 63.9 L27.4 70.5 A30.5 30.5 0 0 0 37.5 77.9 L43.7 75.8 Z M29.8 43.4 L29.8 32.8 L23.5 34.8 A30.5 30.5 0 0 0 19.6 46.7 L23.5 52 Z',
      fill: INK,
      stroke: INK,
      strokeWidth: 1.5,
      strokeLinejoin: 'round',
    },
    line(
      'M50 39.4 L50 28.7 M60.1 25.4 L70.2 32.8 M60.1 46.7 L70.2 43.4 M76.5 52 L72.6 63.9 M56.3 58.6 L62.5 67.2 M56.3 75.8 L43.7 75.8 M43.7 58.6 L37.5 67.2 M27.4 63.9 L23.5 52 M39.9 46.7 L29.8 43.4 M29.8 32.8 L39.9 25.4',
      INK,
      2,
    ),
  ]),
  trip: picture('A road running to the mountains, for a trip.', '#9CC3DD', [
    { kind: 'circle', cx: 25, cy: 28, r: 9, fill: WHITE },
    { kind: 'path', d: 'M30 78 L64 25 L98 78 Z', fill: DUSK, stroke: DUSK, strokeWidth: 4, strokeLinejoin: 'round' },
    { kind: 'path', d: 'M64 25 L51.2 45 L58 50 L64 44.5 L70 50 L76.8 45 Z', fill: WHITE, stroke: WHITE, strokeWidth: 4, strokeLinejoin: 'round' },
    { kind: 'path', d: 'M-6 78 L30 46 L66 78 Z', fill: '#7F9C8B', stroke: '#7F9C8B', strokeWidth: 4, strokeLinejoin: 'round' },
    { kind: 'rect', x: 0, y: 68, width: 100, height: 32, fill: GRASS },
    { kind: 'path', d: 'M46 68 L54 68 L70 100 L30 100 Z', fill: INK },
    line('M50 74 L50 78 M50 85 L50 92', WHITE, 3),
  ]),
  party: picture('Three balloons tied together, for a party or any big day.', '#D8CFE8', [
    balloonString(22, 42),
    balloonString(78, 42),
    balloonString(50, 28),
    ...balloon(22, 42, '#4E9673'),
    ...balloon(78, 42, ROSE),
    ...balloon(50, 28, PLUM),
    { kind: 'path', d: 'M50 82 L39 76 L39 88 Z M50 82 L61 76 L61 88 Z', fill: '#B4506E', stroke: '#B4506E', strokeWidth: 3, strokeLinejoin: 'round' },
    { kind: 'circle', cx: 50, cy: 82, r: 3.6, fill: INK },
  ]),
  pip: picture('Pip, on the dusk purple Pip always sits on, for any other circle.', PIP.backdrop, [settledOwl(PIP, 'translate(2 0) scale(0.48)')]),
} as const satisfies Record<string, Art>;

export type CirclePictureId = keyof typeof CIRCLE_PICTURES;
