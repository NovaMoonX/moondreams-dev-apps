import { useState } from 'react';

import DetailSheet from '@/components/DetailSheet';
import BehindTheScenesRow from '@/components/debug/BehindTheScenesRow';
import CopyReportButton from '@/components/debug/CopyReportButton';
import WhyList from '@/components/debug/WhyList';
import { useAuth } from '@/hooks/useAuth';
import { dayInZone, DAY_MS } from '@apps/runway/engine/dates';
import { useRecapInput } from '@apps/runway/components/recap/useRecapInput';
import { RECAP_WORDS } from '@apps/runway/constants';
import { buildRecap } from '@apps/runway/recap/buildRecap';
import { readRecapDecision } from '@apps/runway/recap/status';

const toItems = (lines: readonly string[]) =>
  lines.map((line, index) => ({ id: `${index}`, label: line }));

function RecapDebugSheet({ onClose }: { onClose: () => void }) {
  const uid = useAuth().user?.uid ?? '';
  const { input } = useRecapInput();
  const decision = readRecapDecision(uid);
  const recap = buildRecap({ ...input, openedOn: decision?.on ?? null });
  const today = dayInZone(input.now, input.timeZone);
  const compared = input.snapshots
    .filter((entry) => entry.on < today && entry.on >= today - 7 * DAY_MS)
    .sort((a, b) => b.on - a.on)[0];
  const sections = [
    {
      heading: RECAP_WORDS.debugDecided,
      value: decision?.why ?? 'Nothing yet',
    },
    { heading: RECAP_WORDS.debugNow, value: recap.why },
    { heading: RECAP_WORDS.debugCompared, value: compared ?? 'Nothing' },
  ];

  return (
    <DetailSheet
      isOpen
      onClose={onClose}
      title={RECAP_WORDS.debugTitle}
      footer={
        <div className='flex justify-end p-4'>
          <CopyReportButton
            title={RECAP_WORDS.debugTitle}
            sections={sections}
          />
        </div>
      }
    >
      <div className='space-y-4'>
        <p className='text-sm font-medium'>{RECAP_WORDS.debugDecided}</p>
        <WhyList items={toItems(decision?.why ?? [])} />
        <p className='text-sm font-medium'>{RECAP_WORDS.debugNow}</p>
        <WhyList items={toItems(recap.why)} />
        <p className='text-sm font-medium'>{RECAP_WORDS.debugCompared}</p>
        <pre className='bg-muted/60 overflow-auto rounded-xl p-3 font-mono text-xs'>
          {JSON.stringify(compared ?? null, null, 2)}
        </pre>
      </div>
    </DetailSheet>
  );
}

function RecapDebug() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <BehindTheScenesRow
        label={RECAP_WORDS.debugRow}
        onClick={() => setIsOpen(true)}
      />
      {isOpen && <RecapDebugSheet onClose={() => setIsOpen(false)} />}
    </>
  );
}

export default RecapDebug;
