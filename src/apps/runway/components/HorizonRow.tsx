import { useState } from 'react';

import { useAppSelector } from '@/store';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatDateOrdinalUTC, formatNearDayUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import {
  getChangesOnlyDoneOn,
  getLinkSpan,
} from '@apps/runway/engine/horizonLinks';
import { getLiveCosts } from '@apps/runway/engine/horizon';
import ItemRow, { type ItemRowReorder } from '@apps/runway/components/ItemRow';
import {
  BILL_WORDS,
  HORIZON_END_WORDS,
  HORIZON_WORDS,
  SHORT_WORDS,
} from '@apps/runway/constants';
import { useShortItems } from '@apps/runway/hooks/useShortItems';
import HorizonSheet from '@apps/runway/screens/plan/HorizonSheet';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectGoalCovers } from '@apps/runway/store/selectors/overviewSelectors';
import {
  selectCostPaid,
  selectItemEnds,
  selectItemStops,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { HorizonSealed, Stance } from '@apps/runway/types';
import { getHorizonStatus } from '@apps/runway/utils/horizonText';

interface HorizonRowProps {
  itemId: string;
  horizon: HorizonSealed;
  today: number;
  stance: Stance;
  /** Set while the priorities list is being reordered. */
  reorder?: ItemRowReorder;
  isHighlighted?: boolean;
  /** The dial counts none of the event's costs: its badge and figure dim. */
  isFaded?: boolean;
  /** Opens the sheet from outside the row, so it stays up when the event moves to another list. */
  onOpenItem?: (itemId: string) => void;
  /** Beside rows that lead with a month's amount, a word under the figure says it is what's set aside. */
  hasFigureWord?: boolean;
  isGlance?: boolean;
}

/** An event in the plan: its badge, name, a shortfall or the next cost due, and what is left of the money put toward it; it opens the event's sheet. */
function HorizonRow({
  itemId,
  horizon,
  today,
  stance,
  reorder,
  isHighlighted = false,
  isFaded = false,
  onOpenItem,
  hasFigureWord = false,
  isGlance = false,
}: HorizonRowProps) {
  const [isOpen, setIsOpen] = useState(false);
  const { isHidden } = useValuesHidden();
  const balances = useAppSelector(selectBalances);
  const paid = useAppSelector(selectCostPaid)[itemId];
  const goalCover =
    useAppSelector((state) => selectGoalCovers(state, today))[itemId] ?? null;
  const { figures, plan, next } = getHorizonStatus(
    horizon,
    balances.assignedByItem[itemId] ?? 0,
    today,
    stance,
    paid,
    balances.costPaidByItem[itemId] ?? 0,
    balances.costFromFreeByItem[itemId] ?? 0,
    goalCover,
  );
  // While amounts are hidden a short event is drawn exactly as a healthy one.
  const shortfall = isHidden ? null : plan.shortfall;
  const isDone = horizon.state !== 'open';
  const found = useShortItems(today).find((entry) => entry.itemId === itemId);
  const short = isHidden ? undefined : found;
  const versions = useAppSelector((state) => state.runway.versions);
  const stops = useAppSelector(selectItemStops);
  const ends = useAppSelector(selectItemEnds);
  const isChangesOnly = horizon.costs.length === 0;
  const isChangesDone =
    getChangesOnlyDoneOn(horizon, versions, today, stops, ends) !== null;
  const getDetail = () => {
    if (isChangesOnly && !isDone) {
      if (isChangesDone) return HORIZON_WORDS.changesHappened;
      const count = horizon.links.filter(
        (link) => getLinkSpan(versions, link, stops, ends)?.isLive,
      ).length;
      return count === 0
        ? HORIZON_WORDS.noChangesYet
        : HORIZON_WORDS.changesCount(count);
    }
    if (isDone) {
      const on = formatDateOrdinalUTC(horizon.stateOn ?? horizon.happensOn);
      return horizon.state === 'calledOff'
        ? HORIZON_END_WORDS.calledOffOn(on)
        : HORIZON_END_WORDS.doneOn(on);
    }
    if (short) {
      return SHORT_WORDS.rowShort(
        formatCentsShort(short.shortCents),
        formatDateOrdinalUTC(short.on),
      );
    }
    if (shortfall) {
      return SHORT_WORDS.rowShort(
        formatCentsShort(shortfall.shortCents),
        formatDateOrdinalUTC(shortfall.dueOn),
      );
    }
    if (!next) return HORIZON_WORDS.nothingDue;
    const on = formatNearDayUTC(next.dueOn, today, formatDateOrdinalUTC);
    return isGlance
      ? HORIZON_WORDS.dueOnly(on)
      : HORIZON_WORDS.due(next.name, on);
  };
  const detail = getDetail();
  // Beside rows that lead with a month's amount, an event of one-time costs reads as a one-time bill does.
  const isOnce =
    hasFigureWord &&
    !isDone &&
    plan.covers.length > 0 &&
    getLiveCosts(horizon).every((cost) => cost.schedule.kind === 'once');
  const left = formatCentsShort(
    isDone
      ? figures.spentCents
      : isOnce
        ? plan.covers.reduce((sum, cover) => sum + cover.totalCents, 0)
        : figures.leftCents,
  );

  return (
    <>
      <ItemRow
        name={horizon.name}
        emoji={horizon.emoji}
        detail={detail}
        isDetailWarning={
          !isDone && (short !== undefined || shortfall !== null) && !isFaded
        }
        isDetailInked
        figure={isChangesOnly ? null : left}
        figureWord={
          isDone
            ? horizon.state === 'calledOff'
              ? HORIZON_END_WORDS.paid
              : HORIZON_END_WORDS.spent
            : isOnce
              ? BILL_WORDS.once
              : hasFigureWord
                ? HORIZON_WORDS.setAsideWord
                : null
        }
        ariaLabel={
          isChangesOnly
            ? `${horizon.name}. ${detail}. Open`
            : `${horizon.name}, ${left} ${isDone ? 'spent' : isOnce ? BILL_WORDS.once : 'left'}. ${detail}. Open`
        }
        onOpen={
          reorder
            ? undefined
            : () => (onOpenItem ? onOpenItem(itemId) : setIsOpen(true))
        }
        isFigureMuted={isDone}
        reorder={reorder}
        isHighlighted={isHighlighted}
        isFaded={isFaded}
      />
      {isOpen && (
        <HorizonSheet
          itemId={itemId}
          horizon={horizon}
          today={today}
          stance={stance}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}

export default HorizonRow;
