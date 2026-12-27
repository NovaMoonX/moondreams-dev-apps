import PutOffRow from '@apps/runway/components/PutOffRow';
import { canPutOff } from '@apps/runway/utils/putOff';
import {
  Fragment,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  Archive,
  Bell,
  CalendarClock,
  CalendarPlus,
  CalendarOff,
  Calculator,
  Check,
  Ellipsis,
  TriangleAlert,
  FolderOpen,
  ListChecks,
  HandCoins,
  ArrowLeftRight,
  Scale,
  History,
  Landmark,
  Link2,
  Pause,
  Pencil,
  Pin,
  Coins,
  PinOff,
  Play,
  Plus,
  ReceiptText,
  Route,
  Ruler,
  Shuffle,
  ShoppingBag,
  Undo2,
  Unlink,
  Waves,
  Wallet,
  X,
} from 'lucide-react';

import ActionTiles, { type ActionTile } from '@/components/ActionTiles';
import ChoiceTilesSheet from '@/components/ChoiceTilesSheet';
import BankDot from '@apps/runway/components/BankDot';
import FromSpendView from '@apps/runway/components/FromSpendView';
import { useFromSpendCandidates } from '@apps/runway/hooks/useFromSpendCandidates';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';

import ActionGroup from '@/components/ActionGroup';
import ActionRow from '@/components/ActionRow';
import BehindTheScenesRow from '@/components/debug/BehindTheScenesRow';
import RawDataSheet from '@/components/debug/RawDataSheet';
import BackHeading from '@/components/BackHeading';
import BackLink from '@/components/BackLink';
import HomePinsList from '@apps/runway/components/HomePinsList';
import { useHomePins } from '@apps/runway/hooks/useHomePins';
import FoldedDateField from '@/components/FoldedDateField';
import PartOfPicker from '@apps/runway/components/PartOfPicker';
import ChangeSheetView from '@apps/runway/components/ChangeSheetView';
import ComingChangesList from '@apps/runway/components/ComingChangesList';
import ComingChangesRow from '@apps/runway/components/ComingChangesRow';
import PlanAheadView, {
  type PlanAheadChoice,
} from '@apps/runway/components/PlanAheadView';
import { getEventLink } from '@apps/runway/utils/eventLink';
import RevealChip from '@/components/RevealChip';
import FormSheet from '@/components/FormSheet';
import PickOrCreate, { NEW_CHOICE } from '@/components/forms/PickOrCreate';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import ModalFooterActions from '@/components/ModalFooterActions';
import NoteTextField from '@/components/NoteTextField';
import { PillGroup } from '@/components/PillGroup';
import SuggestionChips from '@/components/SuggestionChips';
import { useAuth } from '@/hooks/useAuth';
import { store, useAppSelector } from '@/store';
import { toDateInputValue } from '@/utils/dateInputUtils';
import { fromDateInputValue } from '@/utils/dateInputUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import AddHereDoor from '@apps/runway/components/AddHereDoor';
import AccountPicker from '@apps/runway/components/AccountPicker';
import ChangeSteps from '@apps/runway/components/ChangeSteps';
import HorizonPlanView from '@apps/runway/components/HorizonPlanView';
import HorizonUnlinkView from '@apps/runway/components/HorizonUnlinkView';
import HorizonForm, { type HorizonSeed } from '@apps/runway/forms/HorizonForm';
import AutoAmountSheet from '@apps/runway/components/AutoAmountSheet';
import ChargePickerView from '@apps/runway/components/ChargePickerView';
import PaidAmountSheet from '@apps/runway/components/PaidAmountSheet';
import { toBillAmountPayment } from '@apps/runway/hooks/paidAmountPayment';
import {
  ActionSection,
  ActionTitle,
} from '@apps/runway/components/ActionSection';
import GoalBalanceView, {
  GoalBalanceDoor,
} from '@apps/runway/components/GoalBalanceView';
import ConvertItemView, {
  type ConvertSource,
} from '@apps/runway/components/ConvertItemView';
import ConvertLockRow from '@apps/runway/components/ConvertLockRow';
import MoveLeftoverView from '@apps/runway/components/MoveLeftoverView';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import CoverFromSheet from '@apps/runway/components/CoverFromSheet';
import NextFillRow from '@apps/runway/components/NextFillRow';
import BillFillRow from '@apps/runway/components/BillFillRow';
import FillLimitRow from '@apps/runway/components/FillLimitRow';
import { getRefillBelowCents } from '@apps/runway/engine/refill';
import { MaskedText } from '@apps/runway/components/MaskedText';
import BillFillView from '@apps/runway/components/BillFillView';
import {
  describePaidSources,
  getLeftOverText,
  isLeftOver,
  getBillShort,
  getFillShortCents,
  getPaymentFill,
  getPaymentStanding,
  getLateChoice,
  getOldestLate,
  isFundable,
} from '@apps/runway/utils/billFill';
import { useBillFillFacts } from '@apps/runway/hooks/useBillFillFacts';
import { usePaidFirstWords } from '@apps/runway/hooks/usePaidFirstWords';
import { useCoverPlaces } from '@apps/runway/hooks/useCoverMoves';
import { describeHourly } from '@apps/runway/utils/rangeText';
import {
  describeLateBill,
  getLateBillSplit,
  getLateDueOns,
  getLateMarked,
  getNextUnpaidDueOn,
  isLateShort,
} from '@apps/runway/utils/lateBill';
import SetHeldView from '@apps/runway/components/SetHeldView';
import StartingAmountsSheet from '@apps/runway/forms/StartingAmountsSheet';
import ItemHistoryView from '@apps/runway/components/ItemHistoryView';
import MemoriesSheet from '@apps/runway/components/MemoriesSheet';
import { CheckAmountBody } from '@apps/runway/screens/home/CheckAmountScreen';
import ItemPurchasesView from '@apps/runway/components/ItemPurchasesView';
import { useStartAgain } from '@apps/runway/hooks/useSaveRoom';
import { selectPlanPauses } from '@apps/runway/store/selectors/planRoomSelectors';
import PauseBillSheet from '@apps/runway/components/PauseBillSheet';
import PurchaseScreen from '@apps/runway/screens/spend/PurchaseScreen';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import {
  useIsChargedToAsked,
  useIsKeptInAsked,
} from '@apps/runway/hooks/useHoldsPrompt';
import KeptInMark from '@apps/runway/components/KeptInMark';
import { useShortItems } from '@apps/runway/hooks/useShortItems';
import SheetHead from '@apps/runway/components/SheetHead';
import ItemBadge from '@apps/runway/components/ItemBadge';
import EffectPreview from '@apps/runway/components/EffectPreview';
import {
  ACCOUNT_WORDS,
  ALERT_WORDS,
  AUTO_PAY_WORDS,
  BILL_SET_ASIDE_WORDS,
  BILL_WORDS,
  CARD_WORDS,
  CHANGE_WORDS,
  CHECKLIST_WORDS,
  CHECK_WORDS,
  COMING_WORDS,
  CONVERT_WORDS,
  COVER_FROM_WORDS,
  FORM_FLOW_WORDS,
  FROM_SPEND_WORDS,
  GOAL_CHART_WORDS,
  GROUP_WORDS,
  HELD_WORDS,
  HOLDS_PROMPT_WORDS,
  HOME_PIN_WORDS,
  HORIZON_PLAN_WORDS,
  HORIZON_WORDS,
  ITEM_KIND_NOUNS,
  HOW_OFTEN_WORDS,
  ITEM_QUICK_WORDS,
  PLAN_ROOM_WORDS,
  ITEM_SHEET_R2_WORDS,
  ITEM_SHEET_WORDS,
  ITEM_TILE_WORDS,
  ITEM_VIEW_WORDS,
  LATE_BILL_WORDS,
  LIFECYCLE_WORDS,
  LOOKAHEAD_MONTHS,
  MAX_CHANGE_DAYS_AHEAD,
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  MEMORY_WORDS,
  MOVE_WORDS,
  PAIRING_STOP_WORDS,
  PART_OF_WORDS,
  PRIORITY_LABELS,
  RELEASE_UNDO_WORDS,
  SHORT_WORDS,
  SPEND_WORDS,
  SPILL_WORDS,
} from '@apps/runway/constants';
import { effectiveStance, pick } from '@apps/runway/engine/stance';
import { toMonthlyRange } from '@apps/runway/engine/groups';
import { describeBillRepeat } from '@apps/runway/engine/billRepeat';
import { getChangeFigure } from '@apps/runway/utils/planChangeText';
import {
  getHolderById,
  getKeptInAccountId,
} from '@apps/runway/engine/accounts';
import AccountSheets, {
  type OpenedAccount,
} from '@apps/runway/components/AccountSheets';
import {
  findBillEvent,
  isEnvelopeFull,
  type ConvertKind,
} from '@apps/runway/engine/convertItem';
import BillEditScreen from '@apps/runway/forms/edit/BillEditScreen';
import EnvelopeEditScreen from '@apps/runway/forms/edit/EnvelopeEditScreen';
import GoalEditScreen from '@apps/runway/forms/edit/GoalEditScreen';
import { describeFundingShort } from '@apps/runway/utils/fundingText';
import { addUtcDays, addUtcMonths, DAY_MS } from '@apps/runway/engine/dates';
import type { BillPayment } from '@apps/runway/engine/demands';
import {
  applyFieldChanges,
  getVersionStretches,
  resolveCurrentOrNext,
} from '@apps/runway/engine/resolve';
import { findLinkHolder } from '@apps/runway/engine/horizonLinks';
import { occurrences } from '@apps/runway/engine/schedule';
import BillForm, { type BillStepId } from '@apps/runway/forms/BillForm';
import EnvelopeForm, {
  type EnvelopeStepId,
} from '@apps/runway/forms/EnvelopeForm';
import GoalForm, { type GoalStepId } from '@apps/runway/forms/GoalForm';
import IncomeForm, { type IncomeStepId } from '@apps/runway/forms/IncomeForm';
import PairingsEditor from '@apps/runway/forms/PairingsEditor';
import PayItemsView from '@apps/runway/components/PayItemsView';
import PurchaseForm from '@apps/runway/forms/PurchaseForm';
import {
  useAutoChecks,
  useForgetBillMatch,
} from '@apps/runway/hooks/useAutoPay';
import BillNoticeCard from '@apps/runway/components/BillNoticeCard';
import { useBillPaid, useMarkEffect } from '@apps/runway/hooks/useBillPaid';
import { useIsSelfPaying } from '@apps/runway/hooks/useSelfPaying';
import { useHoldsUndo } from '@apps/runway/hooks/useHoldsUndo';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import { setAccountHolds } from '@apps/runway/store/actions/accountActions';
import {
  archiveItem,
  endItem,
  changeItem,
  getEnvelopeStretches,
  IDLE_FUNDING,
  releaseHeld,
  revertEnvelopeStretches,
  setGoalState,
  StretchesChanged,
  undoReleaseHeld,
  writeEnvelopeStretches,
} from '@apps/runway/store/actions/itemActions';
import {
  getLaterReleaseDay,
  type HeldChoice,
} from '@apps/runway/engine/endings';
import { getMerchantKeys } from '@apps/runway/engine/autoPay';
import { toDisplayCase } from '@/utils/optionMatchUtils';
import {
  selectLearnedNames,
  selectLearnedSources,
} from '@apps/runway/store/selectors/autoPaySelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccountHoldings,
  selectMainAccountId,
  selectAccounts,
  selectAllHorizonItems,
  selectEnvelopes,
  selectAllCards,
  selectGroups,
  selectItemNames,
  selectPairedBy,
  selectPayerMemories,
  selectItemLooks,
  selectStance,
  selectRefillWaitingIds,
} from '@apps/runway/store/selectors/runwaySelectors';
import { getBillCardName } from '@apps/runway/utils/cardText';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { resolveSpill } from '@apps/runway/engine/spill';
import { formatCents } from '@/utils/moneyUtils';
import { formatList } from '@/utils/formatUtils';
import { getSkippedSteps } from '@apps/runway/utils/purchaseText';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import InlineNotice from '@/components/InlineNotice';
import HeldChoiceList from '@apps/runway/components/HeldChoiceList';
import type { PreviewChange } from '@apps/runway/store/selectors/previewSelectors';
import type {
  BillSealed,
  BillVersion,
  EnvelopeSealed,
  EnvelopeVersion,
  GoalSealed,
  GoalVersion,
  ItemKind,
  OpenPurchase,
  OpenVersion,
  Pairing,
  PayLineSealed,
  Priority,
  RunwayEncryption,
  Stance,
} from '@apps/runway/types';
import {
  describeChange,
  type ItemPayload,
} from '@apps/runway/utils/changeText';
import {
  getChangeRef,
  listItemChanges,
} from '@apps/runway/utils/comingChangeText';
import type { PlanChange } from '@apps/runway/engine/planChanges';
import {
  NEW_GROUP_ID,
  resolveGroupChoice,
} from '@apps/runway/utils/groupChoice';
import { isTrackingLevel } from '@apps/runway/engine/level';
import { isCardFeeBill, isCardFeeGroup } from '@apps/runway/engine/cardFees';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import AlertsPanel from '@apps/runway/components/AlertsPanel';
import { getEachTimeCents } from '@apps/runway/engine/alerts';
import { useAlerts } from '@apps/runway/hooks/useAlerts';
import { getAlertsSummary } from '@apps/runway/utils/alertText';
import { getCardNamer } from '@apps/runway/engine/pairing';
import {
  getOwedPayment,
  isOfferedToMark,
} from '@apps/runway/utils/shownPayments';

type View =
  | 'menu'
  | 'balance'
  | 'pause'
  | 'resume'
  | 'end'
  | 'archive'
  | 'history'
  | 'purchases'
  | 'check'
  | 'group'
  | 'move'
  | 'convert'
  | 'setHeld'
  | 'setAside'
  | 'fill'
  | 'heldIn'
  | 'spill'
  | 'charge'
  | 'horizonPlan'
  | 'horizonLink'
  | 'dayAction'
  | 'planChoice'
  | 'comingList'
  | 'changeSheet'
  | 'payItems'
  | 'pins'
  | 'alerts'
  | 'more'
  | 'fromSpend'
  | 'cover';
type Phase =
  'sheet' | 'edit' | 'change' | 'purchase' | 'purchaseDetail' | 'funds';

interface DayActionControls {
  onBack: () => void;
  onClose: () => void;
  openChange: (step: string) => void;
  /** For the view's own guard to fill while it holds typed work, so the sheet's close asks first. */
  closeRef: RefObject<(() => void) | null>;
}

function DayActionView({
  render,
  ...controls
}: DayActionControls & {
  render: (controls: DayActionControls) => ReactNode;
}) {
  return render(controls);
}

export interface ItemSheetProps {
  itemId: string;
  /** The kind the row knows, until the item's own version is read. */
  kind: ItemKind;
  today: number;
  onClose: () => void;
  /** What the figure is ("Each income day", "Next payment", "Saved"). */
  figureLabel?: string;
  /** The figure is the bill's next payment, which once paid is headed by its date over what was paid. */
  isNextPayment?: boolean;
  /** Left out for an item with no amount of its own (an income source). */
  figure?: string;
  /** Small words after the figure ("of $600"). */
  figureSuffix?: string;
  /** The one short fact under the figure. */
  fact?: string | null;
  /** The priority `fact` leads with, so its mark is drawn before it. */
  factPriority?: Priority;
  /** A second muted line under the fact. */
  secondFact?: string | null;
  isSecondFactWarning?: boolean;
  /** Takes the place of the "Balance over time" row's title when the goal has a pace to tell. */
  balanceTitle?: string;
  /** A caveat about the figure (the end of a range, a pairing), behind a help icon by it. */
  help?: ReactNode;
  /** The sheet's first action: the change people make most, opened at that question. */
  quickChange?: { label: string; subtitle?: string; step: string };
  /** An action that takes the place of the first row and swaps its own view in, for a change that belongs to the income day the sheet was opened from. */
  dayAction?: {
    label: string;
    subtitle?: string;
    icon?: ReactNode;
    /** Opens another sheet over this one instead of a view, so Back from it returns here. */
    onOpen?: () => void;
    renderView?: (controls: DayActionControls) => ReactNode;
  };
  /** An optional extra's own action row, opening the change at that question. */
  maxAction?: {
    label: string;
    subtitle?: string;
    step: string;
    icon?: ReactNode;
  };
  /** A row that opens another record which owns some of this item's fields (a card's annual fee). */
  linkAction?: {
    label: string;
    subtitle?: string;
    icon: ReactNode;
    onOpen: () => void;
  };
  /** A bill's "Paid with" row, opening the change at that question. */
  payAction?: {
    label: string;
    subtitle?: string;
    step: string;
    icon?: ReactNode;
  };
  /** Opens the change form at this question at once, as a link to "Set the due date" does. */
  startsAtStep?: string;
  /** Opens at "What will change?" with this open event already picked as what the change is part of. */
  presetEventId?: string;
  /** Opens on this coming change's own sheet (its id and first day, as `getChangeRef` reads them from a change). */
  presetChange?: { changeId: string; on: number };
  /** A bill's next payment, which the sheet can mark paid. */
  payment?: BillPayment | null;
  onMarked?: () => void;
  onUndone?: () => void;
  /** The income day whose screen opened it; a change then starts from that day. */
  presetDayKey?: string;
  /** The income day whose sheet this one was opened over; doors to that same day are left out. */
  fromDayKey?: string;
  /** False where the item cannot be changed from here (an income day that has passed). */
  canChange?: boolean;
  /** Rows that belong to where the sheet was opened (a held line's choices), first. */
  extra?: ReactNode;
  /** A row that opens the whole item from a sheet opened on one of its income days. */
  seeAction?: { label: string; subtitle?: string; onOpen: () => void };
  /** Draws a Back chip above the head, for a sheet opened over another one. */
  onBack?: () => void;
}

