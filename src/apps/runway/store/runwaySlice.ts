import {
  createAction,
  createSlice,
  isDraft,
  original,
  type PayloadAction,
} from '@reduxjs/toolkit';

import { resetAllState } from '@/store/actions/globalActions';
import { SORT_WAIT_MS } from '@apps/runway/constants';
import {
  addHeldWrites,
  applyHeldWrites,
  dropHeldWrites,
  patchHeldWrite,
  settleHeldWrites,
  type HeldWrite,
} from '@/utils/heldWrites';
import {
  layPurchaseLists,
  type PurchaseList,
} from '@apps/runway/utils/purchaseHolds';
import { withBankBalances } from '@apps/runway/engine/accounts';
import type {
  OpenEmailEvent,
  OpenEmailFilter,
  OpenEmailIntake,
} from '@apps/runway/store/listeners/emailListeners';
import type { ClosingState } from '@apps/runway/engine/closings';
import {
  isSameHomeSections,
  readHomeSections,
} from '@apps/runway/utils/homeSections';
import { readHistory } from '@apps/runway/store/historyView';
import type { OpenFiguresSnapshot } from '@apps/runway/utils/figuresSnapshot';
import type {
  AlertStateDoc,
  BillReminderDoc,
  CardMovesSealed,
  DateOnly,
  MatchBrand,
  OpenAccount,
  OpenAccountBalance,
  OpenCardStatement,
  OpenLink,
  BankSharingDoc,
  OpenCard,
  OpenExpense,
  OpenAlert,
  OpenDoneForYou,
  OpenMemory,
  OpenStartedPayment,
  OpenRule,
  OpenChange,
  OpenDay,
  OpenMove,
  OpenPurchase,
  OpenRecord,
  HomeSectionSetting,
  OpenPlan,
  OpenVersion,
  PlanItemDoc,
} from '@apps/runway/types';

export type RunwayKeyStatus = 'idle' | 'loading' | 'ready' | 'failed';

export interface LastPayRead {
  before: DateOnly;
  day: OpenDay | null;
  records: OpenRecord[];
  isCapped: boolean;
  error: string | null;
  isOffline: boolean;
}

