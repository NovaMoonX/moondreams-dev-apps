import { useState, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check, House, Smile, Sun, TriangleAlert } from 'lucide-react';

import ShowMoreButton from '@/components/ShowMoreButton';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import ItemMark from '@apps/runway/components/ItemMark';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { CHANGE_GIVES_WORDS as WORDS } from '@apps/runway/constants';
import type { ChangeReading, PlayRow } from '@apps/runway/utils/describeChange';

const ROWS_SHOWN = 3;
const CARD = 'border-border bg-card rounded-2xl border';
const PLAY_ICONS = { essentials: House, fun: Smile, free: Sun };

const renderPlayMark = (row: PlayRow) => {
  if (row.kind === 'item') return <ItemMark itemId={row.id} name={row.name} />;
  const Icon = PLAY_ICONS[row.kind];
  return (
    <Icon
      className='text-muted-foreground size-5 shrink-0'
      aria-hidden='true'
    />
  );
};
import { toArrow } from '@apps/runway/utils/describeChange';

interface ChangeReadingViewProps {
  reading: ChangeReading;
  isCompact: boolean;
  isSentenceShown: boolean;
  /** How to keep the change from coming up short, said under the sentence. */
  way?: { text: string; start: { text: string; on: number } | null } | null;
  /** True while `way` is being worked out, which holds its place. */
  isWayPending?: boolean;
  onStartFrom?: (on: number) => void;
  children?: ReactNode;
}

