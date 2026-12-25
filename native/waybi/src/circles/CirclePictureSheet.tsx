import { Button, cn, Sheet, useToast } from '@moondreams/native-ui';
import { ImagePlus } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { PictureDisc } from '@/circles/CirclePicture';
import { addedByLine, PICTURE_CHOICES, samePicture, shownPicture, type StoredPicture } from '@/circles/pictureModel';
import { saveCirclePicture, useStoredPicture } from '@/data/circlePicture';
import { OFFLINE_LINE, OfflineError } from '@/data/circles';
import type { CircleMember } from '@/data/sharing';
import { useShowError } from '@/debug/DebugDetails';
import { PhotoTooLargeError, pickPhoto } from '@/photos/pickPhoto';

type CircleProps = { cid: string; name: string; uid: string; members: CircleMember[] | null };

/** **Change picture**, and the sheet it opens. */
export function ChangePicture(circle: CircleProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        testID='change-circle-picture'
        size='sm'
        variant='secondary'
        disabled={!circle.name || !circle.uid}
        onPress={() => setOpen(true)}
      >
        Change picture
      </Button>
      <CirclePictureSheet {...circle} isOpen={open} onClose={() => setOpen(false)} />
    </>
  );
}

/**
 * Picking a circle's picture: a ready-made one or a photo from the phone, shown at the top first. Nothing changes for
 * the others until **Save**; closing the sheet drops the pick. A save that fails keeps the sheet and the pick.
 */
function CirclePictureSheet({ cid, name, uid, members, isOpen, onClose }: CircleProps & { isOpen: boolean; onClose: () => void }) {
  const { stored, loaded } = useStoredPicture(cid);
  const [draft, setDraft] = useState<StoredPicture | null>(null);
  const [busy, setBusy] = useState<'picking' | 'saving' | null>(null);
  // Moves on each time the sheet closes, so a pick or save that finishes later never touches a sheet opened since.
  const visit = useRef(0);
  const { addToast } = useToast();
  const showError = useShowError();
  const ink = String(useCSSVariable('--color-foreground') ?? '');

  const now = shownPicture(stored, name);
  const shown = draft ?? now;
  const changed = draft !== null && !samePicture(draft, now);
  const addedBy = changed ? null : addedByLine(shown, members, uid);

  const close = () => {
    visit.current += 1;
    setDraft(null);
    setBusy(null);
    onClose();
  };

  const fromPhone = async () => {
    const started = visit.current;
    setBusy('picking');
    try {
      const jpeg = await pickPhoto();
      if (jpeg && visit.current === started) setDraft({ kind: 'photo', jpeg, by: uid });
    } catch (error) {
      showError(
        error instanceof PhotoTooLargeError
          ? 'That photo is too detailed to save. Try another one.'
          : "Couldn't open that photo. Try another one.",
        error,
      );
    } finally {
      if (visit.current === started) setBusy(null);
    }
  };

  const save = async () => {
    if (!draft) return;
    const started = visit.current;
    setBusy('saving');
    try {
      const result = await saveCirclePicture(cid, draft);
      addToast(
        result === 'saved'
          ? { title: `${name} has a new picture`, type: 'success' }
          : { title: 'Your signal is weak. The new picture shows once it gets through.' },
      );
      if (visit.current === started) close();
    } catch (error) {
      showError(error instanceof OfflineError ? OFFLINE_LINE : "Couldn't change the picture. Try again.", error);
    } finally {
      if (visit.current === started) setBusy(null);
    }
  };

  return (
    <Sheet
      isOpen={isOpen}
      onClose={close}
      title={`Picture for ${name}`}
      description={`Everyone in ${name} sees it, and anyone there can change it.`}
      scroll
      footer={
        <Button
          testID='save-circle-picture'
          size='full'
          loading={busy === 'saving'}
          disabled={!changed || !loaded || busy !== null}
          onPress={() => void save()}
        >
          Save
        </Button>
      }
    >
      <View testID='circle-picture-sheet' className='gap-5 pb-2'>
        <View className='items-center gap-2'>
          <PictureDisc picture={loaded ? shown : null} size={112} />
          {addedBy ? <Text className='text-muted-foreground font-sans text-sm'>{addedBy}</Text> : null}
        </View>
        <View accessibilityRole='radiogroup' className='w-full max-w-[480px] flex-row flex-wrap gap-y-3 self-center'>
          {PICTURE_CHOICES.map(({ id, label }) => {
            const picked = shown.kind === 'ready' && shown.id === id;
            return (
              <View key={id} className='w-1/4 items-center'>
                <Pressable
                  testID={`circle-picture-${id}`}
                  accessibilityRole='radio'
                  accessibilityState={{ checked: picked }}
                  accessibilityLabel={label}
                  disabled={busy !== null}
                  onPress={() => setDraft({ kind: 'ready', id })}
                  className={cn('rounded-full border-[3px] p-[3px]', picked ? 'border-primary' : 'border-transparent')}
                >
                  <PictureDisc picture={{ kind: 'ready', id }} size={56} />
                </Pressable>
              </View>
            );
          })}
        </View>
        <Button
          testID='circle-picture-from-phone'
          size='full'
          variant='outline'
          icon={<ImagePlus size={20} color={ink} />}
          loading={busy === 'picking'}
          disabled={busy !== null}
          onPress={() => void fromPhone()}
        >
          {shown.kind === 'photo' ? 'Choose another photo' : 'Choose your own photo'}
        </Button>
        {shown.kind === 'photo' ? (
          <Button
            testID='remove-circle-photo'
            variant='tertiary'
            className='w-full'
            disabled={busy !== null}
            onPress={() => setDraft(shownPicture(null, name))}
          >
            Remove photo
          </Button>
        ) : null}
      </View>
    </Sheet>
  );
}
