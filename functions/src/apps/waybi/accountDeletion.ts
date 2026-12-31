import { blockPath } from './blocks.js';
import {
  removeCircleInvites,
  syncMember,
  type SharingLog,
  type SharingStore,
} from './sharingSync.js';

/**
 * How long after asking an account is deleted: two hours short of 14 days, so the hourly sweep always finishes inside
 * the 14 days the person is promised.
 */
export const DELETION_DELAY_MS = 14 * 24 * 60 * 60 * 1000 - 2 * 60 * 60 * 1000;

/** The most accounts one sweep deletes; the rest wait for the next hour. */
export const DELETIONS_PER_SWEEP = 100;

/**
 * What happens to the person's own places in their circles when the account goes: `leave` leaves them for the others
 * (without the person's id or name), `take` removes them. A request with no answer (the person had no places in a circle) sends nothing,
 * which counts as `take`.
 */
export type PlacesChoice = 'leave' | 'take';

/** Who a kept place was added by once its maker's account is gone: not a uid, so nobody in a circle matches it. */
export const FORMER_MEMBER = 'left';
/** The name a kept place shows once its maker's account is gone, read as "Added by someone who left". */
export const FORMER_MEMBER_NAME = 'someone who left';

/** `waybi/deletions/{uid}`: written only by the server, read by its owner. `startedAt` is set once deleting begins. */
export type DeletionRecord = {
  requestedAt: number;
  deleteAt: number;
  startedAt: number | null;
  places: PlacesChoice;
};

/** The database calls the deletion needs: the sharing store's, plus the query for records that are due. */
export type DeletionStore = SharingStore & {
  /** The uids whose `deleteAt` is at or before `now`, oldest first, at most `limit`. */
  dueUids: (now: number, limit: number) => Promise<string[]>;
};

/** The sign-in account behind the person, which the site's other apps share. */
export type AccountPort = {
  /** Whether the person has used the site's other apps with this sign-in (the site writes `users/{uid}`). */
  usesOtherApps: (uid: string) => Promise<boolean>;
  /** Deletes the sign-in account with every way in; one already gone counts as deleted. */
  deleteUser: (uid: string) => Promise<void>;
  /** Takes the phone number off a sign-in account that is kept. */
  removePhone: (uid: string) => Promise<void>;
  /** Deletes one Firestore document; one already gone counts as deleted. */
  deleteDocument: (path: string) => Promise<void>;
  /** Deletes every report they made and every report about them, pictures included; throws when any is left. */
  deleteReports: (uid: string) => Promise<void>;
};

export type DeletionLog = SharingLog & {
  info: (event: string, fields: Record<string, string | number>) => void;
  error: (event: string, fields: Record<string, string | number>) => void;
};

const deletionPath = (uid: string) => `waybi/deletions/${uid}`;

/**
 * Every Realtime Database node under `waybi/` that holds one person's own records at `waybi/<node>/{uid}`. The sweep
 * removes each whole. A node that isn't in the database yet (another lane's, still in review) is removed as a no-op,
 * so list it as soon as its rules exist. `check:waybi-deletion` reads database.rules.json and fails when a node keyed
 * by the signed-in person's id is in neither this list nor `PERSON_NODES_HANDLED_APART`.
 * Circle-owned data (`circles`, `circlePlaces`) is not here: leaving a circle settles it, and the person's own places
 * in a circle follow the leave-or-take rule in the places lane.
 */
