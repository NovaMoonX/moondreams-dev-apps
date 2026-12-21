import { useState } from 'react';
import { FolderPlus } from 'lucide-react';

import ActionRow from '@/components/ActionRow';
import NewGroupSheet from '@apps/runway/components/NewGroupSheet';
import { GROUP_MEMBERS_WORDS } from '@apps/runway/constants';
import type { SelectView } from '@apps/runway/hooks/usePlanSelection';

function NewGroupRow({ view }: { view: SelectView }) {
  const [isOpen, setIsOpen] = useState(false);
  const words = GROUP_MEMBERS_WORDS.startRow[view];
  return (
    <>
      <ActionRow
        isRoomy
        hasChevron
        icon={<FolderPlus />}
        label={words.label}
        subtitle={words.sub}
        onClick={() => setIsOpen(true)}
      />
      {isOpen && <NewGroupSheet view={view} onClose={() => setIsOpen(false)} />}
    </>
  );
}

export default NewGroupRow;
