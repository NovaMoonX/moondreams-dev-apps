import { AlertTriangle, Check, ChevronRight, Flag } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import BackHeading from '@/components/BackHeading';
import InlineNotice from '@/components/InlineNotice';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  BILL_FILL_WORDS,
  COVER_FROM_WORDS,
  LATE_BILL_WORDS,
} from '@apps/runway/constants';
import { START_DAY_KEY } from '@apps/runway/engine/engineConstants';
import type { FundedDay } from '@apps/runway/engine/progress';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import type { BillFill, BillFillStep } from '@apps/runway/utils/billFill';
import type { LateBillSplit } from '@apps/runway/utils/lateBill';

interface BillFillViewProps {
  fill: BillFill;
  lateSplit?: LateBillSplit | null;
  /** An income day the pay rows never lead to, because the sheet was opened from it. */
  exceptDayKey?: string;
  onBack: () => void;
  /** Absent where nothing is short or the person cannot move money from here. */
  onCover?: () => void;
  isOutOfReach?: boolean;
  once: string | null;
  markPaid?: { label: string; onMark: () => void };
  /** Absent where the person cannot set money aside from here. */
  onMoveDue?: () => void;
  onSetAside?: () => void;
}

type Row =
  | { key: string; type: 'step'; step: BillFillStep }
  | { key: string; type: 'due' };

const getTitle = (step: BillFillStep) => {
  if (step.kind === 'start') return BILL_FILL_WORDS.startTitle;
  if (step.kind === 'moved') return BILL_FILL_WORDS.movedTitle;
  if (step.kind === 'cover') return BILL_FILL_WORDS.coverTitle;
  return BILL_FILL_WORDS.payTitle(formatDateOrdinalUTC(step.on ?? 0));
};

const getLine = (step: BillFillStep) => {
  if (step.gapCents > 0)
    return BILL_FILL_WORDS.gapLine(formatCents(step.gapCents));
  if (step.kind === 'cover') return BILL_FILL_WORDS.coverLine;
  if (step.kind === 'moved') return BILL_FILL_WORDS.movedLine;
  if (step.kind === 'start') return null;
  if (step.isIn) return BILL_FILL_WORDS.inLine;
  if (step.isWaiting) return BILL_FILL_WORDS.waitingLine;
  return BILL_FILL_WORDS.plannedLine;
};

const getTrackClass = (step: BillFillStep | null) => {
  if (step === null) return 'runway-fill-empty';
  return step.isIn ? 'runway-fill-in' : 'runway-fill-planned';
};

const getDotClass = (step: BillFillStep) => {
  if (step.isIn) return 'border-primary bg-primary';
  if (step.isWaiting || step.gapCents > 0)
    return 'bg-(--color-card) border-(--runway-warning-edge) shadow-[0_0_0_3px_var(--runway-warning-soft)]';
  return 'border-primary/60 bg-(--color-card)';
};

const getSourceName = (source: FundedDay) => {
  if (source.isMoved === true)
    return LATE_BILL_WORDS.movedIn(formatDateOrdinalUTC(source.on));
  if (source.dayKey === START_DAY_KEY) return LATE_BILL_WORDS.startIn;
  return LATE_BILL_WORDS.payIn(formatDateOrdinalUTC(source.on));
};

type Finish = 'met' | 'short' | 'open';

const FINISH_CLASS: Record<Finish, string> = {
  met: 'runway-pop bg-success text-white shadow-[0_0_0_4px_color-mix(in_oklab,var(--color-success)_22%,transparent)]',
  short:
    'bg-(--runway-warning-soft) text-(--runway-warning-ink) border border-(--runway-warning-edge)',
  open: 'bg-accent text-primary border border-primary/30',
};

const FINISH_ICON: Record<Finish, typeof Check> = {
  met: Check,
  short: AlertTriangle,
  open: Flag,
};

