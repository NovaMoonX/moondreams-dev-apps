import { ArrowRight, Trash2 } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import DetailSheet from '@/components/DetailSheet';
import { PRIORITY_LABELS, SETUP_FLOW_WORDS } from '@apps/runway/constants';
import type { SetupPick } from '@apps/runway/utils/setupAnswers';
import type { Priority } from '@apps/runway/types';

const LANES: Priority[] = ['must', 'should', 'want'];

interface PickSheetProps {
  pick: SetupPick;
  onClose: () => void;
  onMove: (priority: Priority) => void;
  onRemove: () => void;
}

function PickSheet({ pick, onClose, onMove, onRemove }: PickSheetProps) {
  return (
    <DetailSheet isOpen onClose={onClose} title={pick.name}>
      <div className='space-y-3'>
        <ActionGroup>
          {LANES.filter((lane) => lane !== pick.priority).map((lane) => (
            <ActionRow
              key={lane}
              isGrouped
              icon={<ArrowRight />}
              label={SETUP_FLOW_WORDS.moveTo(PRIORITY_LABELS[lane])}
              onClick={() => onMove(lane)}
            />
          ))}
        </ActionGroup>
        <ActionRow
          isDestructive
          icon={<Trash2 />}
          label={SETUP_FLOW_WORDS.removeIt}
          onClick={onRemove}
        />
      </div>
    </DetailSheet>
  );
}

export default PickSheet;
