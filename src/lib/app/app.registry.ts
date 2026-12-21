import type { AppId, AppPlatform } from '../types/appCatalog';

export type AppRegistryEntry = {
  id: AppId;
  name: string;
  path: string;
  description: string;
  /** Where it runs. Omit for a site-only app (the default, `['web']`); a phone app lists `'mobile'` and lives in `native/<id>/`. */
  platforms?: AppPlatform[];
  createdAt?: string; // YYYY-MM-DD
  /** Query params that say where you were in the app (a tab, an open trip); leaving and coming back restores them. Omit for none; never list a code or token. */
  resumeParams?: string[];
  /** A phone app's product page on the site, at `path`, with its privacy policy and account deletion pages (`src/screens/<id>/`), which Home lists under From the app stores. Only an app without `'web'` sets it. */
  productPage?: boolean;
  /** Set when the app takes files shared to the site from the phone's share sheet: the kinds it takes (MIME prefixes) and what it does with them, shown on the Shared with you screen. The app reads the share from `?shared=<id>`. */
  shareTarget?: { accepts: string[]; does: string };
  /** Set once the app has its own brand (docs/conventions/brand.md): see-through marks at `public/logos/by-app/<id>/mark.svg` and `mark-dark.svg`, shown beside the menu button, and the banner drawn on its paper or night ground (`banner`) with the name and tagline in `font`. */
  brand?: AppBrand;
};

export type AppBrand = {
  /** A snappy line that says what the app does, 36 characters at most, shown under the name on the banner. */
  tagline: string;
  /** The light background the icon tile and banner sit on. */
  paper: string;
  /** The name's colour on the banner, and the mark's main colour. */
  ink: string;
  /** The tagline and the "A Moondreams Dev app" credit on the banner. */
  muted: string;
  /** The display font: its family, its file under `public/fonts/`, the weight the name is set in and any variation settings. */
  font: {
    family: string;
    file: string;
    weight: number;
    variation: string | null;
  };
  /** The body font picked as a pair with the display font: paragraphs, rows, labels and figures while the app is open. */
  body: { family: string; file: string };
  /** Which ground the banner is drawn on: the paper with the light mark, or the night with the dark mark. */
  banner: 'paper' | 'night';
  /** The dark background, text and credit colours, which a night banner uses. */
  night: { paper: string; ink: string; muted: string } | null;
};

