import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { APP_REGISTRY, getAppPlatforms, MOBILE_APP_REGISTRY, WEB_APP_REGISTRY } from '../src/lib/app/app.registry.ts';
import {
  appBannerPath,
  bareSitePictures,
  listCodeWithFullAddresses,
  missingSitePictures,
  readPictureVersions,
  staleFullAddresses,
  withPictureVersions,
} from './appWiring/pictureAddress.ts';
import { mobileWiringProblems } from './appWiring/mobileWiring.ts';

// Fails the build when a registered app is missing the usage tracking that the admin dashboard
// depends on. Site apps (`platforms` unset or with 'web') are checked for their site wiring; phone apps
// ('mobile') for theirs under native/<id>/ (scripts/appWiring/mobileWiring.ts). The full list of what a new app needs is the New app checklist in
// docs/conventions/new-app.md.

const listFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listFiles(join(dir, entry.name)) : [join(dir, entry.name)],
  );

const finderMap = readFileSync('functions/src/appUsage/registerAppUsage.ts', 'utf8');

const problems = WEB_APP_REGISTRY.flatMap((app) => {
  const finderPath = `functions/src/apps/${app.id}/findFirstActivityAt.ts`;
  const appDir = `src/apps/${app.id}`;
  const callsTracker =
    existsSync(appDir) &&
    listFiles(appDir).some((file) =>
      readFileSync(file, 'utf8').includes(`useTrackAppUsage('${app.id}'`),
    );
  const isRegisteredFinder = new RegExp(`['"]?${app.id}['"]?\\s*:\\s*\\w+`).test(finderMap);

  return [
    existsSync(finderPath) ? null : `${app.id}: missing ${finderPath}`,
    isRegisteredFinder ? null : `${app.id}: not listed in FIRST_ACTIVITY_FINDERS (registerAppUsage.ts)`,
    callsTracker ? null : `${app.id}: no useTrackAppUsage('${app.id}', …) call under ${appDir}/`,
  ].filter((problem): problem is string => problem !== null);
});

// A theme sets the floating-surface tokens in its light and dark blocks, or its popovers, dropdowns and tooltips keep the
// site's white/zinc defaults; `--subview-backdrop:` tints the page behind a subview's card (its dark value has a default);
// `--checkbox-radius:` makes each app choose its tick's shape (square, soft or round) rather than inherit the site's.
const THEME_TOKENS = [
  { token: '--color-popover:', inEachBlock: true },
  { token: '--color-popover-foreground:', inEachBlock: true },
  { token: '--color-tooltip:', inEachBlock: true },
  { token: '--color-tooltip-foreground:', inEachBlock: true },
  { token: '--subview-backdrop:', inEachBlock: false },
  { token: '--checkbox-radius:', inEachBlock: false },
];

const themeProblems = listFiles('src/apps')
  .filter((file) => file.endsWith('.css'))
  .flatMap((file) => {
    const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = Array.from(
      css.matchAll(/html\.[\w-]+-theme(\.dark)?\s*\{([^}]*)\}/g),
      (match) => ({ isDark: match[1] !== undefined, body: match[2] }),
    );
    const sets = (isDark: boolean, token: string) =>
      rules.some((rule) => rule.isDark === isDark && rule.body.includes(token));
    const hasDarkRule = rules.some((rule) => rule.isDark);
    return THEME_TOKENS.flatMap(({ token, inEachBlock }) => {
      const missingLight = !sets(false, token);
      const missingDark = inEachBlock && hasDarkRule && !sets(true, token);
      return missingLight || missingDark
        ? [`${file}: does not set ${token} in its ${missingLight ? 'light' : 'dark'} block`]
        : [];
    });
  });

problems.push(...themeProblems);