export interface RunwayState {
  keyStatus: RunwayKeyStatus;
  plan: OpenPlan | null;
  /** The pin order this device just saved, shown over the plan until the plan shows it; `seq` names the save that laid it. */
  heldHomePins: { pins: string[]; seq: number } | null;
  heldHomeSections: { sections: HomeSectionSetting[]; seq: number } | null;
  /** Closed marks not yet shown by the plan listener, by card id; null is one being reopened. */
  heldClosedCards: Record<string, number | null>;
  /** The card moves this device just wrote, shown over the plan until the plan shows them. */
  heldCardMoves: { moves: CardMovesSealed; seq: number } | null;
  isLoaded: boolean;
  /** The server's stored figures, a head start for Home until the ledger is read; null when there are none. */
  figuresSnapshot: OpenFiguresSnapshot | null;
  /** When the server's rework run last stored figures, kept for the whole visit; `null` while none are stored. */
  serverRanAt: number | null;
  /** A bank or email charge made before this has waited long enough for the server's sort and shows in Needs a home whatever it did; null until the server's last run is known, when nothing is held. */
  sortWaitCutoff: number | null;
  /** Epoch ms of the latest write this device had made when the plan opened; null when none is known. */
  lastWriteAt: number | null;
  /** True once the ledger has been read this open, so the head start never stands in for a later reload. */
  isHeadStartOver: boolean;
  items: PlanItemDoc[];
  versions: OpenVersion[];
  isItemsLoaded: boolean;
  isVersionsLoaded: boolean;
  /** The comparable merchant names each bill that pays itself has learned, by bill id, opened from its header. */
  matchKeys: Record<string, string[]>;
  matchSources: Record<string, string[]>;
  matchBrands: Record<string, MatchBrand>;
  /** The learned names have been opened once, so a bill that has some is never read as having none. */
  isMatchKeysLoaded: boolean;
  days: OpenDay[];
  records: OpenRecord[];
  moves: OpenMove[];
  /** Every card, archived ones too. */
  cards: OpenCard[];
  /** The cards have been read once, so a card's figures are not mistaken for none. */
  isCardsLoaded: boolean;
  /** Every account, archived ones too. */
  accounts: OpenAccount[];
  /** The accounts as stored, before a linked account takes the bank's figure. */
  savedAccounts: OpenAccount[];
  /** The accounts have been read once, so an account's figures are not mistaken for none. */
  isAccountsLoaded: boolean;
  /** Every link a bank sign-in made, and what the bank last said each linked account or card holds. */
  links: OpenLink[];
  isLinksLoaded: boolean;
  accountBalances: OpenAccountBalance[];
  /** The bank balances have been read once, so a linked account is not drawn as holding nothing. */
  isAccountBalancesLoaded: boolean;
  /** Whether the bank still shares each linked account or card, by its id. */
  bankSharing: Record<string, BankSharingDoc>;
  isBankSharingLoaded: boolean;
  /** What the bank's latest statement says about each linked card. */
  cardStatements: OpenCardStatement[];
  /** Every expense group. */
  expenses: OpenExpense[];
  /** Every always-do-this rule, and whether they have been read once, so no pass runs on a rule list that is still arriving. */
  rules: OpenRule[];
  isRulesLoaded: boolean;
  /** The moves and payers the person confirmed by hand, and whether they have been read once, so no pass runs before they arrive. */
  memories: OpenMemory[];
  startedPayments: OpenStartedPayment[];
  /** What the app did on its own in the last 30 days, newest first, and whether it has been read once. */
  doneForYou: OpenDoneForYou[];
  isDoneForYouLoaded: boolean;
  /** Every alert the person set, and where each stands (written by the server only). */
  alerts: OpenAlert[];
  isAlertsLoaded: boolean;
  alertStates: AlertStateDoc[];
  billReminders: BillReminderDoc[];
  isBillRemindersLoaded: boolean;
  /** The forwarding address, the latest emails that reached it and the person's filters; read only while the email switch is open. */
  emailIntake: OpenEmailIntake | null;
  isEmailIntakeLoaded: boolean;
  /** The address could not be read, so setup never offers a new one over a real one; `emailIntakeAttempt` counts retries, which restart the email listeners. */
  isEmailIntakeFailed: boolean;
  emailIntakeAttempt: number;
  emailEvents: OpenEmailEvent[];
  isEmailEventsLoaded: boolean;
  emailFilters: OpenEmailFilter[];
  /** The purchases of the recent window. */
  purchases: OpenPurchase[];
  /** Every purchase waiting for a home, whatever its date, and whether they have been read once. */
  needsHome: OpenPurchase[];
  isNeedsHomeLoaded: boolean;
  /** Where the shown window begins: the days, moves and purchases above hold only what is on or after it, so with `shown`'s closing they are always one ledger. */
  daysFrom: DateOnly | null;
  movesFrom: DateOnly | null;
  purchasesFrom: DateOnly | null;
  /** Where each listener's read began; it may reach further back than the shown window while a wider one loads. */
  incomingFrom: {
    days: DateOnly | null;
    moves: DateOnly | null;
    purchases: DateOnly | null;
  };
  /** The window and closing the figures are summed from. It moves to the history `readHistory` wants only once the listeners have read all of it, records included, and holds meanwhile, so a change of window never shows a figure summed from two. */
  shown: {
    from: DateOnly;
    closing: ClosingState | null;
    startDate: DateOnly | null;
  } | null;
  /** The confirmed days' ids among everything the days listener read, as the records listener is keyed; null until the days are read. */
  listenDayIds: string | null;
  /** The lists as the listeners and held writes lay them, before they are cut to the shown window. */
  laid: HeldLists;
  /** The purchases dated around the days banks were linked, which may be older than the recent window; null until read. */
  linkHistoryPurchases: OpenPurchase[] | null;
  /** The newest closing that applied when it was read, and the `dirtyFrom` the read was for ('none' when the plan had none). */
  closing: ClosingState | null;
  closingFor: string | null;
  /** The day this visit began, which decides how far back the history reads. */
  loadDay: DateOnly | null;
  /** Where the reads start while the history is still unknown, so they need not wait for it. */
  guessFrom: DateOnly | null;
  /** The `need` key of a rebuild that did not finish, so the plan opens on what it has instead of waiting for it. */
  failedRebuild: string | null;
  /** The confirmed day ids the records were read for, as the selector joins them. */
  recordsFor: string | null;
  /** The change log's open window: what it holds, the window key it was read for, and whether the read failed. */
  changes: OpenChange[];
  changesFor: string | null;
  changesFailedFor: string | null;
  /** The purchases of the period Spend shows, and the range key they were read for. */
  periodPurchases: OpenPurchase[];
  periodFor: string | null;
  /** The range key whose read failed; Spend says so, the rest of the app is unaffected. */
  periodFailedFor: string | null;
  /** The income days and records of an older month Days shows read-only, and the window key they were read for. Kept apart from `days` and `records`, which the balances sum: an older day is already inside a closing. */
  historyDays: OpenDay[];
  historyRecords: OpenRecord[];
  historyFor: string | null;
  /** The confirmed day ids the history records were read for, as the selector joins them. */
  historyRecordsFor: string | null;
  historyFailedFor: string | null;
  /** The last confirmed day from before the recent window, read once when the window holds none. Never summed: it is already inside a closing. */
  lastPay: LastPayRead | null;
  lastPayAttempt: number;
  isRetryingLastPay: boolean;
  incoming: HeldLists;
  incomingNeedsHome: OpenPurchase[];
  incomingPeriod: OpenPurchase[];
  deliveredAtNeedsHome: number | null;
  deliveredAtPeriod: number | null;
  purchaseLanded: Record<string, PurchaseList[]>;
  held: { [K in HeldKind]: HeldWrite<HeldLists[K][number]>[] };
  deliveredAt: { [K in HeldKind]: number | null };
}

