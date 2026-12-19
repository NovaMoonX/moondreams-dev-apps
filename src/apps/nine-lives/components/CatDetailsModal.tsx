import { useEffect, useState } from 'react';

import { Avatar, Modal } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';

import PhotoPicker from '@/components/forms/PhotoPicker';
import { useSheetHistory } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useImageUpload } from '@/hooks/useImageUpload';
import { getInitials } from '@/utils/accountUtils';
import { getErrorMessage, getStorageErrorMessage } from '@/utils/errorUtils';
import { deleteFile, uploadFile } from '@lib/firebase/storage';

import type { Cat } from '../types';
import CatProfileForm from './CatProfileForm';

interface CatDetailsModalProps {
  isOpen: boolean;
  cat: Cat | null;
  householdId?: string;
  isSubmitting?: boolean;
  onSubmit: (nextCat: Cat) => Promise<void> | void;
  onDelete?: (cat: Cat) => Promise<void> | void;
  onClose: () => void;
}

function CatDetailsModal({
  isOpen,
  cat,
  householdId,
  isSubmitting,
  onSubmit,
  onDelete,
  onClose,
}: CatDetailsModalProps) {
  const [isContentDirty, setIsContentDirty] = useState(false);
  const requestClose = useDiscardGuard({
    isDirty: isOpen && cat !== null && isContentDirty,
    isBusy: isSubmitting,
    onClose,
  });
  const { dialogId, onDialogClose } = useSheetHistory(isOpen, requestClose);
  const { confirm } = useActionModal();

  const handleDelete = async () => {
    if (!cat || !onDelete) {
      return;
    }

    const confirmed = await confirm({
      title: 'Delete cat',
      message: `Are you sure you want to delete ${cat.name}? This action cannot be undone.`,
      destructive: true,
    });

    if (confirmed) {
      await onDelete(cat);
    }
  };

  return (
    <Modal id={dialogId} isOpen={isOpen} onClose={onDialogClose}>
      {cat && (
        <CatDetailsModalContent
          key={cat.id}
          cat={cat}
          householdId={householdId}
          isSubmitting={isSubmitting}
          onSubmit={onSubmit}
          onDelete={onDelete ? handleDelete : undefined}
          onDirtyChange={setIsContentDirty}
        />
      )}
    </Modal>
  );
}

interface CatDetailsModalContentProps {
  cat: Cat;
  householdId?: string;
  isSubmitting?: boolean;
  onSubmit: (nextCat: Cat) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
  onDirtyChange: (isDirty: boolean) => void;
}

/** Keyed by `cat.id` in the parent so photo-picker state resets when switching cats without remounting the modal itself. */
function CatDetailsModalContent({
  cat,
  householdId,
  isSubmitting,
  onSubmit,
  onDelete,
  onDirtyChange,
}: CatDetailsModalContentProps) {
  const photoUpload = useImageUpload(cat.photoURL ?? null, 'avatar');
  const photoRemoved = photoUpload.previewUrl === null && Boolean(cat.photoURL);
  const [isFormDirty, setIsFormDirty] = useState(false);
  const isDirty = isFormDirty || photoUpload.file !== null || photoUpload.isPreparing || photoRemoved;

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);
  const { addToast } = useToast();

  const handleFormSubmit = async (nextCat: Cat) => {
    let photoURL = nextCat.photoURL;

    try {
      if (householdId) {
        const photoPath = `nine-lives/households/${householdId}/cats/${cat.id}/photo`;

        const photoFile = await photoUpload.readyFile();
        if (photoFile) {
          photoURL = await uploadFile(photoPath, photoFile);
        } else if (photoRemoved) {
          await deleteFile(photoPath);
          photoURL = null;
        }
      }

      await onSubmit({ ...nextCat, photoURL });
    } catch (error) {
      addToast({
        title: 'Unable to save changes',
        description: getStorageErrorMessage(error, getErrorMessage(error, 'Please try again.')),
        type: 'error',
      });
    }
  };

  return (
    <>
      <div className='mb-4 flex flex-col items-center gap-2'>
        <Avatar
          src={photoUpload.previewUrl ?? undefined}
          alt={cat.name}
          initials={photoUpload.previewUrl ? undefined : getInitials(cat.name)}
          size='2xl'
          shape='circle'
        />
        <h2 className='text-lg font-semibold'>{cat.name}</h2>
        <PhotoPicker
          photoUrl={photoUpload.previewUrl}
          error={photoUpload.error}
          disabled={isSubmitting}
          loading={photoUpload.isPreparing}
          showPreview={false}
          canTakePhoto
          uploadLabel='Choose a photo'
          onSelect={(file) => void photoUpload.pick(file)}
          onRemove={photoUpload.clear}
        />
      </div>

      <CatProfileForm
        cat={cat}
        householdId={householdId}
        isSubmitting={isSubmitting}
        onSubmit={handleFormSubmit}
        onDelete={onDelete}
        onDirtyChange={setIsFormDirty}
      />

    </>
  );
}

export default CatDetailsModal;
