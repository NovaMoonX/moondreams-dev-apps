import type { ReactNode } from 'react';

import { join } from '@moondreamsdev/dreamer-ui/utils';
import { TriangleAlert } from 'lucide-react';

import HelpTip from '@/components/HelpTip';
import { MaskedText } from '@apps/runway/components/MaskedText';
import PriorityMark from '@apps/runway/components/PriorityMark';
import type { Priority } from '@apps/runway/types';

interface SheetHeadProps {
  /** What the figure is ("Next payment", "Saved", "Left"). */
  label: string;
  /** A string has its amounts masked; a node (a range as one `SensitiveValue`) is drawn as given. */
  figure?: ReactNode;
  /** Small words after the figure ("of $600"). */
  suffix?: string;
  /** The one short fact under the figure. */
  fact?: string | null;
  priority?: Priority | null;
  /** A caveat about the fact (where a date comes from), behind a help icon at its end. */
  factHelp?: { title: string; body: ReactNode } | null;
  /** A close deadline ("Due tomorrow"), drawn as the card's own warning band at its foot, never mixed with status. */
  warning?: string | null;
  /** A caveat about the warning, behind a help icon at its end. */
  warningHelp?: { title: string; body: ReactNode } | null;
  /** A small dot before the fact: the bank updated this figure a moment ago. */
  isFactFresh?: boolean;
  /** A second muted line under the fact, for a detail that only some records carry. */
  secondFact?: string | null;
  /** The second line names something wrong ("$608 short by Feb 13th"). */
  isSecondFactWarning?: boolean;
  /** A caveat about the figure (which end of a range it is planned at), behind a help icon. */
  help?: ReactNode;
  helpTitle?: string;
  /** Draws the figure in the muted colour, for a figure that is not money in play. */
  isFigureMuted?: boolean;
  /** Drops the label on a screen 500px tall or less, where a sheet has little room. */
  isLabelDroppedWhenShort?: boolean;
  /** A row's own sheet: no card, the badge over a centred figure and the label under it. */
  isCentered?: boolean;
  mark?: ReactNode;
  /** 0 to 1, drawn as a bar under the facts (a goal toward its target). */
  progress?: number | null;
}

/** The top of a row's sheet: the figure large, what it is, and one short fact. */
function SheetHead({
  label,
  figure,
  suffix,
  fact,
  priority,
  isFactFresh = false,
  factHelp,
  warning,
  warningHelp,
  secondFact,
  isSecondFactWarning = false,
  help,
  helpTitle,
  isLabelDroppedWhenShort = false,
  isFigureMuted = false,
  isCentered = false,
  mark = null,
  progress = null,
}: SheetHeadProps) {
  return (
    <div
      className={
        isCentered
          ? 'flex flex-col items-center text-center'
          : 'border-border bg-accent overflow-hidden rounded-2xl border p-4 [@media(max-height:599px)]:p-3'
      }
    >
      {mark && (
        <span className='mb-1 [&>span]:size-16 [&>span]:text-4xl [@media(max-height:599px)]:hidden'>
          {mark}
        </span>
      )}
      <div
        className={join(
          'flex min-h-6 items-center gap-1',
          isCentered && 'order-2 justify-center',
          isLabelDroppedWhenShort && '[@media(max-height:499px)]:hidden',
        )}
      >
        <p className='text-muted-foreground text-sm font-medium'>
          {help ? (
            <>
              {label.split(' ').slice(0, -1).join(' ')}{' '}
              <span className='whitespace-nowrap'>
                {label.split(' ').slice(-1)}
                <span className='ml-1 inline-flex align-middle'>
                  <HelpTip title={helpTitle ?? label}>
                    {typeof help === 'string' ? (
                      <MaskedText>{help}</MaskedText>
                    ) : (
                      help
                    )}
                  </HelpTip>
                </span>
              </span>
            </>
          ) : (
            label
          )}
        </p>
      </div>
      {figure && (
        <p className={join('mt-1 break-words', isCentered && 'order-1')}>
          <span
            className={join(
              'text-4xl font-semibold tracking-tight tabular-nums [@media(max-height:599px)]:text-3xl',
              isFigureMuted && 'text-muted-foreground',
            )}
          >
            {typeof figure === 'string' ? (
              <MaskedText>{figure}</MaskedText>
            ) : (
              figure
            )}
          </span>
          {suffix && (
            <span className='text-muted-foreground ml-2 text-base whitespace-nowrap'>
              <MaskedText>{suffix}</MaskedText>
            </span>
          )}
        </p>
      )}
      {fact && (
        <p
          className={join(
            'text-muted-foreground mt-1.5 flex items-start gap-1 text-sm break-words',
            isCentered && 'order-3 justify-center',
          )}
        >
          <span className={join('min-w-0', !factHelp && 'line-clamp-3')}>
            {priority && (
              <PriorityMark
                kind={priority}
                size='small'
                className='mr-1.5 align-text-bottom'
              />
            )}
            {isFactFresh && (
              <span
                className='bg-success mr-1.5 inline-block size-1.5 rounded-full align-middle'
                aria-hidden='true'
              />
            )}
            {factHelp ? (
              <>
                <MaskedText>
                  {fact.split(' ').slice(0, -1).join(' ')}
                </MaskedText>{' '}
                <span className='whitespace-nowrap'>
                  <MaskedText>{fact.split(' ').at(-1) ?? ''}</MaskedText>
                  <span className='ml-1 inline-flex align-middle'>
                    <HelpTip title={factHelp.title}>{factHelp.body}</HelpTip>
                  </span>
                </span>
              </>
            ) : (
              <MaskedText>{fact}</MaskedText>
            )}
          </span>
        </p>
      )}
      {secondFact && (
        <p
          className={join(
            'mt-0.5 text-sm break-words',
            isSecondFactWarning
              ? 'text-(--runway-warning-ink)'
              : 'text-muted-foreground',
            isCentered && 'order-4',
          )}
        >
          <span className='line-clamp-2'>
            <MaskedText>{secondFact}</MaskedText>
          </span>
        </p>
      )}
      {progress !== null && (
        <span
          aria-hidden='true'
          className='bg-muted order-5 mt-2 block h-2 w-full shrink-0 overflow-hidden rounded-full'
        >
          <span
            className='bg-primary block h-full rounded-full'
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </span>
      )}
      {warning && (
        <div className='-mx-4 mt-4 -mb-4 flex items-center gap-2 rounded-b-2xl border-t border-(--runway-warning-edge) bg-(--runway-warning-soft) px-4 py-2.5 text-sm font-medium text-(--runway-warning-ink) [@media(max-height:599px)]:-mx-3 [@media(max-height:599px)]:mt-3 [@media(max-height:599px)]:-mb-3 [@media(max-height:599px)]:px-3'>
          <TriangleAlert className='h-4 w-4 shrink-0' aria-hidden='true' />
          <span className='min-w-0 break-words'>{warning}</span>
          {warningHelp && (
            <span className='inline-flex shrink-0 [&_button]:text-current'>
              <HelpTip title={warningHelp.title}>{warningHelp.body}</HelpTip>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export default SheetHead;
