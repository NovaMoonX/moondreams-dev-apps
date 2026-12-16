import { useState } from 'react';

import { Braces } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import BehindTheScenesRow from '@/components/debug/BehindTheScenesRow';
import CopyReportButton from '@/components/debug/CopyReportButton';
import HideDetailsToggle from '@/components/debug/HideDetailsToggle';
import RawDataSheet from '@/components/debug/RawDataSheet';
import WhyList from '@/components/debug/WhyList';
import DetailSheet from '@/components/DetailSheet';
import { useAppSelector } from '@/store';
import { selectViewingItems } from '@apps/a-list/store/selectors';
import type { AListEmailEvent } from '@apps/a-list/types';
import { formatShowtimeLine } from '@apps/a-list/utils/emailEvents';

interface EmailDebugRowProps {
  event: AListEmailEvent;
}

const CANCEL_RULE =
  'A cancellation takes the showing with its confirmation number, else the same movie at the same theater within 5 minutes, else the only showing there at that time whose title holds the other’s.';

/** Behind the scenes for one forwarded email: what it read, each showing a cancellation weighed, and the stored event. Gates itself to debug viewers. */
function EmailDebugRow({ event }: EmailDebugRowProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isRawOpen, setIsRawOpen] = useState(false);
  const [isHiding, setIsHiding] = useState(false);
  const isCancel =
    event.outcome === 'canceled' || event.outcome === 'cancelNotFound';
  const candidates = event.cancelCandidates;
  const viewings = useAppSelector(selectViewingItems);
  const getZone = (viewingId: string) =>
    viewings.find((viewing) => viewing.id === viewingId)?.theatre?.timeZone ??
    null;

  return (
    <>
      <BehindTheScenesRow
        subtitle='What it read and why'
        onClick={() => setIsOpen(true)}
      />
      <DetailSheet
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title='Behind the scenes'
      >
        <div className='space-y-4'>
          {isCancel && (
            <WhyList
              rule={CANCEL_RULE}
              emptyText={
                candidates === null
                  ? 'This email came in before the showings it weighed were kept.'
                  : 'No showing was within 12 hours of it.'
              }
              items={(candidates ?? []).map((candidate) => ({
                id: candidate.viewingId,
                label: candidate.title,
                detail: [
                  formatShowtimeLine(
                    candidate.showtimeAt,
                    getZone(candidate.viewingId),
                  ),
                  candidate.theatreName,
                ]
                  .filter(Boolean)
                  .join(' · '),
                verdict: candidate.verdict,
                isChosen: candidate.isChosen,
              }))}
            />
          )}
          <ActionGroup isRoomy>
            <ActionRow
              isGrouped
              isRoomy
              hasChevron
              icon={<Braces />}
              label='Stored event'
              subtitle='What the server wrote for this email'
              onClick={() => setIsRawOpen(true)}
            />
          </ActionGroup>
          <HideDetailsToggle isHiding={isHiding} onHidingChange={setIsHiding} />
          <CopyReportButton
            title='A-List AMC email'
            isHidingDetails={isHiding}
            sections={[{ heading: 'Event', value: event }]}
          />
        </div>
      </DetailSheet>
      <RawDataSheet
        isOpen={isRawOpen}
        onClose={() => setIsRawOpen(false)}
        title='Stored event'
        isHiding={isHiding}
        onHidingChange={setIsHiding}
        value={event}
      />
    </>
  );
}

export default EmailDebugRow;
