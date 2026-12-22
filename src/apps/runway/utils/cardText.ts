import { toOrdinal } from '@apps/runway/utils/monthDays';
import {
  formatDateOrdinalUTC,
  formatNearDayUTC,
  NEAR_DAY_LIMIT,
} from '@/utils/formatUtils';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import {
  CARD_DUE_SOON_DAYS,
  CARD_DUE_WARN_DAYS,
  CARD_FEE_WORDS,
  CARD_ISSUERS,
  CARD_WORDS,
} from '@apps/runway/constants';
import { getBillCardId } from '@apps/runway/engine/autoPayWrite';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getNextFeeOn } from '@apps/runway/engine/cardFees';
import {
  getCardName,
  issuerMatcher,
  sameIssuer,
} from '@apps/runway/engine/cardNames';
import {
  collectCardHistory,
  getCardDueState,
  getNextDueOn,
  getStatementMinimum,
  type DueCard,
} from '@apps/runway/engine/cards';
import { isOwnMoveKind } from '@apps/runway/engine/matching';
import type {
  CardAnnualFee,
  CardPaymentCovers,
  CardSealed,
  Cents,
  DateOnly,
  OpenCard,
  OpenCardStatement,
  OpenLink,
  OpenMove,
  OpenPurchase,
  OpenVersion,
} from '@apps/runway/types';

/** A typed bank as one of the known issuers, or written like them. */
export const resolveIssuer = (typed: string) => {
  const resolution = issuerMatcher.resolve(typed, CARD_ISSUERS);
  return resolution.kind === 'match' ? resolution.option : resolution.label;
};

/** A typed bank as one the person already uses or a known issuer, or written like them. */
export const resolveBank = (typed: string, used: readonly string[]) => {
  const resolution = issuerMatcher.resolve(typed, [...CARD_ISSUERS, ...used]);
  return resolution.kind === 'match' ? resolution.option : resolution.label;
};

export { getCardName };

/** The card's name, with its last 4 digits after it when another open card comes from the same issuer. */
export function getCardNameWithLastFour(
  card: OpenCard,
  cards: readonly OpenCard[],
) {
  const name = getCardName(card, cards);
  const isShared = cards.some(
    (other) =>
      other.id !== card.id &&
      other.archivedAt === null &&
      sameIssuer(other.issuer, card.issuer),
  );
  return card.lastFour && isShared
    ? CARD_WORDS.withLastFour(name, card.lastFour)
    : name;
}

/** Whether the issuer already has an unnamed card, which the next one from it must be named apart from. */
export const hasUnnamedCardFrom = (
  issuer: string,
  cards: readonly OpenCard[],
  exceptId: string | null,
) =>
  cards.some(
    (card) =>
      card.id !== exceptId &&
      !card.name?.trim() &&
      sameIssuer(card.issuer, issuer),
  );

/** What the card a bill is charged to on a due date is called, or null when it is paid in cash. */
export function getBillCardName(
  versions: readonly OpenVersion[],
  cards: readonly OpenCard[],
  billId: string,
  dueOn: number,
): string | null {
  const cardId = getBillCardId(versions, billId, dueOn);
  const card = cards.find((entry) => entry.id === cardId);
  return card ? getCardName(card, cards) : null;
}

/** What warns about one card today (the same answer as Home's), or null; `startDate` is when tracking began, and a card in `bankDue` (read from its bank at Link) takes that answer. */
export const getCardDueNow = (
  card: OpenCard,
  reserveByCard: Readonly<Record<string, Cents>>,
  moves: readonly OpenMove[],
  today: DateOnly,
  startDate: DateOnly,
  bankDue: Readonly<Record<string, DueCard | null>> = {},
): DueCard | null => {
  if (Object.hasOwn(bankDue, card.id)) {
    const due = bankDue[card.id];
    return due ? { ...due, card } : null;
  }
  return getCardDueState(
    card,
    reserveByCard[card.id] ?? 0,
    collectCardHistory(card.id, [], moves).flatMap((entry) =>
      entry.kind === 'payment' && !entry.isTakenBack
        ? [{ on: entry.on, covers: entry.covers }]
        : [],
    ),
    today,
    CARD_DUE_WARN_DAYS,
    Math.max(startDate, todayAsUtcDate(card.createdAt)),
  );
};

/** The one due fact a card shows: "Due Nov 14", "Due today", "Due tomorrow" or "Due in 3 days" within three days, "Was due 2 days ago" within three days, else "Past due since Oct 14", or "Due Nov 3 · not paid by Oct 14"; null with no due day. `due` is what `getCardDueNow` found. */
export const dayOf = (date: DateOnly) =>
  formatDateOrdinalUTC(date).replace(/ /g, '\u00a0');

