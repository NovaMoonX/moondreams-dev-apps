import { useEffect, useRef, useState } from 'react';
import {
  Ban,
  HandCoins,
  History,
  Landmark,
  Pencil,
  RotateCcw,
  Shuffle,
  Target,
  Unlink,
  Unlock,
  Wallet,
} from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import ActionGroup from '@/components/ActionGroup';
import ChoiceTilesSheet from '@/components/ChoiceTilesSheet';
import ActionRow from '@/components/ActionRow';
import BackHeading from '@/components/BackHeading';
import FormSheet from '@/components/FormSheet';
import InlineNotice from '@/components/InlineNotice';
import {
  NOTICE_ACTION_CLASSES,
  NOTICE_QUIET_CLASSES,
} from '@/components/noticeActionClasses';
import LockedButton from '@/components/LockedButton';
import ModalFooterActions from '@/components/ModalFooterActions';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAuth } from '@/hooks/useAuth';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { store, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import {
  describeStoppedBill,
  formatDateRangeOrdinalUTC,
} from '@apps/runway/utils/horizonText';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import ConvertItemView from '@apps/runway/components/ConvertItemView';
import ConvertLockRow from '@apps/runway/components/ConvertLockRow';
import CoverFromSheet from '@apps/runway/components/CoverFromSheet';
import CostRow from '@apps/runway/components/CostRow';
import MarkOutsideCostRow from '@apps/runway/components/MarkOutsideCostRow';
import HorizonBringBackView from '@apps/runway/components/HorizonBringBackView';
import HorizonEndView from '@apps/runway/components/HorizonEndView';
import HorizonChangeView from '@apps/runway/components/HorizonChangeView';
import type { PlanChange } from '@apps/runway/engine/planChanges';
import {
  describeChangeLine,
  getChangeRef,
  listItemChanges,
} from '@apps/runway/utils/comingChangeText';
import ChangeSheetView from '@apps/runway/components/ChangeSheetView';
import PlanChangePickerView, {
  NewItemForm,
  type NewKind,
} from '@apps/runway/components/PlanChangePickerView';
import ItemMark from '@apps/runway/components/ItemMark';
import ItemHistoryView from '@apps/runway/components/ItemHistoryView';
import { MaskedText } from '@apps/runway/components/MaskedText';
import PutTowardView from '@apps/runway/components/PutTowardView';
import TakeFromPaysView from '@apps/runway/components/TakeFromPaysView';
import SheetHead from '@apps/runway/components/SheetHead';
import {
  CHANGE_REASON_CHIPS,
  CONVERT_WORDS,
  COVER_FROM_WORDS,
  COST_PAID_WORDS,
  FIX_WORDS,
  HORIZON_END_WORDS,
  ACCOUNT_WORDS,
  HORIZON_PLAN_WORDS,
  HORIZON_WORDS,
  ITEM_SHEET_WORDS,
  ITEM_VIEW_WORDS,
  MAX_HORIZON_COSTS,
  PART_OF_WORDS,
  RANGE_END_WORDS,
} from '@apps/runway/constants';
import {
  changeCost,
  getCostPriority,
  getNextVersionId,
  listEndlessCosts,
  listOpenCosts,
  type CostChange,
  getPurchaseMarkFigures,
  type CostPaidEntry,
} from '@apps/runway/engine/horizon';
import {
  getLinkDoneOn,
  getLinkSpan,
  hasLinkHappened,
  removeLink,
  sortLinksByDate,
} from '@apps/runway/engine/horizonLinks';
import {
  getEventConvertBlock,
  type EventConvertBlock,
} from '@apps/runway/engine/convertItem';
import type { HorizonShort } from '@apps/runway/engine/lookahead';
import AccountSheets, {
  type OpenedAccount,
} from '@apps/runway/components/AccountSheets';
import BankDot from '@apps/runway/components/BankDot';
import HorizonHeldInView from '@apps/runway/components/HorizonHeldInView';
import {
  getHolderById,
  getKeptInAccountId,
} from '@apps/runway/engine/accounts';
import { getEffectiveRest } from '@apps/runway/engine/horizonGoal';
import { getRangeEnd } from '@apps/runway/engine/stance';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { useShortItems } from '@apps/runway/hooks/useShortItems';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  releaseHorizonHeld,
  setHorizonStateWith,
  undoHorizonState,
} from '@apps/runway/store/actions/horizonActions';
import {
  selectBalances,
  selectHeldBy,
} from '@apps/runway/store/selectors/billCoverSelectors';
import { selectGoalCovers } from '@apps/runway/store/selectors/overviewSelectors';
import {
  selectAccounts,
  selectAllCards,
  selectAllHorizonItems,
  selectComingDays,
  selectEnvelopes,
  selectGoals,
  selectMainAccountId,
  selectCostPaid,
  selectCostPayments,
  selectItemEnds,
  selectItemStops,
  selectStoppedBills,
  selectSpendPurchases,
} from '@apps/runway/store/selectors/runwaySelectors';
import { useCoverPlaces } from '@apps/runway/hooks/useCoverMoves';
import {
  isCountedAt,
  usePriorityDial,
} from '@apps/runway/hooks/usePriorityDial';
import CostForm from '@apps/runway/forms/CostForm';
import HorizonChangeForm from '@apps/runway/forms/HorizonChangeForm';
import CostSheet from '@apps/runway/screens/plan/CostSheet';
import type { HorizonCost, HorizonSealed, Stance } from '@apps/runway/types';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import {
  describeChange,
  type ItemPayload,
} from '@apps/runway/utils/changeText';
import { getHorizonStatus } from '@apps/runway/utils/horizonText';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { getCardNamer } from '@apps/runway/engine/pairing';

interface HorizonSheetProps {
  itemId: string;
  horizon: HorizonSealed;
  today: number;
  stance: Stance;
  /** The fronted payment the sheet was opened for, said again inside it. */
  fronted?: Extract<HorizonShort, { kind: 'fronted' }> | null;
  /** A cost to open on, with Back leading to the event's sheet. */
  openCostId?: string | null;
  /** What a pay leaves it short, to open straight on covering that much. */
  coverCents?: number | null;
  /** Opened from another record's sheet: the cost's Back returns there, named so. */
  returnLabel?: string | null;
  onClose: () => void;
}

