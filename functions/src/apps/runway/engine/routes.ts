// Generated from src/apps/runway/engine/routes.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type { MoneyRoute } from '../runwayTypes.js';

/** The routes whose two accounts are both open, with a route to itself or a repeat left out. */
export function getOpenRoutes(
  routes: readonly MoneyRoute[] | null,
  openAccountIds: ReadonlySet<string>,
): MoneyRoute[] {
  return (routes ?? []).filter(
    (route, index, all) =>
      route.fromAccountId !== route.toAccountId &&
      openAccountIds.has(route.fromAccountId) &&
      openAccountIds.has(route.toAccountId) &&
      all.findIndex(
        (other) =>
          other.fromAccountId === route.fromAccountId &&
          other.toAccountId === route.toAccountId,
      ) === index,
  );
}

/** Why a route can't be added, or null when it can. */
export function getRouteRefusal(
  routes: readonly MoneyRoute[],
  fromAccountId: string,
  toAccountId: string,
): 'same' | 'duplicate' | null {
  if (fromAccountId === toAccountId) return 'same';
  return routes.some(
    (route) =>
      route.fromAccountId === fromAccountId &&
      route.toAccountId === toAccountId,
  )
    ? 'duplicate'
    : null;
}

/** The account ids along the fewest-hop path from one account to another (`[from]` when they are the same), the earliest-added route winning a tie; null when no path exists. */
export function findRoute(
  routes: readonly MoneyRoute[],
  fromAccountId: string,
  toAccountId: string,
): string[] | null {
  if (fromAccountId === toAccountId) return [fromAccountId];
  const cameFrom = new Map<string, string>();
  const visited = new Set([fromAccountId]);
  const walk = (queue: string[]): string[] | null => {
    const [current, ...rest] = queue;
    if (current === undefined) return null;
    if (current === toAccountId) return toPath(current);
    const next = routes
      .filter(
        (route) =>
          route.fromAccountId === current && !visited.has(route.toAccountId),
      )
      .map((route) => route.toAccountId)
      .filter((id, index, all) => all.indexOf(id) === index);
    next.forEach((id) => {
      visited.add(id);
      cameFrom.set(id, current);
    });
    return walk([...rest, ...next]);
  };
  const toPath = (id: string): string[] => {
    const before = cameFrom.get(id);
    return before === undefined ? [id] : [...toPath(before), id];
  };
  return walk([fromAccountId]);
}

/** The first chain of routes to read out as one line (A, B, Wealthfront): it starts at an account nothing flows into and follows each account's earliest route on, with how many routes the chain leaves out. */
export function getMainChain(routes: readonly MoneyRoute[]): {
  ids: string[];
  leftOut: number;
} {
  const [first] = routes;
  if (first === undefined) return { ids: [], leftOut: 0 };
  const start =
    routes.find(
      (route) =>
        !routes.some((other) => other.toAccountId === route.fromAccountId),
    )?.fromAccountId ?? first.fromAccountId;
  const follow = (ids: string[]): string[] => {
    const next = routes.find(
      (route) =>
        route.fromAccountId === ids[ids.length - 1] &&
        !ids.includes(route.toAccountId),
    );
    return next === undefined ? ids : follow([...ids, next.toAccountId]);
  };
  const ids = follow([start]);
  return { ids, leftOut: routes.length - (ids.length - 1) };
}