/** When the card is due, in words; `isShort` is a list row's one-line form ("Overdue", the date alone), the sheet keeps the full line. */
export function describeCardDue(
  card: OpenCard,
  today: DateOnly,
  due: DueCard | null,
  isShort = false,
): string | null {
  if (due?.isPastDue) {
    if (isShort) return CARD_WORDS.overdue;
    return Math.round((today - due.dueOn) / 86_400_000) <= NEAR_DAY_LIMIT
      ? CARD_WORDS.pastDueNear(formatNearDayUTC(due.dueOn, today, dayOf))
      : CARD_WORDS.pastDueSince(dayOf(due.dueOn));
  }
  if (due?.rolledFrom) {
    if (isShort) return CARD_WORDS.dueOn(dayOf(due.dueOn));
    return CARD_WORDS.dueRolled(dayOf(due.dueOn), dayOf(due.rolledFrom));
  }
  const dueOn = due?.dueOn ?? getNextDueOn(card.dueDay, today);
  if (dueOn === null) return null;
  const inDays = Math.round((dueOn - today) / 86_400_000);
  if (inDays > NEAR_DAY_LIMIT) return CARD_WORDS.dueOn(dayOf(dueOn));
  return inDays <= 0 ? CARD_WORDS.dueToday : CARD_WORDS.dueInDays(inDays);
}

/** Whether something is owed on the card and it is past due or due within `CARD_DUE_SOON_DAYS` (today included): the row and sheet then read in warning ink. `due` is what `getCardDueNow` found. */
export function isCardDueSoon(
  card: OpenCard,
  reserveCents: Cents,
  today: DateOnly,
  due: DueCard | null,
): boolean {
  if (reserveCents <= 0 && due === null) return false;
  if (due?.isPastDue) return true;
  const dueOn = due?.dueOn ?? getNextDueOn(card.dueDay, today);
  return (
    dueOn !== null &&
    Math.round((dueOn - today) / 86_400_000) <= CARD_DUE_SOON_DAYS
  );
}

/** What a purchase row on a card's history is called: a credit the bank calls a payment or a move is a payment, any other credit a refund. */
export const describeCardEntry = (
  purchase: OpenPurchase,
  cents: Cents,
  day: string,
): { name: string | null; detail: string } => {
  if (cents >= 0) {
    return { name: null, detail: CARD_WORDS.historyCharged(day) };
  }
  return isOwnMoveKind(purchase) ||
    (purchase.category ?? '').startsWith('LOAN_PAYMENTS_')
    ? { name: CARD_WORDS.historyPayment, detail: day }
    : { name: null, detail: CARD_WORDS.historyRefunded(day) };
};

/** What waits to be paid across the cards; a card paid ahead counts as nothing, as its row shows. */
export const getCardsOwedCents = (
  cards: readonly OpenCard[],
  reserveByCard: Readonly<Record<string, Cents>>,
) =>
  cards.reduce(
    (sum, card) => sum + Math.max(0, reserveByCard[card.id] ?? 0),
    0,
  );

/** What the listed cards owe together, as Home and Plan's Cards header say it; a card paid ahead counts as nothing, as its row shows. While amounts are hidden it always names a figure, so "nothing owed" never gives the total away. */
export const describeCardsOwed = (
  cards: readonly OpenCard[],
  reserveByCard: Readonly<Record<string, Cents>>,
  isHidden: boolean,
) => {
  const owed = getCardsOwedCents(cards, reserveByCard);
  return owed > 0 || isHidden
    ? CARD_WORDS.totalOwed(formatCents(owed))
    : CARD_WORDS.nothingOwed;
};

/** The due day a card's minimum belongs to: the one `getCardDueNow` found, else the next one. The bank's own last payment decides whether that minimum is paid, never this app's record. */
export const getMinimumDueOn = (
  card: OpenCard,
  due: DueCard | null,
  today: DateOnly,
): DateOnly | null => due?.dueOn ?? getNextDueOn(card.dueDay, today);

/** A card coming due as one sentence: "Chase is due Nov 3rd · $120.00 waiting", "is due tomorrow", "was due 2 days ago" or "was due Oct 14th" further back; a known minimum comes before what waits: "· $35 minimum, $120.00 waiting". */
export const describeDueCard = (
  name: string,
  due: DueCard,
  minimumCents: Cents | null = null,
) => {
  const amount = formatCents(due.waitingCents);
  const when = formatNearDayUTC(
    due.dueOn,
    due.dueOn - due.inDays * 86_400_000,
    dayOf,
  );
  if (minimumCents !== null) {
    const minimum = formatCents(minimumCents);
    return due.isPastDue
      ? CARD_WORDS.dueWarningPastMinimum(name, when, minimum, amount)
      : CARD_WORDS.dueWarningMinimum(name, when, minimum, amount);
  }
  return due.isPastDue
    ? CARD_WORDS.dueWarningPast(name, when, amount)
    : CARD_WORDS.dueWarning(name, when, amount);
};

/** "Issued Oct 24th" for the day a statement was made. */
export const describeStatementIssued = (statementOn: DateOnly | null) =>
  statementOn === null ? null : CARD_WORDS.statementIssued(dayOf(statementOn));

/** "$35 minimum", short enough for a row's one line. */
export const describeMinimumShort = (minimumCents: Cents) =>
  CARD_WORDS.minimumShort(formatCentsShort(minimumCents));

