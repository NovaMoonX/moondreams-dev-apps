// Pins that sit on top of each other on the map, gathered into piles (Nova, Dec 23: "how do we handle pins that are
// overlapped to the point where it's difficult to view them individually?"). Pure, so `npm run pin-piles:check` runs
// it on Node, and the all-circles map (#1772) can use the same piles.
//
// What a tap on a pile does:
// - The pins come apart by zooming in: the map zooms to the first level where they no longer touch.
// - They don't (two people at home, or apart only past the map's closest zoom): the pile opens out into a small ring
//   around the spot, one pin each, and each can be tapped.

export type PilePin = { id: string; lon: number; lat: number };
export type Pile = {
  /** Sorted and joined ids: the same people make the same key whatever the order. */
  key: string;
  ids: string[];
  center: [number, number];
};

/** MapLibre's tiles are 512 points wide at zoom 0. */
const TILE = 512;
/** Two pins closer than this many points on the screen touch (a pin is 40 to 44 points across). */
export const PIN_TOUCH_PT = 44;
/**
 * Room left between two pins once a tap has pulled them apart: touching at the edge still read as overlapping on the
 * Mac's emulator (Dec 25), and Nova's rule is that dots never overlap.
 */
export const APART_GAP_PT = 12;
/** The closest the map zooms when it pulls a pile apart; past this, streets lose their names. */
export const PILE_MAX_ZOOM = 18;
/** How far from the spot each pin of an opened pile sits, in points. */
export const RING_PT = 52;
/** At most this many pins open out in one ring; past it the ring grows, so no pin sits on another. */
const RING_FIRST = 8;

/** Where a spot is on the whole world's picture at `zoom`, in points. */
export function worldPoint(lon: number, lat: number, zoom: number): [number, number] {
  const size = TILE * 2 ** zoom;
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const sin = Math.sin((clamped * Math.PI) / 180);
  return [((lon + 180) / 360) * size, (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size];
}

/** The spot at a point on the whole world's picture at `zoom`. */
export function worldSpot(x: number, y: number, zoom: number): [number, number] {
  const size = TILE * 2 ** zoom;
  const lon = (x / size) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / size;
  return [lon, (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))];
}

/**
 * The piles at `zoom`: pins that touch, or that touch a pin that touches, share a pile. A pin alone is a pile of one.
 * Piles come in the order of their first pin, so a pile keeps its place as pins move.
 */
export function pilesAt(pins: PilePin[], zoom: number, touchPt = PIN_TOUCH_PT, held: readonly string[] = []): Pile[] {
  // Which pile each pin was in last time, so pins that were together hold together a little longer (HOLD_PT).
  const heldIn = new Map<string, number>();
  held.forEach((key, n) => key.split(',').forEach((id) => heldIn.set(id, n)));
  const points = pins.map((pin) => worldPoint(pin.lon, pin.lat, zoom));
  const parent = pins.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  for (let i = 0; i < pins.length; i++) {
    for (let j = i + 1; j < pins.length; j++) {
      const dx = points[i][0] - points[j][0];
      const dy = points[i][1] - points[j][1];
      const together = heldIn.has(pins[i].id) && heldIn.get(pins[i].id) === heldIn.get(pins[j].id);
      const reach = together ? touchPt + HOLD_PT : touchPt;
      if (dx * dx + dy * dy < reach * reach) parent[root(j)] = root(i);
    }
  }
  const groups = new Map<number, number[]>();
  pins.forEach((_, i) => {
    const r = root(i);
    groups.set(r, [...(groups.get(r) ?? []), i]);
  });
  return [...groups.values()].map((members) => {
    const ids = members.map((i) => pins[i].id);
    const lon = members.reduce((sum, i) => sum + pins[i].lon, 0) / members.length;
    const lat = members.reduce((sum, i) => sum + pins[i].lat, 0) / members.length;
    return { key: [...ids].sort().join(','), ids, center: [lon, lat] };
  });
}

/**
 * The zoom where a pile's pins first stop touching, or null when even the closest zoom keeps some together: then the
 * pile opens out instead. Whole steps of a quarter, from just past `fromZoom`.
 */