function ChangeReadingView({
  reading,
  isCompact,
  isSentenceShown,
  way = null,
  isWayPending = false,
  onStartFrom,
  children = null,
}: ChangeReadingViewProps) {
  const [isAllRows, setIsAllRows] = useState(false);
  const [isPaysOpen, setIsPaysOpen] = useState(false);
  const [openPays, setOpenPays] = useState<readonly string[]>([]);
  const { gives, plays, pays, safe, after } = reading;
  const playItems = plays?.filter((row) => row.kind === 'item') ?? [];
  const hiddenPlays = isAllRows ? [] : playItems.slice(ROWS_SHOWN);
  const shownPlays = plays?.filter((row) => !hiddenPlays.includes(row)) ?? [];
  const isPaysFolded = (isCompact || plays !== null) && !isPaysOpen;
  const rows = isAllRows ? gives : gives.slice(0, ROWS_SHOWN);
  // A row is here for what changes: its figure, or newly coming up short.
  const keptPlays = shownPlays.filter(
    (row) => !row.isSame || (row.isShort && reading.shortCents > 0),
  );

  return (
    <div className='space-y-3 text-sm'>
      {isSentenceShown && (
        <p className='text-base text-pretty'>
          <MaskedText>{reading.sentence}</MaskedText>
        </p>
      )}
      {isSentenceShown && (way !== null || isWayPending) && (
        <p className='min-h-[2lh] text-pretty'>
          <MaskedText>{way?.text ?? ''}</MaskedText>
          {way?.start && !onStartFrom && ` ${way.start.text}`}
          {way?.start && onStartFrom && (
            <>
              {' '}
              <Button
                type='button'
                variant='link'
                className="relative h-auto min-h-0 p-0 text-left text-sm leading-5 whitespace-normal before:absolute before:-inset-x-2 before:-inset-y-2.5 before:content-['']"
                onClick={() => onStartFrom(way.start?.on ?? 0)}
              >
                {way.start.text}
              </Button>
            </>
          )}
        </p>
      )}
      {keptPlays.length > 0 && (
        <ul className={join(CARD, 'divide-border divide-y')}>
          {keptPlays.map((row) => (
            <li key={row.id} className='flex items-start gap-3 p-3'>
              {renderPlayMark(row)}
              <span className='flex min-w-0 flex-1 flex-wrap items-center gap-x-3'>
                <span className='min-w-0 flex-1 basis-40'>
                  <span className='block font-medium wrap-break-word'>
                    {row.name}
                  </span>
                  {row.detail && (
                    <span
                      className={join(
                        'block text-xs wrap-break-word',
                        row.isShort
                          ? 'text-(--runway-warning-ink)'
                          : 'text-muted-foreground',
                      )}
                    >
                      {row.isShort && (
                        <TriangleAlert
                          className='mr-1 inline size-3.5 align-text-bottom'
                          aria-label={WORDS.shortLabel}
                        />
                      )}
                      <MaskedText>{row.detail}</MaskedText>
                    </span>
                  )}
                </span>
                <span className='ml-auto font-medium whitespace-nowrap tabular-nums'>
                  <MaskedText>{row.figure}</MaskedText>
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {playItems.length > ROWS_SHOWN && (
        <ShowMoreButton
          isOpen={isAllRows}
          onClick={() => setIsAllRows(!isAllRows)}
        >
          {isAllRows
            ? WORDS.fewerRows
            : WORDS.moreRows(playItems.length - ROWS_SHOWN)}
        </ShowMoreButton>
      )}
      {gives.length > 0 && (
        <ul className={join(CARD, 'divide-border divide-y')}>
          {rows.map((row) => (
            <li key={row.id} className='flex items-start gap-3 p-3'>
              <ItemMark itemId={row.id} name={row.name} />
              <span className='flex min-w-0 flex-1 flex-wrap items-center gap-x-3'>
                <span className='min-w-0 flex-1 basis-40'>
                  <span className='block font-medium wrap-break-word'>
                    {row.name}
                  </span>
                  {row.note && (
                    <span className='text-muted-foreground block text-xs'>
                      {row.note}
                    </span>
                  )}
                </span>
                <span className='ml-auto font-medium whitespace-nowrap tabular-nums'>
                  <MaskedText>
                    {toArrow(
                      formatCentsShort(row.beforeCents),
                      formatCentsShort(row.afterCents),
                    )}
                  </MaskedText>
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {gives.length > ROWS_SHOWN && (
        <ShowMoreButton
          isOpen={isAllRows}
          onClick={() => setIsAllRows(!isAllRows)}
        >
          {isAllRows
            ? WORDS.fewerRows
            : WORDS.moreRows(gives.length - ROWS_SHOWN)}
        </ShowMoreButton>
      )}
      {children}
      {pays.length > 0 && isPaysFolded && (
        <ShowMoreButton isOpen={false} onClick={() => setIsPaysOpen(true)}>
          {WORDS.seePays}
        </ShowMoreButton>
      )}
      {pays.length > 0 && !isPaysFolded && (
        <div className={join(CARD, 'space-y-1 p-3')}>
          <p className='text-muted-foreground text-xs font-medium'>
            {reading.paysCaption ??
              WORDS.paysCaption(formatDateOrdinalUTC(pays[0].on))}
          </p>
          <ul className='space-y-2'>
            {pays.map((pay) => (
              <li key={pay.dayKey}>
                <span className='block font-semibold'>
                  {formatDateOrdinalUTC(pay.on)}
                  {pay.from && (
                    <span className='text-muted-foreground text-xs font-normal'>
                      {' · '}
                      {pay.from}
                    </span>
                  )}
                </span>
                <span className='block tabular-nums'>
                  {[
                    ...pay.lines,
                    ...(openPays.includes(pay.dayKey) ? pay.more : []),
                  ].map((line) => (
                    <span
                      key={line.name}
                      className='flex flex-wrap items-baseline justify-between gap-x-2'
                    >
                      <span className='min-w-0 flex-1 basis-32 wrap-break-word'>
                        {line.name}
                      </span>
                      <span className='ml-auto text-right'>
                        <MaskedText>
                          {line.figure.replace(' → ', '\u00a0→\u00a0')}
                        </MaskedText>
                      </span>
                    </span>
                  ))}
                  {pay.more.length > 0 && !openPays.includes(pay.dayKey) && (
                    <Button
                      type='button'
                      variant='link'
                      className="relative h-auto min-h-0 p-0 text-sm leading-5 before:absolute before:-inset-x-2 before:-inset-y-2.5 before:content-['']"
                      onClick={() => setOpenPays([...openPays, pay.dayKey])}
                    >
                      {WORDS.andMore(pay.more.length)}
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {after && <p className='text-muted-foreground'>{after}</p>}
        </div>
      )}
      {safe.length > 0 && (
        <ul className={join(CARD, 'space-y-1 p-3')}>
          {safe.map((line) => (
            <li key={line} className='flex items-start gap-2'>
              <Check
                className='text-success mt-0.5 h-4 w-4 shrink-0'
                aria-hidden='true'
              />
              {line}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default ChangeReadingView;
