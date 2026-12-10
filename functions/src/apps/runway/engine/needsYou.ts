// Generated from src/apps/runway/engine/needsYou.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type {
  BillReminderDoc,
  DateOnly,
  OpenCard,
  OpenCardStatement,
} from '../runwayTypes.js';

import { getCardName, issuerMatcher } from './cardNames.js';
import { getBankDueDay, getDueCards } from './cards.js';
import { startOfUtcDay } from './dates.js';
import { CARD_DUE_WARN_DAYS } from './engineConstants.js';
import {
  getBankOwed,
  mergePurchases,
  toTwinnedEmailIds,
  type Figures,
  type FiguresInput,
} from './figures.js';
import { findEmailTwins } from './emailTwins.js';
import { isTrackingLevel } from './level.js';
import { findDue } from './lookahead.js';
import { getBankDueByCard, getLinkedStatement } from './moveTick.js';

export interface NeedsYouItem {
  kind: 'bill' | 'card';
  id: string;
  name: string;
  /** The due day the warning is about: a bill's oldest unpaid one, a card's due or past due day. */
  dueOn: DateOnly;
  /** Past its due day. */
  isOverdue: boolean;
}

/** Whether a payment put off to a later day is still off the to-pay list, as Home's card drops it. */
const isPutOff = (
  reminders: readonly Pick<BillReminderDoc, 'billId' | 'dueOn' | 'remindOn'>[],
  billId: string,
  dueOn: DateOnly,
  today: DateOnly,
) =>
  reminders.some(
    (entry) =>
      entry.billId === billId &&
      entry.dueOn === dueOn &&
      entry.remindOn > today &&
      dueOn > today,
  );

const withoutIssuer = (card: OpenCard, cards: readonly OpenCard[]) => {
  const words = getCardName(card, cards).split(' ');
  const issuerWords = card.issuer.trim().split(/\s+/).length;
  const leading = words.slice(0, issuerWords).join(' ');
  const rest =
    issuerMatcher.comparable(leading) === issuerMatcher.comparable(card.issuer)
      ? words.slice(issuerWords).join(' ')
      : words.join(' ');
  return /^\d*$/.test(rest) ? null : rest;
};

/** The card's own words without its bank ("Sapphire"); cards with none are "Card", or "Card 1", "Card 2" across every bank, since the bank never leaves Runway. */
export function getWalletCardName(
  card: OpenCard,
  cards: readonly OpenCard[],
) {
  const own = withoutIssuer(card, cards);
  if (own !== null) return own;
  const unnamed = [...cards]
    .filter((entry) => withoutIssuer(entry, cards) === null)
    .sort((a, b) => a.createdAt - b.createdAt);
  if (unnamed.length <= 1) return 'Card';
  return `Card ${unnamed.findIndex((entry) => entry.id === card.id) + 1}`;
}

/**
 * What Home asks today, as one list: the bills its "To pay now" card lists (autopay and put-off ones left out),
 * then from Track up the cards its warning lists (`getDueCards` over the bank's answer at Link), each soonest first.
 */
export function getNeedsYou(args: {
  input: FiguresInput;
  figures: Figures;
  /** Where the ledger read starts; a bill due before it is not reported late. */
  recentFrom: DateOnly | null;
  statements: readonly OpenCardStatement[];
  links: readonly { id: string; status: string }[];
  reminders: readonly Pick<BillReminderDoc, 'billId' | 'dueOn' | 'remindOn'>[];
}): NeedsYouItem[] {
  const { input, figures, recentFrom } = args;
  const { today } = input;
  const startDate = input.plan.startDate ?? null;
  const { selfPaying, payments } = figures.detail;
  const bills = findDue({
    today,
    payments,
    bills: figures.detail.bills.map(({ item, version }) => ({
      id: item.id,
      name: version.payload.name,
      isUndated: version.payload.timing.schedule.anchor === null,
      ...selfPaying[item.id],
      since: Math.max(
        startOfUtcDay(item.createdAt),
        startDate ?? 0,
        recentFrom ?? 0,
      ),
    })),
  })
    .filter(
      (entry) => !isPutOff(args.reminders, entry.billId, entry.dueOn, today),
    )
    .map((entry): NeedsYouItem => ({
      kind: 'bill',
      id: entry.billId,
      name: entry.name,
      dueOn: entry.dueOn,
      isOverdue: entry.isOverdue,
    }));
  if (!isTrackingLevel(figures.level)) return bills;

  const runway = { cardStatements: args.statements, links: args.links };
  const reserveByCard = figures.balances.reserveByCard;
  const withBankDay = input.cards.map((card): OpenCard => {
    const day = getBankDueDay(getLinkedStatement(runway, card));
    return day === null ? card : { ...card, dueDay: day };
  });
  const listed = withBankDay.filter(
    (card) => card.archivedAt === null || (reserveByCard[card.id] ?? 0) > 0,
  );
  const owed = getBankOwed(
    figures.level,
    input.cards,
    input.accountBalances,
    input.purchases,
    input.needsHome,
    input.startedPayments,
    toTwinnedEmailIds(
      findEmailTwins(mergePurchases(input.needsHome, input.purchases)),
    ),
    today,
  );
  const bankDue = getBankDueByCard({
    owed,
    cards: input.cards,
    runway,
    started: input.startedPayments,
    purchases: input.purchases,
    startDate: startDate ?? 0,
    today,
    days: CARD_DUE_WARN_DAYS,
    waitedOn: today,
    zone: input.zone,
  });
  const cards = getDueCards(
    listed,
    reserveByCard,
    input.moves,
    today,
    CARD_DUE_WARN_DAYS,
    startDate ?? 0,
    bankDue,
    input.zone,
  ).map((due): NeedsYouItem => ({
    kind: 'card',
    id: due.card.id,
    name: getWalletCardName(due.card, input.cards),
    dueOn: due.dueOn,
    isOverdue: due.isPastDue,
  }));
  return [...bills, ...cards];
}
