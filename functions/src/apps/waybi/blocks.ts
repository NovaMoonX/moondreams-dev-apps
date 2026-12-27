import type { AccessGrant } from './sharingGrants.js';
import type { SharingStore } from './sharingSync.js';

// Whether two people have blocked each other, and what that means for what one sees or hears of the other. A block is
// `waybi/blocks/{owner}/{person}`, read by its owner alone. Pure, with a store. Nothing calls this yet: the paths have
// no rule until the owner says yes to the design.
//
// The person who was blocked must not find out from Waybi, so on their side a block looks like Hidden plus silence:
// - The server takes away only what the owner shows them. What they show the owner keeps its grant, and the owner's app
//   leaves it out: were it removed, their own list of who sees them would lose one name and give the block away.
// - An ask they send is taken like any other, and rehearsed rather than sent, so the answer and the wait are the same.

type ReadStore = Pick<SharingStore, 'read'>;

export const blockPath = (owner: string, person: string) =>
  `waybi/blocks/${owner}/${person}`;

/** Whether `owner` blocked `person`. Any record there counts, as the rules' `exists()` does. A failed read throws. */
export async function hasBlocked(
  store: ReadStore,
  owner: string,
  person: string,
): Promise<boolean> {
  return ((await store.read(blockPath(owner, person))) ?? null) !== null;
}

/** What `owner` shows `viewer`, or null when `owner` blocked them. */
export const grantUnlessBlocked = (
  grant: AccessGrant | null,
  ownerBlockedViewer: boolean,
): AccessGrant | null => (ownerBlockedViewer ? null : grant);

/** Who of `viewers` may be notified about `owner`: nobody on either side of a block. */
export async function mayHearAbout(
  store: ReadStore,
  owner: string,
  viewers: string[],
): Promise<string[]> {
  const blocked = await Promise.all(
    viewers.map(async (viewer) => {
      const [byOwner, byViewer] = await Promise.all([
        hasBlocked(store, owner, viewer),
        hasBlocked(store, viewer, owner),
      ]);
      return byOwner || byViewer;
    }),
  );
  return viewers.filter((_, i) => !blocked[i]);
}

/**
 * How an ask from `from` to `to` (check in, Look now, someone's day) goes out. `rehearse` does everything a send does,
 * the record, the limits and Firebase's own dry run, except reach a phone; the caller returns what a send would have.
 * `refuse` is only ever for the person who made the block, who knows about it.
 */
export type AskDelivery = 'send' | 'rehearse' | 'refuse';

export async function askDelivery(
  store: ReadStore,
  from: string,
  to: string,
): Promise<AskDelivery> {
  const [byAsker, byAsked] = await Promise.all([
    hasBlocked(store, from, to),
    hasBlocked(store, to, from),
  ]);
  if (byAsker) return 'refuse';
  return byAsked ? 'rehearse' : 'send';
}

/** The one update that blocks `person`: the record, and the end of anything `owner` shares with them alone. */
export const blockWrites = (
  owner: string,
  person: string,
  nowMs: number,
): Record<string, unknown> => ({
  [blockPath(owner, person)]: { at: nowMs },
  [`waybi/direct/${owner}/${person}`]: null,
});
