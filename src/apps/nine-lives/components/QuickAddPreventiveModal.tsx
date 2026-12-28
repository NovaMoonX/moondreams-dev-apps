import { useMemo, useState } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { useAppDispatch } from '@/store';

import { createPreventive, type PreventiveFormSubmission } from '../store/actions/preventivesActions';
import type { Cat } from '../types';
import { getCatOptions } from '../utils/catOptions';
import PreventiveFormModal from './PreventiveFormModal';

interface QuickAddPreventiveModalProps {
  isOpen: boolean;
  householdId: string;
  cats: Cat[];
  onClose: () => void;
}

function QuickAddPreventiveModal({ isOpen, householdId, cats, onClose }: QuickAddPreventiveModalProps) {
  const { user } = useAuth();
  const dispatch = useAppDispatch();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const catOptions = useMemo(() => getCatOptions(cats), [cats]);

  const handleSubmit = async (preventive: PreventiveFormSubmission) => {
    if (!user?.uid) {
      return;
    }

    setIsSubmitting(true);

    try {
      await dispatch(createPreventive({ householdId, uid: user.uid, preventive })).unwrap();
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!user?.uid) {
    return null;
  }

  return (
    <PreventiveFormModal
      isOpen={isOpen}
      householdId={householdId}
      uid={user.uid}
      catOptions={catOptions}
      isSubmitting={isSubmitting}
      onSubmit={handleSubmit}
      onClose={onClose}
    />
  );
}

export default QuickAddPreventiveModal;
