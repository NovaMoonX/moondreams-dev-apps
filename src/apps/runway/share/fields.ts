import type { ShareDecision } from '@/lib/connections/fieldDecisions';
import type {
  PlanSealedFields,
  Hourly,
  MoneyRoute,
  RecapSnapshot,
  RefillMark,
  HoldsPromptChoice,
  PlanNotify,
  HomeSectionSetting,
  CardMoveRecord,
  CardMoveDone,
  CardMovesSealed,
  TrackingPeriod,
  SortingState,
  PlanDoc,
  ShareSummary,
  MoneyRange,
  Ending,
  Schedule,
  SourceSealed,
  PayLineSealed,
  Pairing,
  DayOverrideSealed,
  DayPlanEdit,
  MoveNotesSealed,
  MoveNote,
  IncomeDayDoc,
  DayRecordDoc,
  RecordLine,
  ProposedSealed,
  ConfirmedSealed,
  CorrectionChange,
  CorrectionSealed,
  FundingRule,
  FundingPay,
  PriorityExtra,
  EnvelopeSealed,
  BillSealed,
  GroupSealed,
  GoalSealed,
  HorizonMoneyLeft,
  HorizonLink,
  HorizonSealed,
  HorizonCost,
  PlanItemDoc,
  MatchSealed,
  CardDoc,
  CardSealed,
  CardAnnualFee,
  AccountDoc,
  AccountSealed,
  LinkDoc,
  BankSharingDoc,
  BankEventDoc,
  BankEventSealed,
  SyncRunDoc,
  LinkProviderAccount,
  LinkSealed,
  AccountBalanceDoc,
  CardStatementDoc,
  CardStatementSealed,
  StartedPaymentDoc,
  StartedPaymentSealed,
  ExpenseDoc,
  ExpenseSealed,
  RuleDoc,
  RuleSealed,
  MemoryDoc,
  RouteMemorySealed,
  PayerMemorySealed,
  ReceiptImageDoc,
  ReceiptImageSealed,
  PlanVersionDoc,
  ChangeMove,
  MoveRoute,
  ChangeSealed,
  ChangeDoc,
  MoveDoc,
  BillPaidSealed,
  AutoPaidMark,
  CostPaidSealed,
  CardPaymentSealed,
  TransferSealed,
  StartSealed,
  TrackingChangeSealed,
  PurchaseLine,
  CostRef,
  BillRef,
  StoreEmail,
  BankNotice,
  OrderLogEntry,
  PurchaseSealed,
  PurchaseDoc,
  ReleasedChargeDoc,
  ReleasedChargeSealed,
  AlertDoc,
  AlertSealed,
  AlertStateDoc,
  BillReminderDoc,
  DoneForYouDoc,
  FiguresSnapshotDoc,
  DoneForYouSealed,
  DoneForYouSubject,
  EmailEventDoc,
  EmailEventSealed,
  EmailFilterDoc,
  EmailFilterSealed,
  EmailIntakeDoc,
  EmailIntakeSealed,
  EmailSetupDoc,
  EmailBank,
  EmailSetupSealed,
  ClosingSealed,
  ClosingDoc,
  ClosedCard,
  PaydayProgress,
} from '@apps/runway/types';

const PLAN_SEALED_FIELDS_FIELDS = {
  currencyCode: 'shared',
  notifyHour: 'notUseful',
  notifyTimeZone: 'notUseful',
  holdsPrompt: 'notUseful',
  mainAccountId: 'notUseful',
  accountsPrompt: 'notUseful',
  bankBackedSeenAt: 'notUseful',
  horizonNudgeDismissed: 'notUseful',
  homePins: 'notUseful',
  homeSections: 'notUseful',
  timeZone: 'notUseful',
  moneyRoutes: 'notUseful',
  cardMoves: 'notUseful',
  refillMarks: 'notUseful',
  setup: 'notUseful',
  closedCards: 'notUseful',
  seenHomeSections: 'notUseful',
  askSeenAt: 'notUseful',
  recapOffAt: 'notUseful',
  recapSeenOn: 'notUseful',
  recapSnapshots: 'notUseful',
  paydaySteps: 'notUseful',
} satisfies Record<keyof PlanSealedFields, ShareDecision>;

const PAYDAY_PROGRESS_FIELDS = {
  dayKey: 'notUseful',
  step: 'notUseful',
  updatedAt: 'notUseful',
} satisfies Record<keyof PaydayProgress, ShareDecision>;

const RECAP_SNAPSHOT_FIELDS = {
  on: 'notUseful',
  takenAt: 'notUseful',
  freeCents: 'notUseful',
  allCents: 'notUseful',
  balances: 'notUseful',
  overIds: 'notUseful',
  paidKeys: 'notUseful',
} satisfies Record<keyof RecapSnapshot, ShareDecision>;

const CLOSED_CARD_FIELDS = {
  id: 'notUseful',
  closedAt: 'notUseful',
} satisfies Record<keyof ClosedCard, ShareDecision>;

const MONEY_ROUTE_FIELDS = {
  fromAccountId: 'notUseful',
  toAccountId: 'notUseful',
} satisfies Record<keyof MoneyRoute, ShareDecision>;

const REFILL_MARK_FIELDS = {
  on: 'notUseful',
  heldCents: 'notUseful',
} satisfies Record<keyof RefillMark, ShareDecision>;

const HOLDS_PROMPT_CHOICE_FIELDS = {
  askAfter: 'notUseful',
  isOff: 'notUseful',
  seenIds: 'notUseful',
} satisfies Record<keyof HoldsPromptChoice, ShareDecision>;

const HOME_SECTION_SETTING_FIELDS = {
  id: 'notUseful',
  isShown: 'notUseful',
} satisfies Record<keyof HomeSectionSetting, ShareDecision>;

const CARD_MOVE_RECORD_FIELDS = {
  id: 'notUseful',
  cardId: 'notUseful',
  dueOn: 'notUseful',
  fromAccountId: 'notUseful',
  toAccountId: 'notUseful',
  cents: 'notUseful',
  movedOn: 'notUseful',
  createdAt: 'notUseful',
} satisfies Record<keyof CardMoveRecord, ShareDecision>;

