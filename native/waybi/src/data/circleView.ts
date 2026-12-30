// Who is in a circle and what each of them shows the signed-in person, put together from their own record and the list
// the server writes for them (`waybi/circleViews/{cid}/{me}`, functions/src/apps/waybi/circleViews.ts). Their own
// record comes straight from `waybi/circles/{cid}/members/{me}`, so a choice they make shows at once, with no signal
// too. In the server's list someone who blocked them is the same as someone who is Hidden. Pure, with the reads handed
// in, so scripts/checkBlocks.mjs runs it.

type Stop = () => void;
type Listen = (path: string, onValue: (value: unknown) => void, onError: (error: Error) => void) => Stop;
type Person = { uid: string };

const entries = (value: unknown) =>
  Object.entries(typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {});

/**
 * Watches everyone in `cid` as `uid` may see them. While the server hasn't written the list yet (a circle just made or
 * just joined, or one from before there were lists), the circle's own records stand in, as they did before; where those
 * are closed to everyone but their owner, only the person shows until the list is there. Any other read that is refused
 * or fails ends the watch with one error, for `watchPatiently` to try again.
 */
export function watchCircleAs<M extends Person>(
  listen: Listen,
  { cid, uid, readMember }: { cid: string; uid: string; readMember: (uid: string, value: unknown) => M | null },
  onChange: (members: M[]) => void,
  onError: (error: Error) => void,
): Stop {
  let mine: M | null = null;
  let others: M[] | null = null;
  let isOver = false;
  let standIn: Stop | null = null;
  const stops: Stop[] = [];
  const stop = () => {
    isOver = true;
    standIn?.();
    stops.forEach((end) => end());
  };
  const fail = (error: Error) => {
    if (isOver) return;
    stop();
    onError(error);
  };
  // Taken out of the circle, their own record goes first; the list is refused right after, and that is the error.
  const tell = () => {
    if (isOver || mine === null || others === null) return;
    onChange([mine, ...others].sort((a, b) => (a.uid < b.uid ? -1 : 1)));
  };
  const setOthers = (value: unknown) => {
    others = entries(value).flatMap(([other, record]) => {
      const member = other === uid ? null : readMember(other, record);
      return member ? [member] : [];
    });
    tell();
  };
  const startStandIn = () => {
    if (isOver || standIn !== null) return;
    standIn = listen(`waybi/circles/${cid}/members`, setOthers, () => {
      if (others === null) setOthers(null);
    });
    if (isOver) standIn();
  };
  const add = (end: Stop) => (isOver ? end() : void stops.push(end));
  add(
    listen(
      `waybi/circles/${cid}/members/${uid}`,
      (value) => {
        mine = readMember(uid, value);
        tell();
      },
      fail,
    ),
  );
  if (isOver) return stop;
  add(
    listen(
      `waybi/circleViews/${cid}/${uid}`,
      (value) => {
        if (value === null) return startStandIn();
        standIn?.();
        standIn = null;
        setOthers(value);
      },
      fail,
    ),
  );
  return stop;
}
