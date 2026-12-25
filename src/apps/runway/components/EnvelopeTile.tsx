import { useState } from 'react';
import { Pin } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import SensitiveValue from '@/components/SensitiveValue';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import ItemBadge from '@apps/runway/components/ItemBadge';
import { useItemEmoji } from '@apps/runway/hooks/useItemEmoji';
import ItemRow, { type ItemRowReorder } from '@apps/runway/components/ItemRow';
import ItemSheet from '@apps/runway/components/ItemSheet';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import {
  BILL_WORDS,
  HOLDS_PROMPT_WORDS,
  HOME_PIN_WORDS,
  ITEM_SHEET_R2_WORDS,
  NEEDS_LOOK_WORDS,
  PLAN_SELECT_WORDS,
  PRIORITY_DIAL_WORDS,
  PRIORITY_LABELS,
  SHORT_WORDS,
} from '@apps/runway/constants';
import { useIncomeDaysPerMonth } from '@apps/runway/hooks/useGroupFigures';
import { describeEnvelopeMonthly } from '@apps/runway/utils/billText';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import type { EnvelopeSealed, Priority } from '@apps/runway/types';
import {
  describeCadenceLine,
  describeFundingShort,
  describeExtras,
} from '@apps/runway/utils/fundingText';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import { formatDateOrdinalUTC, formatNearDayUTC } from '@/utils/formatUtils';
import { isEnvelopeFull } from '@apps/runway/engine/convertItem';
import { getRefillBelowCents } from '@apps/runway/engine/refill';
import { selectRefillWaitingIds } from '@apps/runway/store/selectors/runwaySelectors';
import {
  fundingAtLevel,
  getExtras,
  withExtras,
} from '@apps/runway/engine/parts';
import { isCountedAt } from '@apps/runway/hooks/usePriorityDial';
import { describeEnvelopeFigure } from '@apps/runway/utils/purchaseText';
import KeptInMark from '@apps/runway/components/KeptInMark';
import ShortNote from '@apps/runway/components/ShortNote';
import type { ShortRow } from '@apps/runway/utils/shortItems';
import { useIsKeptInAsked } from '@apps/runway/hooks/useHoldsPrompt';

interface EnvelopeTileProps {
  /** On Plan's own list: a dot after the name while no account is chosen for its money. */
  hasKeptInMark?: boolean;
  itemId: string;
  envelope: EnvelopeSealed;
  /** What it holds now: assigned at Plan, left or over at Track. */
  cents: number;
  /** The pairing that sets its amount on some income days, said in the sheet. */
  pairedNote?: string | null;
  today: number;
  /** A tile on Home (the figure large, two to a row) or a row in a list. */
  look?: 'row' | 'tile';
  reorder?: ItemRowReorder;
  isHighlighted?: boolean;
  isFaded?: boolean;
  /** One part of a split envelope (its amount alone), so the row shows that part's amount and never repeats the balance. */
  isPart?: boolean;
  /** How far down the priorities Plan's dial counts: the figure is what the counted parts ask, and the line names the extras it leaves out. */
  dial?: Priority;
  /** Which figure leads: what it comes to a month, or what each time puts in. */
  figureKind?: 'monthly' | 'payment';
  /** The day the envelope begins; a day after today leads its row's line with when it starts. */
  startsOn?: number | null;
  /** Pinned to Home's first tiles: the tile wears a small pin. */
  isPinned?: boolean;
  /** Set while the item is short, to say so under its row. */
  short?: ShortRow | null;
  /** While picking several: the row's tap ticks it and the chevron still opens it. */
  select?: { checked: boolean; onChange: (checked: boolean) => void };
  /** Press and hold (right-click on a computer): starts picking several with this one ticked. */
  onHold?: () => void;
  /** By priority's row: one line, short or else what it holds. */
  isGlance?: boolean;
}

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

