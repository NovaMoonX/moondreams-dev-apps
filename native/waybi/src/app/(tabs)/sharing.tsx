import { Button, Screen, useActionModal, useToast } from '@moondreams/native-ui';
import { getApp } from '@react-native-firebase/app';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { peopleLine } from '@/data/circles';
import { stopShare } from '@/data/shares';
import { useShowError } from '@/debug/DebugDetails';
import { USE_FIREBASE_EMULATORS } from '@/lib/firebase/emulators';
import { watchSiteVersion } from '@/lib/firebase/siteVersion';
import { Card, CircleSeesLabel, clockAt, Heading, joinNames, Pill, SeesLabel } from '@/sharing/parts';
import { ShareSheet } from '@/sharing/ShareSheet';
import { type ReadFailure, useSharing } from '@/sharing/useSharing';

// The Sharing tab, as the canvas board ScreenWhoSees draws it: what each of your circles sees of you, who you share
// with for a while, and Share with someone for a while (the board ScreenSharing's sheet). Who sees you now, one row
// per person, comes from `whoSeesMe` over the same records the rules read, so it never shows more or less than they
// allow. At the bottom: Your account, the tracking test and, in development, the component screens.

const FAILED: Record<ReadFailure['what'], string> = {
  circles: "Couldn't read your circles. Try again in a moment.",
  circle: "Couldn't read one of your circles. Try again in a moment.",
  grants: "Couldn't read who sees you. Try again in a moment.",
  shares: "Couldn't read who you share with for a while. Try again in a moment.",
  clock: "Couldn't check the time with Waybi, so end times use this phone's clock.",
};

export default function Sharing() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const showError = useShowError();
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const told = useRef(new Set<ReadFailure['what']>());
  const onFailure = useCallback(
    ({ what, error }: ReadFailure) => {
      // Once each, so a read that keeps failing doesn't stack the same line.
      if (told.current.has(what)) return;
      told.current.add(what);
      showError(FAILED[what], error);
    },
    [showError],
  );
  const { cids, circles, people, shares, rows, nowMs, offsetMs } = useSharing(uid, onFailure);
  const [sharing, setSharing] = useState(false);
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');

  const nameOf = (other: string) => people.find((p) => p.uid === other)?.name ?? 'Someone you shared with';
  const circleName = (cid: string) => circles.find((c) => c.cid === cid)?.meta?.name ?? 'a circle';

  const stop = async (other: string, until: number) => {
    if (!uid) return;
    const name = nameOf(other);
    const through = rows?.find((row) => row.uid === other)?.circles ?? [];
    const sure = await confirm({
      title: `Stop sharing with ${name}?`,
      message:
        `${name} stops seeing you on the map now, instead of at ${clockAt(until, nowMs)}.` +
        (through.length > 0 ? ` What ${joinNames(through.map(circleName))} sees of you stays the same.` : ''),
      confirmText: 'Stop sharing',
      destructive: true,
    });
    if (!sure) return;
    try {
      await stopShare(uid, other);
      addToast({ title: `Stopped sharing with ${name}`, type: 'success' });
    } catch (failure) {
      showError(`Couldn't stop sharing with ${name}. Try again.`, failure);
    }
  };

  const inNoCircle = cids !== null && cids.length === 0;

  return (
    <Screen inTabs className='gap-3.5 pt-6 pb-6'>
      <View testID='sharing-screen'>
        <Text accessibilityRole='header' className='font-title text-foreground text-[30px] leading-[36px]'>
          Sharing
        </Text>
        <Text className='text-muted-foreground font-sans text-[15px]'>
          The map shows who you see. This is who sees you.
        </Text>
      </View>

      <Heading>Your circles</Heading>
      {cids === null ? (
        <View className='items-start py-4'>
          <ActivityIndicator color={muted} />
        </View>
      ) : inNoCircle ? (
        <View className='bg-muted gap-3 rounded-[20px] p-4'>
          <Text className='text-muted-foreground font-sans text-[15px]'>
            You&apos;re not in a circle yet, so nobody sees where you are.
          </Text>
          <Button size='full' variant='outline' onPress={() => router.push('/onboarding/start-or-join')}>
            Start a circle or join one
          </Button>
        </View>
      ) : (
        <Card>
          {circles.map((circle) => {
            const me = circle.members?.find((member) => member.uid === uid);
            return (
              <Pressable
                key={circle.cid}
                testID={`sharing-circle-${circle.cid}`}
                accessibilityRole='button'
                onPress={() => router.push(`/circles/${circle.cid}`)}
                className='min-h-16 flex-row items-center gap-2.5 py-2'
              >
                <View className='min-w-0 flex-1'>
                  <Text className='font-sans-extrabold text-foreground text-base'>{circle.meta?.name ?? ' '}</Text>
                  <Text className='text-muted-foreground font-sans text-sm'>
                    {circle.members && uid ? peopleLine(circle.members, uid) : ' '}
                  </Text>
                </View>
                {me ? <CircleSeesLabel me={me} nowMs={nowMs} /> : null}
                <ChevronRight size={16} color={muted} strokeWidth={2.5} />
              </Pressable>
            );
          })}
        </Card>
      )}

      {inNoCircle ? null : (
        <>
          <Heading>For a while</Heading>
          {shares && shares.length > 0 ? (
            <Card>
              {shares.map((share) => (
                <Pressable
                  key={share.otherUid}
                  testID={`sharing-share-${share.otherUid}`}
                  accessibilityRole='button'
                  accessibilityHint='Asks whether to stop sharing'
                  onPress={() => stop(share.otherUid, share.until)}
                  className='min-h-[60px] flex-row items-center gap-2.5 py-2'
                >
                  <View className='min-w-0 flex-1'>
                    <Text className='font-sans-extrabold text-foreground text-base'>{nameOf(share.otherUid)}</Text>
                    <Text numberOfLines={1} className='text-muted-foreground font-sans text-sm'>
                      {share.note ?? 'Just the two of you'}
                    </Text>
                  </View>
                  <Pill>{`Until ${clockAt(share.until, nowMs)}`}</Pill>
                </Pressable>
              ))}
            </Card>
          ) : shares !== null ? (
            <Text className='text-muted-foreground font-sans text-sm'>
              Nobody right now. A share for a while ends by itself.
            </Text>
          ) : null}
          <Button
            testID='share-for-a-while'
            size='full'
            variant='outline'
            disabled={!uid || people.length === 0}
            onPress={() => setSharing(true)}
          >
            Share with someone for a while
          </Button>

          <Heading>Who sees you now</Heading>
          {rows === null ? null : rows.length === 0 ? (
            <Text className='text-muted-foreground font-sans text-sm'>
              Nobody sees where you are right now. You still see your family and friends on the map.
            </Text>
          ) : (
            <Card>
              {rows.map((row) => {
                const through = row.circles.map(circleName);
                const line = row.share
                  ? through.length > 0
                    ? `For a while, and through ${joinNames(through)}`
                    : 'For a while'
                  : `Through ${joinNames(through)}`;
                return (
                  <View
                    key={row.uid}
                    testID={`sharing-sees-${row.uid}`}
                    className='min-h-[60px] flex-row items-center gap-2.5 py-2'
                  >
                    <View className='min-w-0 flex-1'>
                      <Text className='font-sans-extrabold text-foreground text-base'>{nameOf(row.uid)}</Text>
                      <Text numberOfLines={1} className='text-muted-foreground font-sans text-sm'>
                        {line}
                      </Text>
                    </View>
                    <SeesLabel sees={row.sees} />
                  </View>
                );
              })}
            </Card>
          )}
        </>
      )}

      <More />

      {uid ? (
        <ShareSheet
          isOpen={sharing}
          onDone={() => setSharing(false)}
          ownerUid={uid}
          people={people}
          offsetMs={offsetMs}
        />
      ) : null}
    </Screen>
  );
}

