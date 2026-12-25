import { Button, cn, useActionModal, useToast } from '@moondreams/native-ui';
import { useState } from 'react';
import { Image, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { memberName, useMyCircleIds } from '@/data/circles';
import { removeMyPhoto, saveMyPhoto, useMyPhoto } from '@/data/photos';
import { useShowError } from '@/debug/DebugDetails';
import { toneFor } from '@/components/PersonRow';
import { PhotoTooLargeError, pickPhoto } from '@/photos/pickPhoto';
import { photoUri, type StoredPhoto } from '@/photos/photoModel';

/**
 * Your photo in a circle, or your initial on your own color when you have none, as your circles see you. Pip is
 * Waybi's mascot and never stands for a person (owner, Dec 25).
 */
export function PhotoCircle({ photo, size }: { photo: StoredPhoto | null; size: number }) {
  const { user } = useAuth();
  const initial = ((user ? memberName(user) : null)?.trim()[0] ?? '?').toUpperCase();
  return (
    <View
      className={cn('items-center justify-center overflow-hidden rounded-full', toneFor(user?.uid ?? ''))}
      style={{ width: size, height: size }}
    >
      {photo ? (
        <Image
          source={{ uri: photoUri(photo) }}
          accessibilityIgnoresInvertColors
          style={{ width: size, height: size }}
        />
      ) : (
        <Text className='font-sans-extrabold text-avatar-foreground' style={{ fontSize: size * 0.42 }}>
          {initial}
        </Text>
      )}
    </View>
  );
}

/** Picking, saving and removing your photo, shared by Your account and the step after your first circle. */
export function usePhotoActions() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const { photo, loaded } = useMyPhoto(uid);
  const { cids } = useMyCircleIds(uid);
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const showError = useShowError();
  const [busy, setBusy] = useState(false);

  /** Opens the picker and saves what was picked; true once a photo is saved. */
  const pick = async (): Promise<boolean> => {
    if (!uid || busy) return false;
    setBusy(true);
    try {
      const jpeg = await pickPhoto();
      if (!jpeg) return false;
      await saveMyPhoto(uid, jpeg, cids ?? []);
      addToast({ title: photo ? 'Photo changed' : 'Photo added', type: 'success' });
      return true;
    } catch (error) {
      showError(
        error instanceof PhotoTooLargeError
          ? "That photo is too detailed to save. Try another one."
          : "Couldn't save your photo. Check your connection and try again.",
        error,
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!uid || busy) return;
    const ok = await confirm({
      title: 'Remove your photo?',
      message: 'Your pin goes back to your initial, on your own and your circles\' maps.',
      confirmText: 'Remove photo',
      cancelText: 'Keep it',
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await removeMyPhoto(uid, cids ?? []);
    } catch (error) {
      showError("Couldn't remove your photo. Check your connection and try again.", error);
    } finally {
      setBusy(false);
    }
  };

  return { photo, loaded, busy, pick, remove };
}

/** The photo section of Your account: your photo or your initial, and Add, Change or Remove. */
export function YourPhotoRow() {
  const { photo, loaded, busy, pick, remove } = usePhotoActions();
  return (
    <View className='bg-muted flex-row items-center gap-4 rounded-2xl px-4 py-3'>
      <PhotoCircle photo={photo} size={56} />
      <View className='flex-1 gap-2'>
        <Button size='sm' variant='secondary' loading={busy} disabled={!loaded} onPress={() => void pick()}>
          {photo ? 'Change photo' : 'Add a photo'}
        </Button>
        {photo ? (
          <Button size='sm' variant='tertiary' disabled={busy} onPress={() => void remove()}>
            Remove photo
          </Button>
        ) : null}
      </View>
    </View>
  );
}