interface HeldLists {
  days: OpenDay[];
  records: OpenRecord[];
  moves: OpenMove[];
  purchases: OpenPurchase[];
}

export type HeldKind = keyof HeldLists;

export interface HeldWritesInput {
  token: string;
  days?: HeldWrite<OpenDay>[];
  records?: HeldWrite<OpenRecord>[];
  moves?: HeldWrite<OpenMove>[];
  purchases?: HeldWrite<OpenPurchase>[];
}

export const HELD_KINDS: HeldKind[] = ['days', 'records', 'moves', 'purchases'];

const layPurchases = (state: RunwayState) => {
  const laid = layPurchaseLists({
    window: state.incoming.purchases,
    needsHome: state.incomingNeedsHome,
    period: state.incomingPeriod,
    deliveredAt: {
      window: state.deliveredAt.purchases,
      needsHome: state.deliveredAtNeedsHome,
      period: state.deliveredAtPeriod,
    },
    purchasesFrom: state.incomingFrom.purchases,
    periodFor:
      state.periodFailedFor === state.periodFor ? null : state.periodFor,
    held: state.held.purchases,
    landed: state.purchaseLanded,
  });
  state.laid.purchases = laid.purchases;
  showList(state, 'purchases');
  state.needsHome = laid.needsHome;
  state.periodPurchases = laid.periodPurchases;
  state.held.purchases = laid.held;
  state.purchaseLanded = laid.landed;
};

const layHeld = (state: RunwayState, kind: HeldKind) => {
  if (kind === 'purchases') {
    layPurchases(state);
    return;
  }
  const { list, held } = applyHeldWrites<HeldLists[typeof kind][number]>(
    state.incoming[kind],
    state.held[kind],
    (item) => item.id,
    { deliveredAt: state.deliveredAt[kind] },
  );
  (state.laid[kind] as HeldLists[typeof kind]) = list as HeldLists[typeof kind];
  (state.held[kind] as HeldWrite<HeldLists[typeof kind][number]>[]) = held;
  if (kind === 'days') {
    state.listenDayIds =
      state.incomingFrom.days === null
        ? null
        : state.laid.days
            .filter((day) => day.status === 'confirmed')
            .map((day) => day.id)
            .sort()
            .join(',');
    showList(state, 'days');
    showList(state, 'records');
    return;
  }
  showList(state, kind);
};

/** Cuts a laid list to the shown window; before any window is shown it passes as read. */
function showList(state: RunwayState, kind: HeldKind) {
  const from = state.shown?.from ?? null;
  if (from === null) {
    (state[kind] as HeldLists[typeof kind]) = state.laid[kind];
    return;
  }
  if (kind === 'days') {
    state.days = state.laid.days.filter((day) => day.expectedOn >= from);
    return;
  }
  if (kind === 'moves') {
    state.moves = state.laid.moves.filter(
      (move) => move.kind === 'start' || move.date >= from,
    );
    return;
  }
  if (kind === 'purchases') {
    state.purchases = state.laid.purchases.filter(
      (purchase) => purchase.date >= from,
    );
    return;
  }
  const dayIds = new Set(state.days.map((day) => day.id));
  state.records = state.laid.records.filter((record) =>
    dayIds.has(record.dayId),
  );
}

