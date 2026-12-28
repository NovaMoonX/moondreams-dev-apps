import { getDatabase, onValue, ref } from '@react-native-firebase/database';
import { useEffect, useState } from 'react';

/**
 * Whether each of `owners` lets the signed-in person see anything of them (`waybi/access/{owner}/{me}`, which the
 * server writes), as it changes while the map is up. With no grant the map shows them as Hidden at once, instead of
 * asking for a spot the rules refuse and then saying it couldn't load (`asSeen`, src/blocks/blockModel.ts). One that
 * can't be read is left out, and the person's own level stands.
 */
export function useGrants(uid: string | null, owners: string[], inFront: boolean): Record<string, boolean> {
  const [read, setRead] = useState<{ uid: string | null; granted: Record<string, boolean> }>({ uid: null, granted: {} });
  const key = [...owners].sort().join(',');
  useEffect(() => {
    if (!uid || key === '' || !inFront) return undefined;
    const put = (owner: string, granted: boolean | null) =>
      setRead((all) => {
        const mine = all.uid === uid ? all.granted : {};
        const rest = Object.fromEntries(Object.entries(mine).filter(([other]) => other !== owner));
        return { uid, granted: granted === null ? rest : { ...rest, [owner]: granted } };
      });
    const stops = key.split(',').map((owner) =>
      onValue(
        ref(getDatabase(), `waybi/access/${owner}/${uid}`),
        (snapshot) => put(owner, snapshot.val() !== null),
        (error: Error) => {
          console.warn("Waybi couldn't check what someone shares with you", error);
          put(owner, null);
        },
      ),
    );
    return () => stops.forEach((stop) => stop());
  }, [uid, key, inFront]);
  return read.uid === uid ? read.granted : {};
}
