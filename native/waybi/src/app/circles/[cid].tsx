import {
  Button,
  Screen,
  Sheet,
  useActionModal,
  useToast,
} from '@moondreams/native-ui';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Share, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import {
  Avatar,
  BackButton,
  CodeBoxes,
  goBack,
  GroupHeading,
  useAndroidBack,
} from '@/circles/parts';
import { LevelPicker } from '@/circles/LevelPicker';
import { SeesLink } from '@/circles/SeesLink';
import {
  formatCode,
  getInvite,
  prefetchInvite,
  type Invite,
  inviteFailure,
  leaveCircle,
  OFFLINE_LINE,
  OfflineError,
  peopleLine,
  setMyLevel,
  shareInvite,
  useCircle,
} from '@/data/circles';
import type { SharingLevel } from '@/data/sharing';
import { useShowError } from '@/debug/DebugDetails';

// One circle: who is in it, what it sees of you, an invite to share, and leaving. Leaving stops every read through
// the circle at once, both ways.
export default function CircleScreen() {
  const { cid } = useLocalSearchParams<{ cid: string }>();
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const { meta, members, error } = useCircle(cid);
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const showError = useShowError();
  const leaving = useRef(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const closeInvite = useCallback(() => setInviteOpen(false), []);
  const name = meta?.name ?? '';
  const mine = members?.find((member) => member.uid === uid);
  const lastOne = members !== null && members.length <= 1;
  useAndroidBack(goBack);

  // A member here may tap Invite next: start fetching the code once they're known to be in, so the sheet opens on it.
  useEffect(() => {
    if (mine) prefetchInvite(cid);
  }, [mine, cid]);

  // Removed from the circle, or it is gone: its reads are refused, and there is nothing left to show.
  useEffect(() => {
    if (!error || leaving.current) return;
    showError("You're no longer in this circle.", error);
    goBack();
  }, [error, showError]);

  const pick = (level: SharingLevel) =>
    setMyLevel(uid, cid, level).catch((failure: unknown) =>
      showError(`Couldn't change what ${name} sees. Try again.`, failure),
    );

  const leave = async () => {
    const sure = await confirm({
      title: `Leave ${name}?`,
      message: lastOne
        ? `You're the only one in ${name}, so leaving removes it, along with its invite code.`
        : `Nobody in ${name} will see where you are, and you won't see them. You'll need a new invite to come back.`,
      confirmText: 'Leave',
      destructive: true,
    });
    if (!sure) return;
    leaving.current = true;
    setIsLeaving(true);
    try {
      await leaveCircle(uid, cid);
      addToast({ title: `You left ${name}`, type: 'success' });
      goBack();
    } catch (failure) {
      leaving.current = false;
      setIsLeaving(false);
      showError(
        failure instanceof OfflineError
          ? OFFLINE_LINE
          : `Couldn't leave ${name}. Try again.`,
        failure,
      );
    }
  };

  return (
    <Screen
      className='gap-4 pt-14'
      footer={
        <View className='gap-2'>
          <Button
            size='full'
            disabled={!meta || isLeaving}
            onPress={() => setInviteOpen(true)}
          >
            Invite people
          </Button>
          <Button
            variant='tertiary'
            className='w-full'
            disabled={!meta || isLeaving}
            loading={isLeaving}
            onPress={leave}
          >
            {name ? `Leave ${name}` : 'Leave'}
          </Button>
        </View>
      }
    >
      <BackButton />
      <View className='gap-1'>
        <Text
          accessibilityRole='header'
          className='font-title text-foreground text-[30px] leading-[35px]'
        >
          {name || ' '}
        </Text>
        <Text className='text-muted-foreground font-sans text-sm'>
          {members
            ? `${peopleLine(members, uid)} · each person chooses what this circle sees of them`
            : ' '}
        </Text>
      </View>
      {mine ? (
        <>
          <GroupHeading>{`What ${name} can see`}</GroupHeading>
          <LevelPicker value={mine.level} onChange={pick} circleName={name} />
          <SeesLink cid={cid} name={name} me={mine ?? null} />
        </>
      ) : null}
      <GroupHeading>In this circle</GroupHeading>
      <View className='gap-3'>
        {(members ?? []).map((member) => (
          <View key={member.uid} className='flex-row items-center gap-3'>
            <Avatar member={member} />
            <Text className='font-sans-bold text-foreground flex-1 text-base'>
              {member.uid === uid
                ? `${member.name ?? 'You'} (you)`
                : (member.name ?? 'Someone without a name yet')}
            </Text>
          </View>
        ))}
      </View>
      <InviteSheet
        isOpen={inviteOpen}
        onClose={closeInvite}
        cid={cid}
        name={name}
      />
    </Screen>
  );
}

/** "Friday, Dec 26": the last day a code works, in the phone's own time. */
const untilDay = (expiresAt: number) =>
  new Date(expiresAt).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

function InviteSheet({
  isOpen,
  onClose,
  cid,
  name,
}: {
  isOpen: boolean;
  onClose: () => void;
  cid: string;
  name: string;
}) {
  const showError = useShowError();
  const [invite, setInvite] = useState<Invite | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let current = true;
    getInvite(cid)
      .then((next) => {
        if (current) setInvite(next);
      })
      .catch((error: unknown) => {
        if (!current) return;
        showError(
          inviteFailure(error, "Couldn't get an invite code. Try again."),
          error,
        );
        onClose();
      });
    return () => {
      current = false;
    };
  }, [isOpen, cid, showError, onClose]);

  const share = (run: () => Promise<unknown>) =>
    run().catch((error: unknown) =>
      showError("Couldn't open sharing. Try again.", error),
    );

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={`Invite people to ${name}`}
      description={
        invite
          ? `Send them the link, or read this code out. It works until ${untilDay(invite.expiresAt)}.`
          : 'Send them the link, or read this code out.'
      }
      footer={
        <View className='gap-2'>
          <Button
            size='full'
            disabled={invite === null}
            onPress={() =>
              invite && share(() => shareInvite(name, invite.code))
            }
          >
            Share invite link
          </Button>
          <Button
            variant='tertiary'
            className='w-full'
            disabled={invite === null}
            onPress={() =>
              invite &&
              share(() => Share.share({ message: formatCode(invite.code) }))
            }
          >
            Share code
          </Button>
        </View>
      }
    >
      <View className='py-2' testID='invite-sheet'>
        <CodeBoxes
          code={invite?.code ?? ''}
          boxClassName='max-w-[42px]'
          loading={invite === null}
        />
      </View>
    </Sheet>
  );
}
