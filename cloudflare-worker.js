const SITE_NAME = 'Moondreams Dev Apps';

const hasInviteCode = (value) => value?.trim().length === 6;
const isPresent = (value) => Boolean(value?.trim());

// `pages` (matched by path prefix, and by `pattern` when one is given) are checked before `params`; in each list the first match wins, so list the most specific link first.
// Preview text for a page whose content is private never names it: a link preview is public even when the page is locked.
const APP_REGISTRY = [
  {
    id: 'worth-the-wait',
    name: 'Worth the Wait',
    title: 'Worth the Wait - Moondreams Dev Apps',
    path: '/worth-the-wait',
    description:
      'A private space for companions to place thoughts, feelings, hopes, and desires until the right moment to share them arrives.',
    image:
      'https://moondreams-dev-apps.web.app/banners/by-app/banner-worth-the-wait.png',
    params: [
      {
        name: 'inviteCode',
        isValid: hasInviteCode,
        title: "You've been invited to join a private space on Worth the Wait",
        description:
          "You've been invited to join a private space on Worth the Wait. Accept this invitation to join the space and share your thoughts, feelings, hopes, and desires until we're ready to explore them together.",
      },
    ],
  },
  {
    id: 'nine-lives',
    name: 'Nine Lives',
    title: 'Nine Lives - Moondreams Dev Apps',
    path: '/nine-lives',
    description:
      'A private home base for cat owners to keep track of health records, visits, vaccinations, symptoms, and the everyday care that keeps a household organized.',
    image:
      'https://moondreams-dev-apps.web.app/banners/by-app/banner-nine-lives.png',
  },
  {
    id: 'waypoint',
    name: 'Waypoint',
    title: 'Waypoint - Moondreams Dev Apps',
    path: '/waypoint',
    description:
      'A collaborative trip planner for shared itineraries, live travel coordination, and the details that keep a journey running smoothly.',
    image:
      'https://moondreams-dev-apps.web.app/banners/by-app/banner-waypoint.png',
    params: [
      {
        name: 'inviteCode',
        isValid: hasInviteCode,
        title: "You're invited to plan a trip together on Waypoint",
        description:
          "Someone saved you a seat on their trip. Request to join and, once you're approved, you'll see the itinerary, stays, and shared expenses.",
      },
      {
        name: 'trip',
        isValid: isPresent,
        title: 'A trip on Waypoint',
        description:
          "Open the trip to catch up on the itinerary, today's plans, stays, and shared expenses. Trip members can jump right in.",
      },
    ],
  },
  {
    id: 'a-list',
    name: 'A-List Tracker',
    title: 'A-List Tracker - Moondreams Dev Apps',
    path: '/a-list',
    description:
      'A personal companion for AMC Stubs A-List members that turns a calendar of movie nights into ticket savings, premium-format savings, and a clear answer on whether the membership is paying for itself.',
    image:
      'https://moondreams-dev-apps.web.app/banners/by-app/banner-a-list.png',
    pages: [
      {
        prefix: '/a-list/shared/',
        title: 'A movie calendar shared on A-List Tracker',
        description:
          "Someone shared their movie plans with you. Open the link to see what's showing and when.",
      },
    ],
  },
  {
    id: 'pinch',
    name: 'Pinch',
    title: 'Pinch - Moondreams Dev Apps',
    path: '/pinch',
    description:
      'Bring in recipes from a chat, a photo or a link, plan your week and get a shopping list, with what it costs.',
    image: 'https://moondreams-dev-apps.web.app/banners/by-app/banner-pinch.png',
    pages: [
      {
        prefix: '/pinch/shared/',
        title: 'A recipe shared on Pinch',
        description:
          'Someone shared a recipe or a meal with you. Open the link to read it.',
      },
    ],
  },
  {
    id: 'runway',
    name: 'Runway',
    title: 'Runway - Moondreams Dev Apps',
    path: '/runway',
    description:
      'An income-first budget planner for money that does not arrive or leave on a tidy schedule: draft where each income day should go, look ahead to see how far the plan holds, and change it when life changes.',
    image: 'https://moondreams-dev-apps.web.app/banners/by-app/banner-runway.png',
  },
  {
    id: 'helm',
    name: 'Helm',
    title: 'Helm - Moondreams Dev Apps',
    path: '/helm',
    description:
      'A private companion for your whole life that you mostly talk to: tell its assistant what is on your mind and it keeps your tasks, people, places and notes in order, shows where each thing came from, and never changes anything without an Undo.',
    image: 'https://moondreams-dev-apps.web.app/banners/by-app/banner-helm.png',
  },
  {
    id: 'going-once',
    name: 'Going Once',
    title: 'Going Once - Moondreams Dev Apps',
    path: '/going-once',
    description:
      'Sell a lot of your things without answering every buyer yourself: add each thing once with photos and a price, bring in a co-seller you trust, and share one link that shows only what is still for sale.',
    image: 'https://moondreams-dev-apps.web.app/banners/by-app/banner-going-once.png',
    pages: [
      {
        prefix: '/going-once/s/',
        pattern: /^\/going-once\/s\/[^/]+\/[^/]+\/?$/,
        title: 'A thing for sale',
        description: 'Open the link to see it and say you are interested.',
      },
      {
        prefix: '/going-once/s/',
        title: 'Things for sale',
        description: 'Open the link to see what is still for sale.',
      },
    ],
  },
  {
    id: 'waybi',
    name: 'Waybi',
    title: 'Waybi - Moondreams Dev Apps',
    path: '/waybi',
    description:
      'Invite your people into private circles, and choose how much each circle sees: your dot on the map, a notification when you arrive or leave, or a break.',
    image: 'https://moondreams-dev-apps.web.app/banners/by-app/banner-waybi.png',
    pages: [
      {
        // An invite link (packages/shared/src/waybi/invite.ts) carries only the code, and its preview never names the
        // circle or its members: anyone a message is forwarded to sees it.
        prefix: '/waybi/join/',
        title: "You're invited to a circle on Waybi",
        description:
          'Open the invite in Waybi to see who is in the circle and join.',
      },
    ],
  },
];