const CARD_MOVE_DONE_FIELDS = {
  cardId: 'notUseful',
  dueOn: 'notUseful',
} satisfies Record<keyof CardMoveDone, ShareDecision>;

const CARD_MOVES_SEALED_FIELDS = {
  records: 'notUseful',
  done: 'notUseful',
} satisfies Record<keyof CardMovesSealed, ShareDecision>;

const PLAN_NOTIFY_FIELDS = {
  needsHome: 'notUseful',
} satisfies Record<keyof PlanNotify, ShareDecision>;

const TRACKING_PERIOD_FIELDS = {
  from: 'notUseful',
  to: 'notUseful',
  linkedFrom: 'notUseful',
} satisfies Record<keyof TrackingPeriod, ShareDecision>;

const SORTING_STATE_FIELDS = {
  isPaused: 'notUseful',
  from: 'notUseful',
} satisfies Record<keyof SortingState, ShareDecision>;

const PLAN_DOC_FIELDS = {
  uid: 'notUseful',
  createdAt: 'notUseful',
  updatedAt: 'notUseful',
  stance: 'notUseful',
  startDate: 'notUseful',
  trackingPeriods: 'notUseful',
  dirtyFrom: 'notUseful',
  notify: 'notUseful',
  sorting: 'notUseful',
  doneForYouSeenAt: 'notUseful',
  spendSeenAt: 'notUseful',
  walletCardAt: 'notUseful',
  keyId: 'notUseful',
  sealed: 'shared',
  shareSummary: 'shared',
} satisfies Record<keyof PlanDoc, ShareDecision>;

const SHARE_SUMMARY_FIELDS = {
  computedAt: 'shared',
  currency: 'shared',
  freeToSpendCents: 'shared',
  nextIncomeOn: 'shared',
  dueBeforeIncomeCents: 'shared',
  bills: 'shared',
  horizon: 'shared',
} satisfies Record<keyof ShareSummary, ShareDecision>;

const MONEY_RANGE_FIELDS = {
  lowCents: 'never',
  highCents: 'never',
} satisfies Record<keyof MoneyRange, ShareDecision>;

const ENDING_FIELDS = {
  onDate: 'notUseful',
  afterCount: 'notUseful',
} satisfies Record<keyof Ending, ShareDecision>;

const SCHEDULE_FIELDS = {
  kind: 'notUseful',
  anchor: 'notUseful',
  monthDays: 'notUseful',
  intervalMonths: 'notUseful',
} satisfies Record<keyof Schedule, ShareDecision>;

const SOURCE_SEALED_FIELDS = {
  name: 'never',
  pairings: 'never',
} satisfies Record<keyof SourceSealed, ShareDecision>;

const PAY_LINE_SEALED_FIELDS = {
  name: 'never',
  schedule: 'never',
  amount: 'never',
  ending: 'never',
  stanceOverride: 'never',
  accountId: 'never',
  pairings: 'never',
  isKeptFree: 'never',
  hourly: 'never',
} satisfies Record<keyof PayLineSealed, ShareDecision>;

const HOURLY_FIELDS = {
  rateCents: 'never',
  minutesLow: 'never',
  minutesHigh: 'never',
  keepPercent: 'never',
} satisfies Record<keyof Hourly, ShareDecision>;

const PAIRING_FIELDS = {
  targetItemId: 'notUseful',
  amount: 'never',
  topUpFromAnySource: 'notUseful',
} satisfies Record<keyof Pairing, ShareDecision>;

const DAY_PLAN_EDIT_FIELDS = {
  changeId: 'never',
  itemId: 'never',
  before: 'never',
  after: 'never',
  isBeforeOwn: 'never',
  isAfterOwn: 'never',
} satisfies Record<keyof DayPlanEdit, ShareDecision>;

const DAY_OVERRIDE_SEALED_FIELDS = {
  pairings: 'notUseful',
  holdResolutions: 'notUseful',
  payloads: 'notUseful',
  planEdits: 'never',
  billCents: 'never',
  horizonCents: 'never',
} satisfies Record<keyof DayOverrideSealed, ShareDecision>;

const MOVE_NOTES_SEALED_FIELDS = {
  notes: 'never',
} satisfies Record<keyof MoveNotesSealed, ShareDecision>;

const MOVE_NOTE_FIELDS = {
  code: 'never',
  fromAccountId: 'never',
  toAccountId: 'never',
  fromName: 'never',
  toName: 'never',
  cents: 'never',
  parts: 'never',
  tickedAt: 'never',
} satisfies Record<keyof MoveNote, ShareDecision>;

const INCOME_DAY_DOC_FIELDS = {
  id: 'never',
  payLineId: 'never',
  sourceId: 'never',
  expectedOn: 'never',
  arrivedOn: 'never',
  status: 'never',
  createdAt: 'never',
  confirmedAt: 'never',
  doneLineIds: 'never',
  handDoneLineIds: 'never',
  handUndoneLineIds: 'never',
  moveNotes: 'never',
  sealed: 'never',
} satisfies Record<keyof IncomeDayDoc, ShareDecision>;

const DAY_RECORD_DOC_FIELDS = {
  id: 'never',
  dayId: 'never',
  kind: 'never',
  createdAt: 'never',
  sealed: 'never',
  supersedesId: 'never',
} satisfies Record<keyof DayRecordDoc, ShareDecision>;

const RECORD_LINE_FIELDS = {
  lineId: 'never',
  itemId: 'never',
  part: 'never',
  name: 'never',
  emoji: 'never',
  tier: 'never',
  demandCents: 'never',
  cents: 'never',
  shortBy: 'never',
  paidBy: 'never',
  costId: 'never',
  costName: 'never',
  repaysFree: 'never',
} satisfies Record<keyof RecordLine, ShareDecision>;

const PROPOSED_SEALED_FIELDS = {
  fingerprint: 'never',
  stance: 'never',
  expectedCents: 'never',
  freeToSpendCents: 'never',
  lines: 'never',
} satisfies Record<keyof ProposedSealed, ShareDecision>;

