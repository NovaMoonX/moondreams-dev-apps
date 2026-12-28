import { Button, cn, Screen, useActionModal, useToast } from '@moondreams/native-ui';
import { getApp } from '@react-native-firebase/app';
import { router } from 'expo-router';
import { Bell, Plus } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, useWindowDimensions, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { WhoSeesYourDay } from '@/history/WhoSeesYourDay';
import { useMyBlocks } from '@/data/blocks';
import { memberShows } from '@/data/breakTimes';
import { clockAt } from '@/data/clock';
import { useNoSignal } from '@/data/connection';
import { stopShare } from '@/data/shares';
import { MAX_CIRCLES_PER_PERSON } from '@/data/sharing';
import { DebugBlock } from '@/debug/DebugBlock';
import { useShowError } from '@/debug/DebugDetails';
import { USE_FIREBASE_EMULATORS } from '@/lib/firebase/emulators';
import { LookChoices } from '@/look/LookChoices';
import { LookingAtYou } from '@/look/LookingAtYou';
import { watchSiteVersion } from '@/lib/firebase/siteVersion';
import { useInFront } from '@/lib/useInFront';
import { useMyLivePause } from '@/live/useMyLivePause';
import { PermissionNudges } from '@/permissions/PermissionNudges';
import { RequiredBanner, useRequiredBanner } from '@/permissions/RequiredBanner';
import { TabTop } from '@/reports/TabTop';
import { WIDE_FROM } from '@/reports/wide';
import { CircleRow } from '@/sharing/CircleRow';
import { IconMark, Row, RowGroup, RowLine } from '@/sharing/parts';
import { ShareRow } from '@/sharing/ShareRow';
import { ShareSheet } from '@/sharing/ShareSheet';
import { type ReadFailure, useSharing } from '@/sharing/useSharing';

