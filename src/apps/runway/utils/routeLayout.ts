import type { MoneyRoute } from '@apps/runway/types';

export interface RoutePoint {
  x: number;
  y: number;
}

export interface RouteLayout {
  positions: Record<string, RoutePoint>;
  /** How many steps deep the longest chain runs. */
  layerCount: number;
  /** The most accounts that share one step. */
  widest: number;
}

const ALONG_GAP = 124;
const ACROSS_GAP = 108;

/** The step each account sits at: its fewest hops from an account nothing flows into, the first of a loop standing in when every account in it takes money from another. */
const getLayers = (ids: readonly string[], routes: readonly MoneyRoute[]) => {
  const layers = new Map<string, number>();
  const visit = (queue: string[]) => {
    const [current, ...rest] = queue;
    if (current === undefined) return;
    const next = routes
      .filter(
        (route) =>
          route.fromAccountId === current && !layers.has(route.toAccountId),
      )
      .map((route) => route.toAccountId)
      .filter((id, index, all) => all.indexOf(id) === index);
    next.forEach((id) => layers.set(id, (layers.get(current) ?? 0) + 1));
    visit([...rest, ...next]);
  };
  const start = (id: string) => {
    if (layers.has(id)) return;
    layers.set(id, 0);
    visit([id]);
  };
  const hasIncoming = (id: string) =>
    routes.some((route) => route.toAccountId === id);
  ids.filter((id) => !hasIncoming(id)).forEach(start);
  ids.forEach(start);
  return layers;
};

/** Where each account sits: a step per row going down (a phone) or per column going across, each step centred on the axis so nothing overlaps. */
export function layoutRoutes(
  ids: readonly string[],
  routes: readonly MoneyRoute[],
  isHorizontal: boolean,
): RouteLayout {
  const layers = getLayers(ids, routes);
  const layerCount = Math.max(1, ...[...layers.values()].map((n) => n + 1));
  const rows = Array.from({ length: layerCount }, (_, layer) =>
    ids.filter((id) => layers.get(id) === layer),
  );
  const positions = Object.fromEntries(
    rows.flatMap((row, layer) =>
      row.map((id, index) => {
        const along = layer * ALONG_GAP;
        const across = (index - (row.length - 1) / 2) * ACROSS_GAP;
        return [
          id,
          isHorizontal ? { x: along, y: across } : { x: across, y: along },
        ] as const;
      }),
    ),
  );
  return {
    positions,
    layerCount,
    widest: Math.max(1, ...rows.map((row) => row.length)),
  };
}

const PADDING = 150;

/** The map's height in pixels: a taller chain grows it on a phone, a wider step grows it across, and a single row across stays short. */
export const getRouteMapHeight = (
  layout: Pick<RouteLayout, 'layerCount' | 'widest'>,
  isHorizontal: boolean,
) =>
  Math.max(
    isHorizontal ? 170 : 240,
    PADDING +
      (isHorizontal
        ? (layout.widest - 1) * ACROSS_GAP
        : (layout.layerCount - 1) * ALONG_GAP),
  );