const CONFIRMED_SEALED_FIELDS = {
  fingerprint: 'never',
  stance: 'never',
  arrivedCents: 'never',
  expectedCents: 'never',
  freeToSpendCents: 'never',
  lines: 'never',
  differences: 'never',
} satisfies Record<keyof ConfirmedSealed, ShareDecision>;

const CORRECTION_CHANGE_FIELDS = {
  lineId: 'never',
  itemId: 'never',
  name: 'never',
  emoji: 'never',
  beforeCents: 'never',
  afterCents: 'never',
} satisfies Record<keyof CorrectionChange, ShareDecision>;

const CORRECTION_SEALED_FIELDS = {
  stance: 'never',
  arrivedCents: 'never',
  freeToSpendCents: 'never',
  lines: 'never',
  before: 'never',
  changes: 'never',
  note: 'never',
} satisfies Record<keyof CorrectionSealed, ShareDecision>;

const FUNDING_RULE_FIELDS = {
  amount: 'never',
  cadence: 'notUseful',
  sourceId: 'notUseful',
  pay: 'notUseful',
} satisfies Record<keyof FundingRule, ShareDecision>;

const FUNDING_PAY_FIELDS = {
  payLineId: 'notUseful',
  monthDay: 'notUseful',
} satisfies Record<keyof FundingPay, ShareDecision>;

const PRIORITY_EXTRA_FIELDS = {
  tier: 'notUseful',
  cents: 'never',
  orderIndex: 'notUseful',
} satisfies Record<keyof PriorityExtra, ShareDecision>;

const ENVELOPE_SEALED_FIELDS = {
  name: 'shared',
  emoji: 'notUseful',
  priority: 'notUseful',
  orderIndex: 'notUseful',
  funding: 'notUseful',
  maxCents: 'never',
  refillBelow: 'never',
  groupId: 'notUseful',
  spillTo: 'notUseful',
  startingCents: 'never',
  extras: 'notUseful',
} satisfies Record<keyof EnvelopeSealed, ShareDecision>;

const BILL_SEALED_FIELDS = {
  name: 'notUseful',
  emoji: 'notUseful',
  priority: 'notUseful',
  orderIndex: 'notUseful',
  amount: 'never',
  timing: 'notUseful',
  ending: 'notUseful',
  fundedBy: 'notUseful',
  stanceOverride: 'notUseful',
  groupId: 'notUseful',
  paidByCardId: 'never',
  accountId: 'never',
  paysItself: 'notUseful',
  startingCents: 'never',
  payOnDay: 'notUseful',
  cardFeeOf: 'notUseful',
} satisfies Record<keyof BillSealed, ShareDecision>;

const GROUP_SEALED_FIELDS = {
  name: 'notUseful',
  startingPriority: 'notUseful',
  envelopePriority: 'notUseful',
  goalPriority: 'notUseful',
  emoji: 'notUseful',
} satisfies Record<keyof GroupSealed, ShareDecision>;

const GOAL_SEALED_FIELDS = {
  name: 'notUseful',
  emoji: 'notUseful',
  priority: 'notUseful',
  orderIndex: 'notUseful',
  targetCents: 'never',
  targetDate: 'notUseful',
  funding: 'notUseful',
  startingCents: 'never',
  state: 'notUseful',
  extras: 'notUseful',
  groupId: 'notUseful',
} satisfies Record<keyof GoalSealed, ShareDecision>;

const HORIZON_MONEY_LEFT_FIELDS = {
  kind: 'notUseful',
  toId: 'notUseful',
  cents: 'never',
  moveId: 'notUseful',
} satisfies Record<keyof HorizonMoneyLeft, ShareDecision>;

const HORIZON_LINK_FIELDS = {
  changeId: 'notUseful',
  itemId: 'notUseful',
} satisfies Record<keyof HorizonLink, ShareDecision>;

const HORIZON_SEALED_FIELDS = {
  name: 'notUseful',
  emoji: 'notUseful',
  happensOn: 'notUseful',
  happensUntil: 'notUseful',
  priority: 'notUseful',
  orderIndex: 'notUseful',
  rest: 'notUseful',
  note: 'never',
  costs: 'never',
  state: 'notUseful',
  stateOn: 'notUseful',
  stateMoney: 'notUseful',
  links: 'notUseful',
  goalId: 'notUseful',
} satisfies Record<keyof HorizonSealed, ShareDecision>;

const HORIZON_COST_FIELDS = {
  id: 'notUseful',
  name: 'notUseful',
  amount: 'never',
  schedule: 'notUseful',
  ending: 'notUseful',
  isOutside: 'notUseful',
  pricedOn: 'notUseful',
  endsAfter: 'notUseful',
  becameBillId: 'notUseful',
  becameBillOn: 'notUseful',
  priority: 'notUseful',
  note: 'never',
  hasNoDate: 'notUseful',
} satisfies Record<keyof HorizonCost, ShareDecision>;

const PLAN_ITEM_DOC_FIELDS = {
  id: 'notUseful',
  kind: 'filter',
  parentId: 'notUseful',
  createdAt: 'notUseful',
  endedAt: 'filter',
  archivedAt: 'filter',
  heldReleasedOn: 'notUseful',
  matchSealed: 'notUseful',
  becameItemId: 'notUseful',
} satisfies Record<keyof PlanItemDoc, ShareDecision>;

const MATCH_SEALED_FIELDS = {
  merchantKeys: 'notUseful',
  sourceKeys: 'notUseful',
  logo: 'notUseful',
  domain: 'notUseful',
} satisfies Record<keyof MatchSealed, ShareDecision>;

const CARD_DOC_FIELDS = {
  id: 'never',
  createdAt: 'never',
  updatedAt: 'never',
  archivedAt: 'filter',
  linkId: 'filter',
  sealed: 'shared',
} satisfies Record<keyof CardDoc, ShareDecision>;

const CARD_SEALED_FIELDS = {
  issuer: 'shared',
  name: 'shared',
  dueDay: 'shared',
  lastFour: 'never',
  payFromAccountId: 'never',
  annualFee: 'never',
} satisfies Record<keyof CardSealed, ShareDecision>;