// The Sharing tab, circle by circle (owner, Dec 28, layout 1 of three): what each of your circles sees of you, with the
// ways to start or join one; who you share with one to one for a while; and who can be notified when you come and go.
// Each circle opens its page, where its level is picked and a break is taken. What the phone stops Waybi from doing
// comes first, since it changes what they see. Your account is behind your own picture, in the corner (TabTop).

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
      // Once each, so a read that keeps failing doesn't stack the same line; a good read clears it, so a later
      // failure is told again.
      if (told.current.has(what)) return;
      told.current.add(what);
      showError(FAILED[what], error);
    },
    [showError],
  );
  const onRead = useCallback((what: ReadFailure['what']) => {
    told.current.delete(what);
  }, []);
  const { cids, circles, people, shares, rows, nowMs, offsetMs } = useSharing(uid, onFailure, onRead);
  const { blocks, error: blocksError } = useMyBlocks(uid);
  useEffect(() => {
    if (blocksError) showError("Couldn't load who you blocked. Try again.", blocksError);
  }, [blocksError, showError]);
  const [sharing, setSharing] = useState(false);
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');

  const nameOf = (other: string) => people.find((p) => p.uid === other)?.name ?? 'Someone you shared with';
  const circleName = (cid: string) => circles.find((c) => c.cid === cid)?.meta?.name ?? 'a circle';

  const stop = async (other: string, until: number) => {
    if (!uid) return;
    const name = nameOf(other);
    const through = rows?.find((row) => row.uid === other)?.circles ?? [];
    const names = through.map(circleName);
    const sure = await confirm({
      title: `Stop sharing with ${name}?`,
      message:
        names.length > 0 ? (
          <Text className='text-popover-foreground font-sans text-base'>
            {`Your share with ${name} ends now instead of at ${clockAt(until, nowMs)}. ${name} still sees what `}
            {names.map((circle, index) => (
              <Text key={index}>
                {index === 0 ? '' : index === names.length - 1 ? ' and ' : ', '}
                <Text className='font-sans-bold'>{circle}</Text>
              </Text>
            ))}
            {names.length > 1 ? ' see.' : ' sees.'}
          </Text>
        ) : (
          `${name} stops seeing you on the map now, instead of at ${clockAt(until, nowMs)}.`
        ),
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
  const isFull = (cids?.length ?? 0) >= MAX_CIRCLES_PER_PERSON;
  const membersRead = cids !== null && circles.every((circle) => circle.members !== null);
  // Nobody you blocked is offered. It waits for the blocks, so none of them shows for a moment; if they can't be read,
  // the error says so, and the server still never lets a blocked person see a spot.
  const blocksRead = blocks !== null || blocksError !== null;
  const pickable = blocksRead ? people.filter((p) => !blocks?.[p.uid]) : [];
  const needsPeople = membersRead && blocksRead && pickable.length === 0;
  const mine = circles.flatMap((circle) => circle.members?.find((member) => member.uid === uid) ?? []);
  // Out of sight it neither listens nor counts time out of touch, so coming back doesn't start with No signal.
  const inFront = useInFront();
  const isLiveSomewhere =
    (shares ?? []).length > 0 || mine.some((me) => ['live', 'goLive'].includes(memberShows(me, nowMs)));
  const pause = useMyLivePause(uid, inFront && isLiveSomewhere);
  const noSignal = useNoSignal(inFront && uid !== null);
  const hasBanner = useRequiredBanner() !== null;
  // An unfolded phone has room for the circles beside the rest, which then all fits without scrolling.
  const { width } = useWindowDimensions();
  const isWide = width >= WIDE_FROM;

  const onePerson = (
    <RowGroup title='Just one person'>
      {(shares ?? []).map((share) => (
        <ShareRow
          key={share.otherUid}
          uid={share.otherUid}
          name={nameOf(share.otherUid)}
          cid={circles.find((circle) => circle.members?.some((each) => each.uid === share.otherUid))?.cid ?? null}
          until={share.until}
          note={share.note}
          nowMs={nowMs}
          pause={pause}
          noSignal={noSignal}
          onStop={() => stop(share.otherUid, share.until)}
        />
      ))}
      {inNoCircle ? null : (
        <Row
          testID='share-for-a-while'
          mark={<IconMark icon={Plus} />}
          title='Share with someone for a while'
          hasArrow={false}
          disabled={!uid || pickable.length === 0}
          onPress={() => setSharing(true)}
        >
          {needsPeople ? <RowLine>Ask someone to join one of your circles first.</RowLine> : null}
        </Row>
      )}
    </RowGroup>
  );

  return (
    <Screen inTabs wide={isWide} className={cn('gap-5 pt-6 pb-6', isWide && 'px-8')}>
      <View testID='sharing-screen'>
        <TabTop title='Sharing' />
      </View>
      {/* What the phone is stopping Waybi from doing, above what the circles see, since it changes that. */}
      <RequiredBanner />
      <PermissionNudges className={hasBanner ? '-mt-3' : undefined} />
      {/* Someone looking at you now, above everything else here, so it's seen at once. */}
      <LookingAtYou me={uid} />

      {cids === null ? (
        <View className='items-start py-4'>
          <ActivityIndicator color={muted} />
        </View>
      ) : inNoCircle ? (
        <>
          <View className={cn('bg-muted gap-3 rounded-[20px] p-4', isWide && 'max-w-[560px]')}>
            <Text className='text-muted-foreground font-sans text-[15px]'>
              {shares?.length === 0
                ? "You're not in a circle yet, so nobody sees where you are."
                : "You're not in a circle yet."}
            </Text>
            <Button size='full' variant='outline' onPress={() => router.push('/onboarding/start-or-join')}>
              Start a circle or join one
            </Button>
          </View>
          {/* A share can outlast the circle you were both in, and still shows where you are. */}
          {shares && shares.length > 0 ? <View className={cn(isWide && 'max-w-[560px]')}>{onePerson}</View> : null}
        </>
      ) : (
        <View className={isWide ? 'flex-row items-start gap-6' : 'gap-5'}>
          <View className={cn(isWide && 'min-w-0 flex-1')}>
            <RowGroup title='What each circle sees'>
              {circles.map((circle) => (
                <CircleRow
                  key={circle.cid}
                  circle={circle}
                  uid={uid ?? ''}
                  nowMs={nowMs}
                  pause={pause}
                  noSignal={noSignal}
                />
              ))}
              {isFull ? (
                <Text className='text-muted-foreground px-4 py-2 font-sans text-sm'>
                  {`You're in ${MAX_CIRCLES_PER_PERSON} circles, the most there can be. Leave one to start or join another.`}
                </Text>
              ) : (
                <Row
                  testID='start-or-join-circle'
                  mark={<IconMark icon={Plus} />}
                  title='Start or join a circle'
                  hasArrow={false}
                  onPress={() => router.push('/onboarding/start-or-join')}
                />
              )}
            </RowGroup>
          </View>

          <View className={cn('gap-5', isWide && 'min-w-0 flex-1')}>
            {onePerson}

            <RowGroup title='Alerts about you'>
              <Row
                testID='open-alerts-about-you'
                mark={<IconMark icon={Bell} />}
                title='Who can be notified, and where'
                onPress={() => router.push('/alerts')}
              />
            </RowGroup>

            {/* Who may ask to Look at you, and who gets Always allow. */}
            <LookChoices me={uid} />
            {/* Who sees your day, and the asks to see it. */}
            <WhoSeesYourDay />
          </View>
        </View>
      )}

      <BuildLines />

      {uid ? (
        <ShareSheet
          isOpen={sharing}
          onDone={() => setSharing(false)}
          ownerUid={uid}
          people={pickable}
          offsetMs={offsetMs}
        />
      ) : null}
    </Screen>
  );
}

type SiteVersion = { kind: 'reading' } | { kind: 'read'; version: string | null } | { kind: 'failed'; message: string };

/** At the bottom: development builds' component screens, and for debug users the lines that prove the build reaches Firebase. */
function BuildLines() {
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
    <View className='mt-4 gap-2'>
      {__DEV__ ? (
        <View className='flex-row flex-wrap gap-2'>
          <Button size='sm' variant='outline' onPress={() => router.push('/dev/components')}>
            See the components
          </Button>
          <Button size='sm' variant='tertiary' onPress={() => router.push('/dev/keyboard')}>
            Keyboard check
          </Button>
        </View>
      ) : null}
      <DebugBlock title='This build'>
        <Button size='sm' variant='secondary' className='self-start' onPress={() => router.push('/tracking')}>
          Tracking test
        </Button>
        <Text className='text-muted-foreground font-sans text-sm'>
          {`Firebase: ${getApp().options.projectId ?? 'unknown project'}${USE_FIREBASE_EMULATORS ? ' (local emulators)' : ''}`}
        </Text>
        <Text className='text-muted-foreground font-sans text-sm'>{versionLine}</Text>
        <Text className='text-muted-foreground font-sans text-sm'>{`Signed in as ${user?.displayName ?? user?.email ?? 'you'}`}</Text>
      </DebugBlock>
    </View>
  );
}