type SiteVersion = { kind: 'reading' } | { kind: 'read'; version: string | null } | { kind: 'failed'; message: string };

/**
 * Your account and the tracking test, kept at the bottom since other flows reach Your account from this tab, with
 * the development screens in development builds and the lines that prove the build reaches Firebase.
 */
function More() {
  const { user } = useAuth();
  const [siteVersion, setSiteVersion] = useState<SiteVersion>({ kind: 'reading' });

  useEffect(
    () =>
      watchSiteVersion(
        (version) => setSiteVersion({ kind: 'read', version }),
        (error) => setSiteVersion({ kind: 'failed', message: error.message }),
      ),
    [],
  );

  const versionLine =
    siteVersion.kind === 'reading'
      ? 'Reading the site version…'
      : siteVersion.kind === 'failed'
        ? `Couldn't read the site version: ${siteVersion.message}`
        : `Site version ${siteVersion.version ?? 'not published yet'}`;

  return (
    <>
      <View className='mt-4 gap-2'>
        <Button testID='sharing-account' size='full' variant='outline' onPress={() => router.push('/account')}>
          Your account
        </Button>
        {/* In every build for now: the tracking prototype's battery runs use a preview build (#1595). */}
        <Button size='full' variant='secondary' onPress={() => router.push('/tracking')}>
          Tracking test
        </Button>
        {__DEV__ ? (
          <>
            <Button size='full' onPress={() => router.push('/dev/components')}>
              See the components
            </Button>
            <Button size='full' variant='tertiary' onPress={() => router.push('/dev/keyboard')}>
              Keyboard check
            </Button>
          </>
        ) : null}
      </View>
      <View className='mt-2 gap-1'>
        <Text className='text-muted-foreground font-sans text-sm'>
          {`Firebase: ${getApp().options.projectId ?? 'unknown project'}${USE_FIREBASE_EMULATORS ? ' (local emulators)' : ''}`}
        </Text>
        <Text className='text-muted-foreground font-sans text-sm'>{versionLine}</Text>
        <Text className='text-muted-foreground font-sans text-sm'>{`Signed in as ${user?.displayName ?? user?.email ?? 'you'}`}</Text>
      </View>
    </>
  );
}