const CARD_ANNUAL_FEE_FIELDS = {
  cents: 'never',
  firstDueOn: 'never',
  billId: 'never',
} satisfies Record<keyof CardAnnualFee, ShareDecision>;

const ACCOUNT_DOC_FIELDS = {
  id: 'never',
  createdAt: 'never',
  updatedAt: 'never',
  archivedAt: 'filter',
  linkId: 'filter',
  sealed: 'shared',
} satisfies Record<keyof AccountDoc, ShareDecision>;

const ACCOUNT_SEALED_FIELDS = {
  name: 'shared',
  institution: 'never',
  kind: 'shared',
  countedTowardTotal: 'shared',
  isPullAccount: 'never',
  lastFour: 'never',
  balanceCents: 'shared',
  balanceOn: 'shared',
  holds: 'never',
  apyBps: 'never',
  interestDay: 'never',
} satisfies Record<keyof AccountSealed, ShareDecision>;

const LINK_DOC_FIELDS = {
  id: 'never',
  status: 'filter',
  lastSyncAt: 'never',
  createdAt: 'never',
  needsCardConsent: 'never',
  cardDetails: 'never',
  logoShared: 'never',
  reconnectedAt: 'never',
  historySweptAt: 'never',
  missedChecksAt: 'never',
  sealed: 'never',
} satisfies Record<keyof LinkDoc, ShareDecision>;

const BANK_SHARING_DOC_FIELDS = {
  id: 'never',
  linkId: 'never',
  seenAt: 'never',
  stoppedAt: 'never',
  updatedAt: 'never',
} satisfies Record<keyof BankSharingDoc, ShareDecision>;

const BANK_EVENT_DOC_FIELDS = {
  id: 'never',
  purchaseId: 'never',
  targetId: 'never',
  linkId: 'never',
  at: 'never',
  kind: 'never',
  isPending: 'never',
  expiresAt: 'never',
  sealed: 'never',
} satisfies Record<keyof BankEventDoc, ShareDecision>;

const BANK_EVENT_SEALED_FIELDS = {
  raw: 'never',
  providerTransactionId: 'never',
  pendingTransactionId: 'never',
  providerAccountId: 'never',
  amountCents: 'never',
  date: 'never',
} satisfies Record<keyof BankEventSealed, ShareDecision>;

const SYNC_RUN_DOC_FIELDS = {
  id: 'never',
  linkId: 'never',
  at: 'never',
  state: 'never',
  created: 'never',
  updated: 'never',
  removed: 'never',
  dropped: 'never',
  errorCode: 'never',
  expiresAt: 'never',
} satisfies Record<keyof SyncRunDoc, ShareDecision>;

const LINK_PROVIDER_ACCOUNT_FIELDS = {
  providerAccountId: 'never',
  name: 'never',
  kind: 'never',
  mask: 'never',
  balanceCents: 'never',
  accountId: 'never',
  cardId: 'never',
  isSkipped: 'never',
} satisfies Record<keyof LinkProviderAccount, ShareDecision>;

const LINK_SEALED_FIELDS = {
  institutionName: 'never',
  institutionLogo: 'never',
  institutionDomain: 'never',
  institutionCheckedAt: 'never',
  providerAccounts: 'never',
} satisfies Record<keyof LinkSealed, ShareDecision>;

const ACCOUNT_BALANCE_DOC_FIELDS = {
  id: 'never',
  asOf: 'shared',
  sealed: 'shared',
} satisfies Record<keyof AccountBalanceDoc, ShareDecision>;

const CARD_STATEMENT_DOC_FIELDS = {
  id: 'never',
  asOf: 'never',
  sealed: 'shared',
} satisfies Record<keyof CardStatementDoc, ShareDecision>;

const CARD_STATEMENT_SEALED_FIELDS = {
  minimumCents: 'shared',
  statementCents: 'shared',
  statementOn: 'never',
  dueOn: 'shared',
  lastPaymentCents: 'never',
  lastPaymentOn: 'never',
} satisfies Record<keyof CardStatementSealed, ShareDecision>;

const STARTED_PAYMENT_DOC_FIELDS = {
  id: 'notUseful',
  cardId: 'never',
  startedOn: 'never',
  createdAt: 'notUseful',
  sealed: 'never',
} satisfies Record<keyof StartedPaymentDoc, ShareDecision>;

const STARTED_PAYMENT_SEALED_FIELDS = {
  amountCents: 'never',
} satisfies Record<keyof StartedPaymentSealed, ShareDecision>;

const EXPENSE_DOC_FIELDS = {
  id: 'notUseful',
  createdAt: 'notUseful',
  updatedAt: 'notUseful',
  sealed: 'notUseful',
} satisfies Record<keyof ExpenseDoc, ShareDecision>;

const EXPENSE_SEALED_FIELDS = {
  name: 'never',
  note: 'never',
} satisfies Record<keyof ExpenseSealed, ShareDecision>;

const RULE_DOC_FIELDS = {
  id: 'notUseful',
  createdAt: 'notUseful',
  updatedAt: 'notUseful',
  sealed: 'notUseful',
} satisfies Record<keyof RuleDoc, ShareDecision>;

const RULE_SEALED_FIELDS = {
  merchantKey: 'notUseful',
  merchantName: 'notUseful',
  category: 'notUseful',
  cardId: 'never',
  target: 'notUseful',
} satisfies Record<keyof RuleSealed, ShareDecision>;

const MEMORY_DOC_FIELDS = {
  id: 'notUseful',
  createdAt: 'notUseful',
  updatedAt: 'notUseful',
  sealed: 'notUseful',
} satisfies Record<keyof MemoryDoc, ShareDecision>;

const ROUTE_MEMORY_SEALED_FIELDS = {
  kind: 'notUseful',
  fromAccountId: 'never',
  toAccountId: 'never',
  toCardId: 'never',
} satisfies Record<keyof RouteMemorySealed, ShareDecision>;

