import { owl, owlLayers, type OwlColours, PIP } from './parts';
import type { Art, ArtNode, Paint } from './types';

// The ready-made pictures a circle can wear, for the kinds of circle people make (owner, Dec 25: "a circle for a couple,
// for a family, for a friend group, a work group"), with an owl in every one, as Waybi draws people ("I want all of them
// to involve owls"), and Pip for any other. Each fills a 100 × 100 square that is shown cut to a circle, as small as 34
// points on the map's circle button, so each has its own arrangement and ground. The colours are fixed, the same in
// light and dark, as a photo's are. Shapes that meet are drawn one behind the other, never edge to edge, so no gap or
// spill shows when a picture is large.

const INK = '#463A5E';
const PLUM = '#6B5A8E';
const DUSK = '#5B4B7D';
const LILAC = '#B4A8CC';
const MIST = '#ECE8F3';
const WHITE = '#FFFFFF';
const GRASS = '#5F8F73';
const BERRY = '#B4506E';
const LAWN = '#8DB39A';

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

/** Pip's friends: the same owl in other feathers. */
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

const ROSE_OWL: OwlColours = {
  ...PIP,
  feather: '#C9768F',
  wing: '#AD5C76',
  tuft: '#94495F',
  face: '#F7DDE5',
  belly: '#FCEFF3',
  chest: '#DDA0B2',
};
const BLUE_OWL: OwlColours = {
  ...PIP,
  feather: '#5E88AE',
  wing: '#486E92',
  tuft: '#3A5A7A',
  face: '#DCE8F2',
  belly: '#EEF4F9',
  chest: '#8FB0CC',
};

/** Ears a touch lower than the canvas's, so they meet the head: this large, the small gap under them shows. */
const EARS = ['M61 60 Q53 28 81 44 Z', 'M139 60 Q147 28 119 44 Z'] as const;

/** Puts an owl's 200 × 200 box down with the middle of its body at (x, y), leaning `turn` degrees. */
const owlSpot = (x: number, y: number, scale: number, turn = 0) =>
  `translate(${x} ${y}) rotate(${turn}) scale(${scale}) translate(-100 -112)`;
const owlAt = (colours: OwlColours, x: number, y: number, scale: number, turn = 0): ArtNode =>
  owl(colours, owlSpot(x, y, scale, turn), EARS);

/** An owl asleep: closed eyes over its open ones. */
const sleeperAt = (colours: OwlColours, x: number, y: number, scale: number): ArtNode => ({
  kind: 'group',
  transform: owlSpot(x, y, scale),
  children: [
    owl(colours, undefined, EARS),
    { kind: 'circle', cx: 78, cy: 90, r: 18, fill: colours.face },
    { kind: 'circle', cx: 122, cy: 90, r: 18, fill: colours.face },
    line('M66 90 Q78 101 90 90 M110 90 Q122 101 134 90', INK, 5),
  ],
});

const SLEEVE = '#9C4460';
/**
 * An owl wearing a jersey, with `number` drawn on it (owner, Dec 25: "so that the owl actually looks like it's wearing the
 * jersey"): the shirt follows the body, the sleeves go over the wings, and the face sits in the collar.
 */
const playerAt = (colours: OwlColours, x: number, y: number, scale: number, number: string): ArtNode => {
  const { ears, body, wings, face } = owlLayers(colours, EARS);
  return {
    kind: 'group',
    transform: owlSpot(x, y, scale),
    children: [
      ...ears,
      ...body,
      { kind: 'path', d: 'M38.6 104 A62 70 0 0 0 61 166.5 Q100 181 139 166.5 A62 70 0 0 0 161.4 104 Z', fill: BERRY },
      line('M61 163.5 Q100 178 139 163.5', WHITE, 6),
      ...wings,
      { kind: 'path', d: 'M31.5 136 A16.5 42 0 0 1 64.5 136 Z', fill: SLEEVE },
      { kind: 'path', d: 'M168.5 136 A16.5 42 0 0 0 135.5 136 Z', fill: SLEEVE },
      line('M34 136 L62 136 M166 136 L138 136', WHITE, 6),
      line('M52 100 A29 29 0 0 0 100 110 A29 29 0 0 0 148 100', WHITE, 7),
      ...face,
      line(number, WHITE, 8),
    ],
  };
};

/** A lit window, and the sill in front of whoever is in it. */
const windowAt = (x: number, y: number): ArtNode => ({ kind: 'rect', x, y, width: 27, height: 24, rx: 2, fill: '#F8E9B8' });
const sillAt = (x: number, y: number): ArtNode => ({ kind: 'rect', x, y, width: 30, height: 2.6, rx: 1.3, fill: LILAC });