/** An envelope: its name and its figure, which the level calls assigned, left or over. It opens the envelope's sheet. */
function EnvelopeTile({
  itemId,
  envelope,
  cents,
  pairedNote = null,
  today,
  look = 'row',
  reorder,
  isHighlighted = false,
  isFaded = false,
  isPart = false,
  dial = 'want',
  startsOn = null,
  figureKind = 'monthly',
  isPinned = false,
  select,
  onHold,
  hasKeptInMark = false,
  short = null,
  isGlance = false,
}: EnvelopeTileProps) {
  const isMarked = useIsKeptInAsked(itemId) && hasKeptInMark;
  const [isOpen, setIsOpen] = useState(false);
  const { openItem, closeOpenItem, showPlanSection } = useRunwayUrlState();
  const request =
    look === 'row' &&
    figureKind === 'monthly' &&
    !isPart &&
    openItem?.itemId === itemId
      ? openItem
      : null;
  const { isHidden } = useValuesHidden();
  const level = useAppSelector(selectLevel);
  const waitingIds = useAppSelector(selectRefillWaitingIds);
  const { value, word } = describeEnvelopeFigure(level, cents);
  const extras = getExtras(envelope);
  const atLevel = fundingAtLevel(envelope, dial);
  const counted = atLevel ?? withExtras(envelope);
  const leftOut =
    atLevel === null
      ? []
      : extras.filter((extra) => !isCountedAt(extra.tier, dial));
  const whole = withExtras(envelope);
  const funding = describeFundingShort(whole);
  const isFull = !isHidden && isEnvelopeFull(envelope.maxCents, cents);
  const isWaiting = !isHidden && waitingIds.has(itemId);
  const isResting = isFull || isWaiting;
  const limitText = formatCents(envelope.maxCents ?? 0);
  const refillCents = getRefillBelowCents(
    envelope.maxCents,
    envelope.refillBelow,
  );
  const refillText = refillCents === null ? null : formatCents(refillCents);
  const helpNote = isWaiting
    ? ITEM_SHEET_R2_WORDS.waitingHelp(formatCents(cents), refillText ?? '')
    : isFull
      ? refillText === null
        ? ITEM_SHEET_R2_WORDS.fullHelp(formatCents(cents), limitText)
        : ITEM_SHEET_R2_WORDS.fullRefillHelp(
            formatCents(cents),
            limitText,
            refillText,
          )
      : [
          pairedNote,
          envelope.maxCents === null
            ? null
            : refillText === null
              ? `${ITEM_SHEET_R2_WORDS.stopsAt(limitText)}.`
              : `${ITEM_SHEET_R2_WORDS.stopsAtRefill(limitText, refillText)}.`,
        ]
          .filter(Boolean)
          .join(' ');
  const emoji = useItemEmoji(envelope.emoji, envelope.groupId);
  const { amount } = counted;
  const eachTime =
    amount.kind === 'exact' ? formatCentsShort(amount.cents) : null;
  const ownCents =
    envelope.funding.amount.kind === 'exact'
      ? envelope.funding.amount.cents
      : 0;
  const notCountedWord = PRIORITY_DIAL_WORDS.notCounted.toLowerCase();
  const partsText =
    extras.length === 0
      ? PRIORITY_LABELS[envelope.priority]
      : [
          `${PRIORITY_LABELS[envelope.priority]} ${formatCentsShort(ownCents)}`,
          ...extras.map(
            (extra) =>
              `${PRIORITY_LABELS[extra.tier]} +${formatCentsShort(extra.cents)}${isCountedAt(extra.tier, dial) ? '' : ` (${notCountedWord})`}`,
          ),
        ].join(' · ');
  const isTrimmedHere = leftOut.length > 0;
  const isLeftOut = atLevel === null && dial !== 'want';
  const getIncomeDays = useIncomeDaysPerMonth(today);
  const isPlan = level === 'plan';
  const isPlanRow =
    isPlan || isPart || (look === 'row' && figureKind === 'monthly');
  const monthly =
    figureKind === 'monthly' && isPlanRow
      ? describeEnvelopeMonthly(counted, getIncomeDays(envelope.funding))
      : null;
  const isFullMonth = isResting && figureKind === 'monthly';
  const rowFigure = isPlanRow
    ? isFullMonth
      ? formatCentsShort(0)
      : (monthly?.figure ?? eachTime)
    : value;
  const planDetail = isFull
    ? ITEM_SHEET_R2_WORDS.fullAt(formatCentsShort(envelope.maxCents ?? 0))
    : isWaiting
      ? ITEM_SHEET_R2_WORDS.waitingBelow(formatCentsShort(refillCents ?? 0))
      : eachTime
        ? `${monthly?.payment ?? describeCadenceLine(envelope.funding.cadence)}${describeExtras(leftOut, formatCentsShort)}`
        : funding;
  const isHeldShown = isPlanRow && !isPlan && !isPart && !isHidden;
  const detailLead = isHeldShown
    ? {
        text: `${formatCentsShort(Math.abs(cents))} ${word}`,
        isOver: word === 'over',
      }
    : null;
  const getRowDetail = () => {
    if (isPlanRow) {
      if (isResting) return planDetail;
      if (!isHeldShown || leftOut.length === 0) return planDetail;
      return leftOut
        .map(
          (extra) =>
            `+${formatCentsShort(extra.cents)} ${PRIORITY_LABELS[extra.tier].toLowerCase()} ${PRIORITY_DIAL_WORDS.notCountedShort}`,
        )
        .join(', ');
    }
    return isHidden ? funding : `${capitalize(word)} · ${funding}`;
  };
  const rowDetail =
    startsOn !== null && startsOn > today
      ? `${BILL_WORDS.startsOn(formatNearDayUTC(startsOn, today, formatDateOrdinalUTC))} · ${getRowDetail()}`
      : getRowDetail();
  const getGlanceLine = () => {
    if (short && isHidden) return NEEDS_LOOK_WORDS.short;
    if (short)
      return SHORT_WORDS.rowShort(
        formatCentsShort(short.shortCents),
        formatDateOrdinalUTC(short.on),
      );
    if (startsOn !== null && startsOn > today)
      return BILL_WORDS.startsOn(
        formatNearDayUTC(startsOn, today, formatDateOrdinalUTC),
      );
    if (isResting || !detailLead) return planDetail;
    return detailLead.text;
  };
  const shownDetail = isGlance ? getGlanceLine() : rowDetail;
  const shownLead = isGlance ? null : detailLead;
  const isOver = word === 'over';
  const open = () => setIsOpen(true);

  return (
    <>
      {look === 'tile' ? (
        <li>
          <Button
            type='button'
            variant='tertiary'
            className='border-border bg-card text-foreground! h-full min-h-28 w-full flex-col items-start justify-start gap-2 rounded-2xl border p-3! text-left font-normal whitespace-normal'
            aria-label={`${envelope.name}${isPinned ? `, ${HOME_PIN_WORDS.pinned.toLowerCase()}` : ''}${isHidden ? '. Amount hidden' : `, ${value} ${word}`}. Open`}
            onClick={open}
          >
            <span className='flex w-full min-w-0 items-center gap-2'>
              <span className='max-[359px]:hidden [&>span]:size-8 [&>span]:rounded-lg [&>span]:text-base'>
                <ItemBadge name={envelope.name} emoji={emoji} />
              </span>
              <span className='min-w-0 flex-1 font-medium break-words'>
                <span className='line-clamp-2'>{envelope.name}</span>
              </span>
              {isPinned && (
                <Pin
                  className='text-muted-foreground h-3.5 w-3.5 shrink-0 self-start'
                  aria-hidden='true'
                />
              )}
            </span>
            <span className='mt-auto block'>
              <span
                className={join(
                  'block text-2xl font-semibold tracking-tight whitespace-nowrap tabular-nums',
                  !isHidden && value.length >= 11 && 'max-[389px]:text-xl',
                  !isHidden && value.length >= 10
                    ? 'max-[359px]:text-lg'
                    : 'max-[359px]:text-xl',
                  isOver && !isHidden && 'text-destructive',
                )}
              >
                <SensitiveValue>{value}</SensitiveValue>
              </span>
              <span className='text-muted-foreground block text-xs'>
                {isHidden ? '\u00a0' : word}
              </span>
            </span>
          </Button>
        </li>
      ) : (
        <ItemRow
          name={envelope.name}
          nameMark={isMarked && <KeptInMark />}
          emoji={emoji}
          detail={shownDetail}
          detailLead={shownLead}
          isDetailWarning={isGlance && short !== null && !isHidden}
          isDetailInked={isGlance}
          figure={rowFigure}
          figureWord={
            !isGlance && (monthly || (isFullMonth && isPlanRow))
              ? BILL_WORDS.aMonth
              : null
          }
          ariaLabel={`${envelope.name}, ${isPlanRow ? `${monthly ? `${monthly.figure} ${BILL_WORDS.aMonth}, ` : rowFigure ? `${rowFigure}, ` : ''}${shownLead ? `${shownLead.text}, ` : ''}${shownDetail}` : `${value} ${word}. ${funding}`}. ${isMarked ? `${HOLDS_PROMPT_WORDS.unchosenMark}. ` : ''}Open`}
          onOpen={reorder ? undefined : open}
          reorder={reorder}
          isHighlighted={isHighlighted}
          isFaded={isFaded}
          itemId={itemId}
          tick={
            select && !reorder
              ? { ...select, label: PLAN_SELECT_WORDS.tick(envelope.name) }
              : undefined
          }
          onLongPress={reorder ? undefined : onHold}
          footnote={
            short && !isGlance ? <ShortNote short={short} /> : undefined
          }
        />
      )}
      {(isOpen || request !== null) && (
        <ItemSheet
          itemId={itemId}
          kind='envelope'
          presetEventId={request?.eventId ?? undefined}
          today={today}
          figureLabel={
            isPlan
              ? isFullMonth
                ? BILL_WORDS.aMonth
                : eachTime
                  ? `${describeCadenceLine(envelope.funding.cadence)}${isLeftOut ? `, ${notCountedWord}` : isTrimmedHere && dial !== 'want' ? `, ${PRIORITY_DIAL_WORDS.sheetSuffix[dial]}` : ''}`
                  : `${ITEM_SHEET_R2_WORDS.eachTime}${isLeftOut ? `, ${notCountedWord}` : ''}`
              : isHidden
                ? ITEM_SHEET_R2_WORDS.balance
                : capitalize(word)
          }
          figure={
            isPlan
              ? isFullMonth
                ? formatCentsShort(0)
                : (eachTime ?? undefined)
              : describeEnvelopeFigure(level, cents, formatCentsShort).value
          }
          factPriority={envelope.priority}
          fact={(isFull
            ? [
                PRIORITY_LABELS[envelope.priority],
                ITEM_SHEET_R2_WORDS.fullStopsAt(
                  formatCentsShort(envelope.maxCents ?? 0),
                ),
              ]
            : isWaiting
              ? [
                  PRIORITY_LABELS[envelope.priority],
                  ITEM_SHEET_R2_WORDS.waitingBelow(
                    formatCentsShort(refillCents ?? 0),
                  ),
                ]
              : [
                  isPlan && eachTime
                    ? partsText
                    : PRIORITY_LABELS[envelope.priority],
                  isPlan && eachTime ? null : funding,
                ]
          )
            .filter(Boolean)
            .join(' · ')}
          help={helpNote}
          quickChange={{
            label: ITEM_SHEET_R2_WORDS.change,
            ...(envelope.funding.cadence.kind === 'none'
              ? { step: 'often' }
              : { step: 'amount' }),
          }}
          onClose={() => {
            setIsOpen(false);
            if (request === null) return;
            closeOpenItem();
            if (request.returnTo !== null)
              void showPlanSection(request.returnTo);
          }}
        />
      )}
    </>
  );
}

export default EnvelopeTile;