/** One event: what is left of the money put toward it, what that covers, then the costs by date. */
function HorizonSheet({
  itemId,
  horizon,
  today,
  stance,
  fronted = null,
  openCostId = null,
  coverCents = null,
  returnLabel = null,
  onClose,
}: HorizonSheetProps) {
  const { dial } = usePriorityDial();
  const hasSpare = useCoverPlaces(today, [itemId]).length > 0;
  const [covering, setCovering] = useState<number | null>(null);
  const balances = useAppSelector(selectBalances);
  const paid = useAppSelector(selectCostPaid)[itemId];
  const goalCover =
    useAppSelector((state) => selectGoalCovers(state, today))[itemId] ?? null;
  const costPayments = useAppSelector((state) =>
    selectCostPayments(state, today),
  );
  const purchases = useAppSelector(selectSpendPurchases);
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const openDays = useAppSelector((state) => state.runway.days);
  const comingPuts = comingDays.flatMap(({ dayKey, on }) => {
    const cents = openDays.find(({ id }) => id === dayKey)?.override
      .horizonCents?.[itemId];
    return cents !== undefined && cents > 0
      ? [
          HORIZON_WORDS.putPayComingPart(
            formatCents(cents),
            formatDateOrdinalUTC(on),
          ),
        ]
      : [];
  });
  const { isHidden } = useValuesHidden();
  const { showOnPlan } = useRunwayUrlState();
  const [isTakingFromPays, setIsTakingFromPays] = useState(false);
  const viewCloseRef = useRef<(() => void) | null>(null);
  const requestClose = () => (viewCloseRef.current ?? onClose)();
  const { user } = useAuth();
  const { addToast } = useToast();
  const mask = useMaskedText();
  const [isReleasing, setIsReleasing] = useState(false);
  const [view, setView] = useState<
    | 'main'
    | 'change'
    | 'history'
    | 'finish'
    | 'callOff'
    | 'bringBack'
    | 'planChange'
    | 'convert'
    | 'heldIn'
  >('main');
  const [isChoosingKept, setIsChoosingKept] = useState(false);
  const [openedAccount, setOpenedAccount] = useState<OpenedAccount | null>(
    null,
  );
  const openAccounts = useAppSelector(selectAccounts);
  const mainAccountId = useAppSelector(selectMainAccountId);
  const [unlinkId, setUnlinkId] = useState<string | null>(null);
  const [creating, setCreating] = useState<{
    kind: NewKind;
    startsOn: number;
  } | null>(null);
  const [lastNew, setLastNew] = useState<{
    kind: NewKind;
    startsOn: number;
  } | null>(null);
  const [openedChange, setOpenedChange] = useState<PlanChange | null>(null);
  const [isUnlinking, setIsUnlinking] = useState(false);
  const versions = useAppSelector((state) => state.runway.versions);
  const stops = useAppSelector(selectItemStops);
  const stoppedBills = useAppSelector((state) =>
    selectStoppedBills(state, today),
  );
  const getStoppedBillNote = (cost: HorizonCost) => {
    const stop =
      cost.becameBillId === null ? undefined : stoppedBills[cost.becameBillId];
    return stop ? describeStoppedBill(stop) : null;
  };
  const ends = useAppSelector(selectItemEnds);
  const allCards = useAppSelector(selectAllCards);
  const [costId, setCostId] = useState<string | null>(openCostId);
  const [costEdit, setCostEdit] = useState<CostChange | 'form' | null>(null);
  const [addState, setAddState] = useState<'form' | HorizonCost | null>(null);
  const [putting, setPutting] = useState<{
    initialCents: number | null;
  } | null>(coverCents === null ? null : { initialCents: coverCents });
  const {
    figures,
    plan,
    plannedCents,
    plannedHighCents,
    isPlannedRange,
    outsidePaidCents,
    hasRepeats,
    stage,
  } = getHorizonStatus(
    horizon,
    balances.assignedByItem[itemId] ?? 0,
    today,
    stance,
    paid,
    balances.costPaidByItem[itemId] ?? 0,
    balances.costFromFreeByItem[itemId] ?? 0,
    goalCover,
  );
  // While amounts are hidden a short event's sheet is drawn exactly as a healthy one's.
  const shortfall = isHidden ? null : plan.shortfall;
  const foundShort = useShortItems(today).find(
    (entry) => entry.itemId === itemId && entry.source === 'horizon',
  );
  const short = isHidden ? undefined : foundShort;
  const convertBlock = getEventConvertBlock(horizon, {
    entryCount: (paid ?? []).length,
    costPaidCents: balances.costPaidByItem[itemId] ?? 0,
  });
  const isDone = horizon.state !== 'open';
  const getEventLockReason = (block: EventConvertBlock) => {
    if (block === 'notOpen')
      return CONVERT_WORDS.lockedEventNotOpen(horizon.name);
    if (block === 'paid') return CONVERT_WORDS.lockedEventPaid(horizon.name);
    if (block === 'bill') return CONVERT_WORDS.lockedEventBill(horizon.name);
    if (block === 'links') return CONVERT_WORDS.lockedEventLinks(horizon.name);
    return CONVERT_WORDS.lockedEventGoal(
      horizon.name,
      goals.find(({ item }) => item.id === horizon.goalId)?.version.payload
        .name ?? 'its goal',
    );
  };
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  // While hidden every item keeps the same lines, so a missing line never tells an empty balance.
  // The pays' shortfall is only known from the look-ahead; a fronted one has its own notice.
  const frontedShort = isHidden ? null : (fronted ?? short?.fronted ?? null);
  const paysShort = short && !shortfall && !frontedShort ? short : null;
  const notice = shortfall ?? paysShort;
  const noticeDueOn = shortfall ? shortfall.dueOn : paysShort?.on;
  const getShortBody = () => {
    if (!shortfall) return '';
    if (figures.leftCents <= 0 && !isHidden) {
      return HORIZON_WORDS.shortNothing(horizon.name);
    }
    const cost = horizon.costs.find(({ id }) => id === shortfall.costId);
    if (!cost) return '';
    const isRange = cost.amount.lowCents !== cost.amount.highCents;
    const index = plan.covers.findIndex(
      ({ costId, dueOn }) =>
        costId === shortfall.costId && dueOn === shortfall.dueOn,
    );
    const earlier =
      index > 0
        ? horizon.costs.find(({ id }) => id === plan.covers[index - 1].costId)
        : undefined;
    if (shortfall.availableCents === 0 && earlier) {
      return HORIZON_WORDS.shortAfter(cost.name, earlier.name);
    }
    return HORIZON_WORDS.shortBody(
      cost.name,
      formatCents(shortfall.paymentCents),
      formatCents(shortfall.availableCents),
      index > 0,
      isRange ? RANGE_END_WORDS[getRangeEnd(stance, 'expense')] : null,
    );
  };
  const nextYear = new Date().getUTCFullYear() + 1;
  const when = (
    horizon.happensUntil === null
      ? formatDateOrdinalUTC(horizon.happensOn)
      : formatDateRangeOrdinalUTC(horizon.happensOn, horizon.happensUntil)
  )
    .replace(/,\u00A0(\d{4})/g, (match, year: string) =>
      Number(year) <= nextYear ? '' : match,
    )
    .replace(/ /g, '\u00A0');
  const isPlannedUpTo =
    isPlannedRange && getRangeEnd(stance, 'expense') === 'high';
  const overCents = Math.min(
    figures.fromFreeCents,
    Math.max(0, figures.spentCents - figures.setAsideCents),
  );
  const getHeadFact = () => {
    const parts = [
      figures.setAsideCents === 0 && !isHidden
        ? null
        : HORIZON_WORDS.leftFact(
            formatCents(figures.setAsideCents),
            formatCents(figures.spentCents),
          ),
      overCents > 0 ? HORIZON_WORDS.overFact(formatCents(overCents)) : null,
      comingPuts.length > 0
        ? HORIZON_WORDS.putPayFact(comingPuts.join(', '))
        : null,
    ].filter((part) => part !== null);
    return [...(parts.length > 1 ? [] : [when]), ...parts].join(' \u00B7 ');
  };
  const costsTotal =
    horizon.costs.length === 0
      ? null
      : HORIZON_WORDS.costsTotal(
          formatCentsShort(isPlannedUpTo ? plannedHighCents : plannedCents),
          isPlannedUpTo,
          hasRepeats,
        );
  const getCostLead = (cost: HorizonCost) => {
    if (isHidden || cost.isOutside) return null;
    const cover = plan.covers.find(({ costId }) => costId === cost.id);
    if (!cover) return null;
    if (cover.coveredCents >= cover.totalCents)
      return HORIZON_WORDS.costSetAside;
    if (cover.coveredCents > 0)
      return HORIZON_WORDS.costSetAsidePart(
        formatCentsShort(cover.coveredCents),
      );
    const rest = getEffectiveRest(horizon);
    if (rest.kind === 'pays') return HORIZON_WORDS.costFromPays;
    if (rest.kind !== 'onePay') return null;
    const picked = comingDays.find(({ dayKey }) => dayKey === rest.dayKey);
    return picked
      ? HORIZON_WORDS.costFromOnePay(formatDateOrdinalUTC(picked.on))
      : HORIZON_WORDS.costFromPays;
  };
  const openCost = horizon.costs.find(({ id }) => id === costId);
  const bodyRef = useRef<HTMLDivElement>(null);
  const viewKey = [
    view,
    costId,
    costEdit === null,
    addState === null,
    isTakingFromPays,
    putting === null,
    covering === null,
  ].join();
  // A view swapped in starts at the top, so its back chip is never left under the sticky title.
  useEffect(() => {
    const isScroller = (node: HTMLElement) =>
      /auto|scroll/.test(getComputedStyle(node).overflowY) &&
      node.scrollHeight > node.clientHeight;
    for (
      let node = bodyRef.current?.parentElement;
      node;
      node = node.parentElement
    ) {
      if (isScroller(node)) {
        node.scrollTop = 0;
        return;
      }
    }
  }, [viewKey]);
  const payments = costPayments[itemId] ?? [];
  const getPaid = (costId: string) => {
    const paidEntries = payments.flatMap((payment) =>
      payment.costId === costId && payment.paid ? [payment.paid] : [],
    );
    const parts = paidEntries.filter(({ isPart }) => isPart);
    const isOnce =
      horizon.costs.find(({ id }) => id === costId)?.schedule.kind === 'once';
    const latest = paidEntries.reduce<CostPaidEntry | null>(
      (best, entry) => (best && best.paidOn >= entry.paidOn ? best : entry),
      null,
    );
    if (!latest) return null;
    const entry =
      latest.mark === 'purchase'
        ? getPurchaseMarkFigures(
            latest,
            purchases.find(({ id }) => id === latest.purchaseId) ?? null,
            balances.costFromFreeByItem[itemId] ?? 0,
          )
        : latest;
    const isSettled = !payments.some(
      (payment) => payment.costId === costId && payment.paid === null,
    );
    const paidOn = formatDateOrdinalUTC(entry.paidOn);
    const partsCents = parts.reduce((sum, part) => sum + part.amountCents, 0);
    const amountCents =
      isOnce && parts.length > 0
        ? paidEntries.reduce((sum, paid) => sum + paid.amountCents, 0)
        : entry.amountCents;
    const getLine = () => {
      if (latest.mark === 'outside')
        return COST_PAID_WORDS.paidOutsideRow(paidOn);
      if (!isSettled && parts.length > 0)
        return COST_PAID_WORDS.partsRow(formatCents(partsCents));
      // A settled row's figure is already what it came to.
      return isSettled
        ? COST_PAID_WORDS.paidHead(paidOn)
        : COST_PAID_WORDS.paidRow(paidOn, formatCents(entry.amountCents));
    };
    return {
      line: getLine(),
      amountCents,
      isSettled,
      isPartial: !isSettled && parts.length > 0 && latest.mark !== 'outside',
    };
  };
  const outsideToMark = horizon.costs.flatMap((cost) => {
    const payment = payments.find(
      ({ costId, paid }) => costId === cost.id && paid === null,
    );
    return cost.isOutside && payment ? [{ cost, payment }] : [];
  });
  const costs = [...horizon.costs].sort(
    (a, b) => (a.schedule.anchor ?? 0) - (b.schedule.anchor ?? 0),
  );

  const doneOn = formatDateOrdinalUTC(horizon.stateOn ?? horizon.happensOn);
  const sent = horizon.stateMoney;
  const sentPlace =
    sent?.kind === 'place'
      ? ([...envelopes, ...goals].find(({ item }) => item.id === sent.toId)
          ?.version.payload.name ?? HORIZON_END_WORDS.anotherPlace)
      : null;
  const getSentLine = () => {
    if (sent === null || sent.kind === 'held') return null;
    const money = formatCents(sent.cents);
    return sent.kind === 'free'
      ? HORIZON_END_WORDS.wentToFree(money, horizon.state === 'calledOff')
      : HORIZON_END_WORDS.wentToPlace(
          money,
          sentPlace ?? HORIZON_END_WORDS.anotherPlace,
          horizon.state === 'calledOff',
        );
  };
  const sentLine = getSentLine();
  const isNothingPaid = figures.spentCents <= 0 && !isHidden;
  const getHeroLabel = () => {
    if (isNothingPaid) {
      return horizon.state === 'calledOff' && outsidePaidCents > 0
        ? HORIZON_END_WORDS.nothingPaidFrom(horizon.name)
        : HORIZON_END_WORDS.nothingPaid;
    }
    return horizon.state === 'calledOff'
      ? HORIZON_END_WORDS.paidBeforeCallOff
      : HORIZON_END_WORDS.spent;
  };
  const endlessIds = new Set(listEndlessCosts(horizon).map(({ id }) => id));
  const stillOpen = listOpenCosts(horizon, today, stance, paid);
  const waitingOn = stillOpen.filter(({ id }) => !endlessIds.has(id));
  const isFinishWaiting =
    stage === 'open' &&
    waitingOn.length > 0 &&
    (horizon.happensUntil ?? horizon.happensOn) < today;
  const endlessBlock =
    stage === 'open' &&
    stillOpen.length > 0 &&
    stillOpen.every(({ id }) => endlessIds.has(id))
      ? stillOpen[0]
      : null;

  const release = async () => {
    if (!user || isReleasing) return;
    if (!navigator.onLine) {
      addToast({ title: HORIZON_END_WORDS.offline, type: 'error' });
      return;
    }
    setIsReleasing(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const getFound = () =>
        selectAllHorizonItems(store.getState(), todayAsUtcDate()).find(
          ({ item }) => item.id === itemId,
        )?.version;
      const found = getFound();
      const written = found
        ? await releaseHorizonHeld(user.uid, encryption, {
            itemId,
            horizon: found.payload,
            baseVersionId: found.id,
            today: todayAsUtcDate(),
            leftCents: Math.max(
              0,
              selectBalances(store.getState()).assignedByItem[itemId] ?? 0,
            ),
          })
        : null;
      if (written === null) {
        addToast({ title: HORIZON_END_WORDS.alreadyDone, type: 'error' });
        return;
      }
      const money = formatCents(written.move?.cents ?? 0);
      addToast({
        title: mask(HORIZON_END_WORDS.releasedAmount(money, horizon.name)),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: HORIZON_END_WORDS.undo,
          onClick: () => {
            if (getFound()?.id !== written.versionId) {
              addToast({
                title: HORIZON_END_WORDS.changedSince,
                type: 'error',
              });
              return;
            }
            void undoHorizonState(
              user.uid,
              encryption,
              written,
              HORIZON_END_WORDS.undoReleaseSummary(horizon.name, money),
              todayAsUtcDate(),
              {
                cents: selectHeldBy(store.getState(), null),
                name: HORIZON_END_WORDS.freeTitle,
              },
            )
              .then((isUndone) => {
                addToast(
                  isUndone
                    ? {
                        title: mask(
                          HORIZON_END_WORDS.releaseUndone(money, horizon.name),
                        ),
                        type: 'success',
                      }
                    : { title: HORIZON_END_WORDS.changedSince, type: 'error' },
                );
              })
              .catch((undoError: unknown) =>
                addToast({
                  title: HORIZON_END_WORDS.releaseFailed(horizon.name),
                  description: getErrorMessage(
                    undoError,
                    HORIZON_END_WORDS.failed,
                  ),
                  type: 'error',
                }),
              );
          },
        },
      });
    } catch (releaseError) {
      addToast({
        title: HORIZON_END_WORDS.releaseFailed(horizon.name),
        description: getErrorMessage(releaseError, HORIZON_END_WORDS.failed),
        type: 'error',
      });
    } finally {
      setIsReleasing(false);
    }
  };

  const getItemName = (id: string) => {
    const latest = [...versions]
      .filter((version) => version.itemId === id)
      .sort((a, b) => b.createdAt - a.createdAt)[0];
    return latest && 'name' in latest.payload ? latest.payload.name : '';
  };
  const items = useAppSelector((state) => state.runway.items);
  const findComing = (link: { changeId: string; itemId: string }) =>
    listItemChanges(
      versions,
      items.find(({ id }) => id === link.itemId) ?? null,
      link.itemId,
      today,
      () => true,
    ).find(
      (change) =>
        !change.isReturn && getChangeRef(change).changeId === link.changeId,
    ) ?? null;
  const linkLines = sortLinksByDate(horizon.links, versions, ends).flatMap(
    (link) => {
      const span = getLinkSpan(versions, link, stops, ends);
      if (!span) return [];
      const getDifference = () => {
        if (span.kind === 'stop') return HORIZON_WORDS.linkEnds;
        const text = span.before
          ? describeChange(
              span.before.payload as ItemPayload,
              span.version.payload as ItemPayload,
              getCardNamer(allCards),
            ).replace(/ to /g, ' → ')
          : '';
        return text === '' && span.kind === 'start'
          ? HORIZON_WORDS.linkStarts
          : text;
      };
      const difference = getDifference();
      const isHappened = hasLinkHappened(span, today);
      const getWhen = () => {
        if (!span.isLive) return HORIZON_WORDS.changeNoLonger;
        return isHappened
          ? HORIZON_WORDS.changeHappened(
              formatDateOrdinalUTC(getLinkDoneOn(span)),
            )
          : HORIZON_WORDS.changeFrom(formatDateOrdinalUTC(span.startsOn));
      };
      const when = getWhen();
      const coming = span.isLive ? findComing(link) : null;
      return [
        {
          link,
          isLive: span.isLive,
          coming,
          itemName: getItemName(link.itemId),
          line: coming
            ? describeChangeLine(coming, getCardNamer(allCards))
            : HORIZON_WORDS.changeLine(
                getItemName(link.itemId),
                difference,
                when,
              ),
        },
      ];
    },
  );
  const liveCount = linkLines.filter(({ isLive }) => isLive).length;
  const unlinking = linkLines.find(({ link }) => link.changeId === unlinkId);
  const unlinkChange = async () => {
    if (!user || isUnlinking || !unlinking) return;
    setIsUnlinking(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const found = selectAllHorizonItems(
        store.getState(),
        todayAsUtcDate(),
      ).find(({ item }) => item.id === itemId)?.version;
      const isWritten =
        found !== undefined &&
        (await setHorizonStateWith(user.uid, encryption, {
          versionId: getNextVersionId(found.id),
          itemId,
          horizon: removeLink(found.payload, unlinking.link.changeId),
          summary: PART_OF_WORDS.unlinkedLine(unlinking.itemName, horizon.name),
          note: null,
          on: todayAsUtcDate(),
          move: null,
        }));
      if (!isWritten) {
        addToast({ title: HORIZON_END_WORDS.changedSince, type: 'error' });
        return;
      }
      setUnlinkId(null);
    } catch (unlinkError) {
      addToast({
        title: HORIZON_WORDS.unlinkFailed,
        description: getErrorMessage(unlinkError, ''),
        type: 'error',
      });
    } finally {
      setIsUnlinking(false);
    }
  };
  const linkedGoal =
    horizon.goalId === null
      ? undefined
      : goals.find(({ item }) => item.id === horizon.goalId);
  const goalBlock = linkedGoal && (
    <div className='space-y-2'>
      <p className='text-muted-foreground text-sm font-medium'>
        {HORIZON_PLAN_WORDS.savingForCaption}
      </p>
      <ActionGroup>
        <ActionRow
          isGrouped
          hasChevron
          icon={<Target />}
          label={mask(
            HORIZON_PLAN_WORDS.savingForLine(
              linkedGoal.version.payload.name,
              formatCents(
                Math.max(0, balances.assignedByItem[linkedGoal.item.id] ?? 0),
              ),
              formatCents(linkedGoal.version.payload.targetCents),
            ),
          )}
          onClick={() =>
            afterBackLayersClose(
              () => void showOnPlan('goals', { itemId: linkedGoal.item.id }),
            )
          }
        />
      </ActionGroup>
    </div>
  );
  const isChangesOnly = horizon.costs.length === 0;
  const holderId = getHolderById(openAccounts)[itemId] ?? null;
  const keptInAccount =
    openAccounts.find(
      (account) =>
        account.id === getKeptInAccountId(itemId, openAccounts, mainAccountId),
    ) ?? null;
  const isKeptInShown =
    !isDone &&
    !isChangesOnly &&
    (horizon.goalId === null ||
      holderId !== null ||
      isHidden ||
      (balances.assignedByItem[itemId] ?? 0) > 0) &&
    openAccounts.length > 0;
  const getKeptInSubtitle = () => {
    if (keptInAccount === null) return ACCOUNT_WORDS.keptInNoneSub;
    if (holderId !== null)
      return ACCOUNT_WORDS.keptInSetAside(
        mask(formatCents(Math.max(0, balances.assignedByItem[itemId] ?? 0))),
      );
    return openAccounts.length >= 2
      ? ACCOUNT_WORDS.keptInForNow(keptInAccount.name)
      : ACCOUNT_WORDS.keptInMain;
  };
  const changesBlock =
    linkLines.length === 0 && horizon.state !== 'open' ? null : (
      <div className='space-y-2'>
        {linkLines.length > 0 && (
          <>
            <p className='text-muted-foreground text-sm font-medium'>
              {HORIZON_WORDS.changesCaption}
            </p>
            <ActionGroup>
              {linkLines.map(({ link, line, itemName, coming }) => (
                <ActionRow
                  key={link.changeId}
                  isGrouped
                  hasChevron={horizon.state === 'open'}
                  icon={<ItemMark itemId={link.itemId} name={itemName} />}
                  label={mask(line)}
                  onClick={() =>
                    coming && horizon.state === 'open'
                      ? setOpenedChange(coming)
                      : horizon.state === 'open'
                        ? setUnlinkId(link.changeId)
                        : undefined
                  }
                />
              ))}
            </ActionGroup>
          </>
        )}
        {horizon.state === 'open' && (
          <Button
            type='button'
            variant='secondary'
            className='w-full'
            onClick={() => setView('planChange')}
          >
            {HORIZON_WORDS.planChange}
          </Button>
        )}
      </div>
    );

  if (creating) {
    return (
      <NewItemForm
        kind={creating.kind}
        eventId={itemId}
        startsOn={creating.startsOn}
        onClose={() => {
          setCreating(null);
          setLastNew(null);
          setView('main');
        }}
        onCancel={() => {
          setLastNew(creating);
          setCreating(null);
        }}
      />
    );
  }
  if (addState === 'form') {
    return (
      <CostForm
        itemName={horizon.name}
        itemPriority={horizon.priority}
        happensOn={horizon.happensOn}
        takenNames={horizon.costs.map(({ name }) => name)}
        onSave={setAddState}
        onClose={() => setAddState(null)}
      />
    );
  }
  if (openCost && costEdit === 'form') {
    return (
      <CostForm
        isAmountFixed
        itemName={horizon.name}
        itemPriority={horizon.priority}
        happensOn={horizon.happensOn}
        cost={openCost}
        isDayKept={(paid ?? []).some(({ costId }) => costId === openCost.id)}
        takenNames={horizon.costs
          .filter(({ id }) => id !== openCost.id)
          .map(({ name }) => name)}
        onSave={setCostEdit}
        onClose={() => setCostEdit(null)}
      />
    );
  }

  const openedLive =
    openedChange === null
      ? null
      : findComing({
          changeId: getChangeRef(openedChange).changeId,
          itemId: openedChange.itemId,
        });

  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={requestClose}
      title={horizon.name}
      actions={<ValuesEyeButton />}
    >
      <div ref={bodyRef} className='contents' />
      {openedLive ? (
        <ChangeSheetView
          change={openedLive}
          today={today}
          isFromEvent
          onBack={() => setOpenedChange(null)}
        />
      ) : view === 'finish' || view === 'callOff' ? (
        <HorizonEndView
          itemId={itemId}
          horizon={horizon}
          mode={view}
          today={today}
          stance={stance}
          onBack={() => setView('main')}
          onClose={onClose}
          closeRef={viewCloseRef}
        />
      ) : view === 'bringBack' ? (
        <HorizonBringBackView
          itemId={itemId}
          horizon={horizon}
          today={today}
          stance={stance}
          onBack={() => setView('main')}
          onClose={() => {
            setCostId(null);
            setView('main');
          }}
        />
      ) : view === 'planChange' ? (
        <PlanChangePickerView
          eventId={itemId}
          today={today}
          resume={lastNew}
          onBack={() => {
            setLastNew(null);
            setView('main');
          }}
          onStartNew={(kind, startsOn) => setCreating({ kind, startsOn })}
        />
      ) : view === 'change' ? (
        <HorizonChangeForm
          itemId={itemId}
          horizon={horizon}
          today={today}
          onBack={() => setView('main')}
          onDone={() => setView('main')}
          onClose={onClose}
          closeRef={viewCloseRef}
        />
      ) : view === 'convert' ? (
        <ConvertItemView
          itemId={itemId}
          source={{
            kind: 'horizon',
            payload: horizon,
            totalCents: plannedCents,
          }}
          to='goal'
          heldCents={Math.max(0, balances.assignedByItem[itemId] ?? 0)}
          isPinned={false}
          plannedCount={0}
          today={today}
          onBack={() => setView('main')}
          onClose={onClose}
          onSetHeld={() => setView('main')}
          closeRef={viewCloseRef}
        />
      ) : view === 'heldIn' ? (
        <HorizonHeldInView
          itemId={itemId}
          name={horizon.name}
          onBack={() => setView('main')}
        />
      ) : view === 'history' ? (
        <div className='flex flex-1 flex-col gap-4'>
          <BackHeading
            onBack={() => setView('main')}
            title={ITEM_VIEW_WORDS.historyTitle}
          />
          <ItemHistoryView itemId={itemId} />
        </div>
      ) : openCost && costEdit !== null && costEdit !== 'form' ? (
        <HorizonChangeView
          itemId={itemId}
          backLabel={openCost.name}
          title={HORIZON_WORDS.changeCost(openCost.name)}
          current={horizon}
          candidate={changeCost(horizon, openCost.id, costEdit)}
          blocker={null}
          reasonChips={CHANGE_REASON_CHIPS.horizon}
          onBack={() => setCostEdit(null)}
          onDone={() => setCostEdit(null)}
          onClose={onClose}
          closeRef={viewCloseRef}
        />
      ) : openCost ? (
        <CostSheet
          itemId={itemId}
          horizon={horizon}
          cost={openCost}
          today={today}
          stance={stance}
          backLabel={returnLabel}
          onBack={() => {
            if (returnLabel !== null) {
              onClose();
              return;
            }
            setCostId(null);
            setCostEdit(null);
          }}
          onChange={() => setCostEdit('form')}
          onCallOff={() => setView('callOff')}
          onBringBack={() => setView('bringBack')}
          onClose={onClose}
          closeRef={viewCloseRef}
        />
      ) : addState !== null ? (
        <HorizonChangeView
          itemId={itemId}
          backLabel={horizon.name}
          title={HORIZON_WORDS.add(addState.name)}
          current={horizon}
          candidate={{ ...horizon, costs: [...horizon.costs, addState] }}
          blocker={
            horizon.costs.length >= MAX_HORIZON_COSTS
              ? HORIZON_WORDS.maxCosts(MAX_HORIZON_COSTS)
              : null
          }
          reasonChips={CHANGE_REASON_CHIPS.horizon}
          onBack={() => setAddState(null)}
          onDone={() => setAddState(null)}
          onClose={onClose}
          closeRef={viewCloseRef}
        />
      ) : isTakingFromPays ? (
        <TakeFromPaysView
          itemId={itemId}
          horizon={horizon}
          today={today}
          shortCents={notice?.shortCents ?? null}
          onBack={() => setIsTakingFromPays(false)}
          onClose={onClose}
          closeRef={viewCloseRef}
        />
      ) : covering !== null ? (
        <CoverFromSheet
          host={{ onClose, closeRef: viewCloseRef }}
          target={{ id: itemId, name: horizon.name, cents: covering }}
          onClose={() => setCovering(null)}
        />
      ) : putting ? (
        <PutTowardView
          itemId={itemId}
          name={horizon.name}
          today={today}
          initialCents={putting.initialCents}
          onBack={() => setPutting(null)}
          onClose={onClose}
          closeRef={viewCloseRef}
        />
      ) : isDone ? (
        <div className='flex flex-1 flex-col gap-4'>
          <SheetHead
            label={getHeroLabel()}
            figure={isNothingPaid ? undefined : formatCents(figures.spentCents)}
            fact={
              horizon.state === 'calledOff'
                ? HORIZON_END_WORDS.calledOffOn(doneOn)
                : HORIZON_END_WORDS.doneOn(doneOn)
            }
          />
          <div className='text-muted-foreground space-y-0.5 text-sm'>
            {sentLine && (
              <p>
                <MaskedText>{sentLine}</MaskedText>
              </p>
            )}
            {figures.leftCents > 0 && (
              <p>
                <MaskedText>
                  {HORIZON_END_WORDS.stillHeld(formatCents(figures.leftCents))}
                </MaskedText>
              </p>
            )}
          </div>
          {goalBlock}
          {changesBlock}
          {!isChangesOnly && (
            <div className='space-y-2'>
              <p className='text-muted-foreground text-sm font-medium'>
                {HORIZON_WORDS.costsCaption}
              </p>
              <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                {costs.map((cost) => {
                  const costPaid = getPaid(cost.id);
                  return (
                    <CostRow
                      key={cost.id}
                      cost={cost}
                      paid={costPaid}
                      stoppedNote={
                        costPaid === null && cost.becameBillId === null
                          ? HORIZON_END_WORDS.stopped
                          : getStoppedBillNote(cost)
                      }
                      onOpen={() => {
                        if (
                          cost.becameBillId !== null &&
                          !stoppedBills[cost.becameBillId]
                        ) {
                          const billId = cost.becameBillId;
                          afterBackLayersClose(
                            () =>
                              void showOnPlan('bills', {
                                itemId: billId,
                                returnTo: 'horizon',
                              }),
                          );
                          return;
                        }
                        setCostId(cost.id);
                        setCostEdit(null);
                      }}
                    />
                  );
                })}
              </ul>
            </div>
          )}
          <ActionGroup isRoomy>
            <ActionRow
              isGrouped
              isRoomy
              hasChevron
              icon={<RotateCcw />}
              label={HORIZON_END_WORDS.bringBackRow}
              subtitle={HORIZON_END_WORDS.bringBackSub}
              onClick={() => setView('bringBack')}
            />
            {figures.leftCents > 0 && (
              <ActionRow
                isGrouped
                isRoomy
                icon={<Unlock />}
                label={mask(
                  HORIZON_END_WORDS.release(formatCents(figures.leftCents)),
                )}
                isDisabled={isReleasing}
                onClick={() => void release()}
              />
            )}
            <ActionRow
              isGrouped
              isRoomy
              hasChevron
              icon={<History />}
              label={ITEM_SHEET_WORDS.history}
              onClick={() => setView('history')}
            />
          </ActionGroup>
        </div>
      ) : (
        <div className='flex flex-1 flex-col gap-4 [&_.form-footer]:mt-auto'>
          {endlessBlock && (
            <InlineNotice tone='info'>
              <p>{HORIZON_END_WORDS.endless(endlessBlock.name)}</p>
            </InlineNotice>
          )}
          {stage === 'readyToFinish' && (
            <InlineNotice tone='success'>
              {HORIZON_END_WORDS.readyTitle}
            </InlineNotice>
          )}
          {isChangesOnly ? (
            <SheetHead
              label={
                liveCount === 0
                  ? HORIZON_WORDS.noChangesYet
                  : HORIZON_WORDS.changesCount(liveCount)
              }
              fact={when}
            />
          ) : (
            <SheetHead
              label={HORIZON_WORDS.left}
              figure={formatCents(figures.leftCents)}
              fact={getHeadFact()}
            />
          )}
          {notice && noticeDueOn !== undefined && (
            <InlineNotice
              tone='warning'
              title={
                <MaskedText>
                  {HORIZON_WORDS.shortTitle(
                    formatCents(notice.shortCents),
                    formatDateOrdinalUTC(noticeDueOn),
                    shortfall &&
                      shortfall.totalShortCents > shortfall.shortCents
                      ? formatCents(
                          shortfall.totalShortCents - shortfall.shortCents,
                        )
                      : null,
                  )}
                </MaskedText>
              }
            >
              <p>
                <MaskedText>
                  {shortfall
                    ? getShortBody()
                    : HORIZON_WORDS.shortPays(horizon.name)}
                </MaskedText>
              </p>
              <div className='mt-2 flex flex-wrap gap-2'>
                {hasSpare && (
                  <Button
                    type='button'
                    size='sm'
                    className={NOTICE_ACTION_CLASSES.warning}
                    onClick={() => setCovering(notice.shortCents)}
                  >
                    {COVER_FROM_WORDS.cover}
                  </Button>
                )}
                <Button
                  type='button'
                  size='sm'
                  variant={hasSpare ? 'tertiary' : undefined}
                  className={
                    hasSpare
                      ? NOTICE_QUIET_CLASSES.warning
                      : NOTICE_ACTION_CLASSES.warning
                  }
                  onClick={() =>
                    setPutting({ initialCents: notice.shortCents })
                  }
                >
                  {HORIZON_WORDS.putMore}
                </Button>
                {getEffectiveRest(horizon).kind === 'later' && (
                  <Button
                    type='button'
                    variant='tertiary'
                    size='sm'
                    className={NOTICE_QUIET_CLASSES.warning}
                    onClick={() => setIsTakingFromPays(true)}
                  >
                    {HORIZON_WORDS.takeFromPays}
                  </Button>
                )}
              </div>
            </InlineNotice>
          )}
          {frontedShort && !shortfall && (
            <InlineNotice tone='warning'>
              <p>
                {FIX_WORDS.frontedSummary(
                  frontedShort.name,
                  formatDateOrdinalUTC(frontedShort.dueOn),
                  formatDateOrdinalUTC(frontedShort.payOn),
                )}
              </p>
            </InlineNotice>
          )}
          <div className='space-y-2'>
            {!isChangesOnly && (
              <>
                <div className='text-muted-foreground flex items-baseline justify-between gap-3 text-sm font-medium'>
                  <p>{HORIZON_WORDS.costsCaption}</p>
                  {costsTotal !== null && (
                    <p className='text-right'>
                      <MaskedText>{costsTotal}</MaskedText>
                    </p>
                  )}
                </div>
                <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                  {costs.map((cost) => {
                    const costPaid = getPaid(cost.id);
                    return (
                      <CostRow
                        key={cost.id}
                        cost={cost}
                        paid={costPaid}
                        stoppedNote={getStoppedBillNote(cost)}
                        lead={
                          costPaid?.isSettled || costPaid?.isPartial
                            ? null
                            : getCostLead(cost)
                        }
                        badge={
                          cost.priority !== null &&
                          cost.priority !== horizon.priority
                            ? cost.priority
                            : null
                        }
                        isFaded={
                          !isCountedAt(
                            getCostPriority(cost, horizon.priority),
                            dial,
                          )
                        }
                        onOpen={() => {
                          if (
                            cost.becameBillId !== null &&
                            !stoppedBills[cost.becameBillId]
                          ) {
                            const billId = cost.becameBillId;
                            afterBackLayersClose(
                              () =>
                                void showOnPlan('bills', {
                                  itemId: billId,
                                  returnTo: 'horizon',
                                }),
                            );
                            return;
                          }
                          setCostId(cost.id);
                          setCostEdit(null);
                        }}
                      />
                    );
                  })}
                </ul>
              </>
            )}
            {horizon.costs.length >= MAX_HORIZON_COSTS ? (
              <LockedButton
                label={HORIZON_WORDS.addCost}
                title={HORIZON_WORDS.maxCostsTitle}
              >
                <p>{HORIZON_WORDS.maxCosts(MAX_HORIZON_COSTS)}</p>
              </LockedButton>
            ) : (
              <Button
                type='button'
                variant='secondary'
                onClick={() => setAddState('form')}
              >
                {HORIZON_WORDS.addCost}
              </Button>
            )}
            {outsideToMark.length > 0 && (
              <ActionGroup isRoomy>
                {outsideToMark.map(({ cost, payment }) => (
                  <MarkOutsideCostRow
                    key={cost.id}
                    itemId={itemId}
                    itemName={horizon.name}
                    cost={cost}
                    payment={payment}
                  />
                ))}
              </ActionGroup>
            )}
          </div>
          {goalBlock}
          {changesBlock}
          <ActionGroup isRoomy>
            {!notice && !isChangesOnly && (
              <ActionRow
                isGrouped
                isRoomy
                hasChevron
                icon={<HandCoins />}
                label={HORIZON_WORDS.putMore}
                onClick={() => setPutting({ initialCents: null })}
              />
            )}
            {isKeptInShown && (
              <ActionRow
                isGrouped
                isRoomy
                hasChevron
                icon={
                  keptInAccount ? (
                    <BankDot
                      name={keptInAccount.institution}
                      linkId={keptInAccount.linkId}
                    />
                  ) : (
                    <Wallet />
                  )
                }
                label={
                  keptInAccount
                    ? ACCOUNT_WORDS.keptIn(keptInAccount.name)
                    : ACCOUNT_WORDS.keptInLabel
                }
                subtitle={getKeptInSubtitle()}
                onClick={
                  keptInAccount === null || holderId === null
                    ? () => setView('heldIn')
                    : () => setIsChoosingKept(true)
                }
              />
            )}
            <ActionRow
              isGrouped
              isRoomy
              hasChevron
              icon={<Pencil />}
              label={HORIZON_WORDS.changeItem}
              onClick={() => setView('change')}
            />
            {convertBlock === null ? (
              <ActionRow
                isGrouped
                isRoomy
                hasChevron
                icon={<Shuffle />}
                label={CONVERT_WORDS.toGoal}
                subtitle={CONVERT_WORDS.toGoalSub}
                onClick={() => setView('convert')}
              />
            ) : (
              convertBlock !== 'notOpen' && (
                <ConvertLockRow
                  isRoomy
                  label={CONVERT_WORDS.toGoal}
                  reason={getEventLockReason(convertBlock)}
                />
              )
            )}
            <ActionRow
              isGrouped
              isRoomy
              hasChevron
              icon={<Ban />}
              label={HORIZON_END_WORDS.callOffRow}
              subtitle={HORIZON_END_WORDS.callOffRowSub}
              onClick={() => setView('callOff')}
            />
            <ActionRow
              isGrouped
              isRoomy
              hasChevron
              icon={<History />}
              label={ITEM_SHEET_WORDS.history}
              onClick={() => setView('history')}
            />
          </ActionGroup>
          {stage === 'readyToFinish' && (
            <ModalFooterActions
              rightActions={
                <Button type='button' onClick={() => setView('finish')}>
                  {HORIZON_END_WORDS.finishLabel(horizon.name)}
                </Button>
              }
            />
          )}
          {isFinishWaiting && (
            <ModalFooterActions
              rightActions={
                <LockedButton
                  label={HORIZON_END_WORDS.finishLabel(horizon.name)}
                  title={HORIZON_END_WORDS.finishLockedTitle(horizon.name)}
                >
                  <p>
                    {HORIZON_END_WORDS.finishWaits(
                      waitingOn.slice(0, 2).map(({ name }) => name),
                      Math.max(0, waitingOn.length - 2),
                    )}
                  </p>
                </LockedButton>
              }
            />
          )}
        </div>
      )}
      {isChoosingKept && keptInAccount && (
        <ChoiceTilesSheet
          title={ACCOUNT_WORDS.keptInChoiceTitle(horizon.name)}
          onClose={() => setIsChoosingKept(false)}
          choices={[
            {
              key: 'see',
              icon: <Landmark />,
              label: ACCOUNT_WORDS.keptInSee(keptInAccount.name),
              subtitle: ACCOUNT_WORDS.keptInSeeSub,
              onPick: () => {
                setIsChoosingKept(false);
                setOpenedAccount({ accountId: keptInAccount.id, view: 'menu' });
              },
            },
            {
              key: 'choose',
              icon: <Wallet />,
              label: ACCOUNT_WORDS.keptInChoose,
              subtitle: ACCOUNT_WORDS.keptInChooseSub,
              onPick: () => {
                setIsChoosingKept(false);
                setView('heldIn');
              },
            },
          ]}
        />
      )}
      <AccountSheets
        accounts={openAccounts}
        open={openedAccount}
        onChange={setOpenedAccount}
      />
      {unlinking && (
        <FormSheet
          isOpen
          onClose={() => setUnlinkId(null)}
          title={HORIZON_WORDS.unlinkTitle}
        >
          <div className='space-y-2 pb-4'>
            <p className='text-base font-medium'>
              <MaskedText>{unlinking.line}</MaskedText>
            </p>
            <p className='text-muted-foreground text-sm'>
              {HORIZON_WORDS.unlinkNote}
            </p>
          </div>
          <ModalFooterActions
            cancelAction={
              <Button
                type='button'
                variant='secondary'
                disabled={isUnlinking}
                onClick={() => setUnlinkId(null)}
              >
                Cancel
              </Button>
            }
            rightActions={
              <Button
                type='button'
                loading={isUnlinking}
                disabled={isUnlinking}
                onClick={() => void unlinkChange()}
              >
                <Unlink className='h-4 w-4' aria-hidden='true' />
                {HORIZON_WORDS.unlinkRow(horizon.name)}
              </Button>
            }
          />
        </FormSheet>
      )}
    </FormSheet>
  );
}

export default HorizonSheet;