/** "Not paid by Oct 14" for a warning that has moved on to the next due day, else null. */
export const describeDueNote = (due: DueCard) =>
  due.rolledFrom === null ? null : CARD_WORDS.notPaidBy(dayOf(due.rolledFrom));

/** The change-log sentence for a card just added. */
export const describeCardAdded = (name: string, owedCents: Cents) =>
  CARD_WORDS.changeAdded(name, owedCents > 0 ? formatCents(owedCents) : null);

const describeFee = (fee: CardAnnualFee | null) =>
  fee === null ? CARD_FEE_WORDS.changeNoFee : formatCents(fee.cents);

/** The change-log sentence for a card edited: only what differs, from and to; null when nothing does. */
export function describeCardChanged(
  name: string,
  before: CardSealed,
  after: CardSealed,
  accountNameOf: (accountId: string | null) => string,
  today: DateOnly,
): string | null {
  const parts = [
    before.issuer === after.issuer
      ? null
      : CARD_WORDS.changeIssuer(before.issuer, after.issuer),
    before.name === after.name
      ? null
      : CARD_WORDS.changeName(
          before.name ?? CARD_WORDS.changeNoName,
          after.name ?? CARD_WORDS.changeNoName,
        ),
    before.dueDay === after.dueDay
      ? null
      : CARD_WORDS.changeDueDay(
          before.dueDay === null
            ? CARD_WORDS.changeNoDueDay
            : CARD_WORDS.dueSummaryDay(before.dueDay, toOrdinal(before.dueDay)),
          after.dueDay === null
            ? CARD_WORDS.changeNoDueDay
            : CARD_WORDS.dueSummaryDay(after.dueDay, toOrdinal(after.dueDay)),
        ),
    (before.lastFour ?? null) === (after.lastFour ?? null)
      ? null
      : CARD_WORDS.changeLastFour(
          before.lastFour
            ? `••${before.lastFour}`
            : CARD_WORDS.changeNoLastFour,
          after.lastFour ? `••${after.lastFour}` : CARD_WORDS.changeNoLastFour,
        ),
    (before.payFromAccountId ?? null) === (after.payFromAccountId ?? null)
      ? null
      : CARD_WORDS.changePayFrom(
          accountNameOf(before.payFromAccountId ?? null),
          accountNameOf(after.payFromAccountId ?? null),
        ),
    (before.annualFee?.cents ?? null) === (after.annualFee?.cents ?? null)
      ? null
      : CARD_FEE_WORDS.changeFee(
          describeFee(before.annualFee ?? null),
          describeFee(after.annualFee ?? null),
        ),
    !before.annualFee ||
    !after.annualFee ||
    before.annualFee.firstDueOn === after.annualFee.firstDueOn
      ? null
      : CARD_FEE_WORDS.changeFeeDate(
          formatDateOrdinalUTC(
            getNextFeeOn(before.annualFee.firstDueOn, today),
          ),
          formatDateOrdinalUTC(after.annualFee.firstDueOn),
        ),
  ].filter((part) => part !== null);
  return parts.length === 0
    ? null
    : CARD_WORDS.changeChanged(name, parts.join('; '));
}

/** The change-log sentence for a payment made. */
export const describeCardPaid = (
  covers: CardPaymentCovers,
  name: string,
  cents: Cents,
  on: DateOnly,
) =>
  CARD_WORDS.changePaid(
    covers,
    name,
    formatCents(cents),
    formatDateOrdinalUTC(on),
  );

/** The change-log sentence for a payment taken back. */
export const describeCardTakenBack = (
  name: string,
  cents: Cents,
  on: DateOnly,
) =>
  CARD_WORDS.changeTakenBack(
    name,
    formatCents(cents),
    formatDateOrdinalUTC(on),
  );

/** Whether the statement view has anything to show: a link that answered, or a statement it sent. */
export const hasStatementView = (
  link: OpenLink | null,
  statement: OpenCardStatement | null,
) =>
  link !== null &&
  link.status === 'active' &&
  link.cardDetails !== 'needsConsent' &&
  (link.cardDetails === 'shared' ||
    link.cardDetails === 'unsupported' ||
    statement !== null);

/** The statement's one sentence: what was paid, or what is still asked; null when the bank says neither. */
export function describeStatement(
  statement: OpenCardStatement | null,
  today: DateOnly,
) {
  if (statement === null) return null;
  const minimum = getStatementMinimum(statement);
  if (minimum.kind === 'paid') {
    const paid = CARD_WORDS.statementPaid(
      formatCents(minimum.paidCents),
      dayOf(minimum.paidOn),
    );
    const isAll =
      statement.statementCents !== null &&
      minimum.paidCents >= statement.statementCents;
    return `${paid} ${isAll ? CARD_WORDS.statementPaidAll : CARD_WORDS.statementPaidMinimum}`;
  }
  if (minimum.kind === 'due') {
    return minimum.dueOn === null || minimum.dueOn < today
      ? null
      : CARD_WORDS.statementDue(
          formatCents(minimum.cents),
          formatNearDayUTC(minimum.dueOn, today, dayOf),
        );
  }
  return minimum.kind === 'none' ? CARD_WORDS.statementNothing : null;
}
