import { useState, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check } from 'lucide-react';

import ShowMoreButton from '@/components/ShowMoreButton';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import ItemMark from '@apps/runway/components/ItemMark';
import { MaskedText } from '@apps/runway/components/MaskedText';
import { CHANGE_GIVES_WORDS as WORDS } from '@apps/runway/constants';
import type { ChangeReading } from '@apps/runway/utils/describeChange';

const ROWS_SHOWN = 3;
const CARD = 'border-border bg-card rounded-2xl border';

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
  const { gives, priorities, pays, safe, after } = reading;
  const rows = isAllRows ? gives : gives.slice(0, ROWS_SHOWN);

  return (
    <div className='space-y-3 text-sm'>
      {isSentenceShown && (
        <p className='text-base text-pretty'>
          <MaskedText>{reading.sentence}</MaskedText>
        </p>
      )}
      {priorities === null && gives.length > 0 && (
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
      {priorities === null && gives.length > ROWS_SHOWN && (
        <ShowMoreButton
          isOpen={isAllRows}
          onClick={() => setIsAllRows(!isAllRows)}
        >
          {isAllRows
            ? WORDS.fewerRows
            : WORDS.moreRows(gives.length - ROWS_SHOWN)}
        </ShowMoreButton>
      )}
      {priorities !== null && (
        <ul className={join(CARD, 'divide-border divide-y')}>
          {priorities.map((row) => (
            <li key={row.id} className='flex items-center gap-3 p-3'>
              <span className='min-w-0 flex-1'>
                <span className='block font-medium'>{row.name}</span>
                <span className='text-muted-foreground block text-xs'>
                  <MaskedText>{row.detail}</MaskedText>
                </span>
              </span>
              {row.deltaCents !== 0 && (
                <span className='font-medium whitespace-nowrap tabular-nums'>
                  <MaskedText>{`${row.deltaCents > 0 ? '+' : '-'}${formatCentsShort(Math.abs(row.deltaCents))}`}</MaskedText>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {children}
      {pays.length > 0 && isCompact && !isPaysOpen && (
        <ShowMoreButton isOpen={false} onClick={() => setIsPaysOpen(true)}>
          {WORDS.seePays}
        </ShowMoreButton>
      )}
      {pays.length > 0 && (!isCompact || isPaysOpen) && (
        <div className={join(CARD, 'space-y-1 p-3')}>
          <p className='text-muted-foreground text-xs font-medium'>
            {WORDS.paysCaption(formatDateOrdinalUTC(pays[0].on))}
          </p>
          <ul className='grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1.5'>
            {pays.map((pay) => (
              <li key={pay.dayKey} className='contents'>
                <span className='font-semibold'>
                  {formatDateOrdinalUTC(pay.on)}
                  {pay.from && (
                    <span className='text-muted-foreground block text-xs font-normal'>
                      {pay.from}
                    </span>
                  )}
                </span>
                <span className='flex min-w-0 flex-wrap justify-between gap-x-2 tabular-nums'>
                  <span className='min-w-0 wrap-break-word'>
                    <MaskedText>{pay.left}</MaskedText>
                  </span>
                  {pay.right && (
                    <span className='min-w-0 wrap-break-word'>
                      <MaskedText>{pay.right}</MaskedText>
                    </span>
                  )}
                  {openPays.includes(pay.dayKey) &&
                    pay.more.map((line) => (
                      <span key={line} className='min-w-0 wrap-break-word'>
                        <MaskedText>{line}</MaskedText>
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
