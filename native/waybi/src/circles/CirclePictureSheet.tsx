import { Button, cn, Sheet, useToast } from '@moondreams/native-ui';
import { ImagePlus } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { PictureDisc } from '@/circles/CirclePicture';
import { PICTURE_CHOICES, samePicture, shownPicture, type StoredPicture } from '@/circles/pictureModel';
import { saveCirclePicture, useStoredPicture } from '@/data/circlePicture';
import { OFFLINE_LINE, OfflineError } from '@/data/circles';
import { useShowError } from '@/debug/DebugDetails';
import { PhotoTooLargeError, pickPhoto } from '@/photos/pickPhoto';

const PER_ROW = 5;
const ROWS = Array.from({ length: Math.ceil(PICTURE_CHOICES.length / PER_ROW) }, (_, row) =>
  PICTURE_CHOICES.slice(row * PER_ROW, (row + 1) * PER_ROW),
);

type CircleProps = { cid: string; name: string; uid: string };

/** **Change picture**, and the sheet it opens. Only for someone `canChangePicture` allows. */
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
function CirclePictureSheet({ cid, name, uid, isOpen, onClose }: CircleProps & { isOpen: boolean; onClose: () => void }) {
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
  // Five in a row on every phone, 56 points at most, with 12 around each for the ring that marks the pick.
  const { width } = useWindowDimensions();
  const tile = Math.min(56, Math.floor((width - 40) / PER_ROW) - 12);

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
      description={`Everyone in ${name} sees it. Only you can change it, since you made this circle.`}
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
      <View testID='circle-picture-sheet' className='gap-5'>
        <PictureDisc picture={loaded ? shown : null} size={112} className='self-center' />
        <View accessibilityRole='radiogroup' className='w-full max-w-[480px] gap-y-3 self-center'>
          {/* Rows of flexed cells: five cells of a fifth each can round up past the row and wrap to four. */}
          {ROWS.map((row) => (
            <View key={row[0].id} className='flex-row'>
              {row.map(({ id, label }) => {
                const picked = shown.kind === 'ready' && shown.id === id;
                return (
                  <View key={id} className='flex-1 items-center'>
                    <Pressable
                      testID={`circle-picture-${id}`}
                      accessibilityRole='radio'
                      accessibilityState={{ checked: picked }}
                      accessibilityLabel={label}
                      disabled={busy !== null}
                      onPress={() => setDraft({ kind: 'ready', id })}
                      className={cn('rounded-full border-[3px] p-[3px]', picked ? 'border-primary' : 'border-transparent')}
                    >
                      <PictureDisc picture={{ kind: 'ready', id }} size={tile} />
                    </Pressable>
                  </View>
                );
              })}
              {/* Keeps a last row that isn't full lined up with the ones above. */}
              {row.length < PER_ROW ? <View style={{ flex: PER_ROW - row.length }} /> : null}
            </View>
          ))}
        </View>
        {shown.kind === 'photo' ? (
          // Side by side, so the sheet is no taller with a photo and Remove stays clear of Save (OnePlus 12 at large text,
          // Dec 28). Text larger than that puts them on two lines.
          <View className='flex-row flex-wrap gap-2'>
            <Button
              testID='circle-picture-from-phone'
              variant='outline'
              className='grow'
              loading={busy === 'picking'}
              disabled={busy !== null}
              onPress={() => void fromPhone()}
            >
              Change photo
            </Button>
            <Button
              testID='remove-circle-photo'
              variant='tertiary'
              className='grow'
              accessibilityLabel='Remove photo'
              disabled={busy !== null}
              onPress={() => setDraft(shownPicture(null, name))}
            >
              Remove
            </Button>
          </View>
        ) : (
          <Button
            testID='circle-picture-from-phone'
            size='full'
            variant='outline'
            icon={<ImagePlus size={20} color={ink} />}
            loading={busy === 'picking'}
            disabled={busy !== null}
            onPress={() => void fromPhone()}
          >
            Choose your own photo
          </Button>
        )}
      </View>
      {/* The room above Save. The phone flow checks this end is above it, so nothing starts out hidden under Save. */}
      <View testID='circle-picture-end' collapsable={false} className='h-2' />
    </Sheet>
  );
}