export const PERSON_NODES = [
  'live', // latest spot
  'stream', // Live record (#1680)
  'points', // day history points
  'history', // day history (#1698)
  'historyWork', // where working out today's day got to (server-only)
  'visits', // place arrivals and leavings (#1707)
  'devices', // push tokens (#1705)
  'alertsFor', // alerts waiting for them (#1708)
  'checkIns', // asks to check in made to them (#1711); theirs to others are in PERSON_KEYS_UNDER_OTHERS
  'userPlaces', // their own places (#1697)
  'placeQuiet', // places they hear nothing about (#1697)
  'userCircles', // which circles they are in, removed after leaving each
  'inviteMisses', // wrong invite codes counted (#1655)
  'myPhoto', // their photo for their own pin (#1765)
  'historyShared', // the shared copy of their day history (#1698)
  'historyOff', // whom they turned day history off for (#1698)
  'breaks', // their breaks kept for day history, server-only (#1698)
  'historyAsks', // asks to see their day made to them; theirs to others are in PERSON_KEYS_UNDER_OTHERS
  'historyYes', // the people they said yes to, one by one
  'historyStart', // when they first said yes to sharing their day
  'historyTimes', // their level and break in each circle over time, for cutting copies of their day (server-only)
  'historyBlocks', // when their blocks started and ended, for cutting copies of their day (server-only)
  'historyPicks', // their phone's newest offline stretch in each circle, for cutting copies of their day (server-only)
  'rulesOk', // which rules they agreed to, and when
  'blocks', // whom they blocked; who blocked them is `settleBlocksOf`
  'myReports', // their own list of the problems they reported; the reports go first, by `deleteReports`
  'reportSends', // how many they sent today, and the keys of what they sent
  'liveWanted', // their own level, break and Go Live per circle, for their phone's Live (server-only writes)
  'settings', // their own settings, such as being told when their location stops updating
  'quietPhones', // the server's note of a quiet phone and the notifications sent about it (server-only)
  'watchMode', // "I only want to see my people", kept on the account (#1759)
  'placeQuietEnded', // when they last turned a place's "People can hear when I'm here" back on, for arrival alerts (server-only)
  'visitQuiet', // when they last stopped being Hidden or on a break, per circle, for arrival alerts (server-only)
] as const;

/**
 * Their id as the second key under someone else's: what others asked to hear about them, the asks to check in they
 * made, and others' day history switches that name them. Cleared under everyone who holds one (`holdersOf`), so
 * someone they stopped sharing with before they deleted their account is cleared too, not only today's contacts.
 */
export const PERSON_KEYS_UNDER_OTHERS = [
  (other: string, uid: string) => `waybi/alertsFor/${other}/${uid}`, // #1708
  (other: string, uid: string) => `waybi/checkIns/${other}/${uid}`, // #1711
  (other: string, uid: string) => `waybi/historyOff/${other}/people/${uid}`, // #1698
  (other: string, uid: string) => `waybi/historyAsks/${other}/${uid}`, // asks to see a day they made
  (other: string, uid: string) => `waybi/historyYes/${other}/${uid}`, // yeses others gave them
  (other: string, uid: string) => `waybi/historyShared/${other}/${uid}`, // their copies of others' days
  (other: string, uid: string) => `waybi/historyBlocks/${other}/${uid}`, // others' blocks of them, kept for copies
] as const;

/**
 * Top-level nodes that are not keyed by a person, so the code scan in `check:waybi-deletion` leaves them alone.
 */
export const NODES_NOT_KEYED_BY_PERSON = [
  'circles',
  'circleTombstones',
  'circlePlaces', // circle-owned: settled by the places lane's leave-or-take rule
  'circleInvites', // keyed by circle: its current code; the sweep removes a code the person made (#1655)
  'invites', // keyed by code: a code the person made goes with them, the rest stay with their circles (#1655)
  'circlePhotos', // keyed by circle: leaving a circle removes their copy there (#1765)
  'problemReports', // keyed by number: theirs go by `deleteReports`, with their pictures
  'personReports', // the same, theirs and the ones about them
  'circlePicture', // keyed by circle: the circle's own picture; leaving a circle removes a photo they gave it
  'meta',
  'jobRuns', // keyed by job name: when each scheduled job last finished well, no one's data (jobRuns.ts)
] as const;

/**
 * Nodes keyed by the person's id that the sweep clears with their own steps rather than as a whole: shares both ways
 * with each mirror, grants both ways, and the deletion request itself, which goes last.
 */
export const PERSON_NODES_HANDLED_APART = [
  'direct',
  'directTo',
  'access',
  'deletions',
] as const;

/**
 * Firestore documents of the person's for Waybi: when they started using it, and their request to use it. The
 * site's `users/{uid}` is not here: it belongs to the site's other apps and decides whether the sign-in is kept.
 * `check:waybi-deletion` fails when firestore.rules gains a `/apps/waybi/<collection>/{uid}` (or an
 * `/apps/{appId}/<collection>/{uid}`) this list doesn't name.
 */
export const PERSON_DOCUMENT_COLLECTIONS = ['usage', 'accessRequests'] as const;

const personPaths = (uid: string) =>
  PERSON_NODES.map((node) => `waybi/${node}/${uid}`);

const personDocuments = (uid: string) =>
  PERSON_DOCUMENT_COLLECTIONS.map(
    (collection) => `apps/waybi/${collection}/${uid}`,
  );

const keysOf = (value: unknown) =>
  typeof value === 'object' && value !== null ? Object.keys(value) : [];

