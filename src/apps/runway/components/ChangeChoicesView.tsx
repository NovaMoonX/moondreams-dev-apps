import { useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight } from 'lucide-react';

import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import ChoiceCard from '@apps/runway/components/ChoiceCard';
import ItemMark from '@apps/runway/components/ItemMark';
import { MaskedText } from '@apps/runway/components/MaskedText';
import SetAmountsView from '@apps/runway/components/SetAmountsView';
import { CHANGE_GIVES_WORDS as WORDS } from '@apps/runway/constants';
import type { ChangeChoices } from '@apps/runway/forms/useChangeChoices';

function ChangeChoicesView({ choices }: { choices: ChangeChoices }) {
  const [asked, setAsked] = useState<ReturnType<
    ChangeChoices['askElsewhere']
  > | null>(null);
  const { dueNow, takes, goalsBehind, goalPicks } = choices;
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = goalsBehind.find(({ itemId }) => itemId === editingId);
  const waiting = goalsBehind.filter(({ itemId }) => !goalPicks[itemId]);
  const asking = editing ?? waiting[0];
  const hasTakes = Object.values(takes).some((cents) => cents > 0);

  return (
    <div className='space-y-3'>
      {dueNow && (
        <p role='status' className='text-pretty'>
          <MaskedText>
            {(dueNow.isAll ? WORDS.putInNow : WORDS.putRestInNow)(
              formatCentsShort(dueNow.cents),
              dueNow.name,
            )}
          </MaskedText>
        </p>
      )}
      {choices.isTakeOffered && (
        <div className='flex flex-wrap gap-x-4'>
          <Button
            type='button'
            variant='link'
            className='min-h-10 px-0'
            onClick={() => setAsked(choices.askElsewhere())}
          >
            {choices.coverCents > 0
              ? WORDS.coverElsewhere(formatCentsShort(choices.coverCents))
              : WORDS.takeElsewhere}
            <ChevronRight className='ml-1 size-4' aria-hidden='true' />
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
      {choices.lapsedNames.length > 0 && (
        <p role='status'>{WORDS.lapsed(choices.lapsedNames)}</p>
      )}
      {goalsBehind
        .filter((goal) => goalPicks[goal.itemId] && goal !== editing)
        .map((goal) => (
          <div key={goal.itemId} className='flex items-center gap-3'>
            <p className='min-w-0 flex-1 wrap-break-word'>
              {WORDS.answered(
                goal.name,
                goalPicks[goal.itemId] === 'wait' ? WORDS.letWait : WORDS.pause,
              )}
            </p>
            <Button
              type='button'
              variant='link'
              className='min-h-10 px-0'
              aria-label={`${WORDS.changeAnswer} ${goal.name}`}
              onClick={() => setEditingId(goal.itemId)}
            >
              {WORDS.changeAnswer}
            </Button>
          </div>
        ))}
      {waiting.length > 1 && (
        <Button
          type='button'
          variant='secondary'
          className='min-h-11 w-full'
          onClick={choices.letAllWait}
        >
          {WORDS.letAllWait}
        </Button>
      )}
      {asking && (
        <div className='border-border bg-card space-y-2 rounded-2xl border p-3'>
          <p className='font-medium'>{WORDS.goalBehind(asking.name)}</p>
          <div
            role='radiogroup'
            aria-label={WORDS.goalBehind(asking.name)}
            className='space-y-2'
          >
            {[
              {
                value: 'wait' as const,
                label: WORDS.letWait,
                meaning: WORDS.letWaitDetail(
                  formatCentsShort(asking.lessCents),
                  asking.every,
                  typeof asking.reachesOn === 'number'
                    ? formatDateOrdinalUTC(asking.reachesOn)
                    : asking.reachesOn,
                ),
              },
              {
                value: 'pause' as const,
                label: WORDS.pause,
                meaning: WORDS.pauseDetail,
              },
            ].map(({ value, label, meaning }) => (
              <ChoiceCard
                key={value}
                isMarked
                label={label}
                meaning={meaning}
                isChosen={goalPicks[asking.itemId] === value}
                onPick={() => {
                  setEditingId(null);
                  choices.pickGoal(asking.itemId, value);
                }}
              />
            ))}
          </div>
        </div>
      )}
      {asked !== null && (
        <SetAmountsView
          need={asked.need}
          isPerPay
          isPartialAllowed
          forName={asked.name}
          titleCents={asked.titleCents}
          lead={asked.lead}
          note={
            asked.leftOut.length > 0 ? WORDS.shortLeftOut(asked.leftOut) : null
          }
          places={asked.places.map((place) => ({
            ...place,
            mark: <ItemMark itemId={place.id} name={place.name} />,
          }))}
          initial={hasTakes ? takes : null}
          onUse={(amounts) => {
            choices.setTakes(amounts);
            setAsked(null);
          }}
          onClose={() => setAsked(null)}
        />
      )}
    </div>
  );
}

export default ChangeChoicesView;
