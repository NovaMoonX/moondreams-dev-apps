import { useState } from 'react';
import { FolderPlus } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import NewGroupSheet from '@apps/runway/components/NewGroupSheet';
import { GROUP_MEMBERS_WORDS } from '@apps/runway/constants';
import type { SelectView } from '@apps/runway/hooks/usePlanSelection';

/** The way to start a group from a Plan view without pressing and holding, at the end of its list. */
function NewGroupRow({ view }: { view: SelectView }) {
  const [isOpen, setIsOpen] = useState(false);
  const words = GROUP_MEMBERS_WORDS.startRow[view];
  return (
    <>
      <ActionGroup>
        <ActionRow
          isGrouped
          hasChevron
          icon={<FolderPlus />}
          label={words.label}
          subtitle={words.sub}
          onClick={() => setIsOpen(true)}
        />
      </ActionGroup>
      {isOpen && <NewGroupSheet view={view} onClose={() => setIsOpen(false)} />}
    </>
  );
}

export default NewGroupRow;
