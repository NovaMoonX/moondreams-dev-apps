import { Button } from '@moondreamsdev/dreamer-ui/components';
import { MessageSquareQuote } from 'lucide-react';

import ModalFooterActions from '@/components/ModalFooterActions';
import SectionDivider from '@/components/SectionDivider';
import Subview from '@/components/Subview';

import { DISABLED_CLASS } from './constants';
import {
  LinkedText,
  NotSetUpLine,
  SentLine,
  UnsureLine,
  WarningLine,
} from './PipelineParts';
import { getChatGroups, getPrError, type PipelineEntry } from './pipelineUtils';
import type { PipelineAnswers } from './usePipelineAnswers';

interface FromChatSubviewProps {
  entries: PipelineEntry[];
  answers: PipelineAnswers;
  onClose: () => void;
}

/**
 * The owner's answers that a session carried over from chat, each beside the question it answers, confirmed together.
 * A session can only write these as proposals; her tap here, signed in as herself, is what records them.
 */
function FromChatSubview({ entries, answers, onClose }: FromChatSubviewProps) {
  const groups = getChatGroups(entries);
  const open = groups.flatMap((group) =>
    group.answers.filter((chat) => !answers.isSent(chat.slot)),
  );
  const everySlot = groups.flatMap((group) =>
    group.answers.map((chat) => chat.slot),
  );

  const handleConfirm = async () => {
    const isAllSent = await answers.confirmChatAnswers(open);
    if (isAllSent) onClose();
  };

  const getFooterNote = () => {
    if (answers.isNotSetUp) return <NotSetUpLine />;
    if (answers.sendNote) return <WarningLine>{answers.sendNote}</WarningLine>;
    if (answers.unsure.length > 0) return <UnsureLine prs={answers.unsure} />;
    if (open.length === 0) return undefined;
    return (
      <span className='text-balance'>
        Only what you see here is sent. If one is wrong, answer it in{' '}
        <strong>Answer all</strong> instead.
      </span>
    );
  };

  const getConfirmLabel = () => {
    if (answers.isSending) return 'Confirming…';
    return `Confirm all (${open.length})`;
  };

  return (
    <Subview overlay title='From chat' onClose={onClose}>
      <div className='space-y-6 pb-6'>
        <p className='text-muted-foreground text-sm'>
          You answered these in chat. Check that each one says what you meant,
          then confirm them all at once. Your answers count once you confirm
          them here.
        </p>
        {groups.length === 0 ? (
          <p className='text-muted-foreground text-sm'>
            No answers from chat are waiting.
          </p>
        ) : null}
        {groups.map(({ entry, answers: chats }) => (
          <section key={entry.key} className='space-y-4'>
            <SectionDivider label={entry.name} />
            <ul className='space-y-5'>
              {chats.map((chat) => {
                const error = getPrError(everySlot, chat.slot, answers.errors);
                const isSent = answers.isSent(chat.slot);
                return (
                  <li key={chat.slot.id} className='space-y-2'>
                    <p className='text-foreground text-sm font-medium'>
                      <LinkedText text={chat.slot.text} /> · #
                      {chat.slot.prNumber}
                    </p>
                    <div className='bg-muted/50 flex gap-2 rounded-lg px-3 py-2'>
                      <MessageSquareQuote
                        aria-hidden
                        className='text-muted-foreground mt-0.5 size-4 shrink-0'
                      />
                      <p className='text-sm'>
                        <span className='text-muted-foreground'>
                          You said:{' '}
                        </span>
                        <LinkedText text={chat.words} />
                      </p>
                    </div>
                    {isSent ? (
                      <p className='text-muted-foreground text-xs'>Confirmed</p>
                    ) : null}
                    {error ? <WarningLine>{error}</WarningLine> : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <SentLine sent={answers.lastSent} issueNote={answers.issueNote} />
      </div>
      <ModalFooterActions
        note={getFooterNote()}
        rightActions={
          <span className='flex justify-end'>
            <Button
              type='button'
              variant='primary'
              className={DISABLED_CLASS}
              disabled={
                open.length === 0 || answers.isSending || answers.isNotSetUp
              }
              onClick={() => void handleConfirm()}
            >
              {getConfirmLabel()}
            </Button>
          </span>
        }
      />
    </Subview>
  );
}

export default FromChatSubview;