export function zoomToSeparate(pins: PilePin[], fromZoom: number, maxZoom = PILE_MAX_ZOOM): number | null {
  if (pins.length < 2) return null;
  for (let zoom = Math.ceil(fromZoom * 4) / 4 + 0.25; zoom <= maxZoom + 1e-9; zoom += 0.25) {
    if (pilesAt(pins, zoom, PIN_TOUCH_PT + APART_GAP_PT).every((pile) => pile.ids.length === 1)) return zoom;
  }
  return null;
}

/** What a tap on a pile does: zoom in to pull it apart, or open it out where zooming can't. */
export type PileTap = { kind: 'zoom'; center: [number, number]; zoom: number } | { kind: 'open'; key: string };

export function pileTap(pile: Pile, pins: PilePin[], zoom: number): PileTap {
  const members = pins.filter((pin) => pile.ids.includes(pin.id));
  const apart = zoomToSeparate(members, zoom);
  return apart === null ? { kind: 'open', key: pile.key } : { kind: 'zoom', center: pile.center, zoom: apart };
}

/**
 * Where each pin of an opened pile sits: a ring around the pile's spot, in the pile's own order. Two people sit side by
 * side, left then right (what Nova was shown); three or more start at the top and go clockwise. Eight to a ring; a ninth starts a wider ring, so pins never cover each other.
 */
export function ringSpots(pile: Pile, zoom: number, ringPt = RING_PT, bottom = 'me'): Record<string, [number, number]> {
  const [cx, cy] = worldPoint(pile.center[0], pile.center[1], zoom);
  const spots: Record<string, [number, number]> = {};
  // Your own pin takes the lowest place on the first ring, so its "You" tag sits under nobody's face (the coordinator,
  // Dec 28). With two people side by side nothing is above either.
  const ids = [...pile.ids];
  const first = Math.min(RING_FIRST, ids.length);
  const mine = ids.indexOf(bottom);
  if (first >= 3 && mine >= 0 && mine < first) {
    const lowest = Array.from({ length: first }, (_, i) => i).reduce((best, i) =>
      Math.sin(-Math.PI / 2 + (i * 2 * Math.PI) / first) > Math.sin(-Math.PI / 2 + (best * 2 * Math.PI) / first) + 1e-9 ? i : best,
    );
    [ids[mine], ids[lowest]] = [ids[lowest], ids[mine]];
  }
  ids.forEach((id, i) => {
    const ring = Math.floor(i / RING_FIRST);
    const inRing = Math.min(RING_FIRST, ids.length - ring * RING_FIRST);
    const start = inRing === 2 ? Math.PI : -Math.PI / 2;
    const angle = start + ((i % RING_FIRST) * 2 * Math.PI) / inRing;
    // Wide enough that neighbors on a full ring don't touch, and each ring a pin's width past the one inside it.
    const inner = Math.max(ringPt, (PIN_TOUCH_PT + 6) / (2 * Math.sin(Math.PI / Math.max(2, RING_FIRST))));
    const radius =
      ring === 0
        ? Math.max(ringPt, (PIN_TOUCH_PT + 6) / (2 * Math.sin(Math.PI / Math.max(2, inRing))))
        : inner + ring * (PIN_TOUCH_PT + 6);
    spots[id] = worldSpot(cx + radius * Math.cos(angle), cy + radius * Math.sin(angle), zoom);
  });
  return spots;
}

/**
 * The opened pile after pins move: the pile now holding the first person of the one that was open, while it still
 * holds two or more. Null closes it (everyone moved apart, or the people in it changed so much that it is a new pile).
 */
export function stillOpen(open: string | null, piles: Pile[]): Pile | null {
  if (open === null) return null;
  const first = open.split(',');
  const pile = piles.find((candidate) => candidate.ids.some((id) => first.includes(id)));
  if (!pile || pile.ids.length < 2) return null;
  const kept = pile.ids.filter((id) => first.includes(id)).length;
  return kept >= Math.min(2, first.length) ? pile : null;
}

/** A pin's drawn size: the 44pt picture and its 3pt border. Its whole circle must be in reach, not only its middle. */
export const PIN_DRAWN_PT = PIN_TOUCH_PT + 6;