const isScheduled = (
  payload: ItemPayload,
): payload is PayLineSealed | BillSealed =>
  'schedule' in payload || 'timing' in payload;

const getSchedule = (payload: PayLineSealed | BillSealed) =>
  'schedule' in payload ? payload.schedule : payload.timing.schedule;

/** The kinds an item can become, in the order its More rows list them. */
const CONVERT_TARGETS: Partial<Record<ItemKind, ConvertKind[]>> = {
  envelope: ['goal', 'bill'],
  goal: ['envelope', 'horizon'],
  bill: ['envelope'],
};

const CONVERT_ROWS: Record<
  ConvertKind,
  { label: string; sub: string; more: string }
> = {
  goal: {
    label: CONVERT_WORDS.toGoal,
    sub: CONVERT_WORDS.toGoalSub,
    more: ITEM_TILE_WORDS.moreToGoal,
  },
  envelope: {
    label: CONVERT_WORDS.toEnvelope,
    sub: CONVERT_WORDS.toEnvelopeSub,
    more: ITEM_TILE_WORDS.moreToEnvelope,
  },
  bill: {
    label: CONVERT_WORDS.toBill,
    sub: CONVERT_WORDS.toBillSub,
    more: ITEM_TILE_WORDS.moreToBill,
  },
  horizon: {
    label: CONVERT_WORDS.toEvent,
    sub: CONVERT_WORDS.toEventSub,
    more: ITEM_TILE_WORDS.moreToEvent,
  },
};

const LAST_DAY_OTHER = 'other';
const NO_ACCOUNT = 'none';

const describeBillAmountLine = (bill: BillSealed, planStance: Stance) => {
  const cents = pick(
    effectiveStance(planStance, bill.stanceOverride),
    bill.amount,
    'expense',
  );
  const range = { lowCents: cents, highCents: cents };
  const { schedule } = bill.timing;
  const amount = formatCentsShort(cents);
  if (schedule.kind === 'once') return amount;
  return toMonthlyRange(range, schedule)?.lowCents === cents
    ? `${amount} ${BILL_WORDS.aMonth}`
    : `${amount} ${describeBillRepeat(schedule).toLowerCase()}`;
};

const getActionTitle = (view: View, kind: ItemKind) => {
  const noun = ITEM_KIND_NOUNS[kind];
  if (view === 'pause' && kind === 'envelope')
    return LIFECYCLE_WORDS.envelopePauseTitle;
  if (view === 'end') return `End the ${noun}`;
  if (view === 'archive') return `Archive the ${noun}`;
  if (view === 'resume') return LIFECYCLE_WORDS.resume;
  return LIFECYCLE_WORDS.pause;
};

const VIEW_NOTES: Record<View, string> = {
  menu: '',
  pause: LIFECYCLE_WORDS.pauseSub,
  resume: LIFECYCLE_WORDS.resumeSub,
  end: '',
  archive: LIFECYCLE_WORDS.archiveNote,
  history: '',
  balance: '',
  purchases: '',
  check: '',
  group: '',
  move: '',
  convert: '',
  setHeld: '',
  setAside: '',
  fill: '',
  heldIn: '',
  spill: '',
  alerts: '',
  charge: '',
  horizonPlan: '',
  horizonLink: '',
  dayAction: '',
  planChoice: '',
  comingList: '',
  changeSheet: '',
  payItems: '',
  pins: '',
  more: '',
  fromSpend: '',
  cover: '',
};