/** True once every listener has read from `from` or earlier and the records of every day read are in. */
const isReadFrom = (state: RunwayState, from: DateOnly) => {
  const { days, moves, purchases } = state.incomingFrom;
  const reaches = (at: DateOnly | null) => at !== null && at <= from;
  return (
    reaches(days) &&
    reaches(moves) &&
    reaches(purchases) &&
    state.listenDayIds !== null &&
    state.recordsFor === state.listenDayIds
  );
};

/** Moves the shown window to the wanted one once it is read, and drops it when the plan it was summed for is gone. */
function syncShown(state: RunwayState) {
  const startDate = state.plan?.startDate ?? null;
  const isStale =
    state.shown !== null &&
    (state.plan === null || state.shown.startDate !== startDate);
  const wanted = readHistory({
    isPlanLoaded: state.isLoaded && state.plan !== null,
    startDate,
    dirtyFrom: state.plan?.dirtyFrom ?? null,
    closing: state.closing,
    closingFor: state.closingFor,
    loadDay: state.loadDay,
    failedRebuild: state.failedRebuild,
  });
  const next =
    wanted.status === 'ready' && isReadFrom(state, wanted.from)
      ? { from: wanted.from, closing: wanted.closing, startDate }
      : isStale
        ? null
        : state.shown;
  const unwrap = (value: ClosingState | null) =>
    isDraft(value) ? original(value) : value;
  const isSame =
    next === state.shown ||
    (next !== null &&
      state.shown !== null &&
      next.from === state.shown.from &&
      next.startDate === state.shown.startDate &&
      unwrap(next.closing) === unwrap(state.shown.closing));
  if (isSame) return;
  const isMoved = next?.from !== state.shown?.from;
  state.shown = next;
  if (!isMoved) return;
  state.daysFrom = next?.from ?? state.incomingFrom.days;
  state.movesFrom = next?.from ?? state.incomingFrom.moves;
  state.purchasesFrom = next?.from ?? state.incomingFrom.purchases;
  HELD_KINDS.forEach((kind) => showList(state, kind));
}

const initialState: RunwayState = {
  keyStatus: 'idle',
  plan: null,
  heldHomePins: null,
  heldCardMoves: null,
  heldHomeSections: null,
  heldClosedCards: {},
  isLoaded: false,
  figuresSnapshot: null,
  serverRanAt: null,
  sortWaitCutoff: null,
  lastWriteAt: null,
  isHeadStartOver: false,
  items: [],
  versions: [],
  isItemsLoaded: false,
  isVersionsLoaded: false,
  matchKeys: {},
  matchSources: {},
  matchBrands: {},
  isMatchKeysLoaded: false,
  days: [],
  records: [],
  moves: [],
  cards: [],
  isCardsLoaded: false,
  accounts: [],
  savedAccounts: [],
  isAccountsLoaded: false,
  links: [],
  isLinksLoaded: false,
  accountBalances: [],
  isAccountBalancesLoaded: false,
  bankSharing: {},
  isBankSharingLoaded: false,
  cardStatements: [],
  expenses: [],
  rules: [],
  isRulesLoaded: false,
  memories: [],
  startedPayments: [],
  doneForYou: [],
  isDoneForYouLoaded: false,
  alerts: [],
  isAlertsLoaded: false,
  alertStates: [],
  billReminders: [],
  isBillRemindersLoaded: false,
  emailIntake: null,
  isEmailIntakeLoaded: false,
  isEmailIntakeFailed: false,
  emailIntakeAttempt: 0,
  emailEvents: [],
  isEmailEventsLoaded: false,
  emailFilters: [],
  purchases: [],
  needsHome: [],
  isNeedsHomeLoaded: false,
  daysFrom: null,
  movesFrom: null,
  purchasesFrom: null,
  incomingFrom: { days: null, moves: null, purchases: null },
  shown: null,
  listenDayIds: null,
  laid: { days: [], records: [], moves: [], purchases: [] },
  linkHistoryPurchases: null,
  closing: null,
  closingFor: null,
  loadDay: null,
  guessFrom: null,
  failedRebuild: null,
  recordsFor: null,
  changes: [],
  changesFor: null,
  changesFailedFor: null,
  periodPurchases: [],
  periodFor: null,
  periodFailedFor: null,
  historyDays: [],
  historyRecords: [],
  historyFor: null,
  historyRecordsFor: null,
  lastPay: null,
  lastPayAttempt: 0,
  isRetryingLastPay: false,
  historyFailedFor: null,
  incoming: { days: [], records: [], moves: [], purchases: [] },
  incomingNeedsHome: [],
  incomingPeriod: [],
  deliveredAtNeedsHome: null,
  deliveredAtPeriod: null,
  purchaseLanded: {},
  deliveredAt: { days: null, records: null, moves: null, purchases: null },
  held: { days: [], records: [], moves: [], purchases: [] },
};

