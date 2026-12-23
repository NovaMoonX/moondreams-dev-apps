import { useState } from 'react';

import DetailSheet from '@/components/DetailSheet';
import BehindTheScenesRow from '@/components/debug/BehindTheScenesRow';
import CopyReportButton from '@/components/debug/CopyReportButton';
import WhyList from '@/components/debug/WhyList';
import type { AskFactsResult } from '@apps/runway/ask/useAskFacts';
import type { AskTrace } from '@apps/runway/components/ask/useAskQuestion';
import { ASK_WORDS } from '@apps/runway/constants';

interface AskDebugProps {
  trace: AskTrace | null;
  facts: AskFactsResult['facts'];
  sources: AskFactsResult['sources'];
}

function AskDebug({ trace, facts, sources }: AskDebugProps) {
  const [isOpen, setIsOpen] = useState(false);
  const given = Object.entries(sources).map(([key, source]) => ({
    fact: key,
    source,
    value: facts[key as keyof typeof facts],
  }));
  const steps =
    trace === null
      ? []
      : [
          {
            id: 'route',
            label: `Topic: ${trace.topicId ?? 'none'}`,
            detail: `Routed by ${trace.routedBy}${trace.score === null ? '' : `, score ${trace.score}`}`,
          },
          {
            id: 'routePrompt',
            label: 'Routing prompt',
            detail: trace.routePrompt ?? 'The model was not asked.',
          },
          {
            id: 'routeReply',
            label: 'Routing reply',
            detail: trace.routeReply ?? 'None',
          },
          {
            id: 'prompt',
            label: 'Wording prompt',
            detail: trace.answerPrompt ?? 'The model was not asked.',
          },
          { id: 'raw', label: 'Model text', detail: trace.modelText ?? 'None' },
          {
            id: 'accepted',
            label: trace.isModel ? 'Accepted' : 'Prepared sentence used',
            detail: trace.reason,
          },
        ];

  return (
    <>
      <BehindTheScenesRow onClick={() => setIsOpen(true)} />
      {isOpen && (
        <DetailSheet
          isOpen
          onClose={() => setIsOpen(false)}
          title={ASK_WORDS.debugTitle}
          footer={
            <div className='flex justify-end p-4'>
              <CopyReportButton
                title={ASK_WORDS.debugTitle}
                sections={[
                  { heading: 'Last question', value: trace ?? 'None yet' },
                  { heading: 'Facts', value: given },
                ]}
              />
            </div>
          }
        >
          <div className='space-y-4'>
            <WhyList items={steps} emptyText='Nothing asked yet.' />
            <ul className='border-border divide-border divide-y rounded-2xl border'>
              {given.map(({ fact, source, value }) => (
                <li key={fact} className='space-y-1 px-4 py-2'>
                  <p className='text-sm font-medium'>{fact}</p>
                  <p className='text-muted-foreground text-xs'>{source}</p>
                  <pre className='font-mono text-xs break-words whitespace-pre-wrap'>
                    {JSON.stringify(value) ?? 'undefined'}
                  </pre>
                </li>
              ))}
            </ul>
          </div>
        </DetailSheet>
      )}
    </>
  );
}

export default AskDebug;
