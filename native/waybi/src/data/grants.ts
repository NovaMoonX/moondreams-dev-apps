import { getDatabase, onValue, ref } from '@react-native-firebase/database';
import { useEffect, useState } from 'react';

/**
 * Whether each of `owners` lets the signed-in person see anything of them (`waybi/access/{owner}/{me}`, which the
 * server writes), as it changes while the map is up. With no grant the map shows them as Hidden at once, instead of
 * asking for a spot the rules refuse and then saying it couldn't load (`asSeen`, src/blocks/blockModel.ts). A person is
 * left out until theirs is read; one that can't be read counts as none, since saying so would tell a block from Hidden.
 */
export function useGrants(uid: string | null, owners: string[], inFront: boolean): Record<string, boolean> {
  const [read, setRead] = useState<{ uid: string | null; granted: Record<string, boolean> }>({ uid: null, granted: {} });
  const key = [...owners].sort().join(',');
  useEffect(() => {
    if (!uid || key === '' || !inFront) return undefined;
    const put = (owner: string, granted: boolean) =>
      setRead((all) => ({ uid, granted: { ...(all.uid === uid ? all.granted : {}), [owner]: granted } }));
    const stops = key.split(',').map((owner) =>
      onValue(
        ref(getDatabase(), `waybi/access/${owner}/${uid}`),
        (snapshot) => put(owner, snapshot.val() !== null),
        (error: Error) => {
          console.warn("Waybi couldn't check what someone shares with you", error);
          put(owner, false);
        },
      ),
    );
    return () => stops.forEach((stop) => stop());
  }, [uid, key, inFront]);
  return read.uid === uid ? read.granted : {};
}