// A link preview shows the app's banner, so each app's banner must exist, be its own image (a copied placeholder once
// put Waypoint's banner on every Going Once link), and be the one the worker names for that app.
const pictureVersions = readPictureVersions();
const bannerPath = (id: string) => `public${appBannerPath(id)}`;
const bannerHashes = WEB_APP_REGISTRY.filter((app) => existsSync(bannerPath(app.id))).map((app) => ({
  id: app.id,
  hash: createHash('sha256').update(readFileSync(bannerPath(app.id))).digest('hex'),
}));
type WorkerPage = { prefix: string };
type WorkerApp = { id: string; name: string; path: string; description: string; image: string; pages?: WorkerPage[] };

// The worker is plain JS with one default export, so its registry is read by running everything above that export.
const workerSource = readFileSync('cloudflare-worker.js', 'utf8');
const workerExportAt = workerSource.indexOf('export default');
const readWorkerApps = (): WorkerApp[] => {
  try {
    const apps: unknown = new Function(`${workerSource.slice(0, workerExportAt)}\nreturn APP_REGISTRY;`)();
    return workerExportAt > 0 && Array.isArray(apps) ? (apps as WorkerApp[]) : [];
  } catch {
    return [];
  }
};
const workerApps = readWorkerApps();
if (workerApps.length === 0) {
  problems.push(
    'cloudflare-worker.js could not be read: keep a `const APP_REGISTRY = [...]` above `export default`, with no imports or runtime calls above it',
  );
}
const workerById = new Map(workerApps.map((entry) => [entry.id, entry]));

const bannerProblems = WEB_APP_REGISTRY.flatMap((app) => {
  const own = bannerHashes.find((banner) => banner.id === app.id);
  const twin = own && bannerHashes.find((banner) => banner.id !== app.id && banner.hash === own.hash);
  const worker = workerById.get(app.id);
  return [
    existsSync(`public/logos/by-app/logo-${app.id}.svg`) ? null : `${app.id}: missing public/logos/by-app/logo-${app.id}.svg`,
    own ? null : `${app.id}: missing ${bannerPath(app.id)} (make one with npm run make:banner -- ${app.id})`,
    twin ? `${app.id}: ${bannerPath(app.id)} is the same image as ${bannerPath(twin.id)}` : null,
    worker === undefined ? `${app.id}: no entry in cloudflare-worker.js APP_REGISTRY` : null,
    worker && worker.path !== app.path ? `${app.id}: cloudflare-worker.js path is ${worker.path}, the registry's ${app.path}` : null,
    worker && worker.name !== app.name ? `${app.id}: cloudflare-worker.js name is "${worker.name}", the registry's "${app.name}"` : null,
    worker && worker.description !== app.description
      ? `${app.id}: cloudflare-worker.js description differs from the registry's`
      : null,
  ].filter((problem): problem is string => problem !== null);
});

problems.push(...bannerProblems);

// Over the worker's entries, so a phone app's shared links are held to it too.
const previewProblems = workerApps.flatMap(({ id, image }) => {
  if (pictureVersions[appBannerPath(id)] === undefined) return WEB_APP_REGISTRY.some((app) => app.id === id) ? [] : [`${id}: missing ${bannerPath(id)}`];
  return image.split('?')[0].endsWith(appBannerPath(id)) ? [] : [`${id}: cloudflare-worker.js previews it with ${image}, not its own banner`];
});
problems.push(...previewProblems);