const PAYER_MEMORY_SEALED_FIELDS = {
  kind: 'notUseful',
  merchantKey: 'notUseful',
  merchantName: 'notUseful',
  payLineId: 'notUseful',
} satisfies Record<keyof PayerMemorySealed, ShareDecision>;

const RECEIPT_IMAGE_DOC_FIELDS = {
  id: 'never',
  purchaseId: 'never',
  createdAt: 'never',
  bytes: 'never',
  sealed: 'never',
} satisfies Record<keyof ReceiptImageDoc, ShareDecision>;

const RECEIPT_IMAGE_SEALED_FIELDS = {
  fileName: 'never',
  contentType: 'never',
  nonce: 'never',
} satisfies Record<keyof ReceiptImageSealed, ShareDecision>;

const PLAN_VERSION_DOC_FIELDS = {
  id: 'notUseful',
  itemId: 'filter',
  kind: 'filter',
  createdAt: 'filter',
  effectiveFrom: 'notUseful',
  effectiveUntil: 'notUseful',
  changeId: 'notUseful',
  sealed: 'shared',
} satisfies Record<keyof PlanVersionDoc, ShareDecision>;

const MOVE_ROUTE_FIELDS = {
  fromAccountId: 'notUseful',
  toAccountId: 'notUseful',
} satisfies Record<keyof MoveRoute, ShareDecision>;

const CHANGE_MOVE_FIELDS = {
  moveId: 'notUseful',
  date: 'notUseful',
  fromId: 'notUseful',
  toId: 'notUseful',
  cents: 'never',
  note: 'never',
  isOutside: 'notUseful',
  route: 'notUseful',
  undoText: 'notUseful',
  isUndo: 'notUseful',
  bill: 'notUseful',
  cost: 'notUseful',
} satisfies Record<keyof ChangeMove, ShareDecision>;

const CHANGE_SEALED_FIELDS = {
  summary: 'notUseful',
  note: 'never',
  move: 'notUseful',
} satisfies Record<keyof ChangeSealed, ShareDecision>;

const CHANGE_DOC_FIELDS = {
  id: 'notUseful',
  kind: 'notUseful',
  createdAt: 'notUseful',
  effectiveFrom: 'notUseful',
  itemIds: 'notUseful',
  sealed: 'notUseful',
} satisfies Record<keyof ChangeDoc, ShareDecision>;

const MOVE_DOC_FIELDS = {
  id: 'notUseful',
  kind: 'notUseful',
  date: 'notUseful',
  refId: 'notUseful',
  reversesMoveId: 'notUseful',
  createdAt: 'notUseful',
  sealed: 'notUseful',
} satisfies Record<keyof MoveDoc, ShareDecision>;

const BILL_PAID_SEALED_FIELDS = {
  amountCents: 'never',
  paidOn: 'notUseful',
  fromFreeCents: 'never',
  cardId: 'never',
  auto: 'notUseful',
} satisfies Record<keyof BillPaidSealed, ShareDecision>;

const AUTO_PAID_MARK_FIELDS = {
  isEstimate: 'notUseful',
  purchaseId: 'notUseful',
} satisfies Record<keyof AutoPaidMark, ShareDecision>;

const COST_PAID_SEALED_FIELDS = {
  costId: 'notUseful',
  dueOn: 'notUseful',
  amountCents: 'never',
  paidOn: 'notUseful',
  fromFreeCents: 'never',
  mark: 'notUseful',
  purchaseId: 'notUseful',
  fromGoalCents: 'never',
  goalId: 'notUseful',
  isPart: 'notUseful',
  closesParts: 'notUseful',
} satisfies Record<keyof CostPaidSealed, ShareDecision>;

const CARD_PAYMENT_SEALED_FIELDS = {
  amountCents: 'never',
  covers: 'notUseful',
} satisfies Record<keyof CardPaymentSealed, ShareDecision>;

const TRANSFER_SEALED_FIELDS = {
  fromId: 'notUseful',
  toId: 'notUseful',
  cents: 'never',
  note: 'never',
  isOutside: 'notUseful',
  route: 'notUseful',
} satisfies Record<keyof TransferSealed, ShareDecision>;

const START_SEALED_FIELDS = {
  amountCents: 'never',
  holding: 'notUseful',
} satisfies Record<keyof StartSealed, ShareDecision>;

const TRACKING_CHANGE_SEALED_FIELDS = {
  direction: 'notUseful',
} satisfies Record<keyof TrackingChangeSealed, ShareDecision>;

const PURCHASE_LINE_FIELDS = {
  envelopeId: 'shared',
  cents: 'shared',
  via: 'never',
} satisfies Record<keyof PurchaseLine, ShareDecision>;

const COST_REF_FIELDS = {
  itemId: 'notUseful',
  costId: 'notUseful',
  dueOn: 'notUseful',
} satisfies Record<keyof CostRef, ShareDecision>;

const BILL_REF_FIELDS = {
  billId: 'notUseful',
  dueOn: 'notUseful',
  moveId: 'notUseful',
} satisfies Record<keyof BillRef, ShareDecision>;

const STORE_EMAIL_FIELDS = {
  kind: 'never',
  orderNumber: 'never',
  isWholeOrder: 'never',
  merchant: 'never',
  fromBank: 'never',
} satisfies Record<keyof StoreEmail, ShareDecision>;

const BANK_NOTICE_FIELDS = {
  kind: 'never',
  payee: 'never',
  amountCents: 'never',
  date: 'never',
  lastFour: 'never',
  isCardPayment: 'never',
} satisfies Record<keyof BankNotice, ShareDecision>;

const ORDER_LOG_FIELDS = {
  kind: 'notUseful',
  cents: 'notUseful',
  on: 'notUseful',
  emailEventId: 'notUseful',
  purchaseId: 'notUseful',
  undoneAt: 'notUseful',
} satisfies Record<keyof OrderLogEntry, ShareDecision>;

