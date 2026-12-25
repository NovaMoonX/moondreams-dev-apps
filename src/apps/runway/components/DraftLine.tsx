import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowUpToLine,
  CalendarDays,
  Hourglass,
  Info,
  Undo2,
} from 'lucide-react';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC, formatNearDayUTC } from '@/utils/formatUtils';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import { describeRange } from '@apps/runway/utils/rangeText';
import ItemRow from '@apps/runway/components/ItemRow';
import BillShareView from '@apps/runway/components/BillShareView';
import ItemPayShareView from '@apps/runway/components/ItemPayShareView';
import CostLineSheet from '@apps/runway/components/CostLineSheet';
import ItemSheet, {
  type ItemSheetProps,
} from '@apps/runway/components/ItemSheet';
import { MaskedText } from '@apps/runway/components/MaskedText';
import {
  CHECKLIST_R3_WORDS,
  DRAFT_WORDS,
  HORIZON_WORDS,
  ITEM_SHEET_R2_WORDS,
  ITEM_SHEET_WORDS,
  LINE_NOTE_WORDS,
  NEEDS_LOOK_WORDS,
  PAY_SHARE_WORDS,
  PRIORITY_LABELS,
  SEE_ITEM_WORDS,
} from '@apps/runway/constants';
import { BillSheet } from '@apps/runway/components/BillRow';
import { resolveCurrentOrNext } from '@apps/runway/engine/resolve';
import { DAY_MS } from '@apps/runway/engine/dates';
import {
  canTopUp,
  getShownNote,
  isShortWarned,
} from '@apps/runway/utils/paydaySteps';
import {
  selectBillPayments,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { BillPayment } from '@apps/runway/engine/demands';
import type { BillVersion } from '@apps/runway/types';
import { usePaidFromAction } from '@apps/runway/hooks/usePaidFromAction';
import { useRecordedEmoji } from '@apps/runway/hooks/useItemEmoji';
import type { HoldChoice, ItemKind } from '@apps/runway/types';
import type { DraftLine as DraftLineData } from '@apps/runway/engine/draft';
import {
  describeLineReason,
  describeTieBreak,
} from '@apps/runway/utils/draftText';

const getCostDetail = (item: string | undefined, tail: string) =>
  item ? HORIZON_WORDS.costLineDetail(item, tail) : tail;

interface DraftLineProps {
  line: DraftLineData;
  name: string;
  /** A Horizon cost's line is named for the cost, so its sheet also needs the item's name. */
  itemName?: string;
  /** The item's kind; a line whose item is gone has none and opens nothing. */
  kind: ItemKind | null;
  sourceNames: Record<string, string>;
  /** The source that pays the whole day, so a line need not repeat it. */
  daySourceId?: string | null;
  today: number;
  dayKey: string;
  /** Answers a short pairing; absent where the line cannot be answered. */
  onChoose?: (line: DraftLineData, choice: HoldChoice) => void;
  isChoosing?: boolean;
  /** Takes back the choice made for a held line; absent where the line cannot be answered. */
  onUndoChoice?: (line: DraftLineData) => void;
  /** The item can be changed from this income day or for this day alone. */
  canChange?: boolean;
  /** This income day takes its own version of the line. */
  isDayOnly?: boolean;
  /** Takes back a bill's changed share for this day; absent where the day cannot change. */
  onResetShare?: (line: DraftLineData) => void;
  /** The shortfall is one of the plan's things to fix, so it wears the warning; any other short line stays neutral. */
  isWarning?: boolean;
  dayLeftCents: number;
  /** Set where the day opens the line's sheet itself (a door from the footer). */
  isOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
  /** Opens this day's Pay these first, where a paired line's figure is set. */
  onOpenFunds?: () => void;
}

/** One line of a draft as a row: what it got and the one fact that matters most. It opens the line's sheet, with its reason, its choices and the item's changes. */
function DraftLine({
  line,
  name,
  itemName = '',
  kind,
  sourceNames,
  daySourceId,
  today,
  dayKey,
  onChoose,
  onUndoChoice,
  isChoosing = false,
  canChange = false,
  isDayOnly = false,
  onResetShare,
  isWarning = false,
  dayLeftCents,
  isOpen: isOpenProp,
  onOpenChange,
  onOpenFunds,
}: DraftLineProps) {
  const [isOwnOpen, setIsOwnOpen] = useState(false);
  const [isSeeingItem, setIsSeeingItem] = useState(false);
  const { isHidden } = useValuesHidden();
  const emoji = useRecordedEmoji(null, line.itemId);
  const isOpen = isOpenProp ?? isOwnOpen;
  const setIsOpen = onOpenChange ?? setIsOwnOpen;
  useEffect(() => {
    if (!isOpen) return undefined;
    return () => setIsSeeingItem(false);
  }, [isOpen]);
  const reason = describeLineReason(line, sourceNames, name, daySourceId);
  const tieNote = describeTieBreak(line);
  const isShort = line.shortBy > 0;
  const state = line.pairing?.state ?? null;
  const source =
    line.sourceId !== null && Object.hasOwn(sourceNames, line.sourceId)
      ? sourceNames[line.sourceId]
      : DRAFT_WORDS.unnamedSource;
  const shortSentence = `${name} is ${formatCents(line.shortBy)} short from ${source}.`;
  const getPairingNote = () => {
    if (state === 'held') {
      const held = line.pairing?.heldCents ?? 0;
      return held > 0
        ? `${shortSentence} ${formatCents(held)} is held until you choose.`
        : `${shortSentence} It stays short until you choose.`;
    }
    if (state === 'offered') return shortSentence;
    if (state === 'leftShort')
      return `${DRAFT_WORDS.leftShort}. ${shortSentence}`;
    if (state === 'toppedUp' && isShort)
      return `${DRAFT_WORDS.toppedUp}. ${name} is still ${formatCents(line.shortBy)} short.`;
    if (state === 'toppedUp') return DRAFT_WORDS.toppedUp;
    return null;
  };
  const pairingNote = getPairingNote();
  const shortText = isShort
    ? CHECKLIST_R3_WORDS.short(formatCentsShort(line.shortBy))
    : null;
  const heldCents = line.pairing?.heldCents ?? 0;
  const getPairingShort = () => {
    if (state === 'held')
      return heldCents > 0
        ? `${formatCentsShort(heldCents)} held · ${formatCentsShort(line.shortBy)} short`
        : `${formatCentsShort(line.shortBy)} short`;
    if (state === 'offered') return `${formatCentsShort(line.shortBy)} short`;
    if (state === 'leftShort')
      return `${DRAFT_WORDS.leftShort} · ${formatCentsShort(line.shortBy)} short`;
    if (state === 'toppedUp')
      return isShort
        ? `${ITEM_SHEET_R2_WORDS.toppedUp} · still ${formatCentsShort(line.shortBy)} short`
        : ITEM_SHEET_R2_WORDS.toppedUp;
    return null;
  };
  const pairingShort = getPairingShort();
  const getBillShareShort = () => {
    if (!line.bill) return null;
    const { setAsideCents = 0, totalCents, dueOn } = line.bill;
    const due = formatNearDayUTC(dueOn, today, formatDateOrdinalUTC);
    if (setAsideCents >= totalCents)
      return PAY_SHARE_WORDS.restSetAside(formatCentsShort(line.cents), due);
    if (setAsideCents > 0 && line.cents + setAsideCents >= totalCents)
      return PAY_SHARE_WORDS.completesIt(formatCentsShort(line.cents), due);
    if (line.bill.isSavingUp)
      return PAY_SHARE_WORDS.savingToward(
        formatCentsShort(line.cents),
        formatCentsShort(totalCents),
        due,
      );
    return `${formatCentsShort(line.cents)} of ${formatCentsShort(totalCents)} · due\u00a0${due}`;
  };
  const billShareShort = getBillShareShort();
  const getHeldText = () =>
    heldCents > 0
      ? ITEM_SHEET_R2_WORDS.heldDetail(formatCentsShort(heldCents))
      : CHECKLIST_R3_WORDS.shortChoose(formatCentsShort(line.shortBy));
  const getPlainDetail = () => {
    if (line.cost)
      return getCostDetail(
        itemName,
        line.repaysFree
          ? HORIZON_WORDS.lineBack
          : HORIZON_WORDS.lineDue(formatDateOrdinalUTC(line.cost.dueOn)),
      );
    if (isDayOnly) return PAY_SHARE_WORDS.changedFor;
    return billShareShort ?? reason;
  };
  const getDetail = () => {
    if (isHidden && (state === 'held' || shortText))
      return { text: NEEDS_LOOK_WORDS.short, isStrong: false };
    if (state === 'held') return { text: getHeldText(), isStrong: true };
    if (shortText) return { text: shortText, isStrong: isWarning };
    return { text: getPlainDetail(), isStrong: false };
  };
  const isWarned = isShortWarned(line);
  // What it got of what it wanted, where the plan's own reason would only say the money ran out.
  const shortShare =
    isShort && !line.bill && !line.cost && !isDayOnly && state !== 'held'
      ? LINE_NOTE_WORDS.ofTotal(
          formatCentsShort(line.cents),
          formatCentsShort(line.cents + line.shortBy),
        )
      : null;
  const detail =
    !isWarned && shortShare !== null
      ? { text: shortShare, isStrong: false }
      : getDetail();
  const note = getShownNote(line, today, isWarning);
  const getNoteText = () => {
    if (note === null) return null;
    if (note === 'short') {
      if (isHidden) return NEEDS_LOOK_WORDS.short;
      if (state === 'held') return getHeldText();
      return shortText ?? NEEDS_LOOK_WORDS.short;
    }
    if (!line.bill) return null;
    const { setAsideCents = 0, totalCents, dueOn } = line.bill;
    if (note === 'completes') {
      return LINE_NOTE_WORDS.completes(
        formatNearDayUTC(dueOn, today, formatDateOrdinalUTC),
      );
    }
    return LINE_NOTE_WORDS.dueSoon(
      Math.round((dueOn - today) / DAY_MS),
      setAsideCents + line.cents >= totalCents,
    );
  };
  const noteText = getNoteText();
  // The strip under the row states the fact, so the row's own line says something else.
  const getRowDetail = () => {
    if (noteText === null) return detail;
    if (line.bill && !isDayOnly) {
      return {
        text:
          line.cents === line.bill.totalCents
            ? null
            : LINE_NOTE_WORDS.ofTotal(
                formatCentsShort(line.cents),
                formatCentsShort(line.bill.totalCents),
              ),
        isStrong: false,
      };
    }
    return { text: shortShare ?? getPlainDetail(), isStrong: false };
  };
  const rowDetail = getRowDetail();
  const amount = formatCents(line.cents);
  const helpLines = [
    pairingShort || shortText || billShareShort ? reason : null,
    pairingNote,
    line.bill?.ranged
      ? describeRange(
          line.bill.ranged.range,
          line.bill.ranged.stance,
          'expense',
          line.bill.ranged.isOwnStance,
        )
      : null,
    isDayOnly && line.bill ? PAY_SHARE_WORDS.changedFor : null,
    isDayOnly && !line.bill ? DRAFT_WORDS.dayOnly : null,
    tieNote,
  ].filter((text): text is string => Boolean(text));
  const canChoose = Boolean(onChoose);
  const choices: {
    choice: HoldChoice;
    label: string;
    subtitle: string;
    icon: ReactNode;
  }[] = !canChoose
    ? []
    : state === 'held'
      ? [
          {
            choice: 'topUp',
            label: DRAFT_WORDS.topUp,
            subtitle: ITEM_SHEET_WORDS.topUpSub,
            icon: <ArrowUpToLine />,
          },
          {
            choice: 'leaveShort',
            label: DRAFT_WORDS.leaveShort,
            subtitle: ITEM_SHEET_WORDS.leaveShortSub,
            icon: <Hourglass />,
          },
        ]
      : state === 'offered' || state === 'leftShort'
        ? [
            {
              choice: 'topUp',
              label: DRAFT_WORDS.topUp,
              subtitle: ITEM_SHEET_WORDS.topUpSub,
              icon: <ArrowUpToLine />,
            },
          ]
        : [];
  const offered = canTopUp(line, dayLeftCents)
    ? choices
    : choices.filter(({ choice }) => choice !== 'topUp');
  const canUndo =
    Boolean(onUndoChoice) && (state === 'toppedUp' || state === 'leftShort');
  const canResetShare =
    Boolean(onResetShare) && isDayOnly && line.bill !== null;
  const extra =
    offered.length > 0 || canUndo || canResetShare ? (
      <ActionGroup caption={ITEM_SHEET_WORDS.lineHeading}>
        {offered.map(({ choice, label, subtitle, icon }) => (
          <ActionRow
            key={choice}
            isGrouped
            icon={icon}
            label={label}
            subtitle={subtitle}
            isDisabled={isChoosing}
            onClick={() => onChoose?.(line, choice)}
          />
        ))}
        {canResetShare && (
          <ActionRow
            isGrouped
            icon={<Undo2 />}
            label={PAY_SHARE_WORDS.backToPlan}
            isDisabled={isChoosing}
            onClick={() => onResetShare?.(line)}
          />
        )}
        {canUndo && (
          <ActionRow
            isGrouped
            icon={<Undo2 />}
            label={DRAFT_WORDS.undoChoice}
            subtitle={ITEM_SHEET_WORDS.undoChoiceSub}
            isDisabled={isChoosing}
            onClick={() => onUndoChoice?.(line)}
          />
        )}
      </ActionGroup>
    ) : null;

  const sheetProps: ItemSheetProps | null =
    kind === null
      ? null
      : {
          itemId: line.itemId,
          kind,
          today,
          figureLabel: ITEM_SHEET_WORDS.fromThisDay,
          figure: amount,
          factPriority: line.tier,
          fact: `${PRIORITY_LABELS[line.tier]} · ${isHidden && (pairingShort || shortText) ? NEEDS_LOOK_WORDS.short : (pairingShort ?? ([shortText, billShareShort].filter(Boolean).join(' · ') || (isDayOnly ? PAY_SHARE_WORDS.changedFor : reason)))}`,
          help:
            helpLines.length > 0 ? (
              <span className='block space-y-2'>
                {helpLines.map((text) => (
                  <span key={text} className='block'>
                    <MaskedText>{text}</MaskedText>
                  </span>
                ))}
              </span>
            ) : undefined,
          presetDayKey: dayKey,
          quickChange:
            kind === 'bill' || kind === 'envelope' || kind === 'goal'
              ? {
                  label: ITEM_SHEET_R2_WORDS.change,
                  step: 'amount',
                }
              : undefined,
          canChange,
          extra,
          seeAction:
            kind === 'bill' || kind === 'envelope' || kind === 'goal'
              ? {
                  label: SEE_ITEM_WORDS.label(itemName || name),
                  subtitle: SEE_ITEM_WORDS.sub,
                  onOpen: () => setIsSeeingItem(true),
                }
              : undefined,
          onClose: () => setIsOpen(false),
        };

  return (
    <>
      <ItemRow
        logoItemId={line.itemId}
        name={name}
        emoji={emoji}
        detail={rowDetail.text}
        isDetailStrong={rowDetail.isStrong && !isHidden}
        isDetailWarning={
          noteText === null &&
          isShort &&
          isWarned &&
          state !== 'held' &&
          !isHidden
        }
        figure={amount}
        ariaLabel={`${name}: ${PRIORITY_LABELS[line.tier]}, ${amount}. ${[rowDetail.text, noteText].filter(Boolean).join('. ')}`}
        footnote={
          noteText === null ? undefined : (
            <p
              className={join(
                'mx-3 mb-3 flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm max-[359px]:mx-2 max-[359px]:px-2',
                note === 'short'
                  ? 'bg-(--runway-warning-soft) text-(--runway-warning-ink)'
                  : 'bg-accent text-accent-foreground',
              )}
            >
              <Info className='size-4 shrink-0' aria-hidden='true' />
              <span className='min-w-0'>
                <MaskedText>{noteText}</MaskedText>
              </span>
            </p>
          )
        }
        onOpen={kind === null && !line.cost ? undefined : () => setIsOpen(true)}
      />
      {isOpen && line.cost && (
        <CostLineSheet
          line={line}
          name={name}
          itemName={itemName}
          today={today}
          dayKey={dayKey}
          isDayOnly={isDayOnly}
          canChange={canChange}
          onResetShare={onResetShare}
          onClose={() => setIsOpen(false)}
        />
      )}
      {isOpen &&
        isSeeingItem &&
        !line.cost &&
        sheetProps !== null &&
        (kind === 'bill' || kind === 'envelope' || kind === 'goal') && (
          <SeenItemSheet
            itemId={line.itemId}
            kind={kind}
            today={today}
            fromDayKey={dayKey}
            onBack={() => setIsSeeingItem(false)}
            onClose={() => setIsSeeingItem(false)}
          />
        )}
      {isOpen &&
        !isSeeingItem &&
        !line.cost &&
        sheetProps !== null &&
        kind === 'bill' && (
          <BillLineSheet
            line={line}
            name={name}
            dayKey={dayKey}
            sheetProps={sheetProps}
            onOpenFunds={onOpenFunds}
          />
        )}
      {isOpen &&
        !isSeeingItem &&
        !line.cost &&
        sheetProps !== null &&
        (kind === 'envelope' || kind === 'goal') && (
          <ItemLineSheet
            line={line}
            name={itemName || name}
            kind={kind}
            dayKey={dayKey}
            sheetProps={sheetProps}
            onOpenFunds={onOpenFunds}
          />
        )}
      {isOpen &&
        !line.cost &&
        sheetProps !== null &&
        kind !== 'bill' &&
        kind !== 'envelope' &&
        kind !== 'goal' && <ItemSheet {...sheetProps} />}
    </>
  );
}

interface SeenItemSheetProps {
  itemId: string;
  kind: 'bill' | 'envelope' | 'goal';
  today: number;
  fromDayKey?: string;
  /** The bill payment the opener was showing; else the next one from today. */
  payment?: BillPayment | null;
  onBack: () => void;
  onClose: () => void;
}

/** The item's own sheet, as Plan opens it, over the sheet that opened it; Back returns to that sheet. */
export function SeenItemSheet({
  itemId,
  kind,
  today,
  fromDayKey,
  payment: openerPayment,
  onBack,
  onClose,
}: SeenItemSheetProps) {
  const stance = useAppSelector(selectStance);
  const nextPayment = useAppSelector(
    (state) =>
      selectBillPayments(state, today)[itemId]?.find(
        (entry) => entry.dueOn >= today,
      ) ?? null,
  );
  const bill = useAppSelector((state) =>
    kind === 'bill'
      ? resolveCurrentOrNext(
          state.runway.versions.filter(
            (version): version is BillVersion => version.kind === 'bill',
          ),
          itemId,
          today,
        )?.payload
      : undefined,
  );
  if (kind !== 'bill')
    return (
      <ItemSheet
        itemId={itemId}
        kind={kind}
        today={today}
        fromDayKey={fromDayKey}
        onBack={onBack}
        onClose={onClose}
      />
    );
  if (!bill) return null;
  return (
    <BillSheet
      billId={itemId}
      bill={bill}
      payment={openerPayment ?? nextPayment}
      planStance={stance}
      today={today}
      fromDayKey={fromDayKey}
      onBack={onBack}
      onClose={onClose}
    />
  );
}

interface BillLineSheetProps {
  line: DraftLineData;
  name: string;
  dayKey: string;
  sheetProps: ItemSheetProps;
  onOpenFunds?: () => void;
}

/** A bill's sheet from an income day: its Paid from row, and a change to what this one pay puts in; on a pay that pays it first, the figure comes from Pay these first, so the row leads there. */
function BillLineSheet({
  line,
  name,
  dayKey,
  sheetProps,
  onOpenFunds,
}: BillLineSheetProps) {
  const paidFromAction = usePaidFromAction(line.itemId, sheetProps.today);
  const pairedAction = onOpenFunds && {
    label: ITEM_SHEET_WORDS.funds,
    subtitle: PAY_SHARE_WORDS.pairedSub(name),
    onOpen: onOpenFunds,
  };
  return (
    <ItemSheet
      {...sheetProps}
      maxAction={paidFromAction}
      dayAction={
        line.pairing !== null && pairedAction
          ? pairedAction
          : line.bill
            ? {
                label: PAY_SHARE_WORDS.action,
                renderView: ({ onBack, onClose, openChange, closeRef }) => (
                  <BillShareView
                    closeRef={closeRef}
                    billId={line.itemId}
                    dayKey={dayKey}
                    currentCents={line.demandCents}
                    onBack={onBack}
                    onClose={onClose}
                    onOpenPaidFrom={() => openChange('funding')}
                  />
                ),
              }
            : undefined
      }
    />
  );
}

interface ItemLineSheetProps {
  line: DraftLineData;
  name: string;
  kind: 'envelope' | 'goal';
  dayKey: string;
  sheetProps: ItemSheetProps;
  onOpenFunds?: () => void;
}

/** An envelope's or goal's sheet from an income day, with a change to what this one pay puts in. */
function ItemLineSheet({
  line,
  name,
  kind,
  dayKey,
  sheetProps,
  onOpenFunds,
}: ItemLineSheetProps) {
  if (line.pairing !== null) {
    return (
      <ItemSheet
        {...sheetProps}
        dayAction={
          onOpenFunds && {
            label: ITEM_SHEET_WORDS.funds,
            subtitle: PAY_SHARE_WORDS.pairedSub(name),
            onOpen: onOpenFunds,
          }
        }
      />
    );
  }
  return (
    <ItemSheet
      {...sheetProps}
      quickChange={undefined}
      dayAction={{
        label: PAY_SHARE_WORDS.action,
        icon: <CalendarDays />,
        renderView: ({ onBack, onClose, closeRef }) => (
          <ItemPayShareView
            closeRef={closeRef}
            itemId={line.itemId}
            kind={kind}
            dayKey={dayKey}
            onBack={onBack}
            onClose={onClose}
          />
        ),
      }}
    />
  );
}

export default DraftLine;
