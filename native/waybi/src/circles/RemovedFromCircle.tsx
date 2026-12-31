import { Button, Sheet } from '@moondreams/native-ui';
import { router, usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { usePendingDeletion } from '@/account/PendingDeletion';
import { useAuth } from '@/auth/AuthProvider';
import { Copy } from '@/circles/parts';
import { useMyCircleIds } from '@/data/circles';
import { watchCircleMeta } from '@/data/sharing';

import { goneCircles, removedWords, seeCircles, toldAbout } from './knownCircles';
import { clearKnownCircles, loadKnownCircles, saveKnownCircles, useKnownCircles } from './knownCirclesStore';

const START_OR_JOIN = '/onboarding/start-or-join';
/** The map, Sharing with their circles, and the step someone with no circle left is sent to before they reach the map. */
const SHOWN_ON = ['/', '/map', '/sharing', START_OR_JOIN];

/**
 * Tells the person once, on the map or on Sharing, that they were taken out of a circle, with what it means and a next
 * step. Mounted once in the root layout; ./knownCircles has how the phone knows.
 */
export function RemovedFromCircle() {
  const { user, checking } = useAuth();
  const uid = user?.uid ?? null;
  const signedInAs = useRef<string | null>(null);
  useEffect(() => {
    if (checking) return;
    if (uid === null && signedInAs.current !== null) void clearKnownCircles(signedInAs.current);
    signedInAs.current = uid;
  }, [uid, checking]);
  return uid ? <Watch key={uid} uid={uid} /> : null;
}

function Watch({ uid }: { uid: string }) {
  const { cids } = useMyCircleIds(uid);
  const deletion = usePendingDeletion(uid);
  const state = useKnownCircles(uid);
  const [names, setNames] = useState<Record<string, string>>({});
  // Kept while the sheet slides away, so its words don't vanish mid-close.
  const [shown, setShown] = useState<{ cid: string; name: string } | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    void loadKnownCircles(uid);
  }, [uid]);

  const key = cids === null ? null : [...cids].sort().join(',');
  useEffect(() => {
    if (!key) return undefined;
    const stops = key.split(',').map((cid) =>
      watchCircleMeta(
        cid,
        (meta) => {
          if (meta) setNames((all) => ({ ...all, [cid]: meta.name }));
        },
        // Refused just as they're taken out: the name known before is the one to say.
        () => undefined,
      ),
    );
    return () => stops.forEach((stop) => stop());
  }, [key]);

  const { loaded, pending } = deletion;
  useEffect(() => {
    if (state === null || key === null || !loaded) return;
    const now = key === '' ? [] : key.split(',');
    const seen = seeCircles(state, now, names);
    // An account being deleted is taken out of every circle by its own request, which is no news.
    void saveKnownCircles(uid, pending ? goneCircles(seen, now).reduce((all, { cid }) => toldAbout(all, cid), seen) : seen);
  }, [uid, state, key, names, loaded, pending]);

  const next = state !== null && cids !== null && loaded && !pending ? (goneCircles(state, cids)[0] ?? null) : null;
  const isOpen = next !== null && SHOWN_ON.includes(pathname);
  if (next !== null && (next.cid !== shown?.cid || next.name !== shown.name)) setShown(next);
  const words = shown ? removedWords(shown.name, (cids?.length ?? 0) > 0) : null;

  const told = () => {
    if (state !== null && next !== null) void saveKnownCircles(uid, toldAbout(state, next.cid));
  };

  return (
    <Sheet
      isOpen={isOpen}
      // Closed because another screen opened over it, it hasn't been read: it comes back with the map.
      onClose={() => {
        if (isOpen) told();
      }}
      title={words?.title}
      footer={
        <View className='gap-2'>
          <Button
            testID='removed-start-or-join'
            size='full'
            onPress={() => {
              told();
              if (pathname !== START_OR_JOIN) router.push(START_OR_JOIN);
            }}
          >
            Start or join a circle
          </Button>
          <Button testID='removed-ok' variant='tertiary' className='w-full' onPress={told}>
            OK
          </Button>
        </View>
      }
    >
      <Text testID='removed-from-circle' className='text-muted-foreground pb-2 font-sans text-base'>
        {words ? <Copy text={words.body} bold='text-muted-foreground' /> : null}
      </Text>
    </Sheet>
  );
}
