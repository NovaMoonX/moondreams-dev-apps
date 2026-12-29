import { blockPath } from './blocks.js';
import { readMemberRecord } from './sharingGrants.js';
import type { SharingStore } from './sharingSync.js';

// What each person in a circle may see of the others' choices: `waybi/circleViews/{cid}/{viewer}/{owner}`, written only
// here and read only by that viewer. The choices themselves stay at `waybi/circles/{cid}/members/{owner}`, where the
// owner's phone writes them and the rules re-check them at every read of a spot. A block shows as Hidden here, field
// for field, so the data says no more than the screen does. Pure, with a store.
//
// A copy is only what the list and the lines say. It never lets anyone read a spot: `waybi/live` and `waybi/stream` go
// by the real record, so a copy that is late can be wrong for a moment and still give nothing away.

type ViewStore = Pick<SharingStore, 'read' | 'write'>;

/** One person as another may see them. Hidden has no break and no Go Live, whether they chose it or blocked someone. */
export type ShownMember = {
  joinedAt: number;
  name?: string;
  level: 'stream' | 'live' | 'places' | 'nothing';
  breakUntil?: number;
  goLive?: { until: number; note?: string };
};

export const viewPath = (cid: string, viewer: string, owner: string) =>
  `waybi/circleViews/${cid}/${viewer}/${owner}`;

const SETTLE_ROUNDS = 3;

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};

/** What `record` (a stored member record) shows someone; null when it isn't one. */
export function shownTo(
  record: unknown,
  ownerBlockedViewer: boolean,
): ShownMember | null {
  const member = readMemberRecord(record);
  if (!member) return null;
  const { name, goLive } = asRecord(record);
  const who = {
    joinedAt: member.joinedAt,
    ...(typeof name === 'string' ? { name } : {}),
  };
  if (ownerBlockedViewer || member.level === 'nothing')
    return { ...who, level: 'nothing' };
  const { note } = asRecord(goLive);
  return {
    ...who,
    level: member.level,
    ...(member.breakUntil === null ? {} : { breakUntil: member.breakUntil }),
    ...(member.goLiveUntil === null
      ? {}
      : {
          goLive: {
            until: member.goLiveUntil,
            ...(typeof note === 'string' && note ? { note } : {}),
          },
        }),
  };
}

const isSameShown = (stored: unknown, wanted: unknown) => {
  const flat = (value: unknown) => {
    if (typeof value !== 'object' || value === null) return 'none';
    const { joinedAt, name, level, breakUntil, goLive } = asRecord(value);
    const { until, note } = asRecord(goLive);
    return JSON.stringify([joinedAt, name, level, breakUntil, until, note]);
  };
  return flat(stored) === flat(wanted);
};

/**
 * Every copy that names `uid` in the circle, both ways, by path. The person's own entry holds only when they joined:
 * it says their list has been written, so a phone can tell "nobody else here" from "not written yet".
 */
async function wantedViews(store: ViewStore, cid: string, uid: string) {
  const [members, mine] = await Promise.all([
    store.read(`waybi/circles/${cid}/members`),
    store.read(`waybi/circleViews/${cid}/${uid}`),
  ]);
  const records = asRecord(members);
  const others = Object.keys(records).filter((other) => other !== uid);
  const me = readMemberRecord(records[uid]);
  const wanted = new Map<string, unknown>();
  if (!me) {
    if (mine !== null) wanted.set(`waybi/circleViews/${cid}/${uid}`, null);
    others.forEach((other) => wanted.set(viewPath(cid, other, uid), null));
    return wanted;
  }
  wanted.set(viewPath(cid, uid, uid), { joinedAt: me.joinedAt });
  // Someone who left while no run finished.
  Object.keys(asRecord(mine))
    .filter((other) => other !== uid && !others.includes(other))
    .forEach((other) => wanted.set(viewPath(cid, uid, other), null));
  await Promise.all(
    others.map(async (other) => {
      const [byMe, byThem] = await Promise.all([
        store.read(blockPath(uid, other)),
        store.read(blockPath(other, uid)),
      ]);
      const blocked = (value: unknown) => (value ?? null) !== null;
      wanted.set(
        viewPath(cid, other, uid),
        shownTo(records[uid], blocked(byMe)),
      );
      wanted.set(
        viewPath(cid, uid, other),
        shownTo(records[other], blocked(byThem)),
      );
    }),
  );
  return wanted;
}

const sameViews = (a: Map<string, unknown>, b: Map<string, unknown>) =>
  [...new Set([...a.keys(), ...b.keys()])].every((path) =>
    isSameShown(a.get(path) ?? null, b.get(path) ?? null),
  );

/**
 * Puts right every copy that names `uid` in the circle: after they join, leave, change what it sees of them, or a
 * block is made or lifted. Writes only what differs, so someone who was blocked sees no new write when the person who
 * blocked them changes a choice. Reads again after writing, as the grants do, so the newest choice wins when runs
 * overlap. Returns how many it wrote, or throws after `SETTLE_ROUNDS`, leaving it to the next write.
 */
export async function syncCircleViews(
  store: ViewStore,
  cid: string,
  uid: string,
): Promise<number> {
  const settle = async (
    wanted: Map<string, unknown>,
    round: number,
    written: number,
  ): Promise<number> => {
    const paths = [...wanted.keys()];
    const stored = await Promise.all(paths.map((path) => store.read(path)));
    const changed = paths.filter(
      (path, i) => !isSameShown(stored[i], wanted.get(path) ?? null),
    );
    await Promise.all(
      changed.map((path) => store.write(path, wanted.get(path) ?? null)),
    );
    const total = written + changed.length;
    const next = await wantedViews(store, cid, uid);
    if (sameViews(wanted, next)) return total;
    if (round >= SETTLE_ROUNDS) throw new Error('waybi circle views did not settle');
    return settle(next, round + 1, total);
  };
  return settle(await wantedViews(store, cid, uid), 1, 0);
}

/**
 * Goes through every circle and puts right any copy that is missing or old: the first run writes them for circles made
 * before there were any, and later ones mend a run that failed. A list left behind by someone who has gone from the
 * circle, or by a circle that is gone, is deleted. One circle that can't be read never stops the rest.
 */
export async function mendCircleViews(
  store: ViewStore,
): Promise<{ circles: number; written: number; failed: number }> {
  const [stored, views] = await Promise.all([
    store.read('waybi/circles'),
    store.read('waybi/circleViews'),
  ]);
  const circles = asRecord(stored);
  const lists = asRecord(views);
  // Who is in a circle is read again for each person, so someone who joined since keeps their list.
  const cids = [...new Set([...Object.keys(circles), ...Object.keys(lists)])];
  return cids.reduce(
    async (before, cid) => {
      const done = await before;
      const people = new Set([
        ...Object.keys(asRecord(asRecord(circles[cid]).members)),
        ...Object.keys(asRecord(lists[cid])),
      ]);
      try {
        const written = await [...people].reduce(
          async (count, uid) =>
            (await count) + (await syncCircleViews(store, cid, uid)),
          Promise.resolve(0),
        );
        return { ...done, written: done.written + written };
      } catch {
        return { ...done, failed: done.failed + 1 };
      }
    },
    Promise.resolve({ circles: cids.length, written: 0, failed: 0 }),
  );
}
