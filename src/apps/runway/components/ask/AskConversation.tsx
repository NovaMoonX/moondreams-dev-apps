import { useState, type FormEvent } from 'react';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { ChevronRight, Info, SendHorizontal } from 'lucide-react';

import HelpTip from '@/components/HelpTip';
import WorkingRing from '@/components/WorkingRing';
import type { OnDeviceText } from '@/hooks/useOnDeviceText';
import { suggestQuestions } from '@apps/runway/ask/route';
import type { AskScreen } from '@apps/runway/ask/types';
import { useAskFacts } from '@apps/runway/ask/useAskFacts';
import type { AskPair } from '@apps/runway/ask/visit';
import AskAnswerText from '@apps/runway/components/ask/AskAnswerText';
import AskDebug from '@apps/runway/components/ask/AskDebug';
import AskFace from '@apps/runway/components/ask/AskFace';
import { useAskDoor } from '@apps/runway/components/ask/useAskDoor';
import { useAskQuestion } from '@apps/runway/components/ask/useAskQuestion';
import { ASK_WORDS } from '@apps/runway/constants';

interface AskConversationProps {
  screen: AskScreen;
  isPayday: boolean;
  model: OnDeviceText;
}

function AskConversation({ screen, isPayday, model }: AskConversationProps) {
  const { facts, isLoaded, sources } = useAskFacts();
  const { pairs, ask, isBusy, isSlow, trace } = useAskQuestion(
    facts,
    screen,
    model,
  );
  const openDoor = useAskDoor();
  const [text, setText] = useState('');
  const asked = pairs.flatMap(({ topicId }) => topicId ?? []);
  const suggestions = isLoaded ? suggestQuestions(screen, facts, asked) : [];
  const where = isPayday ? ASK_WORDS.payday : ASK_WORDS.screens[screen];
  const latest = pairs.at(-1) ?? null;

  const send = (event: FormEvent) => {
    event.preventDefault();
    const question = text.trim();
    if (question === '' || isBusy || !isLoaded) return;
    setText('');
    void ask(question);
  };

  const renderPair = (pair: AskPair) => {
    const isLatest = pair === latest;
    const door = pair.door;
    return (
      <li key={pair.id} className='space-y-3'>
        <p className='bg-primary text-primary-foreground ml-auto w-fit max-w-[85%] rounded-2xl px-4 py-2 text-sm break-words'>
          {pair.question}
        </p>
        <div className='flex items-start gap-2'>
          <AskFace size='sm' />
          <div className='min-w-0 flex-1'>
            <p
              className={
                isLatest
                  ? 'text-lg leading-7 text-pretty break-words'
                  : 'text-sm text-pretty break-words'
              }
            >
              {pair.answer === null ? (
                ASK_WORDS.noMatch
              ) : (
                <AskAnswerText pair={pair} />
              )}
            </p>
            {door && (
              <Button
                type='button'
                variant='link'
                className='text-primary h-10 gap-1 p-0 no-underline'
                onClick={() => openDoor(door.target)}
              >
                {door.label}
                <ChevronRight className='size-4' aria-hidden='true' />
              </Button>
            )}
          </div>
        </div>
      </li>
    );
  };

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <p className='text-muted-foreground flex items-center gap-1.5 text-sm'>
          {ASK_WORDS.lookingAt(where)}
          <HelpTip title={ASK_WORDS.lookingHelpTitle}>
            {ASK_WORDS.lookingHelp}
          </HelpTip>
        </p>
        <span className='border-border text-muted-foreground rounded-full border px-3 py-1 text-xs'>
          {ASK_WORDS.onPhone}
        </span>
      </div>
      {pairs.length > 0 && (
        <ul className='space-y-4' aria-live='polite'>
          {pairs.map(renderPair)}
        </ul>
      )}
      {isSlow && (
        <p
          className='text-muted-foreground flex items-center gap-3 text-sm'
          role='status'
        >
          <WorkingRing isWorking className='text-primary'>
            <AskFace size='sm' />
          </WorkingRing>
          {ASK_WORDS.working}
        </p>
      )}
      {!isLoaded && (
        <p className='text-muted-foreground text-sm' role='status'>
          {ASK_WORDS.loading}
        </p>
      )}
      {suggestions.length > 0 && (
        <div className='space-y-2'>
          <p className='text-muted-foreground text-sm font-medium'>
            {pairs.length === 0 ? ASK_WORDS.tryAsking : ASK_WORDS.askElse}
          </p>
          {suggestions.map((topic) => (
            <Button
              key={topic.id}
              type='button'
              variant='outline'
              className='h-auto min-h-11 w-full justify-start rounded-xl text-left font-normal whitespace-normal'
              disabled={isBusy}
              onClick={() => void ask(topic.question, topic.id)}
            >
              {topic.question}
            </Button>
          ))}
        </div>
      )}
      <AskDebug trace={trace} facts={facts} sources={sources} />
      <div className='form-footer space-y-2'>
        <form className='flex items-center gap-2' onSubmit={send}>
          <Input
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={ASK_WORDS.field}
            aria-label={ASK_WORDS.field}
            maxLength={200}
            autoComplete='off'
            enterKeyHint='send'
            className='min-w-0 flex-1'
          />
          <Button
            type='submit'
            size='icon'
            className='size-10 shrink-0 rounded-full'
            aria-label={ASK_WORDS.send}
            disabled={text.trim() === '' || isBusy || !isLoaded}
          >
            <SendHorizontal className='size-4' aria-hidden='true' />
          </Button>
        </form>
        <p className='text-muted-foreground flex gap-1.5 pb-1 text-xs'>
          <Info className='mt-px size-3.5 shrink-0' aria-hidden='true' />
          {ASK_WORDS.footnote}
        </p>
      </div>
    </div>
  );
}

export default AskConversation;
