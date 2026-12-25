import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { ChevronRight, Info, SendHorizontal } from 'lucide-react';

import WorkingRing from '@/components/WorkingRing';
import { useIsShortScreen } from '@/hooks/useIsShortScreen';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import type { OnDeviceText } from '@/hooks/useOnDeviceText';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { suggestQuestions } from '@apps/runway/ask/route';
import type { AskScreen } from '@apps/runway/ask/types';
import { useAskDay, useIsConfirmedPay } from '@apps/runway/ask/useAskDay';
import { useAskFacts } from '@apps/runway/ask/useAskFacts';
import { getShownDoor, type AskPair } from '@apps/runway/ask/visit';
import AskAnswerText from '@apps/runway/components/ask/AskAnswerText';
import AskDebug from '@apps/runway/components/ask/AskDebug';
import AskFace from '@apps/runway/components/ask/AskFace';
import AskModelStatus from '@apps/runway/components/ask/AskModelStatus';
import type { AskHost } from '@apps/runway/components/ask/askReturn';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { useAskDoor } from '@apps/runway/components/ask/useAskDoor';
import { useAskQuestion } from '@apps/runway/components/ask/useAskQuestion';
import { ASK_WORDS } from '@apps/runway/constants';

const SHORT_SCREEN_MAX_HEIGHT = 599;
const CHIP =
  'border-border bg-card text-foreground! h-auto min-h-10 max-w-full rounded-2xl border px-3.5 py-2 text-left text-sm whitespace-normal';

const findScroller = (element: Element): Element | null => {
  const parent = element.parentElement;
  if (parent === null) return null;
  return /auto|scroll/.test(getComputedStyle(parent).overflowY)
    ? parent
    : findScroller(parent);
};

// A chat shorter than the sheet below its newest question can't bring it to the top without room under it.
const scrollToTop = (pair: HTMLElement, room: HTMLElement) => {
  room.style.height = '0px';
  const scroller = findScroller(pair);
  const isScrolling =
    scroller !== null && scroller.scrollHeight > scroller.clientHeight;
  pair.scrollIntoView({ block: 'start' });
  if (!isScrolling) return;
  const margin = parseFloat(getComputedStyle(pair).scrollMarginTop);
  const gap =
    pair.getBoundingClientRect().top -
    scroller.getBoundingClientRect().top -
    margin;
  if (gap <= 0) return;
  room.style.height = `${gap}px`;
  pair.scrollIntoView({ block: 'start' });
};

interface AskConversationProps {
  screen: AskScreen;
  host: AskHost;
  dayKey: string | null;
  model: OnDeviceText;
}

function AskConversation({
  screen,
  host,
  dayKey,
  model,
}: AskConversationProps) {
  const { facts: planFacts, isLoaded, sources } = useAskFacts();
  const day = useAskDay(dayKey);
  const isPastPay = useIsConfirmedPay(dayKey);
  const facts = { ...planFacts, day };
  const isShort = useIsShortScreen(SHORT_SCREEN_MAX_HEIGHT);
  const isOffline = useNetworkStatus() === 'offline';
  const { pairs, ask, isBusy, isSlow, trace } = useAskQuestion(
    facts,
    screen,
    model,
  );
  const openDoor = useAskDoor(host);
  const [text, setText] = useState('');
  const asked = pairs.flatMap(({ topicId }) => topicId ?? []);
  const { isHidden } = useValuesHidden();
  const suggestions = isLoaded
    ? suggestQuestions(
        screen,
        facts,
        // A pay that already arrived is not asked what the next one covers.
        isPastPay ? [...asked, 'payCovers'] : asked,
        isHidden,
      )
    : [];
  const where = host === 'day' ? ASK_WORDS.payday : ASK_WORDS.screens[screen];
  const latest = pairs.at(-1) ?? null;
  const latestRef = useRef<HTMLLIElement>(null);
  const latestId = latest?.id ?? null;
  const roomRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (latestRef.current && roomRef.current)
      scrollToTop(latestRef.current, roomRef.current);
  }, [latestId, isHidden, isShort]);

  const send = (event: FormEvent) => {
    event.preventDefault();
    const question = text.trim();
    if (question === '' || isBusy || !isLoaded) return;
    setText('');
    void ask(question);
  };

  const renderPair = (pair: AskPair) => {
    const isLatest = pair === latest;
    const door = getShownDoor(pair, isHidden);
    return (
      <li
        key={pair.id}
        ref={isLatest ? latestRef : undefined}
        className='scroll-mt-4 space-y-2'
      >
        <p className='bg-primary text-primary-foreground [&_[role=img]]:text-primary-foreground! ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm px-3 py-2 text-[15px] break-words'>
          <MaskedText>{pair.question}</MaskedText>
        </p>
        <div className='flex items-end gap-2'>
          <AskFace size='sm' />
          <div className='bg-muted min-w-0 rounded-2xl rounded-bl-sm px-3 py-2.5 text-[15px] text-pretty break-words'>
            {pair.answer === null ? (
              ASK_WORDS.noMatch
            ) : (
              <AskAnswerText pair={pair} isLatest={isLatest} />
            )}
          </div>
        </div>
        {isLatest && pair.choices.length > 0 && (
          <div className='flex flex-wrap gap-2 pl-8'>
            {pair.choices.map((choice) => (
              <Button
                key={choice.itemId}
                type='button'
                variant='tertiary'
                className={join(CHIP, 'font-normal')}
                disabled={isBusy}
                onClick={() =>
                  void ask(choice.label, pair.topicId, choice.itemId)
                }
              >
                {choice.label}
              </Button>
            ))}
          </div>
        )}
        {door && (
          <div className='pl-8'>
            <Button
              type='button'
              variant='tertiary'
              className={join(CHIP, 'gap-1 font-semibold')}
              onClick={() => openDoor(door.target)}
            >
              {door.label}
              <ChevronRight className='size-4' aria-hidden='true' />
            </Button>
          </div>
        )}
      </li>
    );
  };

  return (
    <div className='space-y-4'>
      {!isShort && (
        <div className='text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-sm'>
          <p className='flex items-center gap-1.5'>
            <Info className='size-3.5 shrink-0' aria-hidden='true' />
            {ASK_WORDS.lookingAt(where)}
          </p>
          <span className='bg-muted rounded-full px-2.5 py-0.5 text-xs'>
            {ASK_WORDS.onPhone(isOffline)}
          </span>
        </div>
      )}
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
          <div className='flex flex-wrap gap-2'>
            {suggestions.map((topic) => (
              <Button
                key={topic.id}
                type='button'
                variant='tertiary'
                className={join(CHIP, 'font-normal')}
                disabled={isBusy}
                onClick={() => void ask(topic.question, topic.id)}
              >
                {topic.question}
              </Button>
            ))}
          </div>
        </div>
      )}
      <AskModelStatus model={model} />
      <AskDebug trace={trace} facts={facts} sources={sources} />
      <div ref={roomRef} aria-hidden='true' className='mt-0!' />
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
            className='h-10 min-w-0 flex-1'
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
        {pairs.length === 0 && !isShort && (
          <p className='text-muted-foreground flex gap-1.5 pb-1 text-xs'>
            <Info className='mt-px size-3.5 shrink-0' aria-hidden='true' />
            {ASK_WORDS.footnote}
          </p>
        )}
      </div>
    </div>
  );
}

export default AskConversation;