const PURCHASE_SEALED_FIELDS = {
  amountCents: 'shared',
  merchant: 'shared',
  merchantLogo: 'notUseful',
  merchantDomain: 'notUseful',
  bankName: 'notUseful',
  category: 'notUseful',
  ruleId: 'notUseful',
  label: 'shared',
  note: 'never',
  lines: 'shared',
  refundOfId: 'notUseful',
  paidByCardId: 'never',
  link: 'notUseful',
  receiptText: 'never',
  costRef: 'notUseful',
  billRef: 'shared',
  notSameAs: 'notUseful',
  incomeDayId: 'notUseful',
  assignedBy: 'notUseful',
  pairedWithId: 'notUseful',
  pairKind: 'notUseful',
  cardPaymentMoveId: 'notUseful',
  tickedDayKey: 'notUseful',
  storeEmail: 'never',
  orderLog: 'notUseful',
} satisfies Record<keyof PurchaseSealed, ShareDecision>;

const PURCHASE_DOC_FIELDS = {
  id: 'notUseful',
  date: 'shared',
  source: 'notUseful',
  status: 'notUseful',
  needsHome: 'filter',
  accountId: 'never',
  dedupeKey: 'notUseful',
  expenseId: 'notUseful',
  emailEventId: 'notUseful',
  emailWaiting: 'notUseful',
  emailWaitUntil: 'notUseful',
  wasPending: 'notUseful',
  createdAt: 'notUseful',
  updatedAt: 'notUseful',
  sealed: 'shared',
} satisfies Record<keyof PurchaseDoc, ShareDecision>;

const EMAIL_INTAKE_DOC_FIELDS = {
  id: 'notUseful',
  token: 'never',
  createdAt: 'notUseful',
  updatedAt: 'notUseful',
  lastReceivedAt: 'notUseful',
  confirmAt: 'notUseful',
  forwardedAt: 'notUseful',
  autoConfirm: 'notUseful',
  confirmProvider: 'notUseful',
  sealed: 'never',
} satisfies Record<keyof EmailIntakeDoc, ShareDecision>;

const EMAIL_SETUP_DOC_FIELDS = {
  id: 'notUseful',
  provider: 'notUseful',
  stepId: 'notUseful',
  doneAt: 'notUseful',
  sealed: 'never',
  createdAt: 'notUseful',
  updatedAt: 'notUseful',
} satisfies Record<keyof EmailSetupDoc, ShareDecision>;

const EMAIL_SETUP_SEALED_FIELDS = {
  banks: 'never',
} satisfies Record<keyof EmailSetupSealed, ShareDecision>;

const EMAIL_BANK_FIELDS = {
  id: 'never',
  name: 'never',
  addresses: 'never',
  addedAt: 'never',
} satisfies Record<keyof EmailBank, ShareDecision>;

const EMAIL_INTAKE_SEALED_FIELDS = {
  confirmUrl: 'never',
  confirmCode: 'never',
} satisfies Record<keyof EmailIntakeSealed, ShareDecision>;

const EMAIL_EVENT_DOC_FIELDS = {
  id: 'notUseful',
  receivedAt: 'notUseful',
  outcome: 'notUseful',
  senderKind: 'notUseful',
  purchaseId: 'notUseful',
  savedAt: 'notUseful',
  addedByPersonAt: 'notUseful',
  purchaseRemovedAt: 'notUseful',
  noticeAnswer: 'notUseful',
  noticeAnsweredAt: 'notUseful',
  expiresAt: 'notUseful',
  sealed: 'never',
} satisfies Record<keyof EmailEventDoc, ShareDecision>;

const EMAIL_EVENT_SEALED_FIELDS = {
  from: 'never',
  subject: 'never',
  subjectTemplate: 'never',
  snippet: 'never',
  bodyText: 'never',
  readBy: 'notUseful',
  storeEmail: 'never',
  senderLogo: 'never',
  senderCompany: 'never',
  bankNotice: 'never',
} satisfies Record<keyof EmailEventSealed, ShareDecision>;

const EMAIL_FILTER_DOC_FIELDS = {
  id: 'notUseful',
  createdAt: 'notUseful',
  sealed: 'notUseful',
} satisfies Record<keyof EmailFilterDoc, ShareDecision>;

const EMAIL_FILTER_SEALED_FIELDS = {
  fromAddress: 'never',
  subjectTemplate: 'notUseful',
  subjectContains: 'notUseful',
  bodyContains: 'notUseful',
} satisfies Record<keyof EmailFilterSealed, ShareDecision>;

const RELEASED_CHARGE_DOC_FIELDS = {
  id: 'notUseful',
  date: 'notUseful',
  createdAt: 'notUseful',
  sealed: 'notUseful',
} satisfies Record<keyof ReleasedChargeDoc, ShareDecision>;

const RELEASED_CHARGE_SEALED_FIELDS = {
  title: 'notUseful',
  amountCents: 'never',
  lines: 'notUseful',
} satisfies Record<keyof ReleasedChargeSealed, ShareDecision>;

const DONE_FOR_YOU_DOC_FIELDS = {
  id: 'notUseful',
  kind: 'notUseful',
  createdAt: 'notUseful',
  undoneAt: 'notUseful',
  sealed: 'notUseful',
} satisfies Record<keyof DoneForYouDoc, ShareDecision>;

/** The server's copy of the plan's figures: the summary already shares what an app may read of them. */
const FIGURES_SNAPSHOT_DOC_FIELDS = {
  id: 'notUseful',
  engineVersion: 'notUseful',
  asOf: 'notUseful',
  computedAt: 'notUseful',
  planStamp: 'notUseful',
  sealed: 'notUseful',
} satisfies Record<keyof FiguresSnapshotDoc, ShareDecision>;

const ALERT_DOC_FIELDS = {
  id: 'notUseful',
  createdAt: 'notUseful',
  updatedAt: 'notUseful',
  sealed: 'notUseful',
} satisfies Record<keyof AlertDoc, ShareDecision>;

const ALERT_SEALED_FIELDS = {
  target: 'never',
  line: 'never',
  isNamed: 'notUseful',
} satisfies Record<keyof AlertSealed, ShareDecision>;