export const holdWrites = createAction<HeldWritesInput>('runway/holdWrites');
export const settleWrites = createAction<string>('runway/settleWrites');
export const dropWrites = createAction<string>('runway/dropWrites');
// A plain write to a held record shows through the hold, which would otherwise hide Firestore's own local copy.
export const patchHeld = createAction<{
  kind: HeldKind;
  id: string;
  fields: Record<string, unknown>;
}>('runway/patchHeld');

export const runwaySlice = createSlice({
  name: 'runway',
  initialState,
  reducers: {
    setKeyStatus: (state, action: PayloadAction<RunwayKeyStatus>) => {
      state.keyStatus = action.payload;
    },
    clearRunway: () => initialState,
    holdHomePins: (
      state,
      action: PayloadAction<{ pins: string[]; seq: number }>,
    ) => {
      state.heldHomePins = action.payload;
    },
    /** Lets go of the hold a save laid, or of any hold when `seq` is null (a failed save, since a later hold was built on it). */
    releaseHomePins: (state, action: PayloadAction<number | null>) => {
      if (
        action.payload === null ||
        state.heldHomePins?.seq === action.payload
      ) {
        state.heldHomePins = null;
      }
    },
    holdClosedCards: (
      state,
      action: PayloadAction<Record<string, number | null>>,
    ) => {
      Object.assign(state.heldClosedCards, action.payload);
    },
    releaseClosedCards: (
      state,
      action: PayloadAction<Record<string, number | null>>,
    ) => {
      // A later tap on the same card has its own hold, which this one must not drop.
      Object.entries(action.payload)
        .filter(([id, closedAt]) => state.heldClosedCards[id] === closedAt)
        .forEach(([id]) => delete state.heldClosedCards[id]);
    },
    holdHomeSections: (
      state,
      action: PayloadAction<{ sections: HomeSectionSetting[]; seq: number }>,
    ) => {
      state.heldHomeSections = action.payload;
    },
    releaseHomeSections: (state, action: PayloadAction<number | null>) => {
      if (
        action.payload === null ||
        state.heldHomeSections?.seq === action.payload
      ) {
        state.heldHomeSections = null;
      }
    },
    holdCardMoves: (
      state,
      action: PayloadAction<{ moves: CardMovesSealed; seq: number }>,
    ) => {
      state.heldCardMoves = action.payload;
    },
    /** Lets go of the hold a write laid, or of any hold when `seq` is null (a failed write, since a later hold was built on it). */
    releaseCardMoves: (state, action: PayloadAction<number | null>) => {
      if (
        action.payload === null ||
        state.heldCardMoves?.seq === action.payload
      ) {
        state.heldCardMoves = null;
      }
    },
    setPlan: (state, action: PayloadAction<OpenPlan | null>) => {
      state.plan = action.payload;
      if (
        state.heldCardMoves &&
        JSON.stringify(state.heldCardMoves.moves) ===
          JSON.stringify(action.payload?.cardMoves ?? null)
      ) {
        state.heldCardMoves = null;
      }
      const held = state.heldHomePins;
      const shown = action.payload?.homePins ?? [];
      if (
        held &&
        held.pins.length === shown.length &&
        held.pins.every((id, index) => shown[index] === id)
      ) {
        state.heldHomePins = null;
      }
      const heldSections = state.heldHomeSections;
      if (
        heldSections &&
        isSameHomeSections(
          heldSections.sections,
          readHomeSections(action.payload?.homeSections ?? null),
        )
      ) {
        state.heldHomeSections = null;
      }
      const closed = new Set(
        (action.payload?.closedCards ?? []).map(({ id }) => id),
      );
      state.heldClosedCards = Object.fromEntries(
        Object.entries(state.heldClosedCards).filter(
          ([id, closedAt]) => closed.has(id) !== (closedAt !== null),
        ),
      );
      state.isLoaded = true;
      syncShown(state);
    },
    setFiguresSnapshot: (
      state,
      action: PayloadAction<OpenFiguresSnapshot | null>,
    ) => {
      if (state.isHeadStartOver) return;
      state.figuresSnapshot = action.payload;
    },
    setServerRanAt: (
      state,
      action: PayloadAction<{ computedAt: number | null; heardAt: number }>,
    ) => {
      state.serverRanAt = action.payload.computedAt;
      state.sortWaitCutoff ??= action.payload.heardAt - SORT_WAIT_MS;
    },
    forgetServerRun: (state) => {
      state.serverRanAt = null;
      state.sortWaitCutoff = null;
    },
    setSortWaitCutoff: (state, action: PayloadAction<number>) => {
      state.sortWaitCutoff = action.payload;
    },
    startHeadStart: (state, action: PayloadAction<number | null>) => {
      state.figuresSnapshot = null;
      state.isHeadStartOver = false;
      state.lastWriteAt = action.payload;
    },
    endHeadStart: (state) => {
      state.figuresSnapshot = null;
      state.isHeadStartOver = true;
    },
    setItems: (state, action: PayloadAction<PlanItemDoc[]>) => {
      state.items = action.payload;
      state.isItemsLoaded = true;
    },
    setMatchKeys: (state, action: PayloadAction<Record<string, string[]>>) => {
      state.matchKeys = action.payload;
      state.isMatchKeysLoaded = true;
    },
    setMatchBrands: (
      state,
      action: PayloadAction<Record<string, MatchBrand>>,
    ) => {
      state.matchBrands = action.payload;
    },
    setMatchSources: (
      state,
      action: PayloadAction<Record<string, string[]>>,
    ) => {
      state.matchSources = action.payload;
    },
    setVersions: (state, action: PayloadAction<OpenVersion[]>) => {
      state.versions = action.payload;
      state.isVersionsLoaded = true;
    },
    setDays: (
      state,
      action: PayloadAction<{ from: DateOnly; days: OpenDay[] }>,
    ) => {
      state.incoming.days = action.payload.days;
      state.deliveredAt.days = Date.now();
      state.incomingFrom.days = action.payload.from;
      state.daysFrom = state.shown?.from ?? action.payload.from;
      layHeld(state, 'days');
      syncShown(state);
    },
    setChanges: (
      state,
      action: PayloadAction<{ key: string; changes: OpenChange[] }>,
    ) => {
      state.changes = action.payload.changes;
      state.changesFor = action.payload.key;
      state.changesFailedFor = null;
    },
    setChangesFailed: (state, action: PayloadAction<string>) => {
      state.changesFailedFor = action.payload;
    },
    setRecords: (
      state,
      action: PayloadAction<{ dayIds: string; records: OpenRecord[] }>,
    ) => {
      state.incoming.records = action.payload.records;
      state.deliveredAt.records = Date.now();
      layHeld(state, 'records');
      state.recordsFor = action.payload.dayIds;
      syncShown(state);
    },
    setExpenses: (state, action: PayloadAction<OpenExpense[]>) => {
      state.expenses = action.payload;
    },
    setRules: (state, action: PayloadAction<OpenRule[]>) => {
      state.rules = action.payload;
      state.isRulesLoaded = true;
    },
    setMemories: (state, action: PayloadAction<OpenMemory[]>) => {
      state.memories = action.payload;
    },
    setDoneForYou: (state, action: PayloadAction<OpenDoneForYou[]>) => {
      state.doneForYou = action.payload;
      state.isDoneForYouLoaded = true;
    },
    setAlerts: (state, action: PayloadAction<OpenAlert[]>) => {
      state.alerts = action.payload;
      state.isAlertsLoaded = true;
    },
    setAlertStates: (state, action: PayloadAction<AlertStateDoc[]>) => {
      state.alertStates = action.payload;
    },
    setBillReminders: (state, action: PayloadAction<BillReminderDoc[]>) => {
      state.billReminders = action.payload;
      state.isBillRemindersLoaded = true;
    },
    setEmailIntake: (state, action: PayloadAction<OpenEmailIntake | null>) => {
      state.emailIntake = action.payload;
    },
    setIsEmailIntakeLoaded: (state, action: PayloadAction<boolean>) => {
      state.isEmailIntakeLoaded = action.payload;
      if (action.payload) state.isEmailIntakeFailed = false;
    },
    setIsEmailIntakeFailed: (state, action: PayloadAction<boolean>) => {
      state.isEmailIntakeFailed = action.payload;
      if (action.payload) state.isEmailIntakeLoaded = false;
    },
    retryEmailIntake: (state) => {
      state.emailIntakeAttempt += 1;
    },
    setEmailEvents: (state, action: PayloadAction<OpenEmailEvent[] | null>) => {
      state.emailEvents = action.payload ?? [];
      state.isEmailEventsLoaded = action.payload !== null;
    },
    setEmailFilters: (state, action: PayloadAction<OpenEmailFilter[]>) => {
      state.emailFilters = action.payload;
    },
    setCards: (state, action: PayloadAction<OpenCard[]>) => {
      state.cards = action.payload;
      state.isCardsLoaded = true;
    },
    setAccounts: (state, action: PayloadAction<OpenAccount[]>) => {
      state.savedAccounts = action.payload;
      state.accounts = withBankBalances(action.payload, state.accountBalances);
      state.isAccountsLoaded = true;
    },
    setLinks: (state, action: PayloadAction<OpenLink[]>) => {
      state.links = action.payload;
      state.isLinksLoaded = true;
    },
    setAccountBalances: (
      state,
      action: PayloadAction<OpenAccountBalance[]>,
    ) => {
      state.accountBalances = action.payload;
      state.accounts = withBankBalances(state.savedAccounts, action.payload);
      state.isAccountBalancesLoaded = true;
    },
    setBankSharing: (state, action: PayloadAction<BankSharingDoc[]>) => {
      state.bankSharing = Object.fromEntries(
        action.payload.map((entry) => [entry.id, entry]),
      );
      state.isBankSharingLoaded = true;
    },
    setCardStatements: (state, action: PayloadAction<OpenCardStatement[]>) => {
      state.cardStatements = action.payload;
    },
    setStartedPayments: (
      state,
      action: PayloadAction<OpenStartedPayment[]>,
    ) => {
      state.startedPayments = action.payload;
    },
    setMoves: (
      state,
      action: PayloadAction<{ from: DateOnly; moves: OpenMove[] }>,
    ) => {
      state.incoming.moves = action.payload.moves;
      state.deliveredAt.moves = Date.now();
      state.incomingFrom.moves = action.payload.from;
      state.movesFrom = state.shown?.from ?? action.payload.from;
      layHeld(state, 'moves');
      syncShown(state);
    },
    setPurchases: (
      state,
      action: PayloadAction<{ from: DateOnly; purchases: OpenPurchase[] }>,
    ) => {
      state.incoming.purchases = action.payload.purchases;
      state.deliveredAt.purchases = Date.now();
      state.incomingFrom.purchases = action.payload.from;
      state.purchasesFrom = state.shown?.from ?? action.payload.from;
      layPurchases(state);
      syncShown(state);
    },
    setLinkHistoryPurchases: (
      state,
      action: PayloadAction<OpenPurchase[] | null>,
    ) => {
      state.linkHistoryPurchases = action.payload;
    },
    setNeedsHome: (state, action: PayloadAction<OpenPurchase[]>) => {
      state.incomingNeedsHome = action.payload;
      state.deliveredAtNeedsHome = Date.now();
      state.isNeedsHomeLoaded = true;
      layPurchases(state);
    },
    setPeriodPurchases: (
      state,
      action: PayloadAction<{ key: string; purchases: OpenPurchase[] }>,
    ) => {
      state.incomingPeriod = action.payload.purchases;
      state.deliveredAtPeriod = Date.now();
      state.periodFor = action.payload.key;
      state.periodFailedFor = null;
      layPurchases(state);
    },
    clearPeriodPurchases: (state) => {
      state.incomingPeriod = [];
      state.deliveredAtPeriod = null;
      state.periodFor = null;
      state.periodFailedFor = null;
      layPurchases(state);
    },
    setPeriodFailed: (state, action: PayloadAction<string>) => {
      state.periodFailedFor = action.payload;
      layPurchases(state);
    },
    setHistoryDays: (
      state,
      action: PayloadAction<{ key: string; days: OpenDay[] }>,
    ) => {
      state.historyDays = action.payload.days;
      state.historyFor = action.payload.key;
      state.historyFailedFor = null;
    },
    setHistoryRecords: (
      state,
      action: PayloadAction<{ dayIds: string; records: OpenRecord[] }>,
    ) => {
      state.historyRecords = action.payload.records;
      state.historyRecordsFor = action.payload.dayIds;
    },
    setHistoryFailed: (state, action: PayloadAction<string>) => {
      state.historyFailedFor = action.payload;
    },
    setLastPay: (state, action: PayloadAction<LastPayRead>) => {
      state.lastPay = action.payload;
      state.isRetryingLastPay = false;
    },
    retryLastPay: (state) => {
      state.lastPayAttempt += 1;
      state.isRetryingLastPay = true;
    },
    clearHistory: (state) => {
      state.historyDays = [];
      state.historyRecords = [];
      state.historyFor = null;
      state.historyRecordsFor = null;
      state.historyFailedFor = null;
    },
    setClosing: (
      state,
      action: PayloadAction<{ closing: ClosingState | null; key: string }>,
    ) => {
      state.closing = action.payload.closing;
      state.closingFor = action.payload.key;
      syncShown(state);
    },
    setLoadDay: (state, action: PayloadAction<DateOnly>) => {
      state.loadDay = action.payload;
      syncShown(state);
    },
    setGuessFrom: (state, action: PayloadAction<DateOnly>) => {
      state.guessFrom = action.payload;
    },
    setFailedRebuild: (state, action: PayloadAction<string | null>) => {
      state.failedRebuild = action.payload;
      syncShown(state);
    },
  },
  extraReducers: (builder) => {
    builder.addCase(holdWrites, (state, action) => {
      HELD_KINDS.forEach((kind) => {
        const added = action.payload[kind] ?? [];
        const before = state.held[kind] as HeldWrite<unknown>[];
        if (added.length === 0 && before.length === 0) return;
        (state.held[kind] as HeldWrite<unknown>[]) = addHeldWrites<unknown>(
          dropHeldWrites<unknown>(before, action.payload.token),
          added,
        );
        layHeld(state, kind);
      });
    });
    builder.addCase(settleWrites, (state, action) => {
      HELD_KINDS.forEach((kind) => {
        if (state.held[kind].length === 0) return;
        (state.held[kind] as HeldWrite<unknown>[]) = settleHeldWrites<unknown>(
          state.held[kind],
          action.payload,
        );
        layHeld(state, kind);
      });
    });
    builder.addCase(dropWrites, (state, action) => {
      HELD_KINDS.forEach((kind) => {
        if (state.held[kind].length === 0) return;
        (state.held[kind] as HeldWrite<unknown>[]) = dropHeldWrites<unknown>(
          state.held[kind],
          action.payload,
        );
        layHeld(state, kind);
      });
    });
    builder.addCase(patchHeld, (state, action) => {
      const { kind, id, fields } = action.payload;
      if (!state.held[kind].some((hold) => hold.id === id)) return;
      (state.held[kind] as HeldWrite<unknown>[]) = patchHeldWrite<unknown>(
        state.held[kind],
        id,
        fields,
      );
      layHeld(state, kind);
    });
    builder.addCase(resetAllState, () => initialState);
  },
});