// Tells search engines not to list the page or follow its links, and browsers not to send its address as a referrer, even for those that never run its JS (where the same meta tags are added).
// The copy is needed because a fetched response's headers are read-only.
function withUnlistedPageHeaders(response) {
  const result = new Response(response.body, response);
  result.headers.set('X-Robots-Tag', 'noindex, nofollow');
  result.headers.set('Referrer-Policy', 'no-referrer');
  return result;
}

// A build's files never change under one name, while the page and the worker must be re-checked on each
// load, or a phone keeps a page pointing at files the next deploy removed. A missing file is a real 404 kept nowhere: answered
// with the page instead, every cache stored that page under the file's name and the screen could not load until it expired.
const NO_CACHE_PATHS = /^\/(sw\.js|firebase-messaging-sw-[^/]+\.js|manifest[^/]*\.json)$/;

const isPageForFile = (url, response) =>
  url.pathname.startsWith('/assets/') && (response.headers.get('content-type') || '').includes('text/html');

// The edge may still hold a page stored under a file's name from before; one fetch past the cache gets the real file.
async function fetchFile(request, url) {
  const response = await fetch(request);
  if (!isPageForFile(url, response)) return response;
  await response.body?.cancel();
  return fetch(request, { cache: 'no-store' });
}

function withCachePolicy(url, response) {
  const contentType = response.headers.get('content-type') || '';
  if (url.pathname.startsWith('/assets/')) {
    // Only a missing file becomes this 404: a revalidation's 304 and a server error pass through as they are.
    if (response.status === 404 || isPageForFile(url, response)) {
      return new Response('Not found', {
        status: 404,
        headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
    if (response.status !== 200) return response;
    const result = new Response(response.body, response);
    result.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    return result;
  }
  if (NO_CACHE_PATHS.test(url.pathname) || contentType.includes('text/html')) {
    const result = new Response(response.body, response);
    result.headers.set('Cache-Control', 'no-cache');
    return result;
  }
  return response;
}

function getAppMeta(url) {
  const app = APP_REGISTRY.find((entry) => url.pathname.startsWith(entry.path));
  if (!app) {
    return null;
  }

  const match =
    (app.pages ?? []).find(
      ({ prefix, pattern }) =>
        url.pathname.startsWith(prefix) &&
        (pattern === undefined || pattern.test(url.pathname)),
    ) ??
    (app.params ?? []).find(({ name, isValid }) =>
      isValid(url.searchParams.get(name)),
    );
  if (!match) {
    return app;
  }

  const meta = {
    ...app,
    title: match.title,
    description: match.description,
    siteName: SITE_NAME,
  };
  return meta;
}

// Model files under a versioned path, from R2. Null (binding or object missing) leaves the request to Hosting.
async function fetchModelFile(request, url, env) {
  if (!env?.MODELS || !url.pathname.startsWith('/models/v1/')) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const key = url.pathname.slice(1);
  const object =
    request.method === 'HEAD'
      ? await env.MODELS.head(key)
      : await env.MODELS.get(key, { range: request.headers, onlyIf: request.headers });
  if (!object) return null;

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('ETag', object.httpEtag);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  if (request.method === 'HEAD') {
    headers.set('Content-Length', String(object.size));
    return new Response(null, { headers });
  }
  // R2 answers a failed condition with the object's details and no body.
  if (!object.body) return new Response(null, { status: 304, headers });
  if (!request.headers.has('range') || !object.range) {
    headers.set('Content-Length', String(object.size));
    return new Response(object.body, { headers });
  }
  const { offset = 0, length = object.size - offset, suffix } = object.range;
  const start = suffix === undefined ? offset : Math.max(0, object.size - suffix);
  const count = suffix === undefined ? length : object.size - start;
  headers.set('Content-Range', `bytes ${start}-${start + count - 1}/${object.size}`);
  headers.set('Content-Length', String(count));
  return new Response(object.body, { status: 206, headers });
}

// iPhone invite links (https://apps.moondreams.dev/waybi/join/<code>) open Waybi through this file. Firebase Hosting
// answers the path itself with every path on the site (`/*`) for Waybi, which would send any link to the site into
// Waybi on an iPhone that has it; the worker answers first with only Waybi's invite pages. Android's
// /.well-known/assetlinks.json stays Firebase's: an Android app claims its own paths in its intent filter.
// docs/conventions/mobile-design.md "Links people share".
const APPLE_APP_SITE_ASSOCIATION = {
  applinks: {
    details: [{ appIDs: ['FUN49PYY5V.dev.moondreams.waybi'], components: [{ '/': '/waybi/join/*' }] }],
  },
};

const appleAppSiteAssociation = () =>
  new Response(JSON.stringify(APPLE_APP_SITE_ASSOCIATION), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
  });

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const modelFile = await fetchModelFile(request, url, env);
    if (modelFile) return modelFile;

    if (url.pathname === '/.well-known/apple-app-site-association') {
      return appleAppSiteAssociation();
    }
    const userAgent = request.headers.get('user-agent') || '';

    // List of known social crawler User-Agents
    const isBot =
      /facebookexternalhit|twitterbot|linkedinbot|slackbot|discordbot|whatsapp|telegram|redditbot|pinterest|applebot|skypeuripreview|vkshare|w3c_validator|embedly|quora link preview|outbrain|nuzzel|developers\.google\.com/i.test(
        userAgent,
      );

    // Fetch the standard index.html response from Firebase Hosting
    const fetched = withCachePolicy(url, await fetchFile(request, url));
    const isUnlisted = APP_REGISTRY.some((app) =>
      (app.pages ?? []).some(({ prefix }) => url.pathname.startsWith(prefix)),
    );
    const response = isUnlisted ? withUnlistedPageHeaders(fetched) : fetched;

    const appMeta = getAppMeta(url);

    // If it's a social bot and we have custom meta for this route, rewrite the HTML tags
    if (appMeta && isBot) {
      return new HTMLRewriter()
        .on('meta[property="og:site_name"]', {
          element(e) {
            if (appMeta.siteName) {
              e.setAttribute('content', appMeta.siteName);
            }
          },
        })
        .on('meta[property="og:title"]', {
          element(e) {
            e.setAttribute('content', appMeta.title);
          },
        })
        .on('meta[property="og:description"]', {
          element(e) {
            e.setAttribute('content', appMeta.description);
          },
        })
        .on('meta[property="og:image"]', {
          element(e) {
            e.setAttribute('content', appMeta.image);
          },
        })
        .on('meta[property="og:url"]', {
          element(e) {
            e.setAttribute('content', url.href);
          },
        })
        .on('meta[name="twitter:title"]', {
          element(e) {
            e.setAttribute('content', appMeta.name);
          },
        })
        .on('meta[name="twitter:image"]', {
          element(e) {
            e.setAttribute('content', appMeta.image);
          },
        })
        .transform(response);
    }

    return response;
  },
};