/** A stored deletion record, or null when it is missing or not one. */
export function readDeletion(value: unknown): DeletionRecord | null {
  if (typeof value !== 'object' || value === null) return null;
  const { requestedAt, deleteAt, startedAt, places } = value as Record<
    string,
    unknown
  >;
  if (typeof requestedAt !== 'number' || typeof deleteAt !== 'number')
    return null;
  return {
    requestedAt,
    deleteAt,
    startedAt: typeof startedAt === 'number' ? startedAt : null,
    places: places === 'leave' ? 'leave' : 'take',
  };
}

// The Realtime Database stores no nulls, so a record that hasn't started is written without `startedAt`.
const toStored = ({ startedAt, ...rest }: DeletionRecord) =>
  startedAt === null ? rest : { ...rest, startedAt };

/**
 * Asks for the person's account to be deleted, on the server's clock. Asking again while a request stands keeps the
 * first date, so it never moves, and takes the newer answer about places. Their latest spot goes at once: while the request stands the rules refuse new
 * spots and day history and every read of them by anyone else.
 */
export async function requestDeletion(
  store: SharingStore,
  uid: string,
  now: number,
  places: PlacesChoice = 'take',
): Promise<DeletionRecord> {
  await store.transaction(deletionPath(uid), (current) => {
    const existing = readDeletion(current);
    return toStored(
      existing
        ? {
            ...existing,
            places: existing.startedAt === null ? places : existing.places,
          }
        : {
            requestedAt: now,
            deleteAt: now + DELETION_DELAY_MS,
            startedAt: null,
            places,
          },
    );
  });
  const record = readDeletion(await store.read(deletionPath(uid)));
  if (!record)
    throw new Error('the deletion request was not there after writing it');
  await store.write(`waybi/live/${uid}`, null);
  return record;
}

/**
 * Takes a deletion request back. `none` when there was none (also fine to the person), `started` when the sweep has
 * begun deleting, which can't be undone.
 */
export async function cancelDeletion(
  store: SharingStore,
  uid: string,
): Promise<'cancelled' | 'none' | 'started'> {
  const isStarted = (value: unknown) => readDeletion(value)?.startedAt != null;
  const before = await store.read(deletionPath(uid));
  if (isStarted(before)) return 'started';
  await store.transaction(deletionPath(uid), (current) =>
    isStarted(current) ? undefined : null,
  );
  if (isStarted(await store.read(deletionPath(uid)))) return 'started';
  return readDeletion(before) ? 'cancelled' : 'none';
}

export type DeletedAccount = {
  circles: number;
  shares: number;
  /** `site` when the sign-in account was kept for the site's other apps, `none` when it was deleted. */
  kept: 'site' | 'none';
};

/**
 * Marks a due request as started, so it can no longer be cancelled. Returns false when it was cancelled or isn't
 * due. A request already started (an earlier sweep that failed part way) is claimed again, so the deletion finishes.
 */
async function claim(store: SharingStore, uid: string, now: number) {
  await store.transaction(deletionPath(uid), (current) => {
    const record = readDeletion(current);
    if (record === null) return null;
    if (record.deleteAt > now) return undefined;
    return toStored({ ...record, startedAt: record.startedAt ?? now });
  });
  const record = readDeletion(await store.read(deletionPath(uid)));
  return record !== null && record.startedAt !== null && record.deleteAt <= now;
}

/** Whether a circle's current invite code was made by this person (it carries their id and their name). */
async function inviteMadeBy(store: SharingStore, cid: string, uid: string) {
  const entry = await store.read(`waybi/circleInvites/${cid}`);
  const code =
    typeof entry === 'object' && entry !== null
      ? (entry as Record<string, unknown>).code
      : null;
  if (typeof code !== 'string') return false;
  const invite = await store.read(`waybi/invites/${code}`);
  return (
    typeof invite === 'object' &&
    invite !== null &&
    (invite as Record<string, unknown>).createdBy === uid
  );
}

/**
 * The person's own places in each circle they are in, before they leave: removed for `take`; for `leave`, left for the
 * others with the maker shown as someone who left, so the copy keeps neither their id nor their name and anyone still
 * there can change it. A place someone else made that they changed last is marked as changed by its maker.
 */
