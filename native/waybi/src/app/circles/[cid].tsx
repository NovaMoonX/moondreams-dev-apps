import {
  Button,
  Screen,
  Sheet,
  useActionModal,
  useToast,
} from '@moondreams/native-ui';
import { useLocalSearchParams } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { useAuth } from '@/auth/AuthProvider';
import { memberLine } from '@/blocks/blockModel';
import { usePersonSheet } from '@/blocks/PersonSheet';
import { PersonPicture } from '@/components/PersonPicture';
import {
  CodeBoxes,
  goBack,
  GroupHeading,
  PageHeader,
  useAndroidBack,
} from '@/circles/parts';
import { CirclePicture } from '@/circles/CirclePicture';
import { ChangePicture } from '@/circles/CirclePictureSheet';
import { canChangePicture } from '@/circles/pictureModel';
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
  setMyLevel,
  shareInvite,
  useCircle,
} from '@/data/circles';
import { useMyBlocks } from '@/data/blocks';
import { peopleLine } from '@/data/peopleLine';
import type { SharingLevel } from '@/data/sharing';
import { usePhotosIn } from '@/data/photos';
import { readMyPlaces, watchMyPlaces } from '@/data/places';
import { isRefusal } from '@/data/patientWatch';
import { useShowError } from '@/debug/DebugDetails';
import { NotSentYet, stillSees } from '@/circles/NotSentYet';
import { useNowUntil } from '@/circles/useCircleSees';
import { useStillOnServer, useWaitingLevel } from '@/data/pendingChoices';
import { LeaveWithPlacesSheet, type PlacesChoice } from '@/places/LeaveChoice';
import {
  leavePlacesWrites,
  type OwnPlace,
  ownPlacesIn,
} from '@/places/placeModel';
import { afterLevelPicked } from '@/permissions/watchOnly';

