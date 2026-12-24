import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatCentsShort } from '@/utils/moneyUtils';
import ChoiceCards from '@apps/runway/components/ChoiceCards';
import ItemMark from '@apps/runway/components/ItemMark';
import SetAmountsView from '@apps/runway/components/SetAmountsView';
import { CHANGE_GIVES_WORDS as WORDS } from '@apps/runway/constants';
import type { ChangeChoices } from '@apps/runway/forms/useChangeChoices';

interface ChangeChoicesViewProps {
  choices: ChangeChoices;
  /** Off where the sentence and rows that already say each take are in view. */
  isTakeSaid?: boolean;
}

function ChangeChoicesView({
  choices,
  isTakeSaid = false,
}: ChangeChoicesViewProps) {
  const { isHidden } = useValuesHidden();
  const [isSetting, setIsSetting] = useState(false);
  const { elsewhere, takes, goalsBehind, goalPicks } = choices;
  const hasTakes = Object.values(takes).some((cents) => cents > 0);

  return (
    <div className='space-y-3'>
      {!isHidden && elsewhere.need > 0 && elsewhere.places.length > 0 && (
        <div className='flex flex-wrap gap-x-4'>
          <Button
            type='button'
            variant='link'
            className='min-h-10 px-0'
            onClick={() => setIsSetting(true)}
          >
            {WORDS.takeElsewhere}
          </Button>
          {hasTakes && (
            <Button
              type='button'
              variant='link'
              className='text-muted-foreground min-h-10 px-0'
              onClick={() => choices.setTakes({})}
            >
              {WORDS.takeReset}
            </Button>
          )}
        </div>
      )}
      {isTakeSaid && !isHidden && choices.takeLines.length > 0 && (
        <p className='text-muted-foreground'>
          {WORDS.taking(
            choices.takeLines.map(
              ({ name, cents }) => `${formatCentsShort(cents)} from ${name}`,
            ),
          )}
        </p>
      )}
      {choices.lapsedNames.length > 0 && (
        <p role='status'>{WORDS.lapsed(choices.lapsedNames)}</p>
      )}
      {goalsBehind.map((goal) => (
        <div key={goal.itemId} className='space-y-2'>
          <p className='font-medium'>{WORDS.goalBehind(goal.name)}</p>
          <ChoiceCards
            isStacked
            options={[
              {
                value: 'wait',
                title: WORDS.letWait,
                body: WORDS.letWaitDetail(
                  formatCentsShort(goal.lessCents),
                  goal.every,
                ),
              },
              { value: 'pause', title: WORDS.pause, body: WORDS.pauseDetail },
            ]}
            value={goalPicks[goal.itemId] ?? null}
            onChange={(pick) => choices.pickGoal(goal.itemId, pick)}
          />
        </div>
      ))}
      {isSetting && (
        <SetAmountsView
          need={elsewhere.need}
          isPerPay
          note={
            elsewhere.leftOut.length > 0
              ? WORDS.shortLeftOut(elsewhere.leftOut)
              : null
          }
          places={elsewhere.places.map((place) => ({
            ...place,
            mark: <ItemMark itemId={place.id} name={place.name} />,
          }))}
          initial={hasTakes ? takes : null}
          onUse={(amounts) => {
            choices.setTakes(amounts);
            setIsSetting(false);
          }}
          onClose={() => setIsSetting(false)}
        />
      )}
    </div>
  );
}

export default ChangeChoicesView;