async function settlePlaces(
  store: SharingStore,
  uid: string,
  choice: PlacesChoice,
) {
  const cids = keysOf(await store.read(`waybi/userCircles/${uid}`)).sort();
  await cids.reduce(async (previous, cid) => {
    await previous;
    const places = await store.read(`waybi/circlePlaces/${cid}`);
    if (typeof places !== 'object' || places === null) return;
    await Promise.all(
      Object.entries(places as Record<string, unknown>).map(([pid, value]) => {
        if (typeof value !== 'object' || value === null) return undefined;
        const { createdBy, updatedBy } = value as Record<string, unknown>;
        const path = `waybi/circlePlaces/${cid}/${pid}`;
        if (createdBy === uid)
          return choice === 'take'
            ? store.write(path, null)
            : store.write(path, {
                ...value,
                createdBy: FORMER_MEMBER,
                addedByName: FORMER_MEMBER_NAME,
                updatedBy: updatedBy === uid ? FORMER_MEMBER : updatedBy,
              });
        if (updatedBy === uid)
          return store.write(`${path}/updatedBy`, createdBy);
        return undefined;
      }),
    );
  }, Promise.resolve());
}

/**
 * Removes the person from each circle they are in; the sharing sync settles grants and removes emptied circles. A
 * circle's invite code that they made goes first, since it holds their id and name; the next member to invite gets a
 * fresh one.
 */
async function leaveCircles(store: SharingStore, uid: string, log: SharingLog) {
  const cids = keysOf(await store.read(`waybi/userCircles/${uid}`)).sort();
  await cids.reduce(async (previous, cid) => {
    await previous;
    if (await inviteMadeBy(store, cid, uid))
      await removeCircleInvites(store, cid);
    await store.write(`waybi/circles/${cid}/members/${uid}`, null);
    await syncMember(store, cid, uid, { log });
  }, Promise.resolve());
  return cids.length;
}

/** Ends the direct shares they made and the ones made to them, each with its mirror in the viewer's list. */
async function endDirectShares(store: SharingStore, uid: string) {
  const [viewers, owners] = await Promise.all([
    store.read(`waybi/direct/${uid}`).then(keysOf),
    store.read(`waybi/directTo/${uid}`).then(keysOf),
  ]);
  await Promise.all([
    ...viewers.map((viewer) =>
      store.write(`waybi/directTo/${viewer}/${uid}`, null),
    ),
    ...owners.map((owner) => store.write(`waybi/direct/${owner}/${uid}`, null)),
  ]);
  await Promise.all([
    store.write(`waybi/direct/${uid}`, null),
    store.write(`waybi/directTo/${uid}`, null),
  ]);
  return viewers.length + owners.length;
}

/** Everyone whose data can name them: circle members, both sides of direct shares and of grants. */
async function contactsOf(store: SharingStore, uid: string) {
  const cids = keysOf(await store.read(`waybi/userCircles/${uid}`));
  const lists = await Promise.all([
    ...cids.map((cid) =>
      store.read(`waybi/circles/${cid}/members`).then(keysOf),
    ),
    store.read(`waybi/direct/${uid}`).then(keysOf),
    store.read(`waybi/directTo/${uid}`).then(keysOf),
    store.read(`waybi/access/${uid}`).then(keysOf),
  ]);
  return [...new Set(lists.flat())].filter((other) => other !== uid).sort();
}

/**
 * Everyone whose records under PERSON_KEYS_UNDER_OTHERS still name them, found by reading those nodes: someone they
 * left a circle with, or stopped sharing with, is no longer a contact but can still hold one. Each node holds small
 * settings and ask times, read once per deletion.
 */
async function holdersOf(store: SharingStore, uid: string): Promise<string[]> {
  const holders = new Set<string>();
  await Promise.all(
    PERSON_KEYS_UNDER_OTHERS.map(async (path) => {
      // The node is the path up to the holder's key: waybi/alertsFor, waybi/checkIns, waybi/historyOff.
      const node = path('\u0000', uid).split('/\u0000/')[0];
      const tree = await store.read(node);
      if (!tree || typeof tree !== 'object') return;
      for (const other of Object.keys(tree)) {
        if (other !== uid && (await store.read(path(other, uid))) !== null) holders.add(other);
      }
    }),
  );
  return [...holders];
}

/** Clears their id under each contact's alerts, check-in asks and day history switches. */
async function clearUnderOthers(
  store: SharingStore,
  uid: string,
  contacts: string[],
) {
  await Promise.all(
    contacts.flatMap((other) =>
      PERSON_KEYS_UNDER_OTHERS.map((path) =>
        store.write(path(other, uid), null),
      ),
    ),
  );
}

/**
 * What happens to the blocks other people made of them. A block can outlast every circle the two shared, so all of
 * them are looked through. Gone with the sign-in; where the sign-in is kept for the site's other apps the block stays,
 * without their name, or deleting and coming back would be a way out of it.
 */
