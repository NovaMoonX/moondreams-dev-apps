// Generated from src/apps/runway/engine/walletLines.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import type {
  AccountKind,
  Cents,
  DateOnly,
  OpenAccount,
  OpenCard,
  OpenCardStatement,
} from '../runwayTypes.js';

import { formatDateOrdinalUTC } from '../../../vendor/formatUtils.js';

import { issuerMatcher } from './cardNames.js';
import { getBankDueDay, getNextDueOn } from './cards.js';
import { getLinkedStatement } from './moveTick.js';
import { getWalletCardName } from './needsYou.js';

export interface WalletCardLine {
  id: string;
  name: string;
  owedCents: Cents;
  dueOn: DateOnly | null;
}

export interface WalletAccountLine {
  id: string;
  name: string;
  cents: Cents;
}

const KIND_NAMES: Record<AccountKind, string> = {
  checking: 'Checking',
  savings: 'Savings',
  cashManagement: 'Cash account',
  investment: 'Investments',
  other: 'Account',
};

/** Each card that owes something, by its own name without its bank, soonest due first (a card with no due day last). From Track up only: below it a card's figure isn't counted. */
export function getWalletCardLines(args: {
  cards: readonly OpenCard[];
  reserveByCard: Readonly<Record<string, Cents>>;
  runway: {
    cardStatements: readonly OpenCardStatement[];
    links: readonly { id: string; status: string }[];
  };
  today: DateOnly;
}): WalletCardLine[] {
  const live = args.cards.filter((card) => card.archivedAt === null);
  return live
    .filter((card) => (args.reserveByCard[card.id] ?? 0) > 0)
    .map((card) => ({
      id: card.id,
      name: getWalletCardName(card, live),
      owedCents: args.reserveByCard[card.id] ?? 0,
      dueOn: getNextDueOn(
        getBankDueDay(getLinkedStatement(args.runway, card)) ?? card.dueDay,
        args.today,
      ),
    }))
    .sort(
      (a, b) =>
        (a.dueOn ?? Infinity) - (b.dueOn ?? Infinity) ||
        a.name.localeCompare(b.name),
    );
}

/** The account's own name without its bank's ("Joint" from "Chase Joint"); just the bank's name, or digits alone, falls back to its kind ("Checking"). */
const getWalletAccountName = (account: OpenAccount) => {
  const words = account.name.trim().split(/\s+/);
  const bankWords = account.institution.trim().split(/\s+/).length;
  const leading = words.slice(0, bankWords).join(' ');
  const rest =
    account.institution.trim() !== '' &&
    issuerMatcher.comparable(leading) ===
      issuerMatcher.comparable(account.institution)
      ? words.slice(bankWords).join(' ')
      : words.join(' ');
  return /^[\d\s•*#-]*$/.test(rest) ? KIND_NAMES[account.kind] : rest;
};

/** Each account that counts toward Free to Spend and has a balance, the ones cards and bills pull from first, then the largest. */
export function getWalletAccountLines(
  accounts: readonly OpenAccount[],
): WalletAccountLine[] {
  return accounts
    .filter(
      (account) =>
        account.archivedAt === null &&
        account.countedTowardTotal &&
        account.balanceCents !== null,
    )
    .sort(
      (a, b) =>
        Number(b.isPullAccount) - Number(a.isPullAccount) ||
        (b.balanceCents ?? 0) - (a.balanceCents ?? 0) ||
        a.createdAt - b.createdAt,
    )
    .map((account) => ({
      id: account.id,
      name: getWalletAccountName(account),
      cents: account.balanceCents ?? 0,
    }));
}

/** When a need falls, in the card's words: "due today", "due tomorrow", "due Fri, Dec 12th", "was due Dec 1st". */
export const describeNeedWhen = (
  dueOn: DateOnly,
  today: DateOnly,
  isOverdue: boolean,
) => {
  const date = formatDateOrdinalUTC(dueOn).replace(/\u00a0/g, ' ');
  const days = Math.round((dueOn - today) / 86_400_000);
  if (isOverdue || days < 0) return `was due ${date}`;
  if (days === 0) return 'due today';
  if (days === 1) return 'due tomorrow';
  const weekday = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(dueOn);
  return `due ${weekday}, ${date}`;
};