export const {
  setKeyStatus,
  clearRunway,
  holdHomePins,
  releaseHomePins,
  holdHomeSections,
  releaseHomeSections,
  holdClosedCards,
  releaseClosedCards,
  holdCardMoves,
  releaseCardMoves,
  endHeadStart,
  startHeadStart,
  setPlan,
  setFiguresSnapshot,
  setServerRanAt,
  setSortWaitCutoff,
  forgetServerRun,
  setItems,
  setMatchKeys,
  setMatchBrands,
  setMatchSources,
  setVersions,
  setDays,
  setRecords,
  setMoves,
  setCards,
  setAccounts,
  setLinks,
  setAccountBalances,
  setBankSharing,
  setCardStatements,
  setStartedPayments,
  setExpenses,
  setRules,
  setMemories,
  setDoneForYou,
  setAlerts,
  setAlertStates,
  setBillReminders,
  setEmailIntake,
  setEmailEvents,
  setEmailFilters,
  setIsEmailIntakeLoaded,
  setIsEmailIntakeFailed,
  retryEmailIntake,
  setPurchases,
  setLinkHistoryPurchases,
  setPeriodPurchases,
  setNeedsHome,
  clearPeriodPurchases,
  setPeriodFailed,
  setHistoryDays,
  setHistoryRecords,
  setHistoryFailed,
  clearHistory,
  setLastPay,
  retryLastPay,
  setClosing,
  setLoadDay,
  setGuessFrom,
  setFailedRebuild,
  setChanges,
  setChangesFailed,
} = runwaySlice.actions;
export const runwayReducer = runwaySlice.reducer;