async function settleBlocksOf(
  store: SharingStore,
  uid: string,
  { keepSignIn }: { keepSignIn: boolean },
) {
  const all = await store.read('waybi/blocks');
  if (typeof all !== 'object' || all === null) return;
  const owners = Object.entries(all)
    .filter(([, people]) => keysOf(people).includes(uid))
    .map(([owner]) => owner);
  await Promise.all(
    owners.map((owner) =>
      store.write(
        keepSignIn ? `${blockPath(owner, uid)}/name` : blockPath(owner, uid),
        null,
      ),
    ),
  );
}

/** Clears any grant left naming them, both ways, after the circles have settled. */
async function clearGrants(store: SharingStore, uid: string) {
  const viewers = keysOf(await store.read(`waybi/access/${uid}`));
  await Promise.all(
    viewers.map((viewer) => store.write(`waybi/access/${viewer}/${uid}`, null)),
  );
  await store.write(`waybi/access/${uid}`, null);
}

/**
 * Deletes one due account: their places in their circles settled by their answer (`settlePlaces`), out of every circle (an emptied circle is removed the way leaving removes it), every
 * direct share both ways, every grant, their id under their contacts' alerts, asks and switches
 * (`PERSON_KEYS_UNDER_OTHERS`), every report they made and every one about them with its picture, everything under their own id (`PERSON_NODES`) and their Waybi documents in
 * Firestore, then the sign-in account with its phone
 * number. The request goes last, so a run that fails part way leaves it started and the next sweep finishes the job;
 * every step is safe to run again. Returns null when the request was cancelled or isn't due.
 */
export async function deleteAccount(
  store: SharingStore,
  account: AccountPort,
  uid: string,
  now: number,
  log: SharingLog,
): Promise<DeletedAccount | null> {
  if (!(await claim(store, uid, now))) return null;
  const choice =
    readDeletion(await store.read(deletionPath(uid)))?.places ?? 'take';
  const contacts = await contactsOf(store, uid);
  await settlePlaces(store, uid, choice);
  const circles = await leaveCircles(store, uid, log);
  const shares = await endDirectShares(store, uid);
  await clearGrants(store, uid);
  const holders = await holdersOf(store, uid);
  await clearUnderOthers(store, uid, [...new Set([...contacts, ...holders])]);
  await account.deleteReports(uid);
  await Promise.all(personPaths(uid).map((path) => store.write(path, null)));
  await Promise.all(
    personDocuments(uid).map((path) => account.deleteDocument(path)),
  );
  const keepSignIn = await account.usesOtherApps(uid);
  await settleBlocksOf(store, uid, { keepSignIn });
  await (keepSignIn ? account.removePhone(uid) : account.deleteUser(uid));
  await store.transaction(deletionPath(uid), (current) =>
    current === null || readDeletion(current)?.startedAt != null
      ? null
      : undefined,
  );
  return { circles, shares, kept: keepSignIn ? 'site' : 'none' };
}

/** Four characters of a uid: enough to find a run in the logs, too little to name a person. */
const short = (uid: string) => uid.slice(0, 4);

/**
 * One sweep: deletes each account whose date has come, one at a time. A failure is logged and left started, so the
 * next sweep tries it again; the others still run. Returns the counts it logs.
 */
export async function deleteDueAccounts(
  store: DeletionStore,
  account: AccountPort,
  now: number,
  log: DeletionLog,
): Promise<{ due: number; deleted: number; failed: number }> {
  const due = await store.dueUids(now, DELETIONS_PER_SWEEP);
  const results = await due.reduce<
    Promise<('deleted' | 'skipped' | 'failed')[]>
  >(async (previous, uid) => {
    const done = await previous;
    try {
      const deleted = await deleteAccount(store, account, uid, now, log);
      if (deleted === null) return [...done, 'skipped'];
      log.info('waybi.deletion.deleted', { uid: short(uid), ...deleted });
      return [...done, 'deleted'];
    } catch (error) {
      log.error('waybi.deletion.failed', {
        uid: short(uid),
        name: error instanceof Error ? error.name : 'unknown',
        code:
          typeof (error as { code?: unknown } | null)?.code === 'string'
            ? (error as { code: string }).code
            : 'none',
      });
      return [...done, 'failed'];
    }
  }, Promise.resolve([]));
  const counts = {
    due: due.length,
    deleted: results.filter((result) => result === 'deleted').length,
    failed: results.filter((result) => result === 'failed').length,
  };
  log.info('waybi.deletion.swept', counts);
  return counts;
}