/* IMPORTANT: A new app is more than an entry here: follow the New app checklist in
   docs/conventions/new-app.md (usage tracking hook and finder, store, rules, seed, docs).
   Keep the following in sync with this registry:
   - in /public folder: logos and banners
   - cloudflare-worker.js
   - repo root README.md (its "Current apps" list: one line per app)
   - `resumeParams` for an app that keeps its place in the URL
   A phone app sets `platforms` and has no site pages, banner or worker entry; `npm run check:apps` checks its own
   wiring under native/<id>/ instead (new-app.md "A mobile app").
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
    brand: {
      tagline: 'One plan for the whole trip.',
      paper: '#FAFAF7',
      ink: '#2E3236',
      muted: '#5F666B',
      font: {
        family: 'Sora',
        file: 'sora/sora-latin-wght-normal.woff2',
        weight: 700,
        variation: null,
      },
      body: {
        family: 'Public Sans',
        file: 'public-sans/public-sans-latin-wght-normal.woff2',
      },
      banner: 'paper',
      night: { paper: '#121416', ink: '#E9ECEE', muted: '#A3AAAF' },
    },
  },
  {
    id: 'a-list',
    name: 'A-List Tracker',
    path: '/a-list',
    description:
      'A personal companion for AMC Stubs A-List members that turns a calendar of movie nights into ticket savings, premium-format savings, and a clear answer on whether the membership is paying for itself.',
    createdAt: '2026-10-03',
    resumeParams: ['tab'],
    brand: {
      tagline: 'Is your A-List paying off?',
      paper: '#FFF8F3',
      ink: '#DC2626',
      muted: '#6B4A4A',
      font: {
        family: 'Righteous',
        file: 'righteous/righteous-latin-400-normal.woff2',
        weight: 400,
        variation: null,
      },
      body: {
        family: 'Plus Jakarta Sans',
        file: 'plus-jakarta-sans/plus-jakarta-sans-latin-wght-normal.woff2',
      },
      banner: 'night',
      night: { paper: '#1A0F10', ink: '#F87171', muted: '#B89A9A' },
    },
  },
  {
    id: 'pinch',
    name: 'Pinch',
    path: '/pinch',
    description:
      'Bring in recipes from a chat, a photo or a link, plan your week and get a shopping list, with what it costs.',
    createdAt: '2026-10-12',
    brand: {
      tagline: 'Your kitchen, one recipe at a time.',
      paper: '#FFFCF7',
      ink: '#332219',
      muted: '#7A6A5E',
      font: {
        family: 'Fraunces',
        file: 'fraunces/fraunces-latin-soft-normal.woff2',
        weight: 600,
        variation: "'SOFT' 100",
      },
      body: {
        family: 'Figtree',
        file: 'figtree/figtree-latin-wght-normal.woff2',
      },
      banner: 'paper',
      night: null,
    },
  },
  {
    id: 'runway',
    name: 'Runway',
    path: '/runway',
    description:
      'An income-first budget planner for money that does not arrive or leave on a tidy schedule: draft where each income day should go, look ahead to see how far the plan holds, and change it when life changes.',
    createdAt: '2026-10-23',
    resumeParams: ['tab', 'section', 'day', 'more'],
    brand: {
      tagline: 'See how far your money goes.',
      paper: '#FAFCFE',
      ink: '#1D4371',
      muted: '#4A5A73',
      font: {
        family: 'Manrope',
        file: 'manrope/manrope-latin-wght-normal.woff2',
        weight: 700,
        variation: null,
      },
      body: { family: 'Inter', file: 'inter/inter-latin-wght-normal.woff2' },
      banner: 'night',
      night: { paper: '#0E1726', ink: '#E6EEF8', muted: '#9AA3B2' },
    },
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
    brand: {
      tagline: "It's everything you're selling.",
      paper: '#FBF8F2',
      ink: '#1F4D3A',
      muted: '#6A5F4E',
      font: {
        family: 'Lilita One',
        file: 'lilita-one/lilita-one-latin-400-normal.woff2',
        weight: 400,
        variation: null,
      },
      body: { family: 'Rubik', file: 'rubik/rubik-latin-wght-normal.woff2' },
      banner: 'paper',
      night: { paper: '#14181A', ink: '#EAD6AE', muted: '#A99F8E' },
    },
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
  {
    id: 'waybi',
    name: 'Waybi',
    path: '/waybi',
    description:
      'Share where you are with the people you pick, as much as you want: a circle for each group in your life, a note when you get home, and a break whenever you need one.',
    platforms: ['mobile'],
    createdAt: '2026-12-18',
    productPage: true,
  },
];

/** Where a registered app runs; `['web']` for an entry that names none. */
export function getAppPlatforms(
  app: Pick<AppRegistryEntry, 'platforms'>,
): AppPlatform[] {
  return app.platforms && app.platforms.length > 0 ? app.platforms : ['web'];
}

/** True when the app has pages on the site. An id the registry doesn't know (a catalog doc only) counts as a site app. */
export function isWebApp(id: AppId): boolean {
  const entry = APP_REGISTRY.find((app) => app.id === id);
  return entry === undefined || getAppPlatforms(entry).includes('web');
}

/** How the admin dashboard names where an app runs: nothing for a site-only app, `Mobile` or `Web and mobile` otherwise. */
export function getPlatformLabel(id: AppId): string | null {
  const entry = APP_REGISTRY.find((app) => app.id === id);
  const platforms = entry ? getAppPlatforms(entry) : ['web'];
  if (!platforms.includes('mobile')) return null;
  return platforms.includes('web') ? 'Web and mobile' : 'Mobile';
}

/** The apps with pages on the site: routes, link previews, banners and Home use these. */
export const WEB_APP_REGISTRY = APP_REGISTRY.filter((app) =>
  getAppPlatforms(app).includes('web'),
);

/** The phone apps, each with its folder under `native/<id>/`. */
export const MOBILE_APP_REGISTRY = APP_REGISTRY.filter((app) =>
  getAppPlatforms(app).includes('mobile'),
);

export const APP_REGISTRY_ID_MAP = Object.fromEntries(
  APP_REGISTRY.map((app) => [app.id, app]),
) as Record<string, AppRegistryEntry>;

export const APP_REGISTRY_PATH_MAP = Object.fromEntries(
  WEB_APP_REGISTRY.map((app) => [app.path, app]),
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

/** The phone apps with a product page on the site, listed on Home under From the app stores. */
export const STORE_APP_REGISTRY = APP_REGISTRY.filter(
  (app) => app.productPage === true && !getAppPlatforms(app).includes('web'),
);
