import { useState } from 'react';

import { Button, Modal } from '@moondreamsdev/dreamer-ui/components';
import { Lock } from 'lucide-react';

import ActionRow from '@/components/ActionRow';
import { useSheetHistory } from '@/hooks/useBackHistory';
import { CONVERT_WORDS } from '@apps/runway/constants';
import { useIsViewShown } from '@/hooks/useIsViewShown';

interface ConvertLockRowProps {
  label: string;
  reason: string;
  /** The row's own line when it is shorter than the reason. */
  subtitle?: string;
  /** A way to fix what the reason names: a tap goes straight to it, since the subtitle already said why. */
  onFix?: () => void;
  /** Matches roomy siblings in its group. */
  isRoomy?: boolean;
  title?: string;
}

/** A convert row that cannot open yet: the same anatomy as its open twin, with the reason as its subtitle and a tap that opens its fix, or the reason when nothing here can fix it. */
function ConvertLockRow({
  label,
  reason,
  subtitle = reason,
  onFix,
  isRoomy = false,
  title = CONVERT_WORDS.lockedTitle,
}: ConvertLockRowProps) {
  const [isAsked, setIsOpen] = useState(false);
  const isViewShown = useIsViewShown();
  const isOpen = isAsked && isViewShown;
  const { dialogId, onDialogClose } = useSheetHistory(isOpen, () =>
    setIsOpen(false),
  );

  return (
    <>
      <ActionRow
        isGrouped
        isRoomy={isRoomy}
        icon={<Lock />}
        label={label}
        subtitle={subtitle}
        hasChevron={onFix !== undefined}
        onClick={onFix ?? (() => setIsOpen(true))}
      />
      {isViewShown && (
        <Modal
          id={dialogId}
          isOpen={isOpen}
          onClose={onDialogClose}
          title={title}
        >
          <div className='space-y-4'>
            <p className='text-muted-foreground text-sm'>{reason}</p>
            <div className='flex justify-end gap-2'>
              <Button onClick={onDialogClose}>Got it</Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

export default ConvertLockRow;