/** A bill's next payment drawn as a timeline: each pay or move that fills it, solid where the money is in and striped where it is only planned, with what it holds after each, ending on its due day. */
function BillFillView({
  once,
  fill,
  lateSplit = null,
  exceptDayKey,
  onBack,
  onCover,
  isOutOfReach = false,
  markPaid,
  onSetAside,
  onMoveDue,
}: BillFillViewProps) {
  const mask = useMaskedText();
  const { isHidden, toggle } = useValuesHidden();
  const { openDay } = useRunwayUrlState();
  const { summary, steps } = fill;
  const dueDate = formatDateOrdinalUTC(summary.dueOn);
  const rows: Row[] = [
    ...steps.map((step, index): Row => ({
      key: `${step.kind}-${step.dayKey ?? index}-${index}`,
      type: 'step',
      step,
    })),
    { key: 'due', type: 'due' },
  ];

  const isNoPayLeft = summary.remainingPays === 0;
  const getShortText = () => {
    if (isOutOfReach) return BILL_FILL_WORDS.shortOutOfReach;
    if (!isNoPayLeft) return BILL_FILL_WORDS.shortNote;
    return onCover ? BILL_FILL_WORDS.shortCover : BILL_FILL_WORDS.shortNoPay;
  };
  const getNotice = () => {
    if (summary.shortCents > 0)
      return {
        tone: 'warning' as const,
        text:
          once === null
            ? getShortText()(formatCents(summary.shortCents), dueDate)
            : `${BILL_FILL_WORDS.shortOnce(formatCents(summary.shortCents), once)}.`,
      };
    if (summary.behindCents > 0)
      return {
        tone: 'warning' as const,
        text: BILL_FILL_WORDS.behindNote(formatCents(summary.behindCents)),
      };
    if (summary.fullOn !== null && summary.fullOn > summary.dueOn)
      return { tone: 'success' as const, text: BILL_FILL_WORDS.allIn };
    if (summary.fullOn !== null)
      return {
        tone: 'success' as const,
        text:
          summary.daysEarly !== null && summary.daysEarly > 0
            ? BILL_FILL_WORDS.fullEarly(
                formatDateOrdinalUTC(summary.fullOn),
                summary.daysEarly,
              )
            : BILL_FILL_WORDS.fullOnDue(formatDateOrdinalUTC(summary.fullOn)),
      };
    if (summary.coveredCents > 0)
      return { tone: 'info' as const, text: BILL_FILL_WORDS.coveredNote };
    if (summary.isPartial)
      return { tone: 'info' as const, text: BILL_FILL_WORDS.partialNote };
    return null;
  };
  const notice = getNotice();
  const finish: Finish =
    summary.shortCents > 0 ? 'short' : summary.fullOn !== null ? 'met' : 'open';
  const FinishIcon = FINISH_ICON[finish];
  const getDueLine = () => {
    if (summary.shortCents > 0)
      return BILL_FILL_WORDS.dueShortLine(formatCents(summary.shortCents));
    if (summary.fullOn !== null) return BILL_FILL_WORDS.dueLine;
    if (summary.behindCents > 0) return BILL_FILL_WORDS.duePartialLine;
    if (summary.coveredCents > 0) return BILL_FILL_WORDS.dueCoveredLine;
    if (summary.isPartial) return BILL_FILL_WORDS.duePartialLine;
    return BILL_FILL_WORDS.dueLine;
  };

  return (
    <div className='flex flex-1 flex-col gap-3'>
      <BackHeading onBack={onBack} title={BILL_FILL_WORDS.title} />
      {lateSplit === null && (
        <p className='text-muted-foreground text-sm'>
          <MaskedText>
            {BILL_FILL_WORDS.subtitle(formatCents(summary.totalCents), dueDate)}
          </MaskedText>
        </p>
      )}
      {lateSplit !== null && (
        <>
          {lateSplit.late.map((payment) => (
            <div key={payment.dueOn} className='space-y-1 text-sm'>
              <p
                className={join(
                  'font-medium',
                  payment.heldCents < payment.totalCents &&
                    !isHidden &&
                    'text-(--runway-warning-ink)',
                )}
              >
                {!isHidden && payment.heldCents < payment.totalCents && (
                  <AlertTriangle
                    className='mr-1.5 inline-block h-4 w-4 align-[-3px]'
                    aria-hidden='true'
                  />
                )}
                <MaskedText>
                  {LATE_BILL_WORDS.group(
                    formatDateOrdinalUTC(payment.dueOn),
                    true,
                    formatCents(payment.heldCents),
                    formatCents(payment.totalCents),
                  )}
                </MaskedText>
              </p>
              {payment.sources.map((source) => (
                <p
                  key={source.dayKey}
                  className='text-muted-foreground flex justify-between gap-3'
                >
                  <span>{getSourceName(source)}</span>
                  <span className='tabular-nums'>
                    <MaskedText>
                      {BILL_FILL_WORDS.amount(formatCents(source.cents))}
                    </MaskedText>
                  </span>
                </p>
              ))}
            </div>
          ))}
        </>
      )}
      <div className={join('space-y-1.5', lateSplit !== null && 'mt-3')}>
        {lateSplit !== null && (
          <p className='text-sm font-medium'>
            <MaskedText>
              {LATE_BILL_WORDS.group(
                dueDate,
                false,
                formatCents(
                  lateSplit.upcoming.find(
                    (entry) => entry.dueOn === summary.dueOn,
                  )?.heldCents ?? 0,
                ),
                formatCents(summary.totalCents),
              )}
            </MaskedText>
          </p>
        )}
        <div className='space-y-3'>
          {isHidden ? (
            <Button
              type='button'
              variant='tertiary'
              className='text-foreground! border-border h-auto min-h-11 w-full justify-start rounded-2xl border px-3! py-2 text-left font-normal whitespace-normal'
              onClick={toggle}
            >
              {BILL_FILL_WORDS.showAmounts}
            </Button>
          ) : (
            <ol className='border-border rounded-2xl border px-3 py-1'>
              {rows.map((row, index) => {
                const next = rows[index + 1];
                const trackStep =
                  next === undefined
                    ? null
                    : next.type === 'step'
                      ? next.step
                      : row.type === 'step'
                        ? row.step
                        : null;
                const step = row.type === 'step' ? row.step : null;
                const canOpen =
                  step?.kind === 'pay' &&
                  step.dayKey !== null &&
                  step.dayKey !== exceptDayKey;
                const dayKey = step?.dayKey ?? null;
                const title =
                  step === null
                    ? BILL_FILL_WORDS.dueTitle(dueDate)
                    : getTitle(step);
                const line = step === null ? getDueLine() : getLine(step);
                const amount =
                  step === null
                    ? formatCents(summary.totalCents)
                    : step.cents < 0
                      ? formatCents(step.cents)
                      : BILL_FILL_WORDS.amount(formatCents(step.cents));
                const body = (
                  <>
                    <span className='min-w-0 flex-1'>
                      <span className='block text-[15px] leading-5 font-medium'>
                        {title}
                      </span>
                      {line !== null && (
                        <span
                          className={join(
                            'block text-[13px]',
                            step !== null &&
                              (step.isWaiting || step.gapCents > 0)
                              ? 'text-(--runway-warning-ink)'
                              : 'text-muted-foreground',
                          )}
                        >
                          <MaskedText>{line}</MaskedText>
                        </span>
                      )}
                    </span>
                    <span className='shrink-0 text-right'>
                      <span className='block text-[15px] leading-5 font-medium whitespace-nowrap tabular-nums'>
                        <MaskedText>{amount}</MaskedText>
                      </span>
                      {step !== null && (
                        <span className='text-muted-foreground block text-[13px] whitespace-nowrap tabular-nums'>
                          <MaskedText>
                            {BILL_FILL_WORDS.runningIn(
                              formatCents(step.runningCents),
                            )}
                          </MaskedText>
                        </span>
                      )}
                    </span>
                    {canOpen ? (
                      <ChevronRight
                        className='text-muted-foreground h-4 w-4 shrink-0'
                        aria-hidden='true'
                      />
                    ) : (
                      <span className='h-4 w-4 shrink-0' aria-hidden='true' />
                    )}
                  </>
                );
                return (
                  <li key={row.key} className='relative'>
                    {next !== undefined && (
                      <span
                        className={join(
                          'absolute top-[21px] -bottom-[21px] left-[11px] w-1.5 -translate-x-1/2 rounded-full',
                          getTrackClass(trackStep),
                        )}
                        aria-hidden='true'
                      />
                    )}
                    {step === null ? (
                      <span
                        className={join(
                          'absolute top-[9px] left-[11px] z-10 flex size-6 -translate-x-1/2 items-center justify-center rounded-full ring-2 ring-(--color-card)',
                          FINISH_CLASS[finish],
                        )}
                        aria-hidden='true'
                      >
                        <FinishIcon className='size-3.5' strokeWidth={3} />
                      </span>
                    ) : (
                      <span
                        className={join(
                          'absolute top-3.5 left-[11px] z-10 size-3.5 -translate-x-1/2 rounded-full border-2 ring-2 ring-(--color-card)',
                          getDotClass(step),
                        )}
                        aria-hidden='true'
                      />
                    )}
                    {canOpen && dayKey !== null ? (
                      <Button
                        type='button'
                        variant='tertiary'
                        className='text-foreground! h-auto min-h-11 w-full items-start justify-start gap-2 rounded-none py-2.5 pr-0! pl-9! text-left font-normal whitespace-normal'
                        aria-label={mask(
                          `${BILL_FILL_WORDS.openPay(formatDateOrdinalUTC(step?.on ?? 0))}. ${amount}`,
                        )}
                        onClick={() =>
                          afterBackLayersClose(() => openDay(dayKey))
                        }
                      >
                        {body}
                      </Button>
                    ) : (
                      <div className='flex min-h-11 items-start gap-2 py-2.5 pl-9'>
                        {body}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          {!isHidden && notice !== null && (
            <InlineNotice tone={notice.tone}>
              <MaskedText>{notice.text}</MaskedText>
            </InlineNotice>
          )}
          {!isHidden && notice?.tone === 'warning' && onCover && (
            <Button type='button' className='w-full' onClick={onCover}>
              {COVER_FROM_WORDS.cover}
            </Button>
          )}
          {!isHidden && notice?.tone === 'warning' && markPaid && (
            <Button type='button' className='w-full' onClick={markPaid.onMark}>
              {markPaid.label}
            </Button>
          )}
          {!isHidden &&
            notice?.tone === 'warning' &&
            !markPaid &&
            isNoPayLeft &&
            !onCover &&
            onMoveDue && (
              <Button type='button' className='w-full' onClick={onMoveDue}>
                {COVER_FROM_WORDS.openBillSub}
              </Button>
            )}
          {!isHidden && notice?.tone === 'warning' && onSetAside && (
            <Button
              type='button'
              variant='secondary'
              className='w-full'
              onClick={onSetAside}
            >
              {BILL_FILL_WORDS.putAside}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export default BillFillView;