// One circle: who is in it, what it sees of you, an invite to share, and leaving. Leaving stops every read through
// the circle at once, both ways.
export default function CircleScreen() {
  const { cid } = useLocalSearchParams<{ cid: string }>();
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const { meta, members, error } = useCircle(cid);
  const photoOf = usePhotosIn(cid, uid || null);
  const { confirm } = useActionModal();
  const { addToast } = useToast();
  const showError = useShowError();
  const leaving = useRef(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [placesAsk, setPlacesAsk] = useState(false);
  // The person's own places, so leaving can ask what happens to the ones in this circle. null while loading; a
  // failed read leaves them with the circle, and the plain question says so.
  const [own, setOwn] = useState<OwnPlace[] | null>(null);
  const [ownFailed, setOwnFailed] = useState(false);
  useEffect(() => {
    if (!uid) return;
    return watchMyPlaces(uid, setOwn, () => setOwnFailed(true));
  }, [uid]);
  const mineHere = own ? ownPlacesIn(own, cid) : [];
  const closeInvite = useCallback(() => setInviteOpen(false), []);
  const name = meta?.name ?? '';
  const mine = members?.find((member) => member.uid === uid);
  const waitingLevel = useWaitingLevel(uid, cid);
  // What the circle still sees comes from the waiting pick's record of the server, not the database's copy (sees.tsx).
  const server = useStillOnServer(uid, cid, mine ?? null);
  // A break ending by itself changes what the circle still sees, so the line under a waiting change redraws then.
  const [nowMs] = useNowUntil([mine ?? null]);
  const lastOne = members !== null && members.length <= 1;
  const { blocks, error: blocksError } = useMyBlocks(uid || null);
  const blocksRead = blocks !== null || blocksError !== null;
  const muted = String(useCSSVariable('--color-muted-foreground') ?? '');
  const personSheet = usePersonSheet(uid);
  useAndroidBack(goBack);

  // A member here may tap Invite next: start fetching the code once they're known to be in, so the sheet opens on it.
  useEffect(() => {
    if (mine) prefetchInvite(cid);
  }, [mine, cid]);

  // Removed from the circle, or it is gone: its reads are refused, and there is nothing left to show.
  useEffect(() => {
    if (!error || leaving.current) return;
    // Taken out of it: the sheet on the screen under this one says so (src/circles/RemovedFromCircle.tsx).
    if (!isRefusal(error)) showError("Couldn't load this circle. Try again.", error);
    goBack();
  }, [error, showError]);

  const pick = (level: SharingLevel) =>
    setMyLevel(uid, cid, level, mine?.level ?? level)
      .then(() => afterLevelPicked(level, `/circles/${cid}`))
      .catch((failure: unknown) =>
        showError(`Couldn't change what ${name} sees. Try again.`, failure),
      );

  const leave = async () => {
    // Others still there would keep these places, so the person picks first. Alone in the circle, it goes anyway.
    if (!lastOne && mineHere.length > 0) {
      setPlacesAsk(true);
      return;
    }
    const sure = await confirm({
      title: `Leave ${name}?`,
      message: lastOne
        ? `You're the only one in ${name}, so leaving removes it, along with its invite code and its places.`
        : ownFailed
          ? `Nobody in ${name} will see where you are, and you won't see them. You'll need a new invite to come back. Any places you added stay with ${name}.`
          : `Nobody in ${name} will see where you are, and you won't see them. You'll need a new invite to come back.`,
      confirmText: 'Leave',
      destructive: true,
    });
    if (!sure) return;
    await leaveNow('take');
  };

  const leaveNow = async (choice: PlacesChoice) => {
    setPlacesAsk(false);
    leaving.current = true;
    setIsLeaving(true);
    try {
      // Read once more right before leaving, so a place added to this circle from another phone since the sheet
      // opened goes the way the person picked too. If that read fails, the places already shown are used.
      const latest = own ? await readMyPlaces(uid).catch(() => own) : null;
      await leaveCircle(
        uid,
        cid,
        latest
          ? leavePlacesWrites(uid, cid, latest, choice)
          : { [`placeQuiet/${uid}/${cid}`]: null },
      );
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
      className='gap-4 pt-3'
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
            disabled={
              !meta ||
              members === null ||
              isLeaving ||
              (own === null && !ownFailed)
            }
            loading={isLeaving}
            onPress={leave}
          >
            {name ? `Leave ${name}` : 'Leave'}
          </Button>
        </View>
      }
    >
      <PageHeader title={name || ' '} />
      <View className='flex-row items-center gap-4'>
        <CirclePicture cid={cid} name={name || null} size={80} />
        <View className='min-w-0 flex-1 items-start gap-2'>
          <Text className='text-muted-foreground font-sans text-sm'>
            {members
              ? `${peopleLine(members, uid)} · each person chooses what this circle sees of them`
              : ' '}
          </Text>
          {canChangePicture(meta, uid) ? <ChangePicture cid={cid} name={name} uid={uid} /> : null}
        </View>
      </View>
      {mine ? (
        <>
          <GroupHeading>{`What ${name} can see`}</GroupHeading>
          <LevelPicker value={waitingLevel ?? mine.level} onChange={pick} circleName={name} />
          <NotSentYet uid={uid} cid={cid} name={name} still={stillSees(server ?? mine, nowMs)} />
          <SeesLink cid={cid} name={name} me={mine ?? null} />
        </>
      ) : null}
      <GroupHeading>In this circle</GroupHeading>
      <View className='gap-1'>
        {(members ?? []).map((member) => {
          const isMe = member.uid === uid;
          const isBlocked = blocks !== null && Object.hasOwn(blocks, member.uid);
          const shownName = isMe
            ? `${member.name ?? 'You'} (you)`
            : (member.name ?? 'Someone without a name yet');
          const line = isBlocked
            ? 'You blocked them'
            : memberLine(member, meta?.createdBy ?? null, uid, nowMs);
          return (
            <Pressable
              key={member.uid}
              testID={`member-row-${member.uid}`}
              accessibilityRole={isMe ? undefined : 'button'}
              accessibilityLabel={`${shownName}, ${line}`}
              // What there is to do about someone (block, unblock, remove); there's nothing of the kind for yourself.
              disabled={isMe || !meta || !blocksRead}
              onPress={() =>
                personSheet.open(
                  { uid: member.uid, name: member.name, blocked: isBlocked },
                  { cid, name, canRemove: meta?.createdBy === uid },
                )
              }
              className='min-h-14 flex-row items-center gap-3 py-1.5 active:opacity-70'
            >
              <PersonPicture
                uid={member.uid}
                name={member.name}
                photo={isBlocked || !blocksRead ? null : photoOf(member.uid)}
              />
              <View className='min-w-0 flex-1'>
                <Text
                  className={
                    isBlocked
                      ? 'font-sans-extrabold text-muted-foreground text-base'
                      : 'font-sans-extrabold text-foreground text-base'
                  }
                >
                  {shownName}
                </Text>
                <Text className='text-muted-foreground font-sans text-sm'>{line}</Text>
              </View>
              {isMe ? null : <ChevronRight size={16} color={muted} strokeWidth={2.5} />}
            </Pressable>
          );
        })}
      </View>
      <InviteSheet
        isOpen={inviteOpen}
        onClose={closeInvite}
        cid={cid}
        name={name}
      />
      <LeaveWithPlacesSheet
        isOpen={placesAsk}
        circle={name}
        placeNames={mineHere.map((place) => place.name)}
        onLeave={(choice) => void leaveNow(choice)}
        onClose={() => setPlacesAsk(false)}
      />
      {personSheet.sheet}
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
