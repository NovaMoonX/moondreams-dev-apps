// Open in maps: a person's spot in the viewer's own map app. The pin there is labelled by the place or the time,
// never by the person, since the map app's company keeps what it is handed; the name is only for Waybi's own line
// and to keep a place named after the person out of the label.
// Pure, with no imports, so `npm run open-in-maps:check` runs it on Node.

/** How fresh the spot is, as `src/data/freshness.ts` reads it. */
type SpotFreshness = 'live' | 'recent' | 'gettingOld' | 'lastKnown' | 'break' | 'none';

export type OpenInMapsInput = {
  /** The person's name, for Waybi's own words only; it never reaches the link. */
  name: string | null;
  spot: { lat: number; lon: number } | null;
  freshness: SpotFreshness;
  /** The person's saved place they are at, if any; the pin's label then names it. */
  placeName: string | null;
  /** The spot's age in the list's words (`formatAge`: "4 min ago", "Just now"). */
  ageText: string;
  /** When the spot was taken, with its date (`formatSeenAt`: "Dec 22, 8:20 AM"), so the label stays true later. */
  seenAtText: string;
  platform: 'android' | 'ios';
};

export type OpenInMapsAction = {
  /** The link that opens the phone's default map app (Android) or Apple Maps (iPhone). */
  url: string;
  /** Opened in the browser when no app takes the link. */
  fallbackUrl: string;
  /** The pin's label in the map app. */
  label: string;
  /** The line under the button, saying how old the spot is. */
  subtitle: string;
};

/** Five decimals is about a metre: as exact as a phone's fix, without the noise of more digits. */
const DECIMALS = 5;

const round = (value: number) => Number(value.toFixed(DECIMALS)).toString();

/** The words of a name, to keep out of a place label ("Kai's flat"); one-letter words are left alone. */
const nameWords = (name: string | null) =>
  (name ?? '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 1);

/**
 * A place name made safe for a pin's label: no brackets (a `geo:` label sits in them), one line, short, and none at
 * all when it carries the person's name.
 */
function cleanPlace(placeName: string | null, name: string | null): string | null {
  const cleaned = (placeName ?? '').replace(/[()\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  const words = new Set(cleaned.toLowerCase().split(/[^\p{L}\p{N}]+/u));
  if (cleaned === '' || nameWords(name).some((word) => words.has(word))) return null;
  return cleaned;
}

/** The pin's label: the place when they're at one, else a plain "Waybi spot", with when it was seen. */
function pinLabel(freshness: SpotFreshness, placeName: string | null, name: string | null, seenAtText: string): string {
  const where = cleanPlace(placeName, name) ?? 'Waybi spot';
  return freshness === 'lastKnown' ? `${where} · last seen ${seenAtText}` : `${where} · seen ${seenAtText}`;
}

/** The line under Open in maps, in Waybi's words, where the name is fine; an old spot says so. */
function subtitleFor(freshness: SpotFreshness, name: string | null, ageText: string): string {
  const age = ageText.toLowerCase();
  const theirs = name === null ? 'their' : `${name}’s`;
  if (freshness === 'live') return `Opens your maps app at ${name === null ? 'where they are' : `where ${name} is`} now.`;
  if (freshness === 'lastKnown') {
    return `Opens your maps app at ${name === null ? 'where they were' : `where ${name} was`} last seen, ${age}.`;
  }
  if (freshness === 'gettingOld') return `Opens your maps app at ${theirs} spot, seen ${age}. They may have moved since.`;
  return `Opens your maps app at ${theirs} spot, seen ${age}.`;
}

/**
 * The Open in maps action for a person, or null when the viewer can't see their exact spot (no spot, a break, a
 * circle they don't share their spot with), so the action never offers more than the map already shows.
 */
export function openInMapsAction(input: OpenInMapsInput): OpenInMapsAction | null {
  const { spot, freshness, placeName, ageText, seenAtText, platform, name } = input;
  if (spot === null || freshness === 'none' || freshness === 'break') return null;
  if (!Number.isFinite(spot.lat) || !Number.isFinite(spot.lon)) return null;
  const lat = round(spot.lat);
  const lon = round(spot.lon);
  const label = pinLabel(freshness, placeName, name, seenAtText);
  const query = encodeURIComponent(label);
  const url =
    platform === 'android'
      ? `geo:${lat},${lon}?q=${lat},${lon}(${query})`
      : `https://maps.apple.com/?ll=${lat},${lon}&q=${query}`;
  return {
    url,
    fallbackUrl: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`,
    label,
    subtitle: subtitleFor(freshness, name, ageText),
  };
}