/** Written only by the server's alert pass, to know when a line was crossed. */
const ALERT_STATE_DOC_FIELDS = {
  id: 'notUseful',
  alertUpdatedAt: 'notUseful',
  lineFrom: 'notUseful',
  isBelow: 'never',
  lastFiredAt: 'notUseful',
  heldSince: 'notUseful',
  updatedAt: 'notUseful',
} satisfies Record<keyof AlertStateDoc, ShareDecision>;

const BILL_REMINDER_DOC_FIELDS = {
  id: 'notUseful',
  billId: 'notUseful',
  dueOn: 'notUseful',
  remindOn: 'notUseful',
  createdAt: 'notUseful',
  updatedAt: 'notUseful',
} satisfies Record<keyof BillReminderDoc, ShareDecision>;

const DONE_FOR_YOU_SEALED_FIELDS = {
  title: 'notUseful',
  detail: 'notUseful',
  why: 'notUseful',
  undo: 'never',
  subject: 'never',
} satisfies Record<keyof DoneForYouSealed, ShareDecision>;

const DONE_FOR_YOU_SUBJECT_FIELDS = {
  purchaseId: 'never',
  merchant: 'never',
  merchantLogo: 'never',
  merchantDomain: 'never',
  amountCents: 'never',
  ruleId: 'never',
  billId: 'never',
  itemId: 'never',
  toName: 'never',
  toEmoji: 'never',
  fromName: 'never',
} satisfies Record<keyof DoneForYouSubject, ShareDecision>;

const CLOSING_SEALED_FIELDS = {
  version: 'notUseful',
  startDay: 'notUseful',
  arrivedCents: 'never',
  given: 'never',
  late: 'never',
  spentCents: 'never',
  spentByItem: 'never',
  funded: 'never',
  paid: 'never',
  charged: 'never',
  cardPaid: 'never',
  transfers: 'never',
  costPaid: 'never',
  repaid: 'never',
} satisfies Record<keyof ClosingSealed, ShareDecision>;

const CLOSING_DOC_FIELDS = {
  id: 'notUseful',
  month: 'notUseful',
  createdAt: 'notUseful',
  sealed: 'notUseful',
} satisfies Record<keyof ClosingDoc, ShareDecision>;

