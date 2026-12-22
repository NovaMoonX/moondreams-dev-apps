import { useState } from 'react';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronDown } from 'lucide-react';

import PriorityMark from '@apps/runway/components/PriorityMark';
import { PRIORITY_LABELS, SETUP_FLOW_WORDS } from '@apps/runway/constants';
import {
  SETUP_SUGGESTIONS,
  addPick,
  togglePick,
  type SetupAnswers,
  type SetupPick,
} from '@apps/runway/utils/setupAnswers';
import type { Priority } from '@apps/runway/types';

const CHIP = 'min-h-10 max-w-full rounded-full! px-4 text-sm';

interface PriorityLaneProps {
  priority: Priority;
  answers: SetupAnswers;
  onChange: (next: SetupAnswers) => void;
  onOpen: (pick: SetupPick) => void;
}

function PriorityLane({
  priority,
  answers,
  onChange,
  onOpen,
}: PriorityLaneProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const chosen = answers.picks.filter((pick) => pick.priority === priority);
  const taken = new Set(
    answers.picks.map((pick) => pick.name.trim().toLowerCase()),
  );
  const offered = SETUP_SUGGESTIONS[priority].filter(
    (suggestion) => !taken.has(suggestion.name.toLowerCase()),
  );
  const isTaken = taken.has((draft ?? '').trim().toLowerCase());
  const add = () => {
    if (draft === null || draft.trim() === '' || isTaken) return;
    onChange(addPick(answers, { name: draft, priority }));
    setDraft(null);
  };

  return (
    <section
      aria-label={PRIORITY_LABELS[priority]}
      className='border-border bg-card overflow-hidden rounded-2xl border'
    >
      <div className='border-border flex items-center gap-3 border-b px-3 py-2.5'>
        <PriorityMark kind={priority} className='size-9 rounded-full!' />
        <div className='min-w-0'>
          <h2 className='font-medium'>{PRIORITY_LABELS[priority]}</h2>
          <p className='text-muted-foreground text-sm text-pretty'>
            {SETUP_FLOW_WORDS.lanes[priority]}
          </p>
        </div>
      </div>
      <div className='flex flex-wrap gap-2 p-3'>
        {chosen.map((pick) => (
          <Button
            key={pick.id}
            type='button'
            className={join(CHIP, 'gap-1.5 pr-3 transition-none')}
            aria-haspopup='dialog'
            onClick={() => onOpen(pick)}
          >
            <span className='truncate'>
              {pick.emoji && `${pick.emoji} `}
              {pick.name}
            </span>
            <ChevronDown className='size-4 shrink-0' aria-hidden='true' />
          </Button>
        ))}
        {offered.map((suggestion) => (
          <Button
            key={suggestion.name}
            type='button'
            variant='secondary'
            className={join(CHIP, 'transition-none')}
            aria-pressed={false}
            onClick={() => onChange(togglePick(answers, suggestion, priority))}
          >
            {suggestion.name}
          </Button>
        ))}
        {draft === null ? (
          <Button
            type='button'
            variant='secondary'
            className={join(CHIP, 'text-primary! border-primary/40')}
            onClick={() => setDraft('')}
          >
            {SETUP_FLOW_WORDS.addOwn}
          </Button>
        ) : (
          <form
            className='flex w-full items-center gap-2'
            onSubmit={(event) => {
              event.preventDefault();
              add();
            }}
          >
            <Input
              autoFocus
              maxLength={60}
              aria-label={SETUP_FLOW_WORDS.nameLabel}
              className='min-w-0 flex-1'
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <Button type='submit' disabled={draft.trim() === '' || isTaken}>
              {SETUP_FLOW_WORDS.add}
            </Button>
          </form>
        )}
        {draft !== null && isTaken && (
          <p className='text-muted-foreground w-full text-sm'>
            {SETUP_FLOW_WORDS.alreadyThere}
          </p>
        )}
      </div>
    </section>
  );
}

export default PriorityLane;