/**
 * A pile is a white pill holding its people's faces (Nova, Dec 28: D with a mix of B, "I like the white pill because it
 * contains it"): up to four faces, and from five, three faces and "+N", so it never reads "+1". Faces are 36pt and
 * overlap by 10, so an initial beside a Live ring stays readable. From WORDS_FROM_ZOOM the pill also says who is there
 * ("Kai and 2 more"), with long names cut short; further out it shows faces only, to keep the map clear.
 */
export const PILL_FACE_PT = 36;
export const PILL_STEP_PT = 26;
/** The pill's own height: a face and 4pt around it. Its touch area is 48 (the map adds the rest). */
export const PILL_HEIGHT_PT = PILL_FACE_PT + 8;
export const WORDS_FROM_ZOOM = 13;
/** The longest a name runs in a pill before it is cut short with "…". */
export const PILL_NAME_CHARS = 12;
export function pileFaces(count: number): { faces: number; more: number } {
  return count <= 4 ? { faces: count, more: 0 } : { faces: 3, more: count - 3 };
}
/** A name cut short for the pill: whole when it fits, else its start and "…". */
export function shortName(name: string, max = PILL_NAME_CHARS): string {
  const clean = name.trim().replace(/\s+/g, ' ');
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}
/** What the pill says, in face order (Live first, you last): "Kai and you", "Kai and Mom", "Kai and 2 more". */
export function pileWords(names: string[]): string {
  if (names.length === 0) return '';
  const first = names[0] === 'you' ? 'You' : shortName(names[0]);
  if (names.length === 1) return first;
  if (names.length === 2) return `${first} and ${names[1] === 'you' ? 'you' : shortName(names[1])}`;
  return `${first} and ${names.length - 1} more`;
}

/**
 * Groups open into separate people by themselves once the map is zoomed in this far, and close again below the
 * lower level, so a map resting near the line doesn't flicker between the two (Nova, Dec 28: "automatically expand
 * and collapse the grouping based on zoom level").
 */
export const OPEN_FROM_ZOOM = 17;
export const CLOSE_BELOW_ZOOM = 16.5;
export function openByZoom(wasOpen: boolean, zoom: number): boolean {
  return wasOpen ? zoom >= CLOSE_BELOW_ZOOM : zoom >= OPEN_FROM_ZOOM;
}
/**
 * Pins already in a pile stay together until they are this much further apart than touching, so a Live pin moving
 * along the line doesn't make the pile split and join over and over.
 */
export const HOLD_PT = 8;

/** Who shows first in a pile: anyone on Live, then the others in the pile's order, and you last. */
export function faceOrder(ids: string[], isLive: (id: string) => boolean, me: string): string[] {
  const rank = (id: string) => (id === me ? 2 : isLive(id) ? 0 : 1);
  return ids.map((id, i) => ({ id, i })).sort((a, b) => rank(a.id) - rank(b.id) || a.i - b.i).map(({ id }) => id);
}

export type Box = { left: number; top: number; right: number; bottom: number };

/**
 * Whether every pin on show sits fully on the map and clear of what lies over it: the circle button row at the top,
 * Center on me, and the people sheet. `points` are each pin's middle in the map's own points; `covers` are the boxes
 * over the map, in the same points. Answers "clear:yes", or "clear:no" with the first pin that isn't and what's over
 * it, for a screens flow to read (the coordinator, Dec 28: a framed pin sat at the right edge on three phone sizes).
 */
export function pinsClear(
  points: { label: string; x: number; y: number; width?: number }[],
  map: { width: number; height: number },
  covers: { name: string; box: Box }[],
): string {
  const half = PIN_DRAWN_PT / 2;
  for (const { label, x, y, width } of points) {
    // A pile is wider than one pin: its whole row of faces must be clear.
    const halfWide = (width ?? PIN_DRAWN_PT) / 2;
    const pin = { left: x - halfWide, top: y - half, right: x + halfWide, bottom: y + half };
    if (pin.left < 0 || pin.top < 0 || pin.right > map.width || pin.bottom > map.height) return `clear:no ${label} off-screen`;
    const over = covers.find(
      ({ box }) => pin.left < box.right && pin.right > box.left && pin.top < box.bottom && pin.bottom > box.top,
    );
    if (over) return `clear:no ${label} under ${over.name}`;
  }
  return 'clear:yes';
}
