import { CalendarCheck, Landmark, PencilLine } from 'lucide-react';

import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import SetupChoices from '@apps/runway/screens/start/SetupChoices';
import SetupPage from '@apps/runway/screens/start/SetupPage';
import type { Level } from '@apps/runway/types';

interface UsePageProps {
  value: Level | null;
  isLinkOffered: boolean;
  onPick: (level: Level) => void;
}

function UsePage({ value, isLinkOffered, onPick }: UsePageProps) {
  const options = [
    {
      value: 'plan' as const,
      label: SETUP_FLOW_WORDS.plan,
      subtitle: SETUP_FLOW_WORDS.planSub,
      icon: <CalendarCheck />,
    },
    {
      value: 'track' as const,
      label: SETUP_FLOW_WORDS.track,
      subtitle: SETUP_FLOW_WORDS.trackSub,
      icon: <PencilLine />,
    },
    ...(isLinkOffered
      ? [
          {
            value: 'link' as const,
            label: SETUP_FLOW_WORDS.link,
            subtitle: SETUP_FLOW_WORDS.linkSub,
            icon: <Landmark />,
          },
        ]
      : []),
  ];
  return (
    <SetupPage title={SETUP_FLOW_WORDS.useTitle}>
      <SetupChoices<Level> options={options} value={value} onPick={onPick} />
      <p className='text-muted-foreground text-sm'>
        {SETUP_FLOW_WORDS.useNote}
      </p>
    </SetupPage>
  );
}

export default UsePage;
