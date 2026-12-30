import { Button, useToast } from '@moondreams/native-ui';
import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import {
  cancelAccountDeletion,
  deletionDay,
  type PendingDeletion,
  watchPendingDeletion,
} from '@/data/accountDeletion';
import { noteCancelTapped } from '@/account/useAccountGone';
import { useShowError } from '@/debug/DebugDetails';
import { CallableError } from '@/lib/firebase/callable';

/**
 * The signed-in person's deletion request, live. `loaded` stays false until the first answer, so a screen doesn't
 * offer Delete account for a moment to someone whose deletion is already set.
 */
export function usePendingDeletion(uid: string | null): {
  pending: PendingDeletion | null;
  loaded: boolean;
} {
  const showError = useShowError();
  const [state, setState] = useState<{
    uid: string | null;
    pending: PendingDeletion | null;
  }>({ uid: null, pending: null });

  useEffect(() => {
    if (!uid) return undefined;
    return watchPendingDeletion(
      uid,
      (pending) => setState({ uid, pending }),
      (error) => {
        setState({ uid, pending: null });
        // Signing out (from the rules screen, say) ends read access before this listener is let go, so the database
        // refuses it once more. That refusal is about an account no longer signed in here: nothing to tell the person
        // (#2022's counting run, Dec 29: the error showed on the welcome screen on a Fold 8 after Sign out).
        if (getAuth(getApp()).currentUser?.uid !== uid) return;
        showError(
          "Couldn't check whether your account is set to be deleted.",
          error,
        );
      },
    );
  }, [uid, showError]);

  if (!uid || state.uid !== uid) return { pending: null, loaded: false };
  return { pending: state.pending, loaded: true };
}

/**
 * Where a deletion stands, at the top of Home and Your account: the day it runs, what is already off, and
 * **Cancel deletion** until the sweep has started.
 */
export function PendingDeletionCard({ pending }: { pending: PendingDeletion }) {
  const { addToast } = useToast();
  const showError = useShowError();
  const [cancelling, setCancelling] = useState(false);

  const cancel = async () => {
    setCancelling(true);
    noteCancelTapped();
    try {
      await cancelAccountDeletion();
      addToast({
        title: 'Deletion cancelled. Your account stays.',
        type: 'success',
      });
    } catch (error) {
      const started =
        error instanceof CallableError &&
        error.details?.reason === 'already-deleting';
      showError(
        started
          ? "Waybi has already started deleting your account, so it can't be cancelled now."
          : "Couldn't cancel the deletion. Check your connection and try again.",
        error,
      );
    } finally {
      setCancelling(false);
    }
  };

  if (pending.startedAt !== null)
    return (
      <View testID='pending-deletion' className='bg-muted gap-1 rounded-2xl p-4'>
        <Text className='font-sans-extrabold text-foreground text-base'>
          Waybi is deleting your account
        </Text>
        <Text className='text-muted-foreground font-sans text-sm'>
          {"It can't be stopped now. This phone signs out once it's done."}
        </Text>
      </View>
    );

  return (
    <View testID='pending-deletion' className='bg-muted gap-3 rounded-2xl p-4'>
      <View className='gap-1'>
        <Text className='font-sans-extrabold text-foreground text-base'>
          {`Waybi deletes your account on ${deletionDay(pending.deleteAt)}`}
        </Text>
        <Text className='text-muted-foreground font-sans text-sm'>
          Until then nobody sees you on the map, and your phone stops saving
          where you go. Cancel to keep your account and everything in it.
        </Text>
      </View>
      <Button size='full' loading={cancelling} onPress={cancel}>
        Cancel deletion
      </Button>
    </View>
  );
}
