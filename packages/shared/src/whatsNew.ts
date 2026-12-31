// What's new, for any app under native/ (docs/conventions/telling-people.md): the shape of an app's list, and when the
// small card on its home shows. The card shows once per version on each phone, only on a phone that used the app
// before that version, and goes once it's opened, closed or 14 days old. What a phone has seen stays on that phone.

export type WhatsNewEntry<Icon extends string = string> = {
  /** Leads the entry in the beta notes; the app draws `icon`. */
  emoji: string;
  icon: Icon;
  title: string;
  description: string;
  /** A button under the entry, when there is a screen to see it on (never a tab: a push would open a second one). */
  open?: { label: string; href: string };
};

export type WhatsNewRelease<Icon extends string = string> = {
  version: string;
  /** YYYY-MM-DD, the day the version was bumped. */
  date: string;
  /** Whether the version gets the card. A quiet version is only listed on the What's new page. */
  showModal: boolean;
  /** What changed in what others see of the person, in one true line. Always there from the first version that has it. */
  whoSeesYou?: string;
  /** The biggest thing first: the card names it. */
  entries: WhatsNewEntry<Icon>[];
};

export type NewsCard = { version: string; title: string };

/** What this phone has seen: news up to and including `seen`, and when the card now waiting first showed. */
export type NewsRecord = { seen: string; shown: { version: string; atMs: number } | null };

const DAY_MS = 24 * 60 * 60 * 1000;
/** A card nobody touches leaves after this long. */
export const CARD_LASTS_MS = 14 * DAY_MS;
/** A version older than this isn't news any more. */
export const NEWS_LASTS_MS = 90 * DAY_MS;
/** Away this long, coming back is a new visit. Less is the same one: a photo picker or a permission question. */
export const NEW_VISIT_MS = 10 * 60 * 1000;

/** Compares dotted versions number by number: 0.10.0 is newer than 0.9.3. */
export function isNewerVersion(version: string, than: string): boolean {
  const a = version.split('.').map(Number);
  const b = than.split('.').map(Number);
  for (let part = 0; part < Math.max(a.length, b.length); part += 1) {
    const difference = (a[part] ?? 0) - (b[part] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

/** The card to show now, or null. Someone who skipped versions gets one card, naming the newest version's first entry. */
export function newsCard(
  releases: readonly WhatsNewRelease[],
  record: NewsRecord,
  current: string,
  nowMs: number,
): NewsCard | null {
  const unseen = releases.filter(
    (release) =>
      release.showModal &&
      release.entries.length > 0 &&
      isNewerVersion(release.version, record.seen) &&
      !isNewerVersion(release.version, current) &&
      nowMs - Date.parse(release.date) < NEWS_LASTS_MS,
  );
  if (unseen.length === 0) return null;
  const newest = unseen.reduce((best, release) => (isNewerVersion(release.version, best.version) ? release : best));
  if (record.shown?.version === newest.version && nowMs - record.shown.atMs >= CARD_LASTS_MS) return null;
  return { version: newest.version, title: newest.entries[0].title };
}

function readRecord(value: string | null): NewsRecord | null {
  if (value === null) return null;
  try {
    const { seen, shown } = JSON.parse(value) as Partial<NewsRecord>;
    if (typeof seen !== 'string') return null;
    const isShown = typeof shown?.version === 'string' && typeof shown.atMs === 'number';
    return { seen, shown: isShown ? shown : null };
  } catch {
    return null;
  }
}

type Storage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
};

/**
 * One copy of what this phone has seen, read once as the app starts. The storage and the clock are passed in, so a
 * check can run it in Node. With storage that can't be read there is no card: news is never worth an error.
 */
export function createNewsStore(options: {
  storage: Storage;
  key: string;
  /** A key the app has already saved as 'true' on any phone it was used on, so an update is told from a new install. */
  usedBeforeKey: string;
  releases: readonly WhatsNewRelease[];
  current: string;
  now?: () => number;
  onError?: (error: unknown) => void;
}) {
  const { storage, key, usedBeforeKey, releases, current, now = Date.now, onError } = options;
  let record: NewsRecord | null = null;
  let heldAtMs: number | null = null;
  let leftAtMs: number | null = null;
  let card: NewsCard | null = null;
  const listeners = new Set<() => void>();

  const refresh = () => {
    const next = record === null || heldAtMs !== null ? null : newsCard(releases, record, current, now());
    if (next?.version === card?.version) return;
    card = next;
    listeners.forEach((listener) => listener());
  };
  const save = (value: NewsRecord) => {
    record = value;
    refresh();
    // Not saved, the same card shows once more next time.
    storage.setItem(key, JSON.stringify(value)).catch((error: unknown) => onError?.(error));
  };

  const loaded = Promise.all([storage.getItem(key), storage.getItem(usedBeforeKey)])
    .then(([saved, usedBefore]) => {
      if (record !== null) return;
      const before = readRecord(saved);
      if (before === null) save({ seen: usedBefore === 'true' ? '0.0.0' : current, shown: null });
      else {
        record = before;
        refresh();
      }
    })
    .catch((error: unknown) => onError?.(error));

  return {
    loaded,
    get: () => card,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** The card is on screen: its 14 days start the first time. */
    shown() {
      if (card === null || record === null || record.shown?.version === card.version) return;
      save({ ...record, shown: { version: card.version, atMs: now() } });
    },
    /** Opened or closed: nothing up to this version shows again. */
    close: () => save({ seen: current, shown: null }),
    /**
     * The person came for something else (an invite, a link) or was just asked something bigger (a missing
     * permission): news waits for the next time they open the app.
     */
    hold() {
      heldAtMs = now();
      refresh();
    },
    /** The app went to the background. */
    left() {
      leftAtMs = now();
    },
    /** The app came back to the front. A hold ends only after a real absence since it began. */
    opened() {
      if (heldAtMs !== null && leftAtMs !== null && leftAtMs > heldAtMs && now() - leftAtMs >= NEW_VISIT_MS) heldAtMs = null;
      refresh();
    },
    /** Development builds only: brings the card back, as on a phone that just updated. */
    replay: () => save({ seen: '0.0.0', shown: null }),
  };
}
