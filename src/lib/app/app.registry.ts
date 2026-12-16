import type { AppId } from '../types/appCatalog';

export type AppRegistryEntry = {
  id: AppId;
  name: string;
  path: string;
  description: string;
  createdAt?: string; // YYYY-MM-DD
  /** Query params that say where you were in the app (a tab, an open trip); leaving and coming back restores them. Omit for none; never list a code or token. */
  resumeParams?: string[];
  /** Set when the app takes files shared to the site from the phone's share sheet: the kinds it takes (MIME prefixes) and what it does with them, shown on the Shared with you screen. It reads the share from `?shared=<id>` (`@/lib/sharedFiles`). */
  shareTarget?: { accepts: string[]; does: string };
};

/* IMPORTANT: A new app is more than an entry here: follow the New app checklist in
   docs/conventions/new-app.md (usage tracking hook and finder, store, rules, seed, docs).
   Keep the following in sync with this registry:
   - in /public folder: logos and banners
   - cloudflare-worker.js
   - repo root README.md (its "Current apps" list: one line per app)
   - `resumeParams` for an app that keeps its place in the URL
*/
export const APP_REGISTRY: AppRegistryEntry[] = [
  {
    id: 'worth-the-wait',
    name: 'Worth the Wait',
    path: '/worth-the-wait',
    description:
      'A private space for companions to place thoughts, feelings, hopes, and desires until the right moment to share them arrives.',
    createdAt: '2026-08-16',
  },
  {
    id: 'nine-lives',
    name: 'Nine Lives',
    path: '/nine-lives',
    description:
      'A private home base for cat owners to keep track of health records, visits, vaccinations, symptoms, and the everyday care that keeps a household organized.',
    createdAt: '2026-09-10',
  },
  {
    id: 'waypoint',
    name: 'Waypoint',
    path: '/waypoint',
    description:
      'A collaborative trip planner for shared itineraries, live travel coordination, and the details that keep a journey running smoothly.',
    createdAt: '2026-09-15',
    resumeParams: ['trip', 'tab'],
  },
  {
    id: 'a-list',
    name: 'A-List Tracker',
    path: '/a-list',
    description:
      'A personal companion for AMC Stubs A-List members that turns a calendar of movie nights into ticket savings, premium-format savings, and a clear answer on whether the membership is paying for itself.',
    createdAt: '2026-10-03',
    resumeParams: ['tab'],
  },
  {
    id: 'pinch',
    name: 'Pinch',
    path: '/pinch',
    description:
      'Bring in recipes from a chat, a photo or a link, plan your week and get a shopping list, with what it costs.',
    createdAt: '2026-10-12',
  },
  {
    id: 'runway',
    name: 'Runway',
    path: '/runway',
    description:
      'An income-first budget planner for money that does not arrive or leave on a tidy schedule: draft where each income day should go, look ahead to see how far the plan holds, and change it when life changes.',
    createdAt: '2026-10-23',
    resumeParams: ['tab', 'section', 'day', 'more'],
    shareTarget: {
      accepts: ['image/'],
      does: 'Add it to a purchase as its receipt',
    },
  },
  {
    id: 'going-once',
    name: 'Going Once',
    path: '/going-once',
    description:
      'Sell a lot of your things without answering every buyer yourself: add each thing once with photos and a price, bring in a co-seller you trust, and share one link that shows only what is still for sale.',
    createdAt: '2026-11-02',
    resumeParams: ['sale', 'tab'],
  },
  {
    id: 'helm',
    name: 'Helm',
    path: '/helm',
    description:
      'A private companion for your whole life that you mostly talk to: tell its assistant what is on your mind and it keeps your tasks, people, places and notes in order, shows where each thing came from, and never changes anything without an Undo.',
    createdAt: '2026-11-09',
    resumeParams: ['view'],
  },
];

export const APP_REGISTRY_ID_MAP = Object.fromEntries(
  APP_REGISTRY.map((app) => [app.id, app]),
) as Record<string, AppRegistryEntry>;

export const APP_REGISTRY_PATH_MAP = Object.fromEntries(
  APP_REGISTRY.map((app) => [app.path, app]),
) as Record<string, AppRegistryEntry>;

/** The registered app that owns a pathname, matched on its first path segment (`/a-list/`, `/a-list/shared/x`), or null for the hub and other site pages. */
export function getRegistryAppForPath(pathname: string) {
  const firstSegment = (pathname.split('/')[1] ?? '').toLowerCase();
  const result = APP_REGISTRY_PATH_MAP[`/${firstSegment}`] ?? null;
  return result;
}

export function getUnconfiguredRegistryApps(
  allApps: Array<{
    id: AppId;
    name?: string;
    description?: string;
    path?: string;
  }>,
) {
  const configuredMap = new Map(allApps.map((app) => [app.id, app]));

  return APP_REGISTRY.filter((registeredApp) => {
    const details = configuredMap.get(registeredApp.id);
    const effectiveName = (details?.name ?? registeredApp.name).trim();
    const effectiveDescription = (
      details?.description ?? registeredApp.description
    ).trim();
    const effectivePath = (details?.path ?? registeredApp.path).trim();

    return !effectiveName || !effectiveDescription || !effectivePath;
  });
}
