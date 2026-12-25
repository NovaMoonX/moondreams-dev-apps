import { Button } from '@moondreamsdev/dreamer-ui/components';
import { FileText, ListChecks, PlayCircle } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import PriorityMark from '@apps/runway/components/PriorityMark';
import { SETUP_FLOW_WORDS } from '@apps/runway/constants';
import type { SetupStep, SetupWay } from '@apps/runway/utils/setupAnswers';

const MARKS = ['must', 'should', 'want', 'free'] as const;

interface WelcomePageProps {
  resumeAt: SetupStep | null;
  onResume: () => void;
  onStartOver: () => void;
  onPick: (way: SetupWay) => void;
  onSignIn: (() => void) | null;
}

function WelcomePage({
  resumeAt,
  onResume,
  onStartOver,
  onPick,
  onSignIn,
}: WelcomePageProps) {
  const rows =
    resumeAt === null
      ? [
          {
            label: SETUP_FLOW_WORDS.questions,
            subtitle: SETUP_FLOW_WORDS.questionsSub,
            icon: <ListChecks />,
            onClick: () => onPick('questions'),
          },
          {
            label: SETUP_FLOW_WORDS.budget,
            subtitle: SETUP_FLOW_WORDS.budgetSub,
            icon: <FileText />,
            onClick: () => onPick('budget'),
          },
        ]
      : [
          {
            label: SETUP_FLOW_WORDS.pickUp,
            subtitle: SETUP_FLOW_WORDS.stepNames[resumeAt],
            icon: <PlayCircle />,
            onClick: onResume,
          },
        ];
  return (
    <div className='flex flex-1 flex-col sm:flex-none'>
      <div className='flex flex-1 flex-col justify-center gap-4 py-6 text-center sm:flex-none sm:py-10 [@media(max-height:700px)]:gap-2 [@media(max-height:700px)]:py-1'>
        <div className='flex justify-center gap-3'>
          {MARKS.map((kind) => (
            <PriorityMark
              key={kind}
              kind={kind}
              className='size-12 rounded-full! [&_svg]:size-6 [@media(max-height:700px)]:size-9 [@media(max-height:700px)]:[&_svg]:size-5'
            />
          ))}
        </div>
        <h1 className='text-3xl font-semibold text-balance [@media(max-height:700px)]:text-2xl'>
          {SETUP_FLOW_WORDS.welcomeTitle}
        </h1>
        <p className='text-muted-foreground text-pretty [@media(max-height:700px)]:text-sm'>
          {SETUP_FLOW_WORDS.welcomeBody}
          {resumeAt === null && ` ${SETUP_FLOW_WORDS.welcomeWays}`}
        </p>
      </div>
      <div className='flex flex-col gap-2 pb-3'>
        {rows.map((row) => (
          <ActionGroup key={row.label} isRoomy>
            <ActionRow isGrouped isRoomy hasChevron {...row} />
          </ActionGroup>
        ))}
        {resumeAt !== null && (
          <Button
            type='button'
            variant='tertiary'
            className='text-primary! min-h-10 font-medium'
            onClick={onStartOver}
          >
            {SETUP_FLOW_WORDS.startOver}
          </Button>
        )}
        {onSignIn && (
          <Button
            type='button'
            variant='tertiary'
            className='text-primary! min-h-10 font-medium'
            onClick={onSignIn}
          >
            {SETUP_FLOW_WORDS.haveAccount}
          </Button>
        )}
      </div>
    </div>
  );
}

export default WelcomePage;