// A picture is kept by its address, so each one ends in a version of what it shows (docs/conventions/brand.md "A new
// picture gets a new address"): written out where another service reads it, and through `pictureAddress` in the site's code.
const addressProblems = listCodeWithFullAddresses().flatMap((file) => {
  const text = readFileSync(file, 'utf8');
  const stale = staleFullAddresses(text, pictureVersions).map(({ match, path }) =>
    pictureVersions[path] === undefined
      ? `${file}: ${match} names no picture in public/`
      : `${file}: ${match} isn't the picture's current address (npm run stamp:pictures)`,
  );
  const isSiteCode = file.startsWith('src/');
  if (!isSiteCode && !/^(functions\/src|workers|packages)\//.test(file)) return stale;
  const advice = isSiteCode
    ? 'hand each address straight to pictureAddress (@/lib/app/pictureAddress; a picture in a stylesheet is set from code)'
    : "write the picture's full https:// address, then npm run stamp:pictures";
  return [
    ...stale,
    ...bareSitePictures(text).map((path) => `${file}: ${path} would keep its old picture; ${advice}`),
    ...missingSitePictures(text, pictureVersions).map((path) => `${file}: ${path} names no picture in public/`),
  ];
});
problems.push(...addressProblems);

const iconProblems = ['index.html', 'public/manifest-main.json'].flatMap((file) => {
  try {
    withPictureVersions(readFileSync(file, 'utf8'), pictureVersions);
    return [];
  } catch (error) {
    return [`${file}: ${(error as Error).message}`];
  }
});
problems.push(...iconProblems);

// A branded app shows its see-through marks beside the menu button and sets its name in its own font
// (docs/conventions/brand.md), so each file the brand names must be committed and its tagline kept short.
const brandProblems = WEB_APP_REGISTRY.flatMap((app) =>
  app.brand
    ? [`public/logos/by-app/${app.id}/mark.svg`, `public/logos/by-app/${app.id}/mark-dark.svg`, `public/fonts/${app.brand.font.file}`, `public/fonts/${app.brand.body.file}`]
        .filter((path) => !existsSync(path))
        .map((path) => `${app.id}: its brand needs ${path} (docs/conventions/brand.md)`)
        .concat(
          app.brand.tagline.length > 36
            ? [`${app.id}: its tagline is ${app.brand.tagline.length} characters; brand.md allows 36`]
            : [],
        )
        .concat(app.brand.banner === 'night' && !app.brand.night ? [`${app.id}: its banner is on night but its brand has no night colours`] : [])
    : [],
);
problems.push(...brandProblems);

// Every page an app has besides its root (a share link, a public page) gets its own link-preview text in the
// worker, so a preview never falls back to the app's own description for a page that shows something else.
const routesSource = readFileSync('src/routes/AppRoutes.tsx', 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
const routePaths = Array.from(routesSource.matchAll(/\bpath:\s*(['"`])([^'"`]+)\1/g), (match) => match[2]);
// A phone app (native/<id>/) has site pages only for the links it shares (mobile-design.md "Links people share").
const phoneAppIds = existsSync('native')
  ? readdirSync('native', { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(`native/${entry.name}/app.config.js`))
      .map((entry) => entry.name)
  : [];
// A phone app's product pages (`productPage`) are listed pages for the stores to link to, not shared links: they
// take no worker pages entry. One where people meet others has its rules there too, which both stores ask for.
const RULES_PAGES = ['waybi/rules'];
const PRODUCT_PAGE_ROUTES = (id: string) => [
  id,
  `${id}/privacy`,
  `${id}/delete-account`,
  ...RULES_PAGES.filter((path) => path.startsWith(`${id}/`)),
];
const productPageRoutes = new Set(
  MOBILE_APP_REGISTRY.filter((app) => app.productPage).flatMap((app) => PRODUCT_PAGE_ROUTES(app.id)),
);
const pagePrefixes = [...WEB_APP_REGISTRY, ...phoneAppIds.map((id) => ({ id }))].flatMap((app) =>
  routePaths
    .filter((path) => path.startsWith(`${app.id}/`) && !productPageRoutes.has(path))
    .map((path) => ({ app, prefix: `/${path.split(/(?=:)/)[0]}` })),
);
const sharePrefixes = Array.from(
  readFileSync('src/ui/Layout.tsx', 'utf8').match(/PUBLIC_SHARE_PREFIXES = \[([^\]]*)\]/)?.[1].matchAll(/'([^']+)'/g) ?? [],
  (match) => match[1],
);
const workerPrefixes = workerApps.flatMap((entry) => (entry.pages ?? []).map(({ prefix }) => ({ id: entry.id, prefix })));
const readNothing = [
  routePaths.length === 0 ? 'no `path:` in src/routes/AppRoutes.tsx' : null,
  (routesSource.match(/\bpath:/g) ?? []).length !== routePaths.length
    ? 'src/routes/AppRoutes.tsx has a `path:` that is not a plain string; write each route\'s path as a literal so the worker check sees it'
    : null,
  sharePrefixes.length === 0 ? 'no PUBLIC_SHARE_PREFIXES array in src/ui/Layout.tsx' : null,
  (routesSource.match(/children:/g) ?? []).length > 1
    ? 'src/routes/AppRoutes.tsx nests `children:` below the root; write an app route\'s full path (`app-id/s/:id`) so the worker check sees it'
    : null,
].filter((problem): problem is string => problem !== null);
problems.push(...readNothing.map((problem) => `Route check read nothing: ${problem}`));

// A phone app has no pages on the site but its product page and the links it shares (mobile-design.md "Links people
// share"): a route that is neither, or a src/apps folder for it, would be a page nothing links to. Phone apps are found
// by their native/<id>/ folder too, so one the site registry doesn't list yet is checked. A product page
// (`productPage`) is exactly these three routes, drawn from src/screens/<id>/, which the stores link to for the
// privacy policy and account deletion.
const phoneOnlyIds = [
  ...new Set([
    ...MOBILE_APP_REGISTRY.filter((app) => !getAppPlatforms(app).includes('web')).map((app) => app.id),
    ...phoneAppIds.filter((id) => !WEB_APP_REGISTRY.some((app) => app.id === id)),
  ]),
];
const isSharedLinkRoute = (id: string, path: string) =>
  workerById.get(id)?.pages?.some((page) => `/${path}`.startsWith(page.prefix)) ?? false;
const mobileOnlyProblems = phoneOnlyIds.flatMap((id) => {
  const app = MOBILE_APP_REGISTRY.find((entry) => entry.id === id);
  const productPage = app?.productPage ?? false;
  return [
    ...routePaths
      .filter((path) => (path === id || path.startsWith(`${id}/`)) && !isSharedLinkRoute(id, path))
      .filter((path) => !(productPage && PRODUCT_PAGE_ROUTES(id).includes(path)))
      .map((path) => `${id}: is a phone-only app but src/routes/AppRoutes.tsx has a route ${path} that isn't its product page or a link it shares`),
    ...(productPage
      ? [
          ...PRODUCT_PAGE_ROUTES(id)
            .filter((path) => !routePaths.includes(path))
            .map((path) => `${id}: has a product page but src/routes/AppRoutes.tsx has no route ${path}`),
          existsSync(`src/screens/${id}`) ? null : `${id}: has a product page but no src/screens/${id}/`,
          app?.path === `/${id}` ? null : `${id}: its product page lives at /${id}, not ${app?.path}`,
        ]
      : []),
    existsSync(`src/apps/${id}`) ? `${id}: is a phone-only app but has site code in src/apps/${id}/` : null,
  ];
}).filter((problem): problem is string => problem !== null);
problems.push(...mobileOnlyProblems);

const routeProblems = [
  ...pagePrefixes
    .filter(({ app, prefix }) => !workerById.get(app.id)?.pages?.some((page) => page.prefix === prefix))
    .map(({ app, prefix }) => `${app.id}: the route ${prefix}… has no pages entry in cloudflare-worker.js (its link preview and noindex)`),
  ...workerPrefixes
    .filter(({ prefix }) => !pagePrefixes.some((page) => page.prefix === prefix))
    .map(({ id, prefix }) => `${id}: cloudflare-worker.js has a pages entry for ${prefix}, which no route in AppRoutes.tsx serves`),
  ...workerApps
    .filter((entry) => !WEB_APP_REGISTRY.some((app) => app.id === entry.id) && !phoneAppIds.includes(entry.id))
    .map((entry) => `cloudflare-worker.js lists ${entry.id}, which is not a site app in APP_REGISTRY`),
  ...sharePrefixes
    .filter((prefix) => !workerPrefixes.some((page) => page.prefix === prefix))
    .map((prefix) => `Layout's PUBLIC_SHARE_PREFIXES has ${prefix}, which cloudflare-worker.js gives no pages entry`),
];

problems.push(...routeProblems);

// Text on a themed fill must stay readable in light and dark. The top strip (OfflineBanner: offline, slow, "New version ready · Update")
// is `primary` with `primary-foreground`, and its button is that pair swapped, so one ratio covers both. A pair the theme sets
// but this script cannot measure is a failure, never a skip, or the check would pass by reading nothing.
const MIN_CONTRAST = 4.5;
const CONTRAST_PAIRS = [
  ['--color-primary', '--color-primary-foreground'],
  ['--color-secondary', '--color-secondary-foreground'],
  ['--color-accent', '--color-accent-foreground'],
  ['--color-popover', '--color-popover-foreground'],
  ['--color-tooltip', '--color-tooltip-foreground'],
  ['--color-destructive', '--color-destructive-foreground'],
  ['--color-success', '--color-success-foreground'],
  ['--color-warning', '--color-warning-foreground'],
];

type Lab = [number, number, number];

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const readTokens = (css: string) =>
  new Map(
    Array.from(css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g), (match): [string, string] => [
      match[1],
      match[2].trim(),
    ]),
  );
const readBlocks = (css: string, selector: RegExp) =>
  new Map(
    Array.from(css.matchAll(new RegExp(`(?:^|\\n)${selector.source}\\s*\\{([^}]*)\\}`, 'g')), (match) => [
      ...readTokens(match[1]),
    ]).flat(),
  );

const paletteFile = 'node_modules/tailwindcss/theme.css';
const palette = existsSync(paletteFile)
  ? readTokens(stripComments(readFileSync(paletteFile, 'utf8')))
  : new Map<string, string>();
if (palette.size === 0) {
  problems.push(`${paletteFile} is missing or empty, so theme colors cannot be measured (run npm ci)`);
}

// The site's own tokens, per mode: Dreamer UI's theme, then the app shell's background and foreground; dark sits on top of light.
const siteCss = ['src/dreamer-ui.css', 'src/index.css'].map((file) => stripComments(readFileSync(file, 'utf8')));
const siteLight = new Map(siteCss.flatMap((css) => [...readBlocks(css, /@theme [\w-]+/)]));
const siteDark = new Map([...siteLight, ...siteCss.flatMap((css) => [...readBlocks(css, /\.dark/)])]);

const WHITE: Lab = [1, 0, 0];
const BLACK: Lab = [0, 0, 0];

const srgbToLab = (red: number, green: number, blue: number): Lab => {
  const linear = [red, green, blue].map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const [r, g, b] = linear;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};

const splitTopLevel = (value: string) =>
  Array.from(value).reduce<{ parts: string[]; depth: number }>(
    (state, char) => {
      if (char === ',' && state.depth === 0) return { ...state, parts: [...state.parts, ''] };
      const depth = state.depth + (char === '(' ? 1 : char === ')' ? -1 : 0);
      const parts = [...state.parts.slice(0, -1), state.parts[state.parts.length - 1] + char];
      return { parts, depth };
    },
    { parts: [''], depth: 0 },
  ).parts.map((part) => part.trim());

/** An OKLab color from `oklch()`, hex, white, black, `var()` or an oklab `color-mix()`, or null when unreadable. */
const readColor = (value: string, tokens: Map<string, string>, depth = 0): Lab | null => {
  if (depth > 8) return null;
  const reference = value.match(/^var\((--[\w-]+)\)$/);
  if (reference) {
    const next = tokens.get(reference[1]) ?? palette.get(reference[1]);
    return next ? readColor(next, tokens, depth + 1) : null;
  }
  if (value === 'white') return WHITE;
  if (value === 'black') return BLACK;
  const hex = value.match(/^#([\da-f]{3}|[\da-f]{6})$/i);
  if (hex) {
    const digits = hex[1].length === 3 ? Array.from(hex[1], (c) => c + c).join('') : hex[1];
    const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(digits.slice(i, i + 2), 16) / 255);
    return srgbToLab(r, g, b);
  }
  const oklch = value.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+|none)/);
  if (oklch) {
    const hue = ((oklch[4] === 'none' ? 0 : Number(oklch[4])) * Math.PI) / 180;
    const chroma = Number(oklch[3]);
    return [Number(oklch[1]) / (oklch[2] ? 100 : 1), chroma * Math.cos(hue), chroma * Math.sin(hue)];
  }
  const mix = value.match(/^color-mix\((.*)\)$/s);
  if (!mix) return null;
  const [space, ...stops] = splitTopLevel(mix[1]);
  if (space !== 'in oklab' || stops.length !== 2) return null;
  const parsed = stops.map((stop) => {
    const share = stop.match(/^(.*\S)\s+([\d.]+)%$/);
    return { color: readColor(share ? share[1] : stop, tokens, depth + 1), share: share ? Number(share[2]) : null };
  });
  const [first, second] = parsed;
  if (!first.color || !second.color) return null;
  const firstShare = first.share ?? (second.share === null ? 50 : 100 - second.share);
  const secondShare = second.share ?? 100 - firstShare;
  const total = firstShare + secondShare;
  if (total <= 0) return null;
  const [fa, fb] = [firstShare / total, secondShare / total];
  return [0, 1, 2].map((i) => first.color![i] * fa + second.color![i] * fb) as Lab;
};

const getLuminance = ([lightness, a, b]: Lab) => {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const [red, green, blue] = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((channel) => Math.min(1, Math.max(0, channel)));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

const getContrast = (first: Lab, second: Lab) => {
  const [a, b] = [getLuminance(first), getLuminance(second)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

const contrastProblems = listFiles('src/apps')
  .filter((file) => file.endsWith('.css'))
  .flatMap((file) => {
    const css = stripComments(readFileSync(file, 'utf8'));
    const rules = Array.from(
      css.matchAll(/html\.[\w-]+-theme(\.dark)?\s*\{([^}]*)\}/g),
      (match) => ({ isDark: match[1] !== undefined, tokens: readTokens(match[2]) }),
    );
    return [false, true].flatMap((isDark) => {
      const own = new Map([
        ...(isDark ? rules.filter((rule) => !rule.isDark) : []).flatMap((rule) => [...rule.tokens]),
        ...rules.filter((rule) => rule.isDark === isDark).flatMap((rule) => [...rule.tokens]),
      ]);
      // A dark block only overrides some tokens, so it sits on top of the light block and the site's own values.
      const tokens = new Map([...(isDark ? siteDark : siteLight), ...own]);
      const mode = isDark ? 'dark' : 'light';
      return CONTRAST_PAIRS.flatMap(([fill, text]) => {
        if (!own.has(fill) && !own.has(text)) return [];
        const [fillColor, textColor] = [fill, text].map((token) => {
          const value = tokens.get(token);
          return value ? readColor(value, tokens) : null;
        });
        if (!fillColor || !textColor) {
          return [`${file}: cannot measure ${text} on ${fill} in ${mode} (a value this check cannot read)`];
        }
        const ratio = getContrast(fillColor, textColor);
        return ratio >= MIN_CONTRAST
          ? []
          : [`${file}: ${text} on ${fill} is ${ratio.toFixed(2)}:1 in ${mode} (needs ${MIN_CONTRAST}:1)`];
      });
    });
  });

problems.push(...contrastProblems);

problems.push(...MOBILE_APP_REGISTRY.flatMap((app) => mobileWiringProblems(app.id)));

if (problems.length > 0) {
  console.error(
    `App wiring is incomplete:\n${problems.map((problem) => `  - ${problem}`).join('\n')}\nSee the New app checklist in docs/conventions/new-app.md.`,
  );
  process.exit(1);
}

console.log(
  `App wiring OK for ${APP_REGISTRY.length} apps (${WEB_APP_REGISTRY.length} on the site, ${MOBILE_APP_REGISTRY.length} mobile).`,
);