/** What a row opens: the item's figure and a few facts, then everything that can be done with it, each stop showing its effect on the coming income days before it is saved. A change, a purchase or the pairings close the sheet and open their own form. */
function ItemSheet({
  itemId,
  kind,
  today,
  onClose,
  figureLabel,
  isNextPayment = false,
  figure,
  figureSuffix,
  fact,
  factPriority,
  secondFact,
  isSecondFactWarning,
  balanceTitle,
  help,
  quickChange,
  dayAction,
  maxAction,
  payAction,
  linkAction,
  startsAtStep,
  presetEventId,
  presetChange,
  payment: openedPayment = null,
  onMarked,
  onUndone,
  presetDayKey,
  fromDayKey,
  canChange = true,
  extra,
  seeAction,
  onBack: onBackToCaller,
}: ItemSheetProps) {
  const { user } = useAuth();
  const level = useAppSelector(selectLevel);
  const looks = useAppSelector(selectItemLooks);
  const pairedNames = useAppSelector((state) =>
    [
      ...new Set(
        (selectPairedBy(state, today)[itemId] ?? []).map(
          (entry) => entry.sourceName,
        ),
      ),
    ].join('\n'),
  );
  const allItemNames = useAppSelector(selectItemNames);
  const isRefillWaiting = useAppSelector(selectRefillWaitingIds).has(itemId);
  const heldCents = useAppSelector(
    (state) => selectBalances(state).assignedByItem[itemId] ?? 0,
  );
  const [purchaseId, setPurchaseId] = useState<string | null>(null);
  const [placed, setPlaced] = useState<OpenPurchase | null>(null);
  const [spillIds, setSpillIds] = useState<string[]>([]);
  const [isPickingSpill, setIsPickingSpill] = useState(false);
  const viewCloseRef = useRef<(() => void) | null>(null);
  const [selectedSpillId, setSelectedSpillId] = useState<string | null>(null);
  const assignedByItem = useAppSelector(
    (state) => selectBalances(state).assignedByItem,
  );
  const allEnvelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const version = useAppSelector(
    (state): OpenVersion | null =>
      resolveCurrentOrNext(state.runway.versions, itemId, today) ?? null,
  );
  const hasStarted = useAppSelector((state) => {
    const start = state.runway.plan?.startDate ?? null;
    return start !== null && start <= today;
  });
  const allVersions = useAppSelector((state) => state.runway.versions);
  const planStance = useAppSelector(selectStance);
  const events = useAppSelector((state) => selectAllHorizonItems(state, today));
  const header = useAppSelector(
    (state) => state.runway.items.find((item) => item.id === itemId) ?? null,
  );
  const [reopenChangeId, setReopenChangeId] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>(
    startsAtStep === undefined || startsAtStep === 'end' ? 'sheet' : 'change',
  );
  const [convertTo, setConvertTo] = useState<ConvertKind>('goal');
  const [pairingsSeed, setPairingsSeed] = useState<Pairing[] | null>(null);
  const [planAhead, setPlanAhead] = useState<'date' | 'stretch' | null>(null);
  const [focusedChange, setFocusedChange] = useState(presetChange ?? null);
  const [isChangeFromList, setIsChangeFromList] = useState(false);
  const [openStep, setOpenStep] = useState<string | null>(
    startsAtStep === 'end' ? null : (startsAtStep ?? null),
  );
  const [isPausing, setIsPausing] = useState(false);
  const [view, setView] = useState<View>(
    startsAtStep === 'end'
      ? 'end'
      : presetChange
        ? 'changeSheet'
        : presetEventId
          ? 'planChoice'
          : 'menu',
  );
  const [reason, setReason] = useState('');
  const [isReasonOpen, setIsReasonOpen] = useState(false);
  const [endPick, setEndPick] = useState<string>('');
  const [endDate, setEndDate] = useState('');
  const [pauseDate, setPauseDate] = useState(toDateInputValue(today));
  const [eventId, setEventId] = useState<string | null>(presetEventId ?? null);
  const [error, setError] = useState<string | null>(null);
  const [heldChoice, setHeldChoice] = useState<HeldChoice | null>(null);
  const [groupChoice, setGroupChoice] = useState('');
  const [groupText, setGroupText] = useState('');
  const [horizonSeed, setHorizonSeed] = useState<HorizonSeed | null>(null);
  const [accountChoice, setAccountChoice] = useState(NO_ACCOUNT);
  const openAccounts = useAppSelector(selectAccounts);
  const mainAccountId = useAppSelector(selectMainAccountId);
  const holdings = useAppSelector((state) =>
    selectAccountHoldings(state, today),
  );
  const toastHoldsSaved = useHoldsUndo();
  const groups = useAppSelector((state) => selectGroups(state, today));
  const [isReleasing, setIsReleasing] = useState(false);
  const [isShowingPayers, setIsShowingPayers] = useState(false);
  const [isShowingRaw, setIsShowingRaw] = useState(false);
  const payers = useAppSelector(selectPayerMemories);
  const { addToast } = useToast();
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const mask = useMaskedText();
  const { isHidden, isScrambled } = useValuesHidden();
  const homePins = useHomePins(today);
  const eachTimeCents =
    version?.kind === 'envelope' ? getEachTimeCents(version.payload) : null;
  const alertSet = useAlerts(
    { kind: 'envelope', itemId },
    eachTimeCents,
    today,
  );
  const isAlertsLoaded = useAppSelector((state) => state.runway.isAlertsLoaded);
  const allCards = useAppSelector(selectAllCards);
  const versions = useAppSelector((state) => state.runway.versions);
  // A late payment comes before whichever one the sheet was opened on, and stays shown once marked.
  const [markedOn, setMarkedOn] = useState<number | null>(null);
  const openedFacts = useBillFillFacts(today, null);
  const oldestLate = getOldestLate(itemId, openedFacts);
  const choice = getLateChoice(openedPayment, oldestLate);
  const takenOn = markedOn ?? choice.dueOn ?? undefined;
  const payment =
    takenOn === openedPayment?.dueOn
      ? openedPayment
      : (openedFacts.payments[itemId]?.find(
          (entry) => entry.dueOn === takenOn,
        ) ?? openedPayment);
  const isOpened = payment?.dueOn === openedPayment?.dueOn;
  const billPayments = openedFacts.payments[itemId];
  const moves = useAppSelector((state) => state.runway.moves);
  const lateMarked = getLateMarked(billPayments ?? [], moves, today);
  const getConfirmTitle = (dueOn: number | undefined) =>
    dueOn === undefined
      ? undefined
      : LATE_BILL_WORDS.markPaidTitle(formatDateOrdinalUTC(dueOn));
  const pause = useAppSelector(
    (state) =>
      selectPlanPauses(state, today).find((found) => found.itemId === itemId) ??
      null,
  );
  const startAgain = useStartAgain();
  // A paused bill that still owes a payment reads as that payment does, with Start again second.
  const isShownPaused =
    pause !== null &&
    (pause.kind !== 'bill' ||
      (markedOn === null &&
        getOwedPayment(itemId, openedFacts, versions) === null));
  const paid = useBillPaid({
    billId: itemId,
    billName: version?.payload.name ?? '',
    payment,
    confirmTitle: getConfirmTitle(
      payment?.dueOn === oldestLate?.dueOn ? payment?.dueOn : undefined,
    ),
    onMarking: () => setMarkedOn(payment?.dueOn ?? null),
    onMarked: () => {
      if (isOpened) onMarked?.();
    },
    onUndone: isOpened ? onUndone : undefined,
  });
  const passedPayment =
    openedFacts.payments[itemId]?.find(
      (entry) => entry.dueOn === choice.passedDueOn,
    ) ?? null;
  const isInstead = choice.insteadDueOn !== null;
  const offeredDueOn =
    choice.insteadDueOn !== null &&
    isOfferedToMark(
      itemId,
      choice.insteadDueOn,
      pause?.kind === 'bill',
      versions,
    )
      ? choice.insteadDueOn
      : null;
  const otherPayment = isInstead ? openedPayment : passedPayment;
  // A passed-over payment isn't the one the opener asked about, so its callbacks stay out of it.
  const paidOther = useBillPaid({
    billId: itemId,
    billName: version?.payload.name ?? '',
    payment: otherPayment,
    onMarked: isInstead ? onMarked : undefined,
    onUndone: isInstead ? onUndone : undefined,
    confirmTitle: getConfirmTitle(otherPayment?.dueOn),
    isAlwaysAsked: true,
  });
  const shownEffect = useMarkEffect(itemId, payment?.dueOn ?? null);
  const passedEffect = useMarkEffect(itemId, passedPayment?.dueOn ?? null);
  const latePaid = useBillPaid({
    billId: itemId,
    billName: version?.payload.name ?? '',
    payment: lateMarked,
    onUndone: lateMarked?.dueOn === openedPayment?.dueOn ? onUndone : undefined,
  });
  const [isAskingPaid, setIsAskingPaid] = useState(false);
  const [isAskingOther, setIsAskingOther] = useState(false);
  const markOther = () => {
    if (paidOther.needsAmount) setIsAskingOther(true);
    else void paidOther.mark();
  };
  const [isStartOpen, setIsStartOpen] = useState(false);
  const [isFromMore, setIsFromMore] = useState(false);
  const [cameFrom, setCameFrom] = useState<View[]>([]);
  const [isChoosingAdd, setIsChoosingAdd] = useState(false);
  const [isChoosingKept, setIsChoosingKept] = useState(false);
  const isKeptInAsked = useIsKeptInAsked(itemId);
  const isChargedToAsked = useIsChargedToAsked(itemId);
  const [openedAccount, setOpenedAccount] = useState<OpenedAccount | null>(
    null,
  );
  const fromSpend = useFromSpendCandidates(today);
  const [isCorrecting, setIsCorrecting] = useState(false);
  const [chargeDueOn, setChargeDueOn] = useState<number | null>(null);
  const { confirm } = useActionModal();
  const forgetMatch = useForgetBillMatch();
  const { checks } = useAutoChecks(version?.kind === 'bill');
  const check = checks.find((entry) => entry.billId === itemId) ?? null;
  const learnedKeys = useAppSelector((state) =>
    selectLearnedNames(state, itemId),
  );
  const learnedSources = useAppSelector((state) =>
    selectLearnedSources(state, itemId),
  );
  const learnedCount = learnedKeys.length + learnedSources.length;
  const allPurchases = useAppSelector((state) => state.runway.purchases);
  const rememberedNames = useMemo(() => {
    const matched = allPurchases.filter(
      (entry) => entry.billRef?.billId === itemId,
    );
    const loaded = matched.flatMap((entry) =>
      entry.merchant &&
      getMerchantKeys(entry).some((key) => learnedKeys.includes(key))
        ? [entry.merchant]
        : [],
    );
    const shortest = [...learnedKeys].sort((a, b) => a.length - b.length)[0];
    const stores =
      loaded.length > 0 || shortest === undefined
        ? loaded
        : [toDisplayCase(shortest, { style: 'title' })];
    const sources = learnedSources.flatMap((key) => {
      const [kind, id] = key.split(':');
      const name =
        kind === 'card'
          ? allCards.find((card) => card.id === id)?.name
          : openAccounts.find((account) => account.id === id)?.name;
      return name ? [name] : [];
    });
    return [...new Set([...stores, ...sources])];
  }, [
    allPurchases,
    allCards,
    openAccounts,
    learnedKeys,
    learnedSources,
    itemId,
  ]);
  const isSelfPaying = useIsSelfPaying(itemId, payment?.dueOn ?? null, today);
  const isAutopayBill = useIsSelfPaying(itemId, null, today);
  const hasSpare = useCoverPlaces(today, [itemId]).length > 0;
  const foundShort = useShortItems(today).find(
    (entry) => entry.itemId === itemId,
  );
  // While amounts are hidden a short item's sheet is drawn exactly as a healthy one's.
  const shortEntry = isHidden ? undefined : foundShort;
  const billLookahead = useDeferredLookahead(today, kind === 'bill');
  const billFacts = useBillFillFacts(today, billLookahead);
  const lateDueOns = getLateDueOns(billLookahead, itemId, today);
  // The split runs through the next payment still to come, not the late one the sheet may be showing.
  const splitThroughOn =
    openedPayment?.paid === null && openedPayment.dueOn >= today
      ? openedPayment.dueOn
      : getNextUnpaidDueOn(billPayments ?? [], today);
  const lateSplit = payment
    ? getLateBillSplit(itemId, billFacts, lateDueOns, splitThroughOn)
    : null;
  const billSetAsideCents =
    lateSplit?.heldCents ?? payment?.fundedCents ?? Math.max(0, heldCents);
  const billCoveredCents =
    payment === null || payment === undefined
      ? 0
      : (getPaymentStanding(itemId, payment, billFacts).cover?.coveredCents ??
        0);
  const paidFirstWords = usePaidFirstWords(billFacts);
  const billOnce = payment ? paidFirstWords(itemId, payment.dueOn) : null;
  const matchedPurchase = useAppSelector((state) =>
    state.runway.purchases.reduce<OpenPurchase | null>(
      (newest, purchase) =>
        purchase.billRef?.billId === itemId &&
        (newest === null ||
          purchase.billRef.dueOn > (newest.billRef?.dueOn ?? 0))
          ? purchase
          : newest,
      null,
    ),
  );

  if (!version || version.kind === 'group' || version.kind === 'horizon')
    return null;
  const payload = version.payload;
  const paidWithCard =
    isTrackingLevel(level) && payment
      ? getBillCardName(versions, allCards, itemId, payment.dueOn)
      : null;
  const otherCardName =
    isTrackingLevel(level) && otherPayment
      ? getBillCardName(versions, allCards, itemId, otherPayment.dueOn)
      : null;
  const itemKind: ItemKind = version.kind ?? kind;
  const billFill =
    itemKind === 'bill' &&
    payment &&
    billLookahead !== null &&
    (payload as BillSealed).timing.schedule.anchor !== null
      ? getPaymentFill(itemId, payment, billFacts)
      : null;
  const billShortCents = isHidden ? 0 : getFillShortCents(billFill);
  const billShort =
    !isHidden && itemKind === 'bill' && billLookahead !== null
      ? getBillShort(itemId, billFacts)
      : null;
  const laterShort =
    billShort && billShort.dueOn !== payment?.dueOn ? billShort : null;
  const endedAt = header?.endedAt ?? null;

  const goal = itemKind === 'goal' ? (payload as GoalSealed) : null;
  const linkedEvent =
    goal === null
      ? null
      : (events.find(
          ({ version: eventVersion }) =>
            eventVersion.payload.goalId === itemId &&
            eventVersion.payload.state === 'open',
        ) ?? null);
  const canPlanOnHorizon =
    canChange &&
    header?.archivedAt == null &&
    (goal !== null
      ? (goal.targetDate ?? today) <= addUtcMonths(today, LOOKAHEAD_MONTHS)
      : itemKind === 'envelope' && heldCents > 0);
  const isPaused = goal !== null && (goal.state ?? 'active') === 'paused';
  const envelope = itemKind === 'envelope' ? (payload as EnvelopeSealed) : null;
  const isUnfunded = (goal ?? envelope)?.funding.cadence.kind === 'none';
  const lastFunding = isUnfunded
    ? allVersions
        .filter(
          (candidate): candidate is EnvelopeVersion =>
            candidate.kind === 'envelope' &&
            candidate.itemId === itemId &&
            candidate.effectiveFrom <= today &&
            candidate.payload.funding.cadence.kind !== 'none',
        )
        .sort(
          (a, b) =>
            b.effectiveFrom - a.effectiveFrom || b.createdAt - a.createdAt,
        )[0]?.payload.funding
    : undefined;
  const upcoming = isScheduled(payload)
    ? occurrences(
        getSchedule(payload),
        payload.ending,
        today,
        addUtcMonths(today, LOOKAHEAD_MONTHS),
      ).slice(0, 3)
    : [];
  const endOptions = [
    ...upcoming.map((on) => ({
      value: String(on),
      label:
        itemKind === 'bill'
          ? `After the ${formatDateOrdinalUTC(on)} payment`
          : `After the ${formatDateOrdinalUTC(on)} payday`,
    })),
    ...(upcoming.includes(today)
      ? []
      : [{ value: String(today), label: 'Today' }]),
    { value: LAST_DAY_OTHER, label: 'A date' },
  ];
  const endOn =
    endPick === ''
      ? undefined
      : endPick === LAST_DAY_OTHER
        ? fromDateInputValue(endDate)
        : Number(endPick);
  const isEndValid =
    endOn !== undefined &&
    endOn >= today &&
    endOn <= addUtcDays(today, MAX_CHANGE_DAYS_AHEAD);
  const pauseOn = fromDateInputValue(pauseDate);
  const isPauseValid =
    pauseOn !== undefined &&
    pauseOn >= today &&
    pauseOn <= addUtcDays(today, MAX_CHANGE_DAYS_AHEAD);
  const holdsMoney =
    (itemKind === 'envelope' || itemKind === 'goal' || itemKind === 'bill') &&
    heldCents > 0;
  const isReleased =
    header?.heldReleasedOn != null && header.heldReleasedOn <= today;
  const isAskingHeld =
    (view === 'end' || view === 'archive') && holdsMoney && !isReleased;
  const canRelease =
    holdsMoney &&
    header !== null &&
    (header.archivedAt !== null || header.endedAt !== null) &&
    header.heldReleasedOn === null;
  const releaseOn = header ? getLaterReleaseDay(header, today) : today;

  const release = async () => {
    if (!user || isReleasing) return;
    const name = payload.name;
    setIsReleasing(true);
    try {
      const written = await releaseHeld(user.uid, itemId, releaseOn);
      if (!written) return;
      addToast({
        title: HELD_WORDS.released(name),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: HELD_WORDS.undo,
          onClick: () =>
            void undoReleaseHeld(user.uid, itemId, releaseOn)
              .then((isUndone) => {
                if (isUndone) return;
                addToast({
                  title: RELEASE_UNDO_WORDS.notUndone(name),
                  description: RELEASE_UNDO_WORDS.changedSince,
                  type: 'error',
                });
              })
              .catch((undoError: unknown) =>
                addToast({
                  title: HELD_WORDS.releaseFailed(name),
                  description: getErrorMessage(
                    undoError,
                    'Nothing was changed.',
                  ),
                  type: 'error',
                }),
              ),
        },
      });
    } catch (releaseError) {
      addToast({
        title: HELD_WORDS.releaseFailed(name),
        description: getErrorMessage(releaseError, 'Nothing was changed.'),
        type: 'error',
      });
    } finally {
      setIsReleasing(false);
    }
  };

  const comingChanges = listItemChanges(
    allVersions,
    header,
    itemId,
    today,
    (link) => findLinkHolder(events, link) !== null,
  );
  const getEventName = (change: PlanChange) =>
    findLinkHolder(events, {
      changeId: getChangeRef(change).changeId,
      itemId,
    })?.version.payload.name;
  const activeChange =
    focusedChange === null
      ? null
      : (comingChanges.find(
          (change) =>
            getChangeRef(change).changeId === focusedChange.changeId &&
            change.on === focusedChange.on,
        ) ?? null);
  const currentView: View =
    view === 'changeSheet' && activeChange === null ? 'menu' : view;
  const pastEnd =
    endedAt !== null && endedAt + DAY_MS <= today
      ? `${LIFECYCLE_WORDS.endsAfter} ${formatDateOrdinalUTC(endedAt)}`
      : null;

  const pairings =
    version.kind === 'source' || version.kind === 'payLine'
      ? (version.payload.pairings ?? [])
      : [];

  const paidFirstNames = [
    ...new Set(
      pairings.flatMap(({ targetItemId }) => {
        const found = allItemNames.find(({ id }) => id === targetItemId);
        return found ? [found.name] : [];
      }),
    ),
  ];

  const showView = (nextView: View) => {
    setError(null);
    setReason('');
    setIsReasonOpen(false);
    setHeldChoice(null);
    setEventId(presetEventId ?? null);
    setPauseDate(toDateInputValue(today));
    if (nextView !== 'history') setReopenChangeId(null);
    setView(nextView);
  };
  const goTo = (nextView: View) => {
    showView(nextView);
    setCameFrom([]);
    if (nextView === 'menu' || nextView === 'more') setIsFromMore(false);
  };
  const goOn = (nextView: View) => {
    showView(nextView);
    setCameFrom((views) => [...views, view]);
  };
  const goBack = () => {
    const previous = cameFrom.at(-1);
    if (previous === undefined) return goTo(isFromMore ? 'more' : 'menu');
    showView(previous);
    setCameFrom(cameFrom.slice(0, -1));
  };
  const openFromMore = (nextView: View) => {
    goTo(nextView);
    setIsFromMore(true);
  };

  const groupOptions = groups
    .filter(({ item }) => !isCardFeeGroup(item.id))
    .map(({ item, version }) => ({
      id: item.id,
      name: version.payload.name,
    }));
  const isFeeBill = itemKind === 'bill' && isCardFeeBill(payload as BillSealed);
  const isGroupable =
    (itemKind === 'bill' && !isFeeBill) ||
    itemKind === 'envelope' ||
    itemKind === 'goal';
  const savedGroupId = isGroupable
    ? (payload as BillSealed | EnvelopeSealed | GoalSealed).groupId
    : null;
  const currentGroupId = groupOptions.some(({ id }) => id === savedGroupId)
    ? savedGroupId
    : null;
  const currentGroupName =
    groupOptions.find(({ id }) => id === currentGroupId)?.name ??
    GROUP_WORDS.unset;
  const pickedGroup = resolveGroupChoice(groupChoice, groupText, groupOptions);
  const isGroupUnchanged =
    pickedGroup.groupId === currentGroupId && pickedGroup.newGroup === null;
  const groupBlocker =
    groupChoice === NEW_CHOICE && groupText.trim() === ''
      ? FORM_FLOW_WORDS.nameGroup
      : isGroupUnchanged
        ? ''
        : null;

  const openGroup = () => {
    goTo('group');
    setGroupChoice(currentGroupId ?? '');
    setGroupText('');
  };

  const saveGroup = async () => {
    if (
      isSavingRef.current ||
      !user ||
      (itemKind !== 'bill' && itemKind !== 'envelope' && itemKind !== 'goal')
    )
      return;
    const bill = payload as BillSealed | EnvelopeSealed | GoalSealed;
    isSavingRef.current = true;
    setError(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const next = {
        ...bill,
        groupId:
          pickedGroup.groupId ?? (pickedGroup.newGroup ? NEW_GROUP_ID : null),
      };
      await changeItem(user.uid, encryption, {
        itemId,
        kind: itemKind,
        payload: next,
        summary: `${bill.name}: ${describeChange(
          { ...bill, groupId: currentGroupId },
          next,
          getCardNamer(allCards),
          (id) =>
            groupOptions.find((option) => option.id === id)?.name ??
            pickedGroup.name,
        )}.`,
        note: null,
        effectiveFrom: today,
        changeEffectiveFrom: null,
        newGroup: pickedGroup.newGroup,
        stretches: getVersionStretches<
          BillVersion | EnvelopeVersion | GoalVersion,
          BillSealed | EnvelopeSealed | GoalSealed
        >(
          store
            .getState()
            .runway.versions.filter(
              (
                version,
              ): version is BillVersion | EnvelopeVersion | GoalVersion =>
                version.kind === itemKind,
            ),
          itemId,
          today,
        ).map((stretch) => ({
          ...stretch,
          payload: { ...stretch.payload, groupId: next.groupId },
        })),
      });
      addToast({
        title:
          pickedGroup.name === ''
            ? currentGroupName === GROUP_WORDS.unset
              ? GROUP_WORDS.movedClear(bill.name)
              : GROUP_WORDS.movedOut(bill.name, currentGroupName)
            : GROUP_WORDS.moved(bill.name, pickedGroup.name),
        type: 'success',
      });
      goTo('menu');
    } catch (saveError) {
      setError(getErrorMessage(saveError, GROUP_WORDS.saveFailed));
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  const spillOptions = allEnvelopes
    .filter(({ item }) => item.id !== itemId)
    .map(({ item, version: option }) => ({
      id: item.id,
      name: option.payload.name,
    }));
  const spillNameOf = (id: string) =>
    spillOptions.find((option) => option.id === id)?.name ?? '';
  const savedSpill =
    itemKind === 'envelope'
      ? ((payload as EnvelopeSealed).spillTo ?? []).filter((id) =>
          spillOptions.some((option) => option.id === id),
        )
      : [];
  const isSpillUnchanged = spillIds.join() === savedSpill.join();
  const spillLines = resolveSpill(
    [
      {
        envelopeId: itemId,
        cents: Math.max(0, heldCents) + SPILL_WORDS.exampleCents,
        via: 'chosen',
      },
    ],
    Object.fromEntries(
      spillOptions.map((option) => [option.id, assignedByItem[option.id] ?? 0]),
    ),
    { [itemId]: spillIds },
  ).filter((line) => line.via === 'spill');
  const spillExample = SPILL_WORDS.example(
    formatCents(SPILL_WORDS.exampleCents),
    getSkippedSteps(
      spillIds,
      itemId,
      (id) => spillOptions.some((option) => option.id === id),
      new Set(spillLines.flatMap((line) => line.envelopeId ?? [])),
      spillLines.some((line) => line.envelopeId === null),
    ).map(spillNameOf),
    formatList(
      spillLines.map((line) =>
        SPILL_WORDS.part(
          formatCents(line.cents),
          line.envelopeId === null
            ? SPILL_WORDS.free
            : spillNameOf(line.envelopeId),
        ),
      ),
    ),
  );

  const openSpill = () => {
    goTo('spill');
    setSpillIds(savedSpill);
    setSelectedSpillId(null);
    setIsPickingSpill(false);
  };

  const saveSpill = async () => {
    if (isSavingRef.current || !user || itemKind !== 'envelope') return;
    const envelope = payload as EnvelopeSealed;
    isSavingRef.current = true;
    setError(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const chain = spillIds.map(spillNameOf).join(' then ');
      await changeItem(user.uid, encryption, {
        itemId,
        kind: 'envelope',
        payload: { ...envelope, spillTo: spillIds },
        summary:
          spillIds.length === 0
            ? SPILL_WORDS.summaryCleared(envelope.name)
            : SPILL_WORDS.summary(envelope.name, chain),
        note: null,
        effectiveFrom: today,
        changeEffectiveFrom: null,
        newGroup: null,
        stretches: getVersionStretches<EnvelopeVersion, EnvelopeSealed>(
          store
            .getState()
            .runway.versions.filter(
              (candidate): candidate is EnvelopeVersion =>
                candidate.kind === 'envelope',
            ),
          itemId,
          today,
        ).map((stretch) => ({
          ...stretch,
          payload: { ...stretch.payload, spillTo: spillIds },
        })),
      });
      addToast({
        title:
          spillIds.length === 0
            ? SPILL_WORDS.toastCleared(envelope.name)
            : SPILL_WORDS.toast(envelope.name),
        type: 'success',
      });
      goTo('menu');
    } catch (saveError) {
      setError(getErrorMessage(saveError, SPILL_WORDS.saveFailed));
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  const isLimitReached =
    !isHidden &&
    envelope !== null &&
    isEnvelopeFull(envelope.maxCents, heldCents);

  const removeLimit = async () => {
    if (isSavingRef.current || !user || envelope === null) return;
    const limit = formatCents(envelope.maxCents ?? 0);
    const isConfirmed = await confirm({
      title: ITEM_SHEET_R2_WORDS.removeLimitTitle(mask(limit)),
      message: ITEM_SHEET_R2_WORDS.removeLimitMessage,
      confirmText: ITEM_SHEET_R2_WORDS.removeLimit,
    });
    if (!isConfirmed) return;
    isSavingRef.current = true;
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const limitCents = envelope.maxCents;
      const readStretches = () =>
        getVersionStretches<EnvelopeVersion, EnvelopeSealed>(
          store
            .getState()
            .runway.versions.filter(
              (candidate): candidate is EnvelopeVersion =>
                candidate.kind === 'envelope',
            ),
          itemId,
          today,
        );
      const before = readStretches();
      const getLimitBefore = (on: number) =>
        before.find(
          (stretch) =>
            stretch.effectiveFrom <= on &&
            (stretch.effectiveUntil === null || on < stretch.effectiveUntil),
        )?.payload.maxCents ?? limitCents;
      const writeLimit = (isRemoved: boolean) =>
        changeItem(user.uid, encryption, {
          itemId,
          kind: 'envelope',
          payload: { ...envelope, maxCents: isRemoved ? null : limitCents },
          summary: isRemoved
            ? ITEM_SHEET_R2_WORDS.removeLimitSummary(envelope.name, limit)
            : ITEM_SHEET_R2_WORDS.limitBackSummary(envelope.name, limit),
          note: null,
          effectiveFrom: today,
          changeEffectiveFrom: null,
          newGroup: null,
          stretches: readStretches().map((stretch) => ({
            ...stretch,
            payload: {
              ...stretch.payload,
              maxCents: isRemoved
                ? null
                : (stretch.payload.maxCents ??
                  getLimitBefore(stretch.effectiveFrom)),
            },
          })),
        });
      await writeLimit(true);
      addToast({
        title: ITEM_SHEET_R2_WORDS.limitRemoved(envelope.name),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: HELD_WORDS.undo,
          onClick: () =>
            void writeLimit(false).catch((undoError: unknown) =>
              addToast({
                title: ITEM_SHEET_R2_WORDS.limitBackFailed,
                description: getErrorMessage(undoError, ''),
                type: 'error',
              }),
            ),
        },
      });
    } catch (removeError) {
      addToast({
        title: ITEM_SHEET_R2_WORDS.removeLimitFailed,
        description: getErrorMessage(removeError, ''),
        type: 'error',
      });
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  const holder =
    openAccounts.find(
      (account) => account.id === getHolderById(openAccounts)[itemId],
    ) ?? null;
  const holderSpareCents =
    holder === null ? null : (holdings[holder.id]?.unassignedCents ?? null);
  const chosenAccount =
    openAccounts.find((account) => account.id === accountChoice) ?? null;
  const keptInAccount =
    openAccounts.find(
      (account) =>
        account.id === getKeptInAccountId(itemId, openAccounts, mainAccountId),
    ) ?? null;
  const getKeptInSubtitle = () => {
    if (
      isKeptInAsked &&
      (itemKind === 'bill' || itemKind === 'goal' || itemKind === 'envelope')
    )
      return HOLDS_PROMPT_WORDS.sheetSub[itemKind];
    if (keptInAccount === null) return ACCOUNT_WORDS.keptInNoneSub;
    if (holder !== null)
      return ACCOUNT_WORDS.keptInSetAside(mask(formatCents(heldCents)));
    return openAccounts.length >= 2
      ? ACCOUNT_WORDS.keptInForNow(keptInAccount.name)
      : ACCOUNT_WORDS.keptInMain;
  };
  const isHeldInUnchanged =
    (chosenAccount?.id ?? null) === (holder?.id ?? null);

  const openHeldIn = () => {
    goTo('heldIn');
    setAccountChoice(holder?.id ?? NO_ACCOUNT);
  };

  const saveHeldIn = async () => {
    const target = chosenAccount ?? holder;
    if (isSavingRef.current || !user || !target || isHeldInUnchanged) return;
    const toHolds = (current: string[]) =>
      chosenAccount
        ? Array.from(new Set([...current, itemId]))
        : current.filter((id) => id !== itemId);
    isSavingRef.current = true;
    setError(null);
    setIsSaving(true);
    try {
      const written = await setAccountHolds(
        user.uid,
        await getRunwayEncryption(user.uid),
        target.id,
        toHolds,
        openAccounts,
        (id) => (id === itemId ? payload.name : ''),
      );
      toastHoldsSaved(ACCOUNT_WORDS.holdsSaved(target.name), written);
      goTo('menu');
    } catch (saveError) {
      setError(
        `${ACCOUNT_WORDS.holdsFailed}. ${getErrorMessage(saveError, ACCOUNT_WORDS.failed)}`,
      );
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  const getChange = (): PreviewChange | null => {
    if (view === 'pause' && envelope !== null) {
      const stretches = getEnvelopeStretches(
        versions,
        itemId,
        isPauseValid ? pauseOn : today,
      );
      if (stretches.length === 0) return null;
      return {
        kind: 'versions',
        versions: applyFieldChanges(stretches, stretches[0].payload, {
          ...stretches[0].payload,
          funding: IDLE_FUNDING,
        }).map((stretch) => ({
          itemId,
          kind: 'envelope' as const,
          effectiveFrom: stretch.effectiveFrom,
          effectiveUntil: stretch.effectiveUntil,
          changeId: 'what-if',
          payload: stretch.payload,
        })),
      };
    }
    if (view === 'pause' || view === 'resume') {
      return {
        kind: 'version',
        version: {
          itemId,
          kind: 'goal',
          effectiveFrom: view === 'pause' && isPauseValid ? pauseOn : today,
          effectiveUntil: null,
          changeId: 'what-if',
          payload: {
            ...(payload as GoalSealed),
            state: view === 'pause' ? 'paused' : 'active',
          },
        },
      };
    }
    if (view === 'end') {
      return isEndValid ? { kind: 'end', itemId, endedAt: endOn } : null;
    }
    if (view === 'archive')
      return { kind: 'archive', itemId, archivedAt: today };
    return null;
  };
  const change = getChange();
  const changeJson = change === null ? null : JSON.stringify(change);

  const pauseEnvelope = async (
    uid: string,
    encryption: RunwayEncryption,
    name: string,
    note: string | null,
  ) => {
    const from = isPauseValid ? pauseOn : today;
    const readStretches = () =>
      getEnvelopeStretches(store.getState().runway.versions, itemId, from);
    const back = readStretches();
    if (back.length === 0) return;
    const wrote = applyFieldChanges(back, back[0].payload, {
      ...back[0].payload,
      funding: IDLE_FUNDING,
    });
    await writeEnvelopeStretches(uid, encryption, {
      itemId,
      stretches: wrote,
      summary: LIFECYCLE_WORDS.envelopePausedLine(
        name,
        formatDateOrdinalUTC(from),
      ),
      note,
      effectiveFrom: from,
    });
    addToast({
      title: LIFECYCLE_WORDS.envelopePaused(name),
      type: 'success',
      duration: UNDO_WINDOW_MS,
      action: {
        label: ITEM_SHEET_R2_WORDS.undo,
        onClick: () =>
          void revertEnvelopeStretches(uid, encryption, {
            itemId,
            current: readStretches(),
            wrote,
            back,
            summary: LIFECYCLE_WORDS.envelopePauseUndoLine(
              name,
              formatDateOrdinalUTC(from),
            ),
            today,
          })
            .then(() =>
              addToast({
                title: LIFECYCLE_WORDS.envelopePauseUndone,
                type: 'success',
              }),
            )
            .catch((undoError: unknown) =>
              addToast({
                title:
                  undoError instanceof StretchesChanged
                    ? LIFECYCLE_WORDS.envelopePauseUndoRefused
                    : getErrorMessage(
                        undoError,
                        LIFECYCLE_WORDS.envelopePauseFailed,
                      ),
                type: 'error',
              }),
            ),
      },
    });
  };

  const run = async () => {
    if (isSavingRef.current || !user) return;
    const why = reason.trim() === '' ? null : reason.trim();
    isSavingRef.current = true;
    setError(null);
    setIsSaving(true);
    try {
      const encryption = await getRunwayEncryption(user.uid);
      if (view === 'pause' && envelope !== null) {
        await pauseEnvelope(user.uid, encryption, envelope.name, why);
        onClose();
        return;
      }
      if (view === 'pause' || view === 'resume') {
        const state = view === 'pause' ? 'paused' : 'active';
        const effectiveFrom =
          view === 'pause' && isPauseValid ? pauseOn : today;
        const goalVersions = store
          .getState()
          .runway.versions.filter(
            (candidate): candidate is GoalVersion => candidate.kind === 'goal',
          );
        await setGoalState(user.uid, encryption, {
          itemId,
          goal: payload as GoalSealed,
          state,
          note: why,
          effectiveFrom,
          stretches: getVersionStretches<GoalVersion, GoalSealed>(
            goalVersions,
            itemId,
            effectiveFrom,
          ).map((stretch) => ({
            ...stretch,
            payload: { ...stretch.payload, state },
          })),
          link: getEventLink(
            selectAllHorizonItems(store.getState(), today),
            eventId,
            {
              today,
              itemName: payload.name,
              what: PART_OF_WORDS.stopsSaving,
              from: effectiveFrom,
            },
          ),
        });
        onClose();
        return;
      }
      if (view === 'end' && isEndValid) {
        const written = await endItem(user.uid, encryption, {
          itemId,
          endedOn: endOn,
          summary: `${payload.name}: ended after ${formatDateOrdinalUTC(endOn)}.`,
          note: why,
          heldChoice: isAskingHeld ? heldChoice : null,
          link: getEventLink(
            selectAllHorizonItems(store.getState(), today),
            eventId,
            {
              today,
              itemName: payload.name,
              what: PART_OF_WORDS.ends,
              from: endOn + DAY_MS,
            },
          ),
        });
        if (written) onClose();
        else setError(LIFECYCLE_WORDS.alreadyEnded);
        return;
      }
      if (view === 'archive') {
        const written = await archiveItem(
          user.uid,
          encryption,
          {
            itemId,
            summary: `${payload.name}: archived.`,
            note: why,
            heldChoice: isAskingHeld ? heldChoice : null,
          },
          today,
        );
        if (written) onClose();
        else setError(LIFECYCLE_WORDS.alreadyArchived);
      }
    } catch (saveError) {
      setError(
        getErrorMessage(saveError, 'This did not save. Nothing was changed.'),
      );
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  const backToSheet = () => setPhase('sheet');

  const isEditable =
    canChange &&
    header?.archivedAt == null &&
    (itemKind === 'envelope' || itemKind === 'goal' || itemKind === 'bill');

  if (phase === 'change') {
    if (version.kind === 'bill' && isPausing) {
      return (
        <PauseBillSheet
          itemId={itemId}
          payload={version.payload}
          paidDueOn={paid.isPaid ? (payment?.dueOn ?? null) : null}
          onClose={onClose}
          onCancel={backToSheet}
        />
      );
    }
    if (version.kind === 'bill') {
      return (
        <BillForm
          isOpen
          title={payload.name}
          editing={{ itemId, payload: version.payload }}
          presetDayKey={presetDayKey}
          presetEventId={presetEventId}
          planAhead={planAhead ?? undefined}
          openStep={openStep as BillStepId | null}
          onClose={onClose}
          onCancel={backToSheet}
        />
      );
    }
    if (version.kind === 'envelope') {
      return (
        <EnvelopeForm
          isOpen
          title={payload.name}
          editing={{ itemId, payload: version.payload }}
          startFunding={lastFunding}
          presetDayKey={presetDayKey}
          presetEventId={presetEventId}
          planAhead={planAhead ?? undefined}
          openStep={openStep as EnvelopeStepId | null}
          onClose={onClose}
          onCancel={backToSheet}
        />
      );
    }
    if (version.kind === 'goal') {
      return (
        <GoalForm
          isOpen
          title={payload.name}
          editing={{ itemId, payload: version.payload }}
          presetDayKey={presetDayKey}
          presetEventId={presetEventId}
          planAhead={planAhead ?? undefined}
          openStep={openStep as GoalStepId | null}
          onClose={onClose}
          onCancel={backToSheet}
        />
      );
    }
    return (
      <IncomeForm
        isOpen
        title={payload.name}
        defaultFrequency={null}
        isPause={isPausing}
        presetDayKey={presetDayKey}
        presetEventId={presetEventId}
        planAhead={planAhead ?? undefined}
        openStep={openStep as IncomeStepId | null}
        editing={
          version.kind === 'source'
            ? { itemId, kind: 'source', payload: version.payload }
            : { itemId, kind: 'payLine', payload: version.payload }
        }
        onClose={onClose}
        onCancel={backToSheet}
      />
    );
  }

  if (phase === 'purchaseDetail' && purchaseId !== null) {
    return (
      <PurchaseScreen
        key={purchaseId}
        purchaseId={purchaseId}
        fallback={placed?.id === purchaseId ? placed : null}
        onOpen={setPurchaseId}
        onClose={backToSheet}
        openedFromBillId={itemKind === 'bill' ? itemId : null}
      />
    );
  }

  if (phase === 'purchase') {
    return (
      <PurchaseForm
        isOpen
        presetEnvelopeId={itemId}
        onClose={onClose}
        onCancel={backToSheet}
      />
    );
  }

  if (
    phase === 'funds' &&
    (version.kind === 'source' || version.kind === 'payLine')
  ) {
    return (
      <PairingsEditor
        isOpen
        title={ITEM_SHEET_WORDS.fundsTitle(payload.name)}
        fromLabel={payload.name}
        locked={[]}
        initial={pairingsSeed ?? pairings}
        change={{ itemId, kind: version.kind, current: version.payload }}
        payAmount={version.kind === 'payLine' ? version.payload.amount : null}
        oncePay={
          version.kind === 'payLine' &&
          version.payload.schedule.kind === 'once' &&
          version.payload.isKeptFree !== true
            ? {
                amount: version.payload.amount,
                onKeepFree: () => {
                  setPairingsSeed(null);
                  setIsPausing(false);
                  setPlanAhead(null);
                  setOpenStep('use');
                  setPhase('change');
                },
              }
            : undefined
        }
        onClose={() => {
          if (pairingsSeed === null) return onClose();
          setPairingsSeed(null);
          backToSheet();
          goTo('payItems');
        }}
        onCancel={() => {
          const isFromPayItems = pairingsSeed !== null;
          setPairingsSeed(null);
          backToSheet();
          if (isFromPayItems) goTo('payItems');
        }}
      />
    );
  }

  const chips =
    view === 'end'
      ? LIFECYCLE_WORDS.chipsEnd
      : view === 'archive'
        ? LIFECYCLE_WORDS.chipsArchive
        : envelope !== null
          ? LIFECYCLE_WORDS.envelopeChipsPause
          : LIFECYCLE_WORDS.chipsPause;
  const getBlocker = () => {
    if (view === 'end' && !isEndValid) return LIFECYCLE_WORDS.endBlocker;
    if (view === 'pause' && !isPauseValid) return LIFECYCLE_WORDS.pauseBlocker;
    if (isAskingHeld && heldChoice === null) return HELD_WORDS.blocker;
    return null;
  };
  const blocker = getBlocker();
  const isArchivable =
    itemKind !== 'source' && header?.archivedAt == null && !isFeeBill;
  const keptInRow = (
    <>
      {canChange &&
        (itemKind === 'envelope' ||
          itemKind === 'goal' ||
          itemKind === 'bill') &&
        isArchivable &&
        openAccounts.length > 0 && (
          <ActionRow
            isGrouped
            hasChevron
            icon={
              keptInAccount && !isKeptInAsked ? (
                <BankDot
                  name={keptInAccount.institution}
                  linkId={keptInAccount.linkId}
                />
              ) : (
                <Wallet />
              )
            }
            label={
              keptInAccount && !isKeptInAsked
                ? ACCOUNT_WORDS.keptIn(keptInAccount.name)
                : ACCOUNT_WORDS.keptInLabel
            }
            endNote={
              isKeptInAsked && (
                <>
                  <KeptInMark />
                  {ACCOUNT_WORDS.keptInChooseNote}
                </>
              )
            }
            subtitle={getKeptInSubtitle()}
            onClick={
              keptInAccount === null || isKeptInAsked
                ? openHeldIn
                : () => setIsChoosingKept(true)
            }
          />
        )}
    </>
  );
  const isKeptInFirst = isKeptInAsked && canChange && isArchivable;

  const isPinned = homePins.pins.includes(itemId);
  const isStoppable = isArchivable && (endedAt === null || endedAt >= today);
  const isTrackEnvelope = itemKind === 'envelope' && isTrackingLevel(level);
  const partOfEvent =
    events.find(
      ({ version: eventVersion }) =>
        eventVersion.payload.state === 'open' &&
        eventVersion.payload.links.some((link) => link.itemId === itemId),
    ) ?? null;
  const convertTargets = CONVERT_TARGETS[itemKind] ?? [];
  const canConvert =
    canChange &&
    convertTargets.length > 0 &&
    (isArchivable || isFeeBill) &&
    endedAt === null &&
    hasStarted;
  const billEvent =
    itemKind === 'bill'
      ? findBillEvent(
          itemId,
          events.map(({ version: eventVersion }) => eventVersion.payload),
        )
      : null;
  const getConvertLock = () => {
    if (isFeeBill) return { reason: CONVERT_WORDS.lockedFee, canMoveIn: false };
    if (billEvent !== null) {
      return {
        reason: CONVERT_WORDS.lockedBillOfEvent(billEvent),
        canMoveIn: false,
      };
    }
    if (linkedEvent !== null) {
      return {
        reason: CONVERT_WORDS.lockedGoalLinked(
          linkedEvent.version.payload.name,
        ),
        canMoveIn: false,
      };
    }
    if (partOfEvent !== null) {
      return {
        reason: CONVERT_WORDS.lockedPartOf(partOfEvent.version.payload.name),
        canMoveIn: false,
      };
    }
    if (itemKind !== 'bill' && heldCents < 0 && !isHidden) {
      return {
        reason: CONVERT_WORDS.lockedOver(payload.name, formatCents(-heldCents)),
        canMoveIn: true,
      };
    }
    return null;
  };
  const convertLock = canConvert ? getConvertLock() : null;
  const isFunded = itemKind === 'source' || itemKind === 'payLine';
  const canSetHeld =
    canChange &&
    (itemKind === 'envelope' || itemKind === 'goal') &&
    isArchivable &&
    hasStarted;
  const hasBillRow =
    itemKind === 'bill' &&
    version !== null &&
    version.effectiveFrom <= today &&
    !isShownPaused &&
    paid.isReady &&
    payment !== null &&
    !(isSelfPaying && !paid.isPaid);
  const isOutOfReach =
    billShortCents > 0 &&
    payment != null &&
    !isFundable(payment, billFacts.payments[itemId] ?? [], today);
  const coverCents = billShortCents || (laterShort?.cents ?? 0);
  // A bill says it in its fill row; an envelope or goal has no such row.
  const shortLater =
    itemKind !== 'bill' && heldCents >= 0 ? (shortEntry ?? null) : null;
  const canCoverBill =
    hasStarted &&
    hasSpare &&
    coverCents > 0 &&
    !isOutOfReach &&
    (canChange || hasBillRow);
  const coverButton = canCoverBill && (
    <Button
      type='button'
      variant='secondary'
      className='w-full'
      onClick={() => goTo('cover')}
    >
      {COVER_FROM_WORDS.cover}
    </Button>
  );
  const payerRows =
    version.kind === 'payLine'
      ? payers
          .filter((payer) => payer.payLineId === itemId)
          .map((payer) => ({
            id: payer.id,
            name: MEMORY_WORDS.payerRow(payer.merchantName),
          }))
      : [];
  const canForget =
    itemKind === 'bill' && isTrackingLevel(level) && learnedCount > 0;
  const onceUse =
    version.kind === 'payLine' && version.payload.schedule.kind === 'once'
      ? { isKeptFree: version.payload.isKeptFree === true }
      : null;

  // A $0 payment has no fill row, so money already set aside for it is said here.
  const heldOnEmpty =
    itemKind === 'bill' &&
    payment?.paid === null &&
    payment.totalCents === 0 &&
    payment.fundedCents > 0
      ? LATE_BILL_WORDS.rowHeld(formatCentsShort(payment.fundedCents))
      : null;
  const getOwnHero = (): {
    label: string;
    figure?: string;
    fact?: string;
    priority?: Priority;
    secondFact?: string | null;
  } => {
    if (itemKind === 'payLine') {
      const pay = payload as PayLineSealed;
      return {
        label:
          pay.schedule.kind === 'once'
            ? ITEM_SHEET_R2_WORDS.oncePay
            : ITEM_SHEET_R2_WORDS.eachTime,
        figure: formatCentsShort(
          pick(
            effectiveStance(planStance, pay.stanceOverride),
            pay.amount,
            'income',
          ),
        ),
        secondFact: pay.hourly ? describeHourly(pay.hourly) : null,
      };
    }
    if (itemKind === 'bill') {
      const bill = payload as BillSealed;
      return {
        label: ITEM_SHEET_R2_WORDS.eachTime,
        figure: formatCentsShort(
          pick(
            effectiveStance(planStance, bill.stanceOverride),
            bill.amount,
            'expense',
          ),
        ),
        fact: PRIORITY_LABELS[bill.priority],
        priority: bill.priority,
      };
    }
    if (itemKind === 'envelope' || itemKind === 'goal') {
      const own = payload as EnvelopeSealed | GoalSealed;
      return {
        label: ITEM_SHEET_R2_WORDS.eachTime,
        figure: getChangeFigure(version)?.text,
        fact: PRIORITY_LABELS[own.priority],
        priority: own.priority,
      };
    }
    return { label: 'Income source' };
  };
  const ownQuick: NonNullable<ItemSheetProps['quickChange']> =
    itemKind === 'source'
      ? { label: ITEM_SHEET_R2_WORDS.changeName, step: 'sourceName' }
      : {
          label: ITEM_SHEET_R2_WORDS.change,
          step: itemKind === 'goal' ? 'target' : 'amount',
        };

  const openChange = (step: string | null) => {
    setIsPausing(false);
    setPlanAhead(null);
    setOpenStep(step);
    setPhase('change');
  };
  const openPause = () => {
    setIsPausing(true);
    setPlanAhead('stretch');
    setOpenStep(null);
    setPhase('change');
  };
  const openBillPause = () => {
    setIsPausing(true);
    setPlanAhead(null);
    setOpenStep(null);
    setPhase('change');
  };
  const planAheadChoices: PlanAheadChoice[] =
    !canChange || !isStoppable
      ? []
      : [
          'amount',
          'stretch',
          ...(itemKind === 'payLine' ? (['pause'] as const) : []),
        ];
  const planAheadOn = (choice: PlanAheadChoice) => {
    if (choice === 'amount' || choice === 'stretch') {
      setIsPausing(false);
      setPlanAhead(choice === 'amount' ? 'date' : 'stretch');
      setOpenStep('amount');
      setPhase('change');
      return;
    }
    openPause();
  };
  const openChangeSheet = (change: PlanChange, isFromList: boolean) => {
    goTo('changeSheet');
    setFocusedChange(getChangeRef(change));
    setIsChangeFromList(isFromList);
  };
  const openHistory = () => goTo('history');

  /** The line under Mark paid, one entry for each part that may start a new line. */
  const getMarkPaidSub = (
    due: NonNullable<typeof payment>,
    marking: typeof paid,
    cardName: string | null,
    effect: ReturnType<typeof useMarkEffect>,
  ): string[] => {
    const charged = cardName === null ? null : CARD_WORDS.chargedTo(cardName);
    const alone = charged === null ? [] : [charged];
    if (marking.needsAmount || effect === null) return alone;
    const { freeChangeCents } = effect;
    const isOver = isLeftOver(effect, isHidden);
    const addOver = (texts: string[]) =>
      texts.map((text, index) =>
        isOver && index === texts.length - 1
          ? getLeftOverText(text, effect, formatCentsShort)
          : text,
      );
    const named = describePaidSources(effect, formatCentsShort);
    if (named.length === 0) {
      if (freeChangeCents === 0 || (charged !== null && !isOver)) return alone;
      const change = formatCentsShort(Math.abs(freeChangeCents));
      return [
        ...alone.map((text) => `${text}.`),
        ...addOver([
          freeChangeCents > 0
            ? `${ITEM_SHEET_R2_WORDS.freeUpText(change)}.`
            : ITEM_SHEET_R2_WORDS.paidFromFreeText(change),
        ]),
      ];
    }
    const sources = addOver(named);
    const [first, ...others] = sources;
    if (due.dueOn <= today) return [...alone, ...sources];
    return [
      ...alone.map((text) => `${text}.`),
      ITEM_SHEET_R2_WORDS.ifPaidToday(first),
      ...others,
    ];
  };
  const renderMarkPaidSub = (parts: readonly string[]) =>
    parts.length > 0 && (
      <p className='text-muted-foreground text-center text-[13px]'>
        {parts.map((part, index) => (
          <Fragment key={part}>
            {index > 0 && ' '}
            <span className='inline-block'>
              {mask(part)}
              {index < parts.length - 1 && !part.endsWith('.') && ','}
            </span>
          </Fragment>
        ))}
      </p>
    );
  const markPaidSub =
    hasBillRow && payment && !paid.isPaid
      ? getMarkPaidSub(payment, paid, paidWithCard, shownEffect)
      : [];
  const forget = async () => {
    const isConfirmed = await confirm({
      title: AUTO_PAY_WORDS.forgetTitle(payload.name),
      message: AUTO_PAY_WORDS.forgetBody(payload.name, isAutopayBill),
      confirmText: AUTO_PAY_WORDS.forgetConfirm,
    });
    if (isConfirmed) void forgetMatch(itemId, payload.name);
  };

  const ownHero = getOwnHero();
  const emoji = 'emoji' in payload ? (payload.emoji ?? null) : null;
  const paidNext = isNextPayment ? (payment?.paid ?? null) : null;
  const quick =
    quickChange ?? (figureLabel === undefined ? ownQuick : undefined);
  const isPlainEdit =
    canChange &&
    (!dayAction || kind !== 'bill') &&
    (quick === undefined || quick.label === ITEM_SHEET_R2_WORDS.change);
  // An envelope or goal paused on its own page starts again the way that page does it.
  const restart = () => {
    if (pause?.kind === 'bill' || pause?.isFromRoom) void startAgain(itemId);
    else if (goal && !isUnfunded) goTo('resume');
    else openChange('often');
  };
  const startAgainButton = (
    <Button
      type='button'
      variant={isShownPaused ? 'primary' : 'secondary'}
      className='w-full gap-2'
      onClick={restart}
    >
      <Play className='h-4 w-4' aria-hidden='true' />
      {PLAN_ROOM_WORDS.startAgain}
    </Button>
  );
  const baseTiles: (ActionTile | false)[] = [
    canSetHeld && {
      key: 'setHeld',
      icon: <Scale />,
      label: ITEM_TILE_WORDS.setAmount,
      onClick: () => goTo('setHeld'),
    },
    canChange &&
      itemKind === 'bill' &&
      header?.archivedAt == null &&
      payment !== null &&
      payment.paid === null && {
        key: 'setAside',
        icon: <Coins />,
        label: ITEM_TILE_WORDS.setAside,
        onClick: () => (hasStarted ? goTo('setAside') : setIsStartOpen(true)),
      },
    isPlainEdit && {
      key: 'edit',
      icon: <Pencil />,
      label: ITEM_TILE_WORDS.edit,
      onClick: () => openChange(quick?.step ?? null),
    },
    canChange &&
      (isTrackEnvelope || (itemKind === 'goal' && hasStarted)) &&
      isArchivable &&
      heldCents > 0 && {
        key: 'move',
        icon: <ArrowLeftRight />,
        label: ITEM_TILE_WORDS.move,
        onClick: () => goTo('move'),
      },
    isFunded && {
      key: 'payItems',
      icon: <Link2 />,
      label: ITEM_TILE_WORDS.payItems,
      onClick: () => goTo('payItems'),
    },
  ];
  const fixedTiles = isEditable
    ? []
    : baseTiles.filter((tile): tile is ActionTile => !!tile);
  const isPlanTile =
    !isEditable && fixedTiles.length < 3 && planAheadChoices.length > 0;
  const tiles = isPlanTile
    ? [
        ...fixedTiles,
        {
          key: 'planChange',
          icon: <CalendarPlus />,
          label: ITEM_TILE_WORDS.planChange,
          onClick: () => goTo('planChoice'),
        },
      ]
    : fixedTiles;
  const canMove =
    canChange &&
    (isTrackEnvelope || (itemKind === 'goal' && hasStarted)) &&
    isArchivable &&
    heldCents > 0;
  const canSetAside =
    canChange &&
    itemKind === 'bill' &&
    header?.archivedAt == null &&
    payment !== null &&
    payment.paid === null;
  const canPause =
    isStoppable && !!(goal ?? envelope) && !isPaused && !isUnfunded;
  const getDeletePagePause = () => {
    if (itemKind === 'bill') return isStoppable ? openBillPause : null;
    return canPause
      ? () => {
          backToSheet();
          goTo('pause');
        }
      : null;
  };
  const moreNames: string[] = [
    canPlanOnHorizon &&
      !linkedEvent &&
      itemKind !== 'goal' &&
      ITEM_TILE_WORDS.moreHorizon,
    isEditable &&
      itemKind === 'envelope' &&
      canSetHeld &&
      ITEM_TILE_WORDS.moreSetAmount,
    isEditable && itemKind === 'goal' && canMove && ITEM_TILE_WORDS.moreMove,
    isEditable && canSetAside && ITEM_TILE_WORDS.moreSetAside,
    isEditable && planAheadChoices.length > 0 && ITEM_TILE_WORDS.morePlan,
    isTrackEnvelope && ITEM_TILE_WORDS.moreAlerts,
    isTrackEnvelope && ITEM_TILE_WORDS.moreCheck,
    ...(canConvert ? convertTargets.map((to) => CONVERT_ROWS[to].more) : []),
    canChange && isGroupable && ITEM_TILE_WORDS.moreFor,
    canForget && ITEM_TILE_WORDS.moreForget,
    itemKind === 'envelope' && isArchivable && ITEM_TILE_WORDS.morePin,
  ].filter((name) => typeof name === 'string');
  const moreStopName =
    isStoppable && !(canChange && itemKind === 'payLine')
      ? ITEM_TILE_WORDS.moreStop
      : isArchivable && !isEditable
        ? ITEM_TILE_WORDS.moreArchive
        : null;
  const amountStep = isUnfunded ? 'often' : 'amount';
  const isPayQuick = canChange && itemKind === 'payLine' && isStoppable;
  const payFigure =
    version.kind === 'payLine' ? getChangeFigure(version)?.text : undefined;
  const billAmountLine =
    itemKind === 'bill'
      ? mask(describeBillAmountLine(payload as BillSealed, planStance))
      : '';
  const quickRows: {
    key: string;
    icon: ReactNode;
    label: string;
    subtitle?: string;
    onClick: () => void;
  }[] = [
    itemKind === 'envelope' && {
      key: 'amount',
      icon: <Pencil />,
      label: ITEM_QUICK_WORDS.howMuch,
      subtitle: envelope ? mask(describeFundingShort(envelope.funding)) : '',
      onClick: () => openChange(amountStep),
    },
    itemKind === 'bill' &&
      quickChange && {
        key: 'quick',
        icon: <Pencil />,
        label:
          quickChange.step === 'amount'
            ? ITEM_QUICK_WORDS.theAmount
            : quickChange.label,
        subtitle:
          quickChange.step === 'amount' ? billAmountLine : quickChange.subtitle,
        onClick: () => openChange(quickChange.step),
      },
    itemKind === 'bill' &&
      !isFeeBill &&
      quickChange?.step !== 'amount' && {
        key: 'amount',
        icon: <Pencil />,
        label: ITEM_QUICK_WORDS.theAmount,
        subtitle: billAmountLine,
        onClick: () => openChange('amount'),
      },
    itemKind === 'goal' && {
      key: 'amount',
      icon: <Pencil />,
      label: ITEM_QUICK_WORDS.eachPay,
      subtitle: isPaused
        ? HOW_OFTEN_WORDS.notBeingAdded
        : goal
          ? mask(describeFundingShort(goal.funding, [], 'goal'))
          : '',
      onClick: () => openChange(amountStep),
    },
    itemKind === 'envelope' &&
      canMove && {
        key: 'move',
        icon: <ArrowLeftRight />,
        label: MOVE_WORDS.open,
        subtitle: ITEM_QUICK_WORDS.moveSub,
        onClick: () => goTo('move'),
      },
    itemKind === 'goal' &&
      canSetHeld && {
        key: 'setHeld',
        icon: <Coins />,
        label: ITEM_QUICK_WORDS.putIn,
        subtitle: ITEM_QUICK_WORDS.putInSub,
        onClick: () => goTo('setHeld'),
      },
    itemKind === 'goal' &&
      canPlanOnHorizon &&
      !linkedEvent && {
        key: 'horizon',
        icon: <CalendarClock />,
        label: HORIZON_PLAN_WORDS.door,
        subtitle: ITEM_QUICK_WORDS.horizonSub,
        onClick: () => goTo('horizonPlan'),
      },
    itemKind === 'goal' &&
      canPause && {
        key: 'pause',
        icon: <Pause />,
        label: ITEM_QUICK_WORDS.pause,
        onClick: () => goTo('pause'),
      },
    itemKind === 'bill' &&
      pause === null &&
      planAheadChoices.includes('stretch') && {
        key: 'pause',
        icon: <Pause />,
        label: ITEM_QUICK_WORDS.pause,
        subtitle: ITEM_QUICK_WORDS.pauseBillSub,
        onClick: openBillPause,
      },
    isTrackEnvelope && {
      key: 'purchases',
      icon: <ReceiptText />,
      label: SPEND_WORDS.title,
      onClick: () => goTo('purchases'),
    },
    isPayQuick && {
      key: 'amount',
      icon: <Pencil />,
      label: ITEM_QUICK_WORDS.theAmount,
      subtitle: mask(payFigure ?? ''),
      onClick: () => openChange('amount'),
    },
    isPayQuick && {
      key: 'often',
      icon: <CalendarClock />,
      label: ITEM_QUICK_WORDS.howPaid,
      onClick: () => openChange('often'),
    },
    isPayQuick && {
      key: 'end',
      icon: <CalendarOff />,
      label: LIFECYCLE_WORDS.end,
      onClick: () => {
        setEndPick('');
        goTo('end');
      },
    },
    isEditable &&
      itemKind !== 'goal' && {
        key: 'history',
        icon: <History />,
        label: ITEM_SHEET_WORDS.history,
        onClick: openHistory,
      },
  ].filter((row) => !!row);
  if (phase === 'edit') {
    const funding = (goal ?? envelope)?.funding ?? null;
    const deleting = isArchivable
      ? {
          heldCents: holdsMoney && !isReleased ? heldCents : 0,
          eachPay:
            funding === null || isUnfunded || pairedNames !== ''
              ? null
              : describeFundingShort(funding),
          pairedNames: pairedNames === '' ? [] : pairedNames.split('\n'),
          paidFirstNames,
          onPause: getDeletePagePause(),
        }
      : null;
    const shared = { onClose, onCancel: backToSheet, deleting };
    if (version.kind === 'bill') {
      return (
        <BillEditScreen
          {...shared}
          editing={{ itemId, payload: version.payload }}
          presets={{ presetDayKey, presetEventId }}
        />
      );
    }
    if (version.kind === 'envelope') {
      return (
        <EnvelopeEditScreen
          {...shared}
          editing={{ itemId, payload: version.payload }}
          presets={{
            presetDayKey,
            presetEventId,
            startFunding: lastFunding,
          }}
        />
      );
    }
    if (version.kind === 'goal') {
      return (
        <GoalEditScreen
          {...shared}
          editing={{ itemId, payload: version.payload }}
          presets={{ presetDayKey, presetEventId }}
        />
      );
    }
  }

  // The caller's figure and date are of the payment it opened on, not of the older one shown.
  const switchedHero =
    itemKind === 'bill' && payment !== null && !isOpened
      ? {
          label: paid.isPaid
            ? ITEM_SHEET_R2_WORDS.latePaymentPaid
            : ITEM_SHEET_R2_WORDS.latePayment,
          figure: formatCentsShort(payment.totalCents),
          fact: [
            ownHero.fact,
            ITEM_SHEET_R2_WORDS.dueFact(formatDateOrdinalUTC(payment.dueOn)),
          ]
            .filter(Boolean)
            .join(' · '),
        }
      : null;
  const hasUrgentRow =
    isKeptInFirst ||
    (itemKind === 'bill' &&
      (check?.kind === 'amount' || check?.kind === 'charge')) ||
    (canChange && !!dayAction) ||
    (hasBillRow && offeredDueOn !== null && !paid.isPaid) ||
    (hasBillRow && paid.isPaid) ||
    (itemKind === 'bill' && !!lateMarked);
  const sheetRows = (
    <>
      {isChoosingKept && keptInAccount && (
        <ChoiceTilesSheet
          title={ACCOUNT_WORDS.keptInChoiceTitle(payload.name)}
          onClose={() => setIsChoosingKept(false)}
          choices={[
            {
              key: 'see',
              icon: <Landmark />,
              label: ACCOUNT_WORDS.keptInSee(keptInAccount.name),
              subtitle: ACCOUNT_WORDS.keptInSeeSub,
              onPick: () => {
                setIsChoosingKept(false);
                setOpenedAccount({
                  accountId: keptInAccount.id,
                  view: 'menu',
                });
              },
            },
            {
              key: 'choose',
              icon: <Wallet />,
              label: ACCOUNT_WORDS.keptInChoose,
              subtitle: ACCOUNT_WORDS.keptInChooseSub,
              onPick: () => {
                setIsChoosingKept(false);
                openHeldIn();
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
      {isChoosingAdd && (
        <ChoiceTilesSheet
          title={FROM_SPEND_WORDS.chooserTitle(payload.name)}
          choices={[
            {
              key: 'new',
              icon: <Plus />,
              label: FROM_SPEND_WORDS.newPurchase,
              onPick: () => {
                setIsChoosingAdd(false);
                setPhase('purchase');
              },
            },
            {
              key: 'spend',
              icon: <ListChecks />,
              label: FROM_SPEND_WORDS.fromSpend,
              onPick: () => {
                setIsChoosingAdd(false);
                goTo('fromSpend');
              },
            },
          ]}
          onClose={() => setIsChoosingAdd(false)}
        />
      )}
      {isStartOpen && (
        <StartingAmountsSheet isOpen onClose={() => setIsStartOpen(false)} />
      )}
      {isAskingPaid && payment && (
        <PaidAmountSheet
          payment={toBillAmountPayment(
            payload.name,
            payment,
            paidWithCard,
            paid.getEffect,
          )}
          onMark={paid.mark}
          onClose={() => setIsAskingPaid(false)}
        />
      )}
      {isAskingOther && otherPayment && (
        <PaidAmountSheet
          payment={{
            ...toBillAmountPayment(
              payload.name,
              otherPayment,
              otherCardName,
              paidOther.getEffect,
            ),
            name: `${payload.name} due ${formatDateOrdinalUTC(otherPayment.dueOn)}`,
          }}
          onMark={paidOther.mark}
          onClose={() => setIsAskingOther(false)}
        />
      )}
      {isCorrecting && check?.kind === 'amount' && (
        <AutoAmountSheet
          billId={itemId}
          billName={payload.name}
          dueOn={check.dueOn}
          onClose={() => setIsCorrecting(false)}
        />
      )}
    </>
  );
  const otherRows = (
    <>
      {seeAction && (
        <ActionRow
          isGrouped
          hasChevron
          icon={<FolderOpen />}
          label={seeAction.label}
          subtitle={seeAction.subtitle}
          onClick={seeAction.onOpen}
        />
      )}
      {canChange && linkAction && (
        <ActionRow
          isGrouped
          hasChevron
          icon={linkAction.icon}
          label={linkAction.label}
          subtitle={linkAction.subtitle}
          onClick={linkAction.onOpen}
        />
      )}
      {canChange && payAction && (
        <ActionRow
          isGrouped
          hasChevron
          icon={payAction.icon}
          label={payAction.label}
          subtitle={payAction.subtitle}
          endNote={
            isChargedToAsked && (
              <>
                <KeptInMark />
                {ACCOUNT_WORDS.keptInChooseNote}
              </>
            )
          }
          onClick={() => openChange(payAction.step)}
        />
      )}
      {canChange && maxAction && (
        <ActionRow
          isGrouped
          hasChevron
          icon={maxAction.icon ?? <Ruler />}
          label={maxAction.label}
          subtitle={maxAction.subtitle}
          onClick={() => openChange(maxAction.step)}
        />
      )}
      {canChange && isLimitReached && isArchivable && (
        <ActionRow
          isGrouped
          icon={<Ruler />}
          label={ITEM_SHEET_R2_WORDS.removeLimit}
          subtitle={ITEM_SHEET_R2_WORDS.removeLimitSub}
          onClick={() => void removeLimit()}
        />
      )}
      {isStoppable && isUnfunded && pause === null && (
        <ActionRow
          isGrouped
          hasChevron
          icon={<Play />}
          label={
            envelope === null
              ? LIFECYCLE_WORDS.resume
              : LIFECYCLE_WORDS.envelopeResume
          }
          onClick={() => openChange('often')}
        />
      )}
      {isStoppable && goal && isPaused && !isUnfunded && pause === null && (
        <ActionRow
          isGrouped
          hasChevron
          icon={<Play />}
          label={LIFECYCLE_WORDS.resume}
          subtitle={ITEM_SHEET_R2_WORDS.resumeSub}
          onClick={() => goTo('resume')}
        />
      )}
      {!isKeptInFirst && keptInRow}
      {hasBillRow && payment && !paid.isPaid && canPutOff(payment, today) && (
        <PutOffRow billId={itemId} dueOn={payment.dueOn} today={today} />
      )}
      {itemKind === 'bill' && matchedPurchase && (
        <ActionRow
          isGrouped
          hasChevron
          icon={<ReceiptText />}
          label={mask(
            AUTO_PAY_WORDS.paidByCharge(
              matchedPurchase.label?.trim() ||
                matchedPurchase.merchant?.trim() ||
                AUTO_PAY_WORDS.noMerchant,
              formatCents(matchedPurchase.amountCents),
              formatDateOrdinalUTC(matchedPurchase.date),
            ),
          )}
          onClick={() => {
            setPurchaseId(matchedPurchase.id);
            setPhase('purchaseDetail');
          }}
        />
      )}
      {goal && (
        <GoalBalanceDoor
          goalId={itemId}
          goal={goal}
          today={today}
          title={balanceTitle}
          onOpen={() => goTo('balance')}
        />
      )}
      {goal && linkedEvent && (
        <ActionRow
          isGrouped
          hasChevron
          icon={<CalendarClock />}
          label={HORIZON_PLAN_WORDS.partOf(linkedEvent.version.payload.name)}
          onClick={() => goTo('horizonLink')}
        />
      )}
      {isTrackEnvelope && (
        <>
          {!isEditable && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<ReceiptText />}
              label={SPEND_WORDS.title}
              onClick={() => goTo('purchases')}
            />
          )}
          {canChange && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<Waves />}
              label={SPILL_WORDS.row}
              subtitle={mask(
                savedSpill.length === 0
                  ? SPILL_WORDS.rowEmpty
                  : savedSpill.map(spillNameOf).join(', then '),
              )}
              onClick={openSpill}
            />
          )}
        </>
      )}
      {canChange && onceUse !== null && (
        <ActionRow
          isGrouped
          hasChevron
          icon={<Coins />}
          label={FORM_FLOW_WORDS.useLabel}
          subtitle={
            onceUse.isKeptFree
              ? FORM_FLOW_WORDS.useFree
              : FORM_FLOW_WORDS.usePlan
          }
          onClick={() => openChange('use')}
        />
      )}
      {!(isEditable && itemKind !== 'goal') && (
        <ActionRow
          isGrouped
          hasChevron
          icon={<History />}
          label={ITEM_SHEET_WORDS.history}
          onClick={openHistory}
        />
      )}
      {payerRows.length > 0 && (
        <ActionRow
          isGrouped
          hasChevron
          icon={<Route />}
          label={MEMORY_WORDS.payersRow}
          subtitle={MEMORY_WORDS.payersRowSub}
          onClick={() => setIsShowingPayers(true)}
        />
      )}
      {canRelease && (
        <ActionRow
          isGrouped
          icon={<HandCoins />}
          label={HELD_WORDS.release}
          subtitle={
            releaseOn > today
              ? HELD_WORDS.releaseOn(formatDateOrdinalUTC(releaseOn))
              : HELD_WORDS.releaseNow
          }
          isDisabled={isReleasing}
          onClick={() => void release()}
        />
      )}
    </>
  );
  const menu = (
    <div className='space-y-4 [@media(max-height:599px)]:space-y-2.5'>
      {onBackToCaller && <BackLink onBack={onBackToCaller} />}
      {lateSplit !== null && (
        <p
          className={join(
            'text-sm font-medium',
            isLateShort(lateSplit) && !isHidden
              ? 'text-(--runway-warning-ink)'
              : 'text-foreground',
          )}
        >
          {isLateShort(lateSplit) && !isHidden && (
            <TriangleAlert
              className='mr-1.5 inline-block h-4 w-4 align-[-3px]'
              aria-hidden='true'
            />
          )}
          {isHidden ? (
            LATE_BILL_WORDS.rowShort(
              lateSplit.count,
              formatDateOrdinalUTC(lateSplit.firstDueOn),
              null,
            )
          ) : (
            <MaskedText>{describeLateBill(lateSplit)}</MaskedText>
          )}
        </p>
      )}
      <SheetHead
        isCentered={isEditable}
        mark={
          isEditable ? <ItemBadge name={payload.name} emoji={emoji} /> : null
        }
        progress={
          isEditable && goal
            ? Math.min(1, Math.max(0, heldCents / goal.targetCents))
            : null
        }
        label={
          switchedHero?.label ??
          (paidNext
            ? formatDateOrdinalUTC(paidNext.dueOn)
            : isShownPaused
              ? PLAN_ROOM_WORDS.pausedRow
              : (figureLabel ?? ownHero.label))
        }
        figure={
          switchedHero?.figure ??
          (paidNext
            ? formatCentsShort(paidNext.amountCents)
            : (figure ?? ownHero.figure))
        }
        suffix={switchedHero ? undefined : figureSuffix}
        fact={switchedHero?.fact ?? fact ?? ownHero.fact}
        priority={
          factPriority ?? (!switchedHero && fact ? undefined : ownHero.priority)
        }
        secondFact={secondFact ?? heldOnEmpty ?? ownHero.secondFact}
        isSecondFactWarning={isSecondFactWarning}
        help={help}
      />
      {extra}
      {itemKind === 'envelope' && (
        <NextFillRow
          itemId={itemId}
          name={payload.name}
          today={today}
          heldCents={heldCents}
          hasDoor={presetDayKey === undefined}
          exceptDayKey={fromDayKey}
          canCover={canChange && hasStarted && isArchivable}
          stopAtCents={
            envelope !== null &&
            canChange &&
            hasStarted &&
            isArchivable &&
            !isUnfunded &&
            envelope.maxCents === null &&
            envelope.funding.cadence.kind === 'calendar' &&
            envelope.funding.cadence.period === 'yearly' &&
            envelope.funding.amount.kind === 'exact' &&
            envelope.funding.amount.cents > 0
              ? envelope.funding.amount.cents
              : null
          }
          onSetAmounts={() => goTo('cover')}
        />
      )}
      {envelope !== null && envelope.maxCents !== null && (
        <FillLimitRow
          limitCents={envelope.maxCents}
          heldCents={heldCents}
          waitingBelowCents={
            isRefillWaiting
              ? getRefillBelowCents(envelope.maxCents, envelope.refillBelow)
              : null
          }
          onOpen={canChange ? () => openChange('max') : null}
        />
      )}
      {billFill !== null && (
        <BillFillRow
          fill={billFill}
          once={billOnce}
          onOpen={() => goTo('fill')}
        />
      )}
      {laterShort && (
        <InlineNotice tone='warning'>
          <MaskedText>
            {BILL_WORDS.shortForLead(
              formatCentsShort(laterShort.cents),
              formatDateOrdinalUTC(laterShort.dueOn),
            )}
          </MaskedText>
        </InlineNotice>
      )}
      {coverButton}
      {shortLater && (
        <InlineNotice tone='warning'>
          <MaskedText>
            {SHORT_WORDS.rowShort(
              formatCentsShort(shortLater.shortCents),
              formatDateOrdinalUTC(shortLater.on),
            )}
          </MaskedText>
          {canChange && hasStarted && hasSpare && (
            <Button
              type='button'
              variant='secondary'
              className='mt-2 w-full'
              onClick={() => goTo('cover')}
            >
              {COVER_FROM_WORDS.cover}
            </Button>
          )}
        </InlineNotice>
      )}
      {isShownPaused && canChange && startAgainButton}
      {isTrackEnvelope && (
        <Button
          type='button'
          variant={pause === null ? 'primary' : 'secondary'}
          className='w-full gap-2'
          onClick={() =>
            fromSpend.length > 0 ? setIsChoosingAdd(true) : setPhase('purchase')
          }
        >
          <ShoppingBag className='h-4 w-4' aria-hidden='true' />
          {SPEND_WORDS.envelopeAdd}
        </Button>
      )}
      {hasBillRow && payment && !paid.isPaid && (
        <div className='space-y-1.5'>
          <Button
            type='button'
            className='w-full gap-2'
            disabled={paid.isBusy}
            onClick={() => {
              if (paid.needsAmount) setIsAskingPaid(true);
              else void paid.mark();
            }}
          >
            <Check className='h-4 w-4' aria-hidden='true' />
            {payment.dueOn < today
              ? LATE_BILL_WORDS.markPaid(formatDateOrdinalUTC(payment.dueOn))
              : CHECKLIST_WORDS.markPaid}
          </Button>
          {renderMarkPaidSub(markPaidSub)}
        </div>
      )}
      {hasBillRow && passedPayment !== null && (
        <div className='space-y-1.5'>
          <Button
            type='button'
            className='w-full gap-2'
            disabled={paidOther.isBusy}
            onClick={markOther}
          >
            <Check className='h-4 w-4' aria-hidden='true' />
            {LATE_BILL_WORDS.markPaid(
              formatDateOrdinalUTC(passedPayment.dueOn),
            )}
          </Button>
          {renderMarkPaidSub(
            getMarkPaidSub(
              passedPayment,
              paidOther,
              otherCardName,
              passedEffect,
            ),
          )}
        </div>
      )}
      {pause !== null && !isShownPaused && canChange && startAgainButton}
      {comingChanges.length > 0 && (
        <ComingChangesRow
          changes={comingChanges}
          eventNameOf={getEventName}
          onOpenChange={(change) => openChangeSheet(change, false)}
          onOpenList={() => goTo('comingList')}
        />
      )}
      {pastEnd !== null && (
        <p className='text-muted-foreground text-sm'>{pastEnd}</p>
      )}
      {itemKind === 'bill' && (
        <BillNoticeCard
          billId={itemId}
          billName={version?.payload.name ?? ''}
          payment={payment ?? null}
        />
      )}
      <ActionTiles tiles={tiles} />
      {(isEditable || isPayQuick) && (
        <ActionSection caption={ITEM_QUICK_WORDS.heading}>
          <ActionGroup>
            {quickRows.map((row) => (
              <ActionRow
                key={row.key}
                isGrouped
                hasChevron
                icon={row.icon}
                label={row.label}
                subtitle={row.subtitle}
                onClick={row.onClick}
              />
            ))}
          </ActionGroup>
        </ActionSection>
      )}
      {(!isEditable || hasUrgentRow) && (
        <ActionGroup>
          {isKeptInFirst && keptInRow}
          {itemKind === 'bill' && check?.kind === 'amount' && (
            <ActionRow
              isGrouped
              icon={<Calculator />}
              label={AUTO_PAY_WORDS.enterAmount}
              subtitle={AUTO_PAY_WORDS.enterAmountSub(
                formatDateOrdinalUTC(check.dueOn),
              )}
              onClick={() => setIsCorrecting(true)}
            />
          )}
          {itemKind === 'bill' && check?.kind === 'charge' && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<ReceiptText />}
              label={AUTO_PAY_WORDS.whichCharge}
              subtitle={AUTO_PAY_WORDS.whichChargeSub(
                formatDateOrdinalUTC(check.dueOn),
              )}
              onClick={() => {
                setChargeDueOn(check.dueOn);
                goTo('charge');
              }}
            />
          )}
          {canChange && dayAction && (
            <ActionRow
              isGrouped
              hasChevron
              icon={dayAction.icon ?? <Pencil />}
              label={dayAction.label}
              subtitle={dayAction.subtitle}
              onClick={() => {
                if (!dayAction.onOpen) return goTo('dayAction');
                dayAction.onOpen();
              }}
            />
          )}
          {canChange && !dayAction && quick && !isPlainEdit && !isEditable && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<Pencil />}
              label={quick.label}
              subtitle={quick.subtitle}
              onClick={() => openChange(quick.step)}
            />
          )}
          {planAheadChoices.length > 0 && !isPlanTile && !isEditable && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<CalendarPlus />}
              label={COMING_WORDS.planChange}
              onClick={() => goTo('planChoice')}
            />
          )}
          {hasBillRow && offeredDueOn !== null && !paid.isPaid && (
            <ActionRow
              isGrouped
              icon={<Check />}
              label={LATE_BILL_WORDS.markPaid(
                formatDateOrdinalUTC(offeredDueOn),
              )}
              isDisabled={paidOther.isBusy}
              onClick={markOther}
            />
          )}
          {hasBillRow && paid.isPaid && (
            <ActionRow
              isGrouped
              icon={<Undo2 />}
              label={
                payment && (oldestLate || lateMarked)
                  ? LATE_BILL_WORDS.notPaid(formatDateOrdinalUTC(payment.dueOn))
                  : ITEM_SHEET_WORDS.notPaid
              }
              isDisabled={paid.isBusy}
              onClick={() => void paid.undo()}
            />
          )}
          {itemKind === 'bill' &&
            lateMarked &&
            !(paid.isPaid && lateMarked.dueOn === payment?.dueOn) && (
              <ActionRow
                isGrouped
                icon={<Undo2 />}
                label={LATE_BILL_WORDS.notPaid(
                  formatDateOrdinalUTC(lateMarked.dueOn),
                )}
                isDisabled={latePaid.isBusy}
                onClick={() => void latePaid.undo()}
              />
            )}
          {!isEditable && otherRows}
        </ActionGroup>
      )}
      {sheetRows}
      {(isEditable || moreNames.length > 0 || moreStopName !== null) && (
        <ActionGroup>
          <ActionRow
            isGrouped
            hasChevron
            icon={<Ellipsis />}
            label={ITEM_TILE_WORDS.more}
            subtitle={ITEM_TILE_WORDS.moreSub(moreNames, moreStopName)}
            onClick={() => goTo('more')}
          />
        </ActionGroup>
      )}
      {isEditable && (
        <Button
          type='button'
          variant='secondary'
          className='w-full gap-2'
          onClick={() => setPhase('edit')}
        >
          <Pencil className='h-4 w-4' aria-hidden='true' />
          {ITEM_SHEET_R2_WORDS.editAll[itemKind]}
        </Button>
      )}
    </div>
  );

  const moreView = (
    <div className='flex flex-1 flex-col gap-4'>
      <BackLink onBack={() => goTo('menu')} />
      {isEditable && <ActionGroup>{otherRows}</ActionGroup>}
      {isEditable && sheetRows}
      {isEditable && (
        <ActionGroup>
          {itemKind === 'envelope' && canSetHeld && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<Scale />}
              label={ITEM_TILE_WORDS.setAmount}
              onClick={() => openFromMore('setHeld')}
            />
          )}
          {itemKind === 'goal' && canMove && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<ArrowLeftRight />}
              label={MOVE_WORDS.open}
              onClick={() => openFromMore('move')}
            />
          )}
          {canSetAside && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<Coins />}
              label={ITEM_TILE_WORDS.setAside}
              onClick={() =>
                hasStarted ? openFromMore('setAside') : setIsStartOpen(true)
              }
            />
          )}
          {planAheadChoices.length > 0 && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<CalendarPlus />}
              label={ITEM_TILE_WORDS.planChange}
              onClick={() => openFromMore('planChoice')}
            />
          )}
        </ActionGroup>
      )}
      <ActionGroup>
        {canPlanOnHorizon && !linkedEvent && itemKind !== 'goal' && (
          <ActionRow
            isGrouped
            hasChevron
            icon={<CalendarClock />}
            label={HORIZON_PLAN_WORDS.door}
            onClick={() => openFromMore('horizonPlan')}
          />
        )}
        {isTrackEnvelope && (
          <>
            <ActionRow
              isGrouped
              hasChevron
              icon={<Bell />}
              label={ALERT_WORDS.row}
              subtitle={
                isAlertsLoaded
                  ? mask(
                      getAlertsSummary(
                        alertSet.entries,
                        alertSet.figureCents,
                        isHidden || isScrambled,
                      ),
                    )
                  : undefined
              }
              onClick={() => openFromMore('alerts')}
            />
            <ActionRow
              isGrouped
              hasChevron
              icon={<Calculator />}
              label={CHECK_WORDS.open}
              onClick={() => openFromMore('check')}
            />
          </>
        )}
        {canChange && isGroupable && (
          <ActionRow
            isGrouped
            hasChevron
            icon={<FolderOpen />}
            label={GROUP_WORDS.inGroup}
            subtitle={currentGroupName}
            onClick={() => {
              openGroup();
              setIsFromMore(true);
            }}
          />
        )}
        {itemKind === 'envelope' && isArchivable && isPinned && (
          <ActionRow
            isGrouped
            icon={<PinOff />}
            label={HOME_PIN_WORDS.unpin}
            onClick={() => void homePins.setPin(itemId, payload.name, false)}
          />
        )}
        {itemKind === 'envelope' && isArchivable && !isPinned && (
          <ActionRow
            isGrouped
            hasChevron={homePins.isFull}
            icon={<Pin />}
            label={HOME_PIN_WORDS.pin}
            subtitle={homePins.isFull ? HOME_PIN_WORDS.fullSub : undefined}
            onClick={() =>
              homePins.isFull
                ? openFromMore('pins')
                : void homePins.setPin(itemId, payload.name, true)
            }
          />
        )}
        {canConvert &&
          convertTargets.map((to) =>
            convertLock === null ? (
              <ActionRow
                key={to}
                isGrouped
                hasChevron
                icon={<Shuffle />}
                label={CONVERT_ROWS[to].label}
                subtitle={CONVERT_ROWS[to].sub}
                onClick={() => {
                  setConvertTo(to);
                  openFromMore('convert');
                }}
              />
            ) : (
              <ConvertLockRow
                key={to}
                label={CONVERT_ROWS[to].label}
                reason={convertLock.reason}
                onFix={
                  convertLock.canMoveIn
                    ? () => openFromMore('setHeld')
                    : undefined
                }
              />
            ),
          )}
      </ActionGroup>
      {isArchivable && (
        <ActionGroup>
          {canPause && (itemKind !== 'goal' || !isEditable) && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<Pause />}
              label={
                envelope === null
                  ? LIFECYCLE_WORDS.pause
                  : LIFECYCLE_WORDS.envelopePause
              }
              onClick={() => openFromMore('pause')}
            />
          )}
          {isStoppable && !isPayQuick && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<CalendarOff />}
              label={LIFECYCLE_WORDS.end}
              onClick={() => {
                openFromMore('end');
                setEndPick('');
              }}
            />
          )}
          {!isEditable && (
            <ActionRow
              isGrouped
              hasChevron
              icon={<Archive />}
              label={LIFECYCLE_WORDS.archive}
              onClick={() => openFromMore('archive')}
            />
          )}
        </ActionGroup>
      )}
      {canForget && (
        <ActionGroup>
          <ActionRow
            isGrouped
            icon={<Unlink />}
            label={AUTO_PAY_WORDS.forgetRow(payload.name)}
            subtitle={AUTO_PAY_WORDS.rememberedSub(rememberedNames)}
            onClick={() => void forget()}
          />
        </ActionGroup>
      )}
      <BehindTheScenesRow onClick={() => setIsShowingRaw(true)} />
    </div>
  );

  const fromSpendView = (
    <FromSpendView
      envelopeId={itemId}
      envelopeName={payload.name}
      today={today}
      onBack={goBack}
      onDone={() => goTo('menu')}
      onSuggestRule={(sent) => {
        goTo('menu');
        setPlaced(sent);
        setPurchaseId(sent.id);
        setPhase('purchaseDetail');
      }}
    />
  );

  const browse = (
    <div className='flex flex-1 flex-col gap-4'>
      <BackHeading
        onBack={goBack}
        title={
          view === 'balance'
            ? GOAL_CHART_WORDS.title
            : view === 'history'
              ? ITEM_VIEW_WORDS.historyTitle
              : view === 'check'
                ? CHECK_WORDS.title
                : ITEM_VIEW_WORDS.purchasesTitle
        }
      />
      {view === 'balance' && goal ? (
        <GoalBalanceView goalId={itemId} goal={goal} today={today} />
      ) : view === 'history' ? (
        <ItemHistoryView
          itemId={itemId}
          onOpenPurchase={(id, fromChangeId) => {
            setReopenChangeId(fromChangeId ?? null);
            setPurchaseId(id);
            setPhase('purchaseDetail');
          }}
          reopenChangeId={reopenChangeId}
          onReopenDone={() => setReopenChangeId(null)}
          onPickCharge={(dueOn) => {
            setChargeDueOn(dueOn);
            goOn('charge');
          }}
        />
      ) : view === 'check' ? (
        <CheckAmountBody presetEnvelopeId={itemId} />
      ) : (
        <ItemPurchasesView
          envelopeId={itemId}
          onOpen={(id) => {
            setPurchaseId(id);
            setPhase('purchaseDetail');
          }}
        />
      )}
    </div>
  );

  const payItemsView = (version.kind === 'source' ||
    version.kind === 'payLine') && (
    <PayItemsView
      itemId={itemId}
      kind={version.kind}
      name={payload.name}
      today={today}
      pairings={pairings}
      isRepeating={
        version.kind === 'source' || version.payload.schedule.kind !== 'once'
      }
      onBack={goBack}
      onEditPairings={(initial) => {
        setPairingsSeed(initial);
        setPhase('funds');
      }}
    />
  );

  const pinsView = (
    <div className='flex flex-1 flex-col gap-4'>
      <BackLink onBack={goBack} />
      <ActionTitle>{HOME_PIN_WORDS.title}</ActionTitle>
      {homePins.isFull && (
        <p className='text-muted-foreground -mt-2 text-sm'>
          {HOME_PIN_WORDS.full}
        </p>
      )}
      <HomePinsList today={today} />
      {!homePins.isFull && !isPinned && (
        <Button
          type='button'
          className='w-full'
          onClick={() => {
            void homePins.setPin(itemId, payload.name, true);
            goTo('menu');
          }}
        >
          {HOME_PIN_WORDS.pinThis(payload.name)}
        </Button>
      )}
    </div>
  );

  const chargeView = chargeDueOn !== null && (
    <div className='flex flex-1 flex-col'>
      <ChargePickerView
        billId={itemId}
        billName={payload.name}
        dueOn={chargeDueOn}
        onDone={() => goTo('menu')}
        onBack={goBack}
      />
    </div>
  );

  const groupView = (
    <div className='flex flex-1 flex-col gap-4 [&_.form-footer]:mt-auto'>
      <BackLink onBack={goBack} />
      <ActionTitle>{FORM_FLOW_WORDS.groupTitle}</ActionTitle>
      <PickOrCreate
        label={FORM_FLOW_WORDS.group}
        options={groupOptions.map(({ id, name }) => ({
          value: id,
          label: name,
        }))}
        choice={groupChoice}
        newText={groupText}
        newPillLabel={FORM_FLOW_WORDS.newGroup}
        newPlaceholder={FORM_FLOW_WORDS.newGroupPlaceholder}
        hasPlus={false}
        maxLength={MAX_NAME_LENGTH}
        clearLabel={FORM_FLOW_WORDS.clearGroup}
        onChange={(choice, text) => {
          setGroupChoice(choice);
          setGroupText(text);
        }}
      />
      {groupChoice === NEW_CHOICE && pickedGroup.name !== '' && (
        <p className='text-muted-foreground text-sm'>
          {GROUP_WORDS.willBe(pickedGroup.name)}
        </p>
      )}
      <ModalFooterActions
        note={error ?? (groupBlocker === '' ? null : groupBlocker)}
        cancelAction={
          <Button
            type='button'
            variant='secondary'
            onClick={goBack}
            disabled={isSaving}
          >
            Cancel
          </Button>
        }
        rightActions={
          <Button
            type='button'
            loading={isSaving}
            disabled={isSaving || groupBlocker !== null}
            onClick={() => void saveGroup()}
          >
            Save
          </Button>
        }
      />
    </div>
  );

  const spillCandidates = spillOptions.filter(
    (option) => !spillIds.includes(option.id),
  );
  const moveSpill = (id: string, by: -1 | 1) =>
    setSpillIds((current) => {
      const at = current.indexOf(id);
      const to = at + by;
      if (at === -1 || to < 0 || to >= current.length) return current;
      return current.map((entry, index) =>
        index === at ? current[to] : index === to ? current[at] : entry,
      );
    });
  const spillActionClass =
    "relative before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']";
  const alertsView = (
    <div className='flex flex-1 flex-col gap-4'>
      <BackHeading onBack={goBack} title={ALERT_WORDS.title} />
      <AlertsPanel
        target={{ kind: 'envelope', itemId }}
        eachTimeCents={eachTimeCents}
      />
    </div>
  );
  const spillView = (
    <div className='flex flex-1 flex-col gap-4 [&_.form-footer]:mt-auto'>
      <BackLink onBack={goBack} />
      <ActionTitle>
        {SPILL_WORDS.title(
          itemKind === 'envelope' ? (payload as EnvelopeSealed).name : '',
        )}
      </ActionTitle>
      {spillIds.length > 0 && (
        <ol className='border-border bg-card divide-border divide-y rounded-2xl border text-sm'>
          {spillIds.map((id, index) => (
            <li key={id}>
              <Button
                type='button'
                variant='tertiary'
                aria-pressed={selectedSpillId === id}
                className={join(
                  'h-auto w-full justify-start gap-1 rounded-none px-3 py-2.5 text-left font-normal',
                  selectedSpillId === id && 'bg-accent',
                )}
                onClick={() =>
                  setSelectedSpillId((current) => (current === id ? null : id))
                }
              >
                <span className='text-muted-foreground tabular-nums'>
                  {index + 1}.
                </span>
                <span className='min-w-0 break-words'>{spillNameOf(id)}</span>
              </Button>
              {selectedSpillId === id && (
                <div className='flex flex-wrap gap-2 px-3 pb-2.5'>
                  {index > 0 && (
                    <Button
                      type='button'
                      variant='secondary'
                      size='sm'
                      className={spillActionClass}
                      onClick={() => moveSpill(id, -1)}
                    >
                      {SPILL_WORDS.moveUp}
                    </Button>
                  )}
                  {index < spillIds.length - 1 && (
                    <Button
                      type='button'
                      variant='secondary'
                      size='sm'
                      className={spillActionClass}
                      onClick={() => moveSpill(id, 1)}
                    >
                      {SPILL_WORDS.moveDown}
                    </Button>
                  )}
                  <Button
                    type='button'
                    variant='secondary'
                    size='sm'
                    className={spillActionClass}
                    onClick={() => {
                      setSelectedSpillId(null);
                      setSpillIds((current) =>
                        current.filter((entry) => entry !== id),
                      );
                    }}
                  >
                    {SPILL_WORDS.remove}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {isPickingSpill ? (
        <div className='space-y-2'>
          <p className='text-sm font-medium' aria-hidden>
            {SPILL_WORDS.pickTitle}
          </p>
          <PillGroup
            label={SPILL_WORDS.pickTitle}
            options={spillCandidates.map((option) => ({
              value: option.id,
              label: option.name,
              emoji: looks.get(option.id)?.emoji ?? undefined,
            }))}
            value={null}
            onChange={(id) => {
              setSpillIds((current) => [...current, id]);
              setIsPickingSpill(false);
            }}
          />
        </div>
      ) : (
        spillCandidates.length > 0 && (
          <RevealChip onClick={() => setIsPickingSpill(true)}>
            {SPILL_WORDS.add}
          </RevealChip>
        )
      )}
      {spillIds.length > 0 && !isPickingSpill && (
        <p className='text-muted-foreground text-sm'>
          {isHidden ? SPILL_WORDS.exampleHidden : spillExample}
        </p>
      )}
      <ModalFooterActions
        note={error ?? SPILL_WORDS.hint}
        cancelAction={
          <Button
            type='button'
            variant='secondary'
            onClick={goBack}
            disabled={isSaving}
          >
            Cancel
          </Button>
        }
        rightActions={
          <Button
            type='button'
            loading={isSaving}
            disabled={isSaving || isSpillUnchanged}
            onClick={() => void saveSpill()}
          >
            Save
          </Button>
        }
      />
    </div>
  );

  const moveView = (
    <MoveLeftoverView
      itemId={itemId}
      kind={itemKind === 'goal' ? 'goal' : 'envelope'}
      name={payload.name}
      leftCents={heldCents}
      hasEnvelopes={isTrackingLevel(level)}
      today={today}
      onBack={goBack}
    />
  );

  const convertSource: ConvertSource | null =
    itemKind === 'goal'
      ? { kind: 'goal', payload: payload as GoalSealed }
      : itemKind === 'envelope'
        ? { kind: 'envelope', payload: payload as EnvelopeSealed }
        : itemKind === 'bill'
          ? { kind: 'bill', payload: payload as BillSealed }
          : null;
  const convertView =
    convertSource !== null && convertTargets.includes(convertTo) ? (
      <ConvertItemView
        itemId={itemId}
        source={convertSource}
        to={convertTo}
        heldCents={heldCents}
        isPinned={isPinned}
        plannedCount={comingChanges.length}
        today={today}
        onBack={goBack}
        onClose={onClose}
        onSetHeld={() => goOn('setHeld')}
        closeRef={viewCloseRef}
      />
    ) : null;

  const setHeldView = (
    <SetHeldView
      itemId={itemId}
      kind={itemKind === 'goal' ? 'goal' : 'envelope'}
      name={payload.name}
      heldCents={heldCents}
      account={
        holder === null
          ? null
          : {
              name: holder.name,
              isCounted: holder.countedTowardTotal,
              spareCents: holderSpareCents,
            }
      }
      accountId={keptInAccount?.id ?? null}
      today={today}
      onBack={goBack}
    />
  );

  const billFillView = billFill ? (
    <BillFillView
      fill={billFill}
      once={billOnce}
      lateSplit={
        lateSplit?.late.some((entry) => entry.dueOn === payment?.dueOn)
          ? null
          : lateSplit
      }
      exceptDayKey={fromDayKey}
      onBack={goBack}
      onCover={canChange && canCoverBill ? () => goOn('cover') : undefined}
      onMoveDue={
        canChange && payment?.paid === null
          ? () => openChange('due')
          : undefined
      }
      isOutOfReach={isOutOfReach}
      markPaid={
        isOutOfReach && hasBillRow && !paid.isPaid
          ? {
              label:
                payment.dueOn < today
                  ? LATE_BILL_WORDS.markPaid(
                      formatDateOrdinalUTC(payment.dueOn),
                    )
                  : CHECKLIST_WORDS.markPaid,
              onMark: () => {
                goBack();
                if (paid.needsAmount) setIsAskingPaid(true);
                else void paid.mark();
              },
            }
          : undefined
      }
      onSetAside={
        canChange && !isOutOfReach && payment?.paid === null
          ? () => (hasStarted ? goOn('setAside') : setIsStartOpen(true))
          : undefined
      }
    />
  ) : null;
  const billSetAsideView = (
    <SetHeldView
      itemId={itemId}
      kind='bill'
      name={payload.name}
      heldCents={billSetAsideCents}
      paymentCents={payment?.totalCents ?? null}
      lateDueOns={lateDueOns}
      nextDueOn={splitThroughOn}
      progressNote={
        payment && !lateSplit
          ? BILL_SET_ASIDE_WORDS.dueNote(
              formatCents(payment.totalCents),
              formatDateOrdinalUTC(payment.dueOn),
            )
          : null
      }
      coverNote={
        payment && billCoveredCents > 0
          ? BILL_SET_ASIDE_WORDS.coverNote(
              formatCents(billCoveredCents),
              formatDateOrdinalUTC(payment.dueOn),
            )
          : null
      }
      account={
        holder === null
          ? null
          : {
              name: holder.name,
              isCounted: holder.countedTowardTotal,
              spareCents: holderSpareCents,
            }
      }
      accountId={keptInAccount?.id ?? null}
      today={today}
      onBack={goBack}
    />
  );

  const horizonPlanView = (
    <HorizonPlanView
      source={
        goal
          ? {
              kind: 'goal',
              goalId: itemId,
              name: goal.name,
              emoji: goal.emoji,
              targetCents: goal.targetCents,
              targetDate: goal.targetDate,
            }
          : {
              kind: 'envelope',
              envelopeId: itemId,
              name: payload.name,
              emoji: (payload as EnvelopeSealed).emoji ?? null,
              heldCents,
            }
      }
      today={today}
      onBack={goBack}
      onNewEvent={setHorizonSeed}
      onClose={onClose}
    />
  );

  const horizonLinkView = linkedEvent && (
    <HorizonUnlinkView
      goalName={payload.name}
      event={linkedEvent}
      today={today}
      onBack={goBack}
    />
  );

  const heldInView = (
    <div className='flex flex-1 flex-col gap-4 [&_.form-footer]:mt-auto'>
      <BackLink onBack={goBack} />
      <div className='space-y-1'>
        <ActionTitle>{ACCOUNT_WORDS.whichAccountTitle}</ActionTitle>
        {(itemKind === 'bill' ||
          itemKind === 'goal' ||
          itemKind === 'envelope') && (
          <p className='text-muted-foreground text-sm'>
            {HOLDS_PROMPT_WORDS.pickerNote[itemKind]}
          </p>
        )}
      </div>
      <AccountPicker
        label={ACCOUNT_WORDS.whichAccountLabel}
        accounts={openAccounts}
        none={{ value: NO_ACCOUNT, label: ACCOUNT_WORDS.notInAccount }}
        value={accountChoice}
        onChange={setAccountChoice}
      />
      <AddHereDoor
        kinds={['account']}
        onAdded={({ id }) => setAccountChoice(id)}
      />
      <ModalFooterActions
        note={error}
        cancelAction={
          <Button
            type='button'
            variant='secondary'
            onClick={goBack}
            disabled={isSaving}
          >
            Cancel
          </Button>
        }
        rightActions={
          <Button
            type='button'
            loading={isSaving}
            disabled={isSaving || isHeldInUnchanged}
            onClick={() => void saveHeldIn()}
          >
            {ACCOUNT_WORDS.holdsSave}
          </Button>
        }
      />
    </div>
  );

  const getPrimaryLabel = () => {
    if (view === 'end' && isEndValid)
      return LIFECYCLE_WORDS.endAfterConfirm(formatDateOrdinalUTC(endOn));
    return getActionTitle(view, itemKind);
  };
  const viewNote =
    view === 'pause' && envelope !== null
      ? LIFECYCLE_WORDS.envelopePauseSub
      : VIEW_NOTES[view];
  const leaveAction = goBack;
  const action = (
    <div className='flex flex-1 flex-col gap-4 [&_.form-footer]:mt-auto'>
      <BackLink onBack={leaveAction} />
      <div className='space-y-1'>
        <ActionTitle>{getActionTitle(view, itemKind)}</ActionTitle>
        {viewNote !== '' && (
          <p className='text-muted-foreground text-sm'>{viewNote}</p>
        )}
      </div>
      {view === 'end' && (
        <ActionSection caption={LIFECYCLE_WORDS.endHeading}>
          <PillGroup
            label={LIFECYCLE_WORDS.endHeading}
            options={endOptions}
            value={endPick}
            onChange={setEndPick}
          />
          {endPick === LAST_DAY_OTHER && (
            <FoldedDateField
              label={LIFECYCLE_WORDS.endDateLabel}
              todayValue={toDateInputValue(today)}
              min={toDateInputValue(today)}
              max={toDateInputValue(addUtcDays(today, MAX_CHANGE_DAYS_AHEAD))}
              value={endDate}
              onChange={setEndDate}
            />
          )}
        </ActionSection>
      )}
      {view === 'pause' && (
        <ActionSection caption={LIFECYCLE_WORDS.pauseFromHeading}>
          <FoldedDateField
            label={
              envelope === null
                ? LIFECYCLE_WORDS.pauseFromLabel
                : LIFECYCLE_WORDS.envelopePauseFromLabel
            }
            todayValue={toDateInputValue(today)}
            min={toDateInputValue(today)}
            max={toDateInputValue(addUtcDays(today, MAX_CHANGE_DAYS_AHEAD))}
            value={pauseDate}
            onChange={setPauseDate}
          />
        </ActionSection>
      )}
      {(view === 'end' || (view === 'pause' && envelope === null)) && (
        <PartOfPicker value={eventId} onChange={setEventId} />
      )}
      <EffectPreview
        changeJson={changeJson}
        emptyText={CHANGE_WORDS.previewNone}
        isCompact={isAskingHeld}
      />
      {isAskingHeld && (
        <ActionSection
          caption={mask(HELD_WORDS.caption(formatCents(heldCents)))}
        >
          <HeldChoiceList
            value={heldChoice}
            onChange={setHeldChoice}
            freeBody={
              view === 'end' && isEndValid
                ? HELD_WORDS.freeEnd(formatDateOrdinalUTC(endOn + DAY_MS))
                : HELD_WORDS.freeArchive
            }
            keepBody={HELD_WORDS.keepBody}
          />
        </ActionSection>
      )}
      {(view === 'pause' || view === 'end' || view === 'archive') &&
        pairedNames !== '' && (
          <InlineNotice tone='info'>
            {PAIRING_STOP_WORDS.stops(pairedNames.split('\n'))}
          </InlineNotice>
        )}
      {(view === 'end' || view === 'archive') && paidFirstNames.length > 0 && (
        <InlineNotice tone='info'>
          {PAIRING_STOP_WORDS.payStops(paidFirstNames)}
        </InlineNotice>
      )}
      {isReasonOpen && (
        <>
          <SuggestionChips
            label={CHANGE_WORDS.whyHeading}
            suggestions={chips}
            isDisabled={isSaving}
            onPick={setReason}
          />
          <NoteTextField
            label='Note'
            value={reason}
            onChange={setReason}
            placeholder={CHANGE_WORDS.whyPlaceholder}
            maxLength={MAX_NOTE_LENGTH}
            rows={1}
          />
        </>
      )}
      <div>
        <RevealChip
          onClick={() => {
            if (isReasonOpen) setReason('');
            setIsReasonOpen(!isReasonOpen);
          }}
        >
          {isReasonOpen
            ? LIFECYCLE_WORDS.removeReason
            : LIFECYCLE_WORDS.addReason}
        </RevealChip>
      </div>
      <ModalFooterActions
        note={error ?? blocker}
        cancelAction={
          <Button
            type='button'
            variant='secondary'
            onClick={leaveAction}
            disabled={isSaving}
          >
            Cancel
          </Button>
        }
        rightActions={
          <Button
            type='button'
            className='whitespace-nowrap max-sm:px-3'
            loading={isSaving}
            disabled={isSaving || blocker !== null}
            onClick={() => void run()}
          >
            {getPrimaryLabel()}
          </Button>
        }
      />
    </div>
  );

  const planChoiceView = (
    <PlanAheadView
      choices={planAheadChoices}
      onPick={planAheadOn}
      onBack={() => (presetEventId === undefined ? goBack() : onClose())}
    />
  );

  const comingListView = (
    <div className='flex flex-1 flex-col gap-4'>
      <BackLink onBack={goBack} />
      <ActionTitle>{COMING_WORDS.listTitle}</ActionTitle>
      <ComingChangesList
        changes={comingChanges}
        today={today}
        isOwnItem
        onOpen={(change) => openChangeSheet(change, true)}
      />
    </div>
  );

  const changeSheetView = activeChange && (
    <ChangeSheetView
      change={activeChange}
      today={today}
      onBack={() =>
        goTo(
          isChangeFromList && comingChanges.length > 1 ? 'comingList' : 'menu',
        )
      }
    />
  );

  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={() => (viewCloseRef.current ?? onClose)()}
      title={payload.name}
      actions={
        <>
          {isEditable && currentView === 'menu' && (
            <Button
              type='button'
              variant='secondary'
              size='sm'
              rounded='full'
              aria-label={`${ITEM_TILE_WORDS.edit} ${payload.name}`}
              className="relative mr-2 size-7 p-0 after:absolute after:-inset-1.5 after:content-['']"
              onClick={() => setPhase('edit')}
            >
              <Pencil className='h-4 w-4' aria-hidden='true' />
            </Button>
          )}
          <ValuesEyeButton />
          <Button
            type='button'
            variant='tertiary'
            size='icon'
            aria-label='Close'
            onClick={() => (viewCloseRef.current ?? onClose)()}
            className='text-foreground! ml-2 hidden! size-10 min-w-10 shrink-0 p-0 [@media(pointer:coarse)]:max-sm:inline-flex!'
          >
            <X className='h-5 w-5' aria-hidden='true' />
          </Button>
        </>
      }
    >
      <ChangeSteps
        isReason={currentView !== 'menu'}
        reason={
          view === 'history' ||
          view === 'balance' ||
          view === 'purchases' ||
          view === 'check' ? (
            browse
          ) : view === 'charge' && chargeView ? (
            chargeView
          ) : view === 'group' ? (
            groupView
          ) : view === 'alerts' ? (
            alertsView
          ) : view === 'spill' ? (
            spillView
          ) : view === 'convert' && convertView ? (
            convertView
          ) : view === 'move' ? (
            moveView
          ) : view === 'cover' ? (
            <CoverFromSheet
              isSettingFirst={itemKind !== 'bill'}
              host={{ onClose, closeRef: viewCloseRef }}
              target={{
                id: itemId,
                name: payload.name,
                cents:
                  itemKind === 'bill'
                    ? coverCents
                    : (shortLater?.shortCents ?? -heldCents),
              }}
              onClose={goBack}
            />
          ) : view === 'setHeld' ? (
            setHeldView
          ) : view === 'setAside' ? (
            billSetAsideView
          ) : view === 'fill' && billFillView ? (
            billFillView
          ) : view === 'heldIn' ? (
            heldInView
          ) : view === 'horizonPlan' ? (
            horizonPlanView
          ) : view === 'planChoice' ? (
            planChoiceView
          ) : view === 'comingList' ? (
            comingListView
          ) : view === 'changeSheet' && changeSheetView ? (
            changeSheetView
          ) : view === 'horizonLink' && horizonLinkView ? (
            horizonLinkView
          ) : view === 'payItems' && payItemsView ? (
            payItemsView
          ) : view === 'pins' ? (
            pinsView
          ) : view === 'more' ? (
            moreView
          ) : view === 'fromSpend' ? (
            fromSpendView
          ) : view === 'dayAction' && dayAction?.renderView ? (
            <DayActionView
              render={dayAction.renderView}
              onBack={goBack}
              onClose={onClose}
              openChange={openChange}
              closeRef={viewCloseRef}
            />
          ) : (
            action
          )
        }
      >
        {menu}
      </ChangeSteps>
      {isShowingPayers && payerRows.length > 0 && (
        <MemoriesSheet
          title={MEMORY_WORDS.payersTitle}
          rows={payerRows}
          onClose={() => setIsShowingPayers(false)}
        />
      )}
      {isShowingRaw && (
        <RawDataSheet
          isOpen
          onClose={() => setIsShowingRaw(false)}
          title='Behind the scenes'
          value={{
            itemId,
            header,
            versions: allVersions.filter((one) => one.itemId === itemId),
          }}
        />
      )}
      {horizonSeed !== null && (
        <HorizonForm
          isOpen
          title={HORIZON_WORDS.formTitle}
          seed={horizonSeed}
          onClose={() => setHorizonSeed(null)}
          onSaved={onClose}
        />
      )}
    </FormSheet>
  );
}

export default ItemSheet;
