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

const renderPlayFigure = (row: PlayRow) => {
  if (row.figure !== null)
    return (
      <span className='font-medium whitespace-nowrap tabular-nums'>
        <MaskedText>{row.figure}</MaskedText>
      </span>
    );
  return row.isShort ? (
    <TriangleAlert
      className='size-4 shrink-0 text-(--runway-warning-ink)'
      aria-label={WORDS.shortLabel}
    />
  ) : (
    <Check
      className='text-success size-4 shrink-0'
      aria-label={WORDS.covered}
    />
  );
};

interface ChangeReadingViewProps {
  reading: ChangeReading;
  isCompact: boolean;
  isSentenceShown: boolean;
  children?: ReactNode;
}

function ChangeReadingView({
  reading,
  isCompact,
  isSentenceShown,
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

  return (
    <div className='space-y-3 text-sm'>
      {isSentenceShown && (
        <p className='text-base text-pretty'>
          <MaskedText>{reading.sentence}</MaskedText>
        </p>
      )}
      {plays !== null && (
        <ul className={join(CARD, 'divide-border divide-y')}>
          {shownPlays.map((row) => (
            <li key={row.id} className='flex items-center gap-3 p-3'>
              {renderPlayMark(row)}
              <span className='min-w-0 flex-1'>
                <span className='block font-medium wrap-break-word'>
                  {row.name}
                </span>
                {row.detail && (
                  <span className='text-muted-foreground block text-xs wrap-break-word'>
                    <MaskedText>{row.detail}</MaskedText>
                  </span>
                )}
              </span>
              {renderPlayFigure(row)}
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
            <li key={row.id} className='flex items-center gap-3 p-3'>
              <ItemMark itemId={row.id} name={row.name} />
              <span className='min-w-0 flex-1'>
                <span className='block font-medium wrap-break-word'>
                  {row.name}
                </span>
                {row.note && (
                  <span className='text-muted-foreground block text-xs'>
                    {row.note}
                  </span>
                )}
              </span>
              <span className='font-medium whitespace-nowrap tabular-nums'>
                <MaskedText>{`${formatCentsShort(row.beforeCents)} → ${formatCentsShort(row.afterCents)}`}</MaskedText>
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
            {WORDS.paysCaption(formatDateOrdinalUTC(pays[0].on))}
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
                      className='flex items-baseline justify-between gap-2'
                    >
                      <span className='min-w-0 wrap-break-word'>
                        {line.name}
                      </span>
                      <span className='whitespace-nowrap'>
                        <MaskedText>{line.figure}</MaskedText>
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
