import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { Braces } from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import BehindTheScenesRow from '@/components/debug/BehindTheScenesRow';
import CopyReportButton from '@/components/debug/CopyReportButton';
import HideDetailsToggle from '@/components/debug/HideDetailsToggle';
import RawDataSheet from '@/components/debug/RawDataSheet';
import WhyList from '@/components/debug/WhyList';
import DebugDetails from '@/components/DebugDetails';
import DetailSheet from '@/components/DetailSheet';
import { formatDateUTC } from '@/utils/formatUtils';
import { getDateTimeFormat } from '@/utils/timezoneUtils';
import { openingNoticeQueryOptions } from '@apps/a-list/queries/openingNoticeQueries';
import type { OpeningNoticeRecord } from '@apps/a-list/types';

interface OpeningAlertsDebugRowProps {
  uid: string;
}

const RULE =
  'Told about: on the watchlist, not archived, seen or planned, opening in the seven days from that Friday. Runs in the 10 AM hour on Thursday, on the member’s clock, once a week.';

const OUTCOME_TEXT: Record<OpeningNoticeRecord['outcome'], string> = {
  nothing: 'Not sent: no movie to tell about.',
  sending: 'Started, and never finished sending.',
  sent: 'Sent.',
  noDevice: 'Not sent: no device with notifications on.',
  held: 'Not sent: quiet hours, or the day’s limit was used.',
  failed: 'Sending failed.',
};

const VERDICT_TEXT: Record<
  OpeningNoticeRecord['movies'][number]['verdict'],
  string
> = {
  told: 'Told about',
  archived: 'Archived',
  seen: 'Already seen',
  planned: 'Already planned',
  movedOut: 'Its date moved out of these days',
};

const formatRelease = (day: number | null) =>
  day === null ? 'no date' : formatDateUTC(day);

const formatRunTime = (at: number, zone: string | null) =>
  `${getDateTimeFormat({
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: zone ?? 'UTC',
  }).format(at)}, ${zone ?? 'UTC (no time zone saved)'}`;

/** Behind the scenes of the Thursday notification: whether the last one went out, and every movie it weighed. Gates itself to debug viewers. */
function OpeningAlertsDebugRow({ uid }: OpeningAlertsDebugRowProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isRawOpen, setIsRawOpen] = useState(false);
  const [isHiding, setIsHiding] = useState(false);
  const { data, error, isPending } = useQuery({
    ...openingNoticeQueryOptions(uid),
    enabled: isOpen,
  });
  const record = data ?? null;

  const getSummary = () => {
    if (isPending) return 'Reading the last run…';
    if (error) return 'The last run couldn’t be read.';
    if (record === null)
      return 'No run is saved yet: no Thursday has come round since this was turned on, or the run stopped before it saved one.';
    return OUTCOME_TEXT[record.outcome];
  };

  return (
    <>
      <BehindTheScenesRow
        subtitle='Why the last one did or didn’t send'
        onClick={() => setIsOpen(true)}
      />
      <DetailSheet
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title='Behind the scenes'
      >
        <div className='space-y-4'>
          <div className='space-y-1 text-sm'>
            <p className='font-medium'>{getSummary()}</p>
            {record && (
              <p className='text-muted-foreground text-pretty'>
                {[
                  formatRunTime(record.decidedAt, record.zone),
                  `${record.otherCount} not opening then`,
                  record.failedLookups > 0
                    ? `${record.failedLookups} dates not refreshed`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            {record?.title && !isHiding && (
              <p className='text-muted-foreground text-pretty'>
                “{record.title}: {record.body}”
              </p>
            )}
          </div>
          {error && <DebugDetails message={error.message} />}
          {record && (
            <WhyList
              rule={RULE}
              emptyText='No movie on the watchlist opened in those days.'
              items={record.movies.map((movie) => ({
                id: movie.movieKey,
                label: isHiding ? 'A movie' : movie.title,
                detail:
                  movie.previousReleaseDate === movie.releaseDate
                    ? formatRelease(movie.releaseDate)
                    : `${formatRelease(movie.previousReleaseDate)}, now ${formatRelease(movie.releaseDate)}`,
                verdict: VERDICT_TEXT[movie.verdict],
                isChosen: movie.verdict === 'told',
              }))}
            />
          )}
          {record && (
            <>
              <ActionGroup isRoomy>
                <ActionRow
                  isGrouped
                  isRoomy
                  hasChevron
                  icon={<Braces />}
                  label='Stored run'
                  subtitle='What the server wrote'
                  onClick={() => setIsRawOpen(true)}
                />
              </ActionGroup>
              <HideDetailsToggle
                isHiding={isHiding}
                onHidingChange={setIsHiding}
              />
              <CopyReportButton
                title='A-List opening notification'
                isHidingDetails={isHiding}
                sections={[{ heading: 'Last run', value: record }]}
              />
            </>
          )}
        </div>
      </DetailSheet>
      <RawDataSheet
        isOpen={isRawOpen}
        onClose={() => setIsRawOpen(false)}
        title='Stored run'
        isHiding={isHiding}
        onHidingChange={setIsHiding}
        value={record}
      />
    </>
  );
}

export default OpeningAlertsDebugRow;