/** What runway lets Helm read, per stored field; an added, removed or renamed field fails the typecheck until it is decided here. */
export const SHARE_FIELDS = {
  PlanSealedFields: PLAN_SEALED_FIELDS_FIELDS,
  MoneyRoute: MONEY_ROUTE_FIELDS,
  RefillMark: REFILL_MARK_FIELDS,
  ClosedCard: CLOSED_CARD_FIELDS,
  PaydayProgress: PAYDAY_PROGRESS_FIELDS,
  RecapSnapshot: RECAP_SNAPSHOT_FIELDS,
  HoldsPromptChoice: HOLDS_PROMPT_CHOICE_FIELDS,
  PlanNotify: PLAN_NOTIFY_FIELDS,
  HomeSectionSetting: HOME_SECTION_SETTING_FIELDS,
  CardMoveRecord: CARD_MOVE_RECORD_FIELDS,
  CardMoveDone: CARD_MOVE_DONE_FIELDS,
  CardMovesSealed: CARD_MOVES_SEALED_FIELDS,
  TrackingPeriod: TRACKING_PERIOD_FIELDS,
  SortingState: SORTING_STATE_FIELDS,
  PlanDoc: PLAN_DOC_FIELDS,
  ShareSummary: SHARE_SUMMARY_FIELDS,
  MoneyRange: MONEY_RANGE_FIELDS,
  Ending: ENDING_FIELDS,
  Schedule: SCHEDULE_FIELDS,
  SourceSealed: SOURCE_SEALED_FIELDS,
  PayLineSealed: PAY_LINE_SEALED_FIELDS,
  Hourly: HOURLY_FIELDS,
  Pairing: PAIRING_FIELDS,
  DayOverrideSealed: DAY_OVERRIDE_SEALED_FIELDS,
  DayPlanEdit: DAY_PLAN_EDIT_FIELDS,
  MoveNotesSealed: MOVE_NOTES_SEALED_FIELDS,
  MoveNote: MOVE_NOTE_FIELDS,
  IncomeDayDoc: INCOME_DAY_DOC_FIELDS,
  DayRecordDoc: DAY_RECORD_DOC_FIELDS,
  RecordLine: RECORD_LINE_FIELDS,
  ProposedSealed: PROPOSED_SEALED_FIELDS,
  ConfirmedSealed: CONFIRMED_SEALED_FIELDS,
  CorrectionChange: CORRECTION_CHANGE_FIELDS,
  CorrectionSealed: CORRECTION_SEALED_FIELDS,
  FundingRule: FUNDING_RULE_FIELDS,
  FundingPay: FUNDING_PAY_FIELDS,
  PriorityExtra: PRIORITY_EXTRA_FIELDS,
  EnvelopeSealed: ENVELOPE_SEALED_FIELDS,
  BillSealed: BILL_SEALED_FIELDS,
  GroupSealed: GROUP_SEALED_FIELDS,
  GoalSealed: GOAL_SEALED_FIELDS,
  HorizonMoneyLeft: HORIZON_MONEY_LEFT_FIELDS,
  HorizonLink: HORIZON_LINK_FIELDS,
  HorizonSealed: HORIZON_SEALED_FIELDS,
  HorizonCost: HORIZON_COST_FIELDS,
  PlanItemDoc: PLAN_ITEM_DOC_FIELDS,
  MatchSealed: MATCH_SEALED_FIELDS,
  CardDoc: CARD_DOC_FIELDS,
  CardSealed: CARD_SEALED_FIELDS,
  CardAnnualFee: CARD_ANNUAL_FEE_FIELDS,
  AccountDoc: ACCOUNT_DOC_FIELDS,
  AccountSealed: ACCOUNT_SEALED_FIELDS,
  LinkDoc: LINK_DOC_FIELDS,
  BankSharingDoc: BANK_SHARING_DOC_FIELDS,
  BankEventDoc: BANK_EVENT_DOC_FIELDS,
  BankEventSealed: BANK_EVENT_SEALED_FIELDS,
  SyncRunDoc: SYNC_RUN_DOC_FIELDS,
  LinkProviderAccount: LINK_PROVIDER_ACCOUNT_FIELDS,
  LinkSealed: LINK_SEALED_FIELDS,
  AccountBalanceDoc: ACCOUNT_BALANCE_DOC_FIELDS,
  CardStatementDoc: CARD_STATEMENT_DOC_FIELDS,
  CardStatementSealed: CARD_STATEMENT_SEALED_FIELDS,
  StartedPaymentDoc: STARTED_PAYMENT_DOC_FIELDS,
  StartedPaymentSealed: STARTED_PAYMENT_SEALED_FIELDS,
  ExpenseDoc: EXPENSE_DOC_FIELDS,
  ExpenseSealed: EXPENSE_SEALED_FIELDS,
  RuleDoc: RULE_DOC_FIELDS,
  RuleSealed: RULE_SEALED_FIELDS,
  MemoryDoc: MEMORY_DOC_FIELDS,
  RouteMemorySealed: ROUTE_MEMORY_SEALED_FIELDS,
  PayerMemorySealed: PAYER_MEMORY_SEALED_FIELDS,
  ReceiptImageDoc: RECEIPT_IMAGE_DOC_FIELDS,
  ReceiptImageSealed: RECEIPT_IMAGE_SEALED_FIELDS,
  PlanVersionDoc: PLAN_VERSION_DOC_FIELDS,
  ChangeMove: CHANGE_MOVE_FIELDS,
  MoveRoute: MOVE_ROUTE_FIELDS,
  ChangeSealed: CHANGE_SEALED_FIELDS,
  ChangeDoc: CHANGE_DOC_FIELDS,
  MoveDoc: MOVE_DOC_FIELDS,
  BillPaidSealed: BILL_PAID_SEALED_FIELDS,
  AutoPaidMark: AUTO_PAID_MARK_FIELDS,
  CostPaidSealed: COST_PAID_SEALED_FIELDS,
  CardPaymentSealed: CARD_PAYMENT_SEALED_FIELDS,
  TransferSealed: TRANSFER_SEALED_FIELDS,
  StartSealed: START_SEALED_FIELDS,
  TrackingChangeSealed: TRACKING_CHANGE_SEALED_FIELDS,
  PurchaseLine: PURCHASE_LINE_FIELDS,
  CostRef: COST_REF_FIELDS,
  BillRef: BILL_REF_FIELDS,
  StoreEmail: STORE_EMAIL_FIELDS,
  BankNotice: BANK_NOTICE_FIELDS,
  OrderLogEntry: ORDER_LOG_FIELDS,
  PurchaseSealed: PURCHASE_SEALED_FIELDS,
  PurchaseDoc: PURCHASE_DOC_FIELDS,
  ReleasedChargeDoc: RELEASED_CHARGE_DOC_FIELDS,
  ReleasedChargeSealed: RELEASED_CHARGE_SEALED_FIELDS,
  DoneForYouDoc: DONE_FOR_YOU_DOC_FIELDS,
  DoneForYouSealed: DONE_FOR_YOU_SEALED_FIELDS,
  DoneForYouSubject: DONE_FOR_YOU_SUBJECT_FIELDS,
  FiguresSnapshotDoc: FIGURES_SNAPSHOT_DOC_FIELDS,
  AlertDoc: ALERT_DOC_FIELDS,
  AlertSealed: ALERT_SEALED_FIELDS,
  AlertStateDoc: ALERT_STATE_DOC_FIELDS,
  BillReminderDoc: BILL_REMINDER_DOC_FIELDS,
  EmailIntakeDoc: EMAIL_INTAKE_DOC_FIELDS,
  EmailIntakeSealed: EMAIL_INTAKE_SEALED_FIELDS,
  EmailSetupDoc: EMAIL_SETUP_DOC_FIELDS,
  EmailSetupSealed: EMAIL_SETUP_SEALED_FIELDS,
  EmailBank: EMAIL_BANK_FIELDS,
  EmailEventDoc: EMAIL_EVENT_DOC_FIELDS,
  EmailEventSealed: EMAIL_EVENT_SEALED_FIELDS,
  EmailFilterDoc: EMAIL_FILTER_DOC_FIELDS,
  EmailFilterSealed: EMAIL_FILTER_SEALED_FIELDS,
  ClosingSealed: CLOSING_SEALED_FIELDS,
  ClosingDoc: CLOSING_DOC_FIELDS,
};

/** Exported types that are not stored, so have no fields to decide. */
export const NOT_STORED: Record<string, string> = {
  RefillMarkPatch:
    'a change to the kept refillMarks, built on the device and merged into the plan',
  MatchBrand: 'opened view of the logo and website kept in MatchSealed',
  OpenPlan: 'decrypted view of PlanDoc',
  OpenAccount: 'decrypted view of AccountDoc',
  OpenCard: 'decrypted view of CardDoc',
  OpenLink: 'decrypted view of LinkDoc',
  OpenBankEvent: 'decrypted view of BankEventDoc',
  OpenAccountBalance: 'decrypted view of AccountBalanceDoc',
  OpenCardStatement: 'decrypted view of CardStatementDoc',
  OpenStartedPayment: 'decrypted view of StartedPaymentDoc',
  OpenExpense: 'decrypted view of ExpenseDoc',
  OpenRule: 'decrypted view of RuleDoc',
  OpenReceiptImage: 'decrypted view of ReceiptImageDoc',
  OpenReleasedCharge: 'decrypted view of ReleasedChargeDoc',
  OpenDoneForYou: 'decrypted view of DoneForYouDoc',
  OpenAlert: 'decrypted view of AlertDoc',
  OpenPurchase: 'decrypted view of PurchaseDoc',
  OpenChange: 'decrypted view of ChangeDoc',
  OpenDay: 'decrypted view of IncomeDayDoc',
  NormalizedAccount: 'provider account reading',
  ChargeMatchResult: 'in-memory result of matching a bank charge',
  MergedPurchase: 'in-memory result of merging two purchases',
  MergedSplit:
    'in-memory result of merging an order with the charges it posted as',
};
