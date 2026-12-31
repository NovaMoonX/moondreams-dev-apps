// People at one spot on the map sit side by side in one white shape, every picture whole (Nova, Dec 31: "we should
// always account for stacking of things on our map ... we're never trying to hide information"). Pure, so
// `npm run pin-piles:check` runs it on Node. The rule: docs/waybi/map-overlaps.md.

/** A picture's size with its ring, and the smaller one from SMALL_FROM people. */
export const FACE_PT = 36;
export const SMALL_FACE_PT = 28;
export const SMALL_FROM = 13;
/** Clear space between two pictures, and around them all. */
export const FACE_GAP_PT = 2;
export const SHAPE_PAD_PT = 4;
/** The most pictures one shape draws. A circle can hold 50; past this the shape also says how many people there are. */
export const MOST_FACES = 20;
/** The line that says how many, under the pictures. It doesn't grow with the text size, since the list says it too. */
export const COUNT_LINE_PT = 20;

export type GroupShape = {
  /** Pictures in a full row; the last row can hold fewer, and sits in the middle. */
  columns: number;
  rows: number;
  face: number;
  /** How many pictures are drawn. */
  shown: number;
  /** "32 people", only when some aren't drawn. */
  count: string | null;
  width: number;
  height: number;
};

const columnsFor = (count: number): number =>
  count <= 3 ? count : count === 4 ? 2 : count <= 6 ? 3 : count <= 12 ? 4 : 5;

/** The shape for `count` people: one row up to 3, two by two for 4, then rows that keep it close to round. */
export function groupShape(count: number): GroupShape {
  const shown = Math.min(count, MOST_FACES);
  const columns = columnsFor(shown);
  const rows = Math.ceil(shown / columns);
  const face = shown >= SMALL_FROM ? SMALL_FACE_PT : FACE_PT;
  const across = (n: number) => n * face + (n - 1) * FACE_GAP_PT + 2 * SHAPE_PAD_PT;
  return {
    columns,
    rows,
    face,
    shown,
    count: count > shown ? `${count} people` : null,
    width: across(columns),
    height: across(rows) + (count > shown ? COUNT_LINE_PT : 0),
  };
}

/** The people of each row, in order. */
export function rowsOf<T>(people: readonly T[]): T[][] {
  const { columns, shown } = groupShape(people.length);
  const drawn = people.slice(0, shown);
  return Array.from({ length: Math.ceil(shown / columns) }, (_, row) => drawn.slice(row * columns, (row + 1) * columns));
}

/** What a group's shape reaches over on the map, from the middle of its pictures, in points. */
export type Reach = { side: number; up: number; down: number };
/** A pin on its own: a 44pt picture. */
export const PIN_REACH: Reach = { side: 22, up: 22, down: 22 };
/** What hangs under a pin or a shape: a place's icon, or how fast they go. */
export const UNDER_PT = 20;

export function reachOf(count: number, hasUnder = false): Reach {
  const under = hasUnder ? UNDER_PT : 0;
  if (count <= 1) return { ...PIN_REACH, down: PIN_REACH.down + under };
  const { width, height } = groupShape(count);
  return { side: width / 2, up: height / 2, down: height / 2 + under };
}

type At = readonly [number, number];

/** Whether two things on the map cover any of each other, with `room` wanted between them. */
export const covers = (a: At, aReach: Reach, b: At, bReach: Reach, room = 0): boolean =>
  Math.abs(a[0] - b[0]) < aReach.side + bReach.side + room &&
  (b[1] > a[1] ? b[1] - bReach.up < a[1] + aReach.down + room : a[1] - aReach.up < b[1] + bReach.down + room);

/** The heading of an opened group with no place: both names for two people, and how many from three. */
export function groupTitle(names: readonly string[]): string {
  if (names.length !== 2) return `${names.length} people`;
  const [first, second] = names[0] === 'you' ? [names[1], names[0]] : names;
  return `${first} and ${second}`;
}
