# Waybi map tiles at launch: a plan for self-hosting

The private beta draws its map from OpenFreeMap (draft #1653, `docs/decisions/2026-12-21-waybi-map.md` on `waybi-map`). OpenFreeMap is free and has no key, but it is run by one person on donations and "may discontinue it at any time without notice" ([terms](https://openfreemap.org/tos/)). For launch, the owner asked to plan self-hosting too: one Protomaps PMTiles file of OpenStreetMap, served from our own account. Prices and quotes below were read Dec 20–21, 2026.

## Where the file lives

**Recommended: Cloudflare R2 + a Worker** (Protomaps' pick for "budget-minded beginners", [deploy](https://docs.protomaps.com/deploy/)). The `.pmtiles` file sits in an R2 bucket; Protomaps' ready-made Worker turns `/{name}/{z}/{x}/{y}.mvt` into byte ranges of the file and caches each tile at Cloudflare's edge ([Cloudflare guide](https://docs.protomaps.com/deploy/cloudflare)). Notes from that guide:

- Edge caching needs the Worker on a custom domain in a Cloudflare zone; `workers.dev` doesn't cache. Cache purges are zone-wide, so Protomaps suggests a dedicated zone.
- Uploads over 300 MB go through rclone or `pmtiles upload`, not the dashboard.
- R2 can be slow on a miss ("500ms or higher"); the edge cache hides most of it.

**Why z/x/y and not `pmtiles://`.** MapLibre Native reads `pmtiles://https://…` directly since Android 11.8.0 / iOS 6.10.0 ([newsletter](https://maplibre.org/news/2025-02-03-maplibre-newsletter-january-2025/)), and maplibre-react-native 11.5.2 bundles Android 13.6.1 and iOS 6.31.0, so it would work. But MapLibre's own page says "PMTiles sources do not support offline pack downloads or caching" ([PMTiles example](https://maplibre.org/maplibre-native/android/examples/data/PMTiles/)). Plain z/x/y URLs keep the phone's tile cache and the edge cache, and keep the style shaped as it is today.

**Firebase (project `moondreams-dev-apps`).** Hosting caps a file at 2 GB and charges $0.15/GB past 360 MB/day ([Hosting pricing](https://firebase.google.com/docs/hosting/usage-quotas-pricing)), and can't turn z/x/y into ranges without a Function. Cloud Storage could hold the file for `pmtiles://`, with 100 GB/month of free downloads in us-central1/us-west1/us-east1 and Cloud Storage prices past that ([Firebase pricing](https://firebase.google.com/pricing)), but it loses both caches. Fine for the beta's size, costly at 10k (below).

**Others:** Cloud Run with go-pmtiles plus Cloud CDN ([GCP guide](https://docs.protomaps.com/deploy/google-cloud)), AWS (costliest per Protomaps), or a paid host as the escape hatch.

## Size and refresh

- **Planet:** "roughly 120 gigabytes, including zoom levels from 0 to 15"; each zoom level dropped roughly halves it ([downloads](https://docs.protomaps.com/basemaps/downloads)).
- **Region:** `pmtiles extract planet.pmtiles us.pmtiles --bbox=…` or `--region=area.geojson` cuts any area ([CLI](https://docs.protomaps.com/pmtiles/cli)). A cut leaves the map blank when someone travels outside it, so the plan uses the planet.
- **Refresh:** Protomaps publishes daily builds and keeps a week of them; it says "hotlinking to these downloads are discouraged", so copy into our bucket. A basemap doesn't need daily data: a **monthly scheduled GitHub Action** that picks the newest build, checks its BLAKE3 hash, copies it into R2 under a dated name (`rclone copyurl` straight into the bucket, since a hosted runner's disk can't hold 120 GB; confirm in the first run), points the Worker's `PMTILES_PATH` at it, checks a few tiles, then deletes the old file. Tiles cache for a day (`max-age=86400`), so a day of mixed old and new tiles is fine.

## Monthly cost

Assumptions: 5 map opens per person per day, about 40 tiles per open, half served from the phone's own cache, so **~100 tile requests per person per day (~3,000 a month)**, ~40 KB each. Half of requests miss the edge cache at 10k people (all may miss at small scale); each miss reads R2 up to twice. Planet file, 120 GB.

Prices: R2 $0.0185/GB-month (new rate; subscriptions started before Jan 1, 2027 pay $0.015 until Mar 15, 2027), 10 GB free; Class B reads $0.36/million, 10 million free; **egress free** ([R2](https://developers.cloudflare.com/r2/pricing/)). Workers Free: 100,000 requests a day. Workers Paid: $5/month with 10 million requests and 30 million CPU-ms, then $0.30/million and $0.02/million CPU-ms; cache hits are billed as requests but use no CPU ([Workers](https://developers.cloudflare.com/workers/platform/pricing/)).

| People a day | Requests a month | Cloudflare | Firebase Storage (`pmtiles://`, for comparison) |
| --- | --- | --- | --- |
| Beta, ~10 | 30k | **~$2** (R2 storage; Workers Free) | ~$3 (storage) |
| 1,000 | 3M | **~$7** ($5 Workers + $2 R2; reads inside free) | ~$7 |
| 10,000 | 30M | **~$20** ($11 Workers, ~$7 R2 reads, $2 storage) | ~$150 (1.2 TB egress at ~$0.12/GB, plus ops) |

Plus the domain (below). Fonts are a few MB and round to zero.

## Fonts, sprite and style

- **Glyphs:** copy `Noto Sans Regular` and `Noto Sans Medium` from [protomaps/basemaps-assets](https://github.com/protomaps/basemaps-assets) (SIL Open Font License) to the same Cloudflare domain under `/fonts/{fontstack}/{range}.pbf`. Absolute URLs are required ([security and privacy](https://docs.protomaps.com/guide/security-privacy)). Those assets have no Bold, so labels move from `Noto Sans Bold` to `Medium`.
- **Sprite:** none. Waybi's style draws no icons or shields.
- **Style:** still built in the app from the tokens `land`, `water`, `park`, `road`, `muted` and `muted-foreground`, light and dark. Protomaps' layers differ from OpenMapTiles' ([layers](https://docs.protomaps.com/basemaps/layers)): `earth` (land), `landuse` (kinds `park`, `garden`, `grass`…), `water`, `roads` (kinds `highway`, `major_road`, `minor_road`, `path`), `buildings`, `places`. Write a second style builder for that schema, by hand like today or with `@protomaps/basemaps` `layers()` and a flavor made from the tokens ([MapLibre guide](https://docs.protomaps.com/basemaps/maplibre)), whichever matches the canvas boards `ScreenMap` and `DarkMap` in screenshots. Its `pois` layer (kind and name) takes the place of OpenMapTiles' `poi` for the shop and landmark names (`src/map/storeLabels.ts`): the same allowlist of kinds in Protomaps' names, small grey text from zoom 15, no icons. Keep the OpenFreeMap builder for the fallback.

## Credit

The data is an ODbL Produced Work and "OpenStreetMap attribution required" ([downloads](https://docs.protomaps.com/basemaps/downloads)). OSM's guidelines want the credit in a map corner, "visible to users without requiring any interaction", linking to openstreetmap.org/copyright ([guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines)). Waybi's always-on credit already does that; its text becomes **"© OpenStreetMap · Protomaps"**, with the provider's credit coming from the same config as the tiles.

## Privacy

Any tile host sees the phone's IP address and which tiles it asks for: the area on screen, often near the person. Never their location fix, account or circle. OpenFreeMap keeps no IPs in access logs (error logs may hold them), deletes logs after 7 days, uses Cloudflare as its CDN, and "We don't identify or track devices or users" ([privacy](https://openfreemap.org/privacy/)). On our own Worker, leave Workers Logs and Logpush off.

Privacy policy sentences:

- **Beta:** "To draw the map, Waybi loads map tiles from OpenFreeMap, a free map service delivered through Cloudflare, which receives your IP address and the area of the map on your screen, never your location or your account; OpenFreeMap says it doesn't track devices and deletes its logs within 7 days."
- **Launch:** "To draw the map, Waybi loads map tiles from our own map server, hosted on Cloudflare, which receives your IP address and the area of the map on your screen, never your location or your account; we keep no logs of these requests."

## The switch-over

- **Config, not a store release.** Add a `map` field to the existing Firestore doc `appConfig/waybi` (already read by the version gate): `{ provider: 'protomaps' | 'openfreemap' }`. The app ships both style builders and the allowed hosts in code, so the doc only picks one and can't point phones at an arbitrary URL. A missing or unreadable doc means the built-in default. Flipping the field changes every phone on its next map open.
- **Fallback.** If the map fails to load (`onDidFailLoadingMap`), or no tile arrives within a few seconds, switch to the other provider for that session and log it. Rolling back is one field.
- **What to test:** each provider in light and dark against the canvas boards; labels render, shop and landmark names only from zoom 15; zooms 0–15 and past 15; another continent; airplane mode and back (phone cache); the fallback against a dead host; the credit for each provider; only our domain in the network log; `Cf-Cache-Status: HIT` on a repeat; `.maestro/ci/map.yaml` on both; the Action run first on a small extract.

## Recommendation

Cloudflare R2 + the Protomaps Worker, planet file, monthly refresh by GitHub Action, z/x/y URLs, fonts on the same domain, picked by `appConfig/waybi.map` with OpenFreeMap as the fallback. Keep OpenFreeMap for the beta. Build it after the beta's map is checked on phones, before launch.

## Owner decisions

1. **A Cloudflare account** with Workers Paid ($5/month) once past ~1,000 people a day (Free covers the beta), with R2 turned on.
2. **The domain:** move `moondreams.dev`'s DNS to Cloudflare, or register a separate small domain for tiles only (a yearly fee), as Protomaps suggests.
3. **A spending alert** on the Cloudflare account, and who gets it.
4. **Planet or a region cut** (planet assumed).
5. **The policy sentences** above, once the launch one is true.
