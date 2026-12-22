import { useState } from 'react';

import { Braces, Route } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import RawDataSheet from '@/components/debug/RawDataSheet';
import Subview from '@/components/Subview';
import { useCanSeeDebugDetails } from '@/lib/debugProfiles/useCanSeeDebugDetails';
import { ActionSection } from '@apps/runway/components/ActionSection';
import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import { SetupPreview } from '@apps/runway/screens/start/SetupFlow';
import { useSetupAnswers } from '@apps/runway/utils/setupStore';

function SetupDebugSection() {
  const { answers } = useSetupAnswers();
  const [open, setOpen] = useState<'walk' | 'answers' | null>(null);
  const close = () => setOpen(null);

  return (
    <ActionSection caption={SETUP_FLOW_WORDS.debugCaption}>
      <ActionGroup isRoomy>
        <ActionRow
          isGrouped
          isRoomy
          hasChevron
          icon={<Route />}
          label={SETUP_FLOW_WORDS.walkRow}
          subtitle={SETUP_FLOW_WORDS.walkSub}
          onClick={() => setOpen('walk')}
        />
        <ActionRow
          isGrouped
          isRoomy
          hasChevron
          icon={<Braces />}
          label={SETUP_FLOW_WORDS.answersRow}
          subtitle={SETUP_FLOW_WORDS.answersSub}
          onClick={() => setOpen('answers')}
        />
      </ActionGroup>
      {open === 'walk' && (
        <Subview overlay onClose={close}>
          <SetupPreview onClose={close} />
        </Subview>
      )}
      <RawDataSheet
        isOpen={open === 'answers'}
        onClose={close}
        title={SETUP_FLOW_WORDS.answersRow}
        value={answers}
      />
    </ActionSection>
  );
}

function SetupDebugRows() {
  return useCanSeeDebugDetails() ? <SetupDebugSection /> : null;
}

export default SetupDebugRows;