/** Every ready-made circle picture, in the order the picker shows them. The keys are what the database stores. */
export const CIRCLE_PICTURES = {
  pair: picture('Two owls side by side under a heart, for a couple or any two people.', '#F1D3DC', [
    owlAt(PIP, 28.5, 61.72, 0.31),
    owlAt(PLUM_OWL, 71.5, 61.72, 0.31),
    { kind: 'path', d: 'M50 31 C41 24.5 36 20 36 14.5 A7 7 0 0 1 50 14.5 A7 7 0 0 1 64 14.5 C64 20 59 24.5 50 31 Z', fill: BERRY },
  ]),
  family: picture('Three owls of one size together in a nest, for a family of any kind.', '#CFE3D4', [
    owlAt(PLUM_OWL, 21, 47.24, 0.27),
    owlAt(SAGE_OWL, 79, 47.24, 0.27),
    owlAt(PIP, 50, 45.24, 0.27),
    { kind: 'path', d: 'M11 60 Q50 73 89 60 Q86 90 50 90 Q14 90 11 60 Z', fill: INK },
    line('M6 58 Q50 72 94 58', INK, 6),
    line('M20 71 L40 76 M62 71 L46 82 M80 70 L68 74 M31 81 L38 83 M73 78 L57 85', '#9484B8', 3),
  ]),
  parents: picture('A big owl with two small ones, for parents and grandparents.', '#9ED0C4', [
    owlAt(PLUM_OWL, 50, 47, 0.44),
    owlAt(PIP, 30, 74, 0.2),
    owlAt(ROSE_OWL, 70, 74, 0.2),
  ]),
  siblings: picture('Three matching owls standing on each other, for siblings.', '#F5E6B5', [
    owlAt(SAGE_OWL, 50, 78, 0.225),
    owlAt(SAGE_OWL, 50, 49.5, 0.225),
    owlAt(SAGE_OWL, 50, 21, 0.225),
  ]),
  branch: picture('Three matching owls side by side on a branch, for siblings.', '#F5E6B5', [
    line('M-4 78 Q50 70 104 76', INK, 6),
    owlAt(SAGE_OWL, 21, 58, 0.215, -4),
    owlAt(SAGE_OWL, 50, 56.5, 0.215),
    owlAt(SAGE_OWL, 79, 57, 0.215, 4),
  ]),
  friends: picture('Five different owls close together in a circle, for friends.', '#BFDCEC', [
    owlAt(BLUE_OWL, 50, 25, 0.245),
    owlAt(PLUM_OWL, 23.5, 43, 0.245),
    owlAt(SAGE_OWL, 76.5, 43, 0.245),
    owlAt(ROSE_OWL, 33, 71, 0.245),
    owlAt(PIP, 67, 71, 0.245),
  ]),
  ring: picture('Five different owls in a ring with their feet to the middle, for friends.', '#BFDCEC', [
    owlAt(PIP, 50, 24.5, 0.235),
    owlAt(PLUM_OWL, 74.25, 42.12, 0.235, 72),
    owlAt(ROSE_OWL, 64.99, 70.63, 0.235, 144),
    owlAt(SAGE_OWL, 35.01, 70.63, 0.235, 216),
    owlAt(BLUE_OWL, 25.75, 42.12, 0.235, 288),
  ]),
  home: picture('An owl at the door of its house, for people who live together.', '#F0DEC6', [
    { kind: 'rect', x: 66, y: 20, width: 10, height: 26, rx: 2, fill: PLUM },
    { kind: 'rect', x: 20, y: 42, width: 60, height: 44, fill: WHITE },
    { kind: 'path', d: 'M50 14 L90 47 L10 47 Z', fill: INK, stroke: INK, strokeWidth: 6, strokeLinejoin: 'round' },
    { kind: 'path', d: 'M30 86 L30 74 A20 20 0 0 1 70 74 L70 86 Z', fill: PLUM },
    { kind: 'rect', x: 0, y: 84, width: 100, height: 16, fill: LAWN },
    owlAt(PIP, 50, 71.5, 0.19),
  ]),
  rooms: picture('Four owls sharing a house, one in each window: reading, listening to music, asleep and with a warm drink.', '#F0DEC6', [
    { kind: 'rect', x: 68, y: 12, width: 9, height: 22, rx: 2, fill: PLUM },
    { kind: 'rect', x: 16, y: 28, width: 68, height: 60, fill: WHITE },
    { kind: 'path', d: 'M50 9 L90 28 L10 28 Z', fill: INK, stroke: INK, strokeWidth: 5, strokeLinejoin: 'round' },
    windowAt(20, 34),
    windowAt(53, 34),
    // Reading.
    owlAt(PIP, 33.5, 50, 0.16),
    { kind: 'path', d: 'M22 53 L33.5 55 L45 53 L45 61 L33.5 63 L22 61 Z', fill: BERRY, stroke: BERRY, strokeWidth: 1, strokeLinejoin: 'round' },
    { kind: 'path', d: 'M24 53.5 L33 55.2 L33 60.4 L24 58.8 Z M43 53.5 L34 55.2 L34 60.4 L43 58.8 Z', fill: WHITE },
    // Listening to music.
    owlAt(PLUM_OWL, 66.5, 51, 0.16),
    line('M57 48 Q57 37.5 66.5 37.5 Q76 37.5 76 48', BERRY, 2),
    { kind: 'rect', x: 55, y: 45, width: 4.4, height: 7.5, rx: 2, fill: BERRY },
    { kind: 'rect', x: 73.6, y: 45, width: 4.4, height: 7.5, rx: 2, fill: BERRY },
    // The wall between the floors goes over the owls upstairs, so they stay out of the windows downstairs.
    { kind: 'rect', x: 16, y: 58, width: 68, height: 30, fill: WHITE },
    sillAt(18.5, 57),
    sillAt(51.5, 57),
    windowAt(20, 62),
    windowAt(53, 62),
    // Asleep.
    sleeperAt(SAGE_OWL, 31.5, 79, 0.16),
    line('M40.5 64.5 L44.5 64.5 L40.5 69 L44.5 69', INK, 1.4),
    // A warm drink.
    owlAt(ROSE_OWL, 64.5, 79, 0.16),
    line('M75.5 76 Q74.5 74.5 75.5 73 Q76.5 71.5 75.5 70', INK, 1.2),
    line('M78 79.5 Q80.4 79.5 80.4 81.5 Q80.4 83.5 78 83.5', PLUM, 1.5),
    { kind: 'rect', x: 72, y: 78, width: 6.6, height: 7.5, rx: 1.5, fill: PLUM },
    { kind: 'rect', x: 16, y: 86, width: 68, height: 3, fill: WHITE },
    sillAt(18.5, 85),
    sillAt(51.5, 85),
    { kind: 'rect', x: 0, y: 88, width: 100, height: 12, fill: LAWN },
  ]),
  work: picture('An owl behind its briefcase, for people who work together.', DUSK, [
    owlAt(SAGE_OWL, 50, 37.2, 0.38),
    line('M39 64 L39 61 Q39 57 43.5 57 L56.5 57 Q61 57 61 61 L61 64', LILAC, 4.5),
    { kind: 'rect', x: 22, y: 61, width: 56, height: 29, rx: 6, fill: '#C3B8DA' },
    { kind: 'path', d: 'M28 61 L72 61 A6 6 0 0 1 78 67 L78 71.5 Q50 80 22 71.5 L22 67 A6 6 0 0 1 28 61 Z', fill: MIST },
    { kind: 'rect', x: 45, y: 71, width: 10, height: 10, rx: 2.5, fill: INK },
  ]),
  trip: picture('An owl by the road to the mountains, for a trip or a day out.', '#9CC3DD', [
    { kind: 'circle', cx: 22, cy: 24, r: 8, fill: WHITE },
    { kind: 'path', d: 'M34 74 L68 22 L102 74 Z', fill: DUSK, stroke: DUSK, strokeWidth: 4, strokeLinejoin: 'round' },
    { kind: 'path', d: 'M68 22 L55.6 41 L62 46 L68 40.5 L74 46 L80.4 41 Z', fill: WHITE, stroke: WHITE, strokeWidth: 4, strokeLinejoin: 'round' },
    { kind: 'path', d: 'M-6 76 L26 44 L58 76 Z', fill: '#7F9C8B', stroke: '#7F9C8B', strokeWidth: 4, strokeLinejoin: 'round' },
    { kind: 'rect', x: 0, y: 66, width: 100, height: 34, fill: GRASS },
    { kind: 'path', d: 'M66 66 L73 66 L88 100 L52 100 Z', fill: INK },
    line('M69.5 72 L69.6 76 M69.8 83 L70 90', WHITE, 2.8),
    owlAt(ROSE_OWL, 34, 64, 0.3),
  ]),
  team: picture('Three owls in numbered jerseys, for a team of any sport.', GRASS, [
    playerAt(PIP, 50, 33, 0.285, 'M94 140 L102 134 L102 160'),
    playerAt(PLUM_OWL, 28, 67, 0.285, 'M90 136 L110 136 L98 160'),
    playerAt(BLUE_OWL, 72, 67, 0.285, 'M106 160 L106 134 L90 152 L113 152'),
  ]),
  pip: picture('Pip, on the dusk purple Pip always sits on, for any other circle.', PIP.backdrop, [owlAt(PIP, 50, 53.76, 0.48)]),
} as const satisfies Record<string, Art>;

export type CirclePictureId = keyof typeof CIRCLE_PICTURES;
