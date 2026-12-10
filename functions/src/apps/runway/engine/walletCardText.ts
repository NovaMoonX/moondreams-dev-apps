// Generated from src/apps/runway/engine/walletCardText.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { formatDateOrdinalUTCAt } from '../../../vendor/formatUtils.js';

import type { FreeToSpendFigure } from './balances.js';
import type { WalletAccountLine, WalletCardLine } from './walletLines.js';

const TITLE = 'Runway';
export const WALLET_SUBHEADER = 'Free to Spend';
export const MAX_PINNED = 4;
const MAX_OTHER_LINES = 8;
const MAX_NAME = 24;
const MAX_NEEDS_NAMED = 3;
const MAX_NEEDS_LINKS = 5;
const OPEN_PATH = '/runway';
const SPEND_PATH = '/runway?tab=spend';
const FREE_TO_SPEND_PATH = '/runway?view=freeToSpend';

export interface WalletCardEnvelope {
  id: string;
  name: string;
  emoji: string | null;
  cents: number;
}

/** One thing Home asks of the person: a bill to pay or a card coming due, with when said in words and no amount. */
export interface WalletCardNeed {
  kind: 'bill' | 'card';
  id: string;
  name: string;
  when: string;
}

export interface WalletCardInput {
  currency: string;
  zone: string;
  /** The instant the card says it was updated. */
  now: number;
  isTracking: boolean;
  freeToSpend: FreeToSpendFigure;
  moneyOnHandCents: number;
  isBacked: boolean;
  pinned: readonly WalletCardEnvelope[];
  others: readonly WalletCardEnvelope[];
  newPurchases: number | null;
  needs: readonly WalletCardNeed[];
  cards: readonly WalletCardLine[];
  accounts: readonly WalletAccountLine[];
  nextIncome: {
    on: number;
    lowCents: number;
    highCents: number;
    pickedCents: number;
  } | null;
  /** How an amount is written; the default is the currency's own en-US format. */
  formatAmount?: (cents: number) => string;
}

export interface WalletCardText {
  title: string;
  subheader: string;
  header: string;
  rows: { id: string; label: string; value: string }[];
  detail: { id: string; label: string; value: string } | null;
  footer: string;
  sections: { id: string; header: string; body: string }[];
  links: { id: string; label: string; path: string }[];
}

/** How many of the purchases a person has not yet seen in Spend: sorted ones with money, made since they last looked. */
export const countNewPurchases = (
  purchases: readonly {
    id: string;
    lines: readonly unknown[];
    amountCents: number;
    createdAt: number;
  }[],
  seenAt: number | null,
) =>
  seenAt === null
    ? 0
    : [...new Map(purchases.map((entry) => [entry.id, entry])).values()].filter(
        (entry) =>
          entry.lines.length > 0 &&
          entry.amountCents > 0 &&
          entry.createdAt > seenAt,
      ).length;

const formatInCurrency = (cents: number, currency: string) => {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
};

const trimName = (name: string) =>
  name.trim().length > MAX_NAME
    ? `${name.trim().slice(0, MAX_NAME - 1)}…`
    : name.trim();

const labelOf = ({ emoji, name }: WalletCardEnvelope) =>
  [emoji, trimName(name)]
    .filter((part) => part !== null && part !== '')
    .join(' ');

const timeText = (now: number, zone: string) =>
  new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: zone,
  }).format(now);

const dayText = (on: number, now: number) =>
  `${new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(on)}, ${formatDateOrdinalUTCAt(on, now).replace(/\u00a0/g, ' ')}`;

const countText = (count: number) =>
  count === 1 ? '1 new purchase' : `${count} new purchases`;

const withMore = (lines: string[], total: number) =>
  total > MAX_OTHER_LINES
    ? [...lines, `and ${total - MAX_OTHER_LINES} more`]
    : lines;

/** The words of the Google Wallet card, from plain values: what the server sends to Google and what the settings screen draws. Amounts stay in cents until written here. */
export function describeWalletCard(input: WalletCardInput): WalletCardText {
  const { currency, isTracking, needs, freeToSpend } = input;
  const money = (cents: number) =>
    input.formatAmount
      ? input.formatAmount(cents)
      : formatInCurrency(cents, currency);
  const short = (cents: number) => money(cents).replace(/\.00(?=\D*$)/, '');
  const envelopeFigure = (cents: number) =>
    isTracking && cents < 0 ? `${short(-cents)} over` : short(cents);
  const newPurchases = input.newPurchases ?? 0;
  const showNew = isTracking && newPurchases > 0;

  const headerOf = () => {
    if (freeToSpend.kind === 'unknown') return 'Not set yet';
    if (freeToSpend.kind === 'over') return `−${money(freeToSpend.cents)}`;
    return money(freeToSpend.cents);
  };
  const header = headerOf();

  const frontLine = [
    ...needs
      .slice(0, MAX_NEEDS_NAMED)
      .map(({ name, when }) => `${trimName(name)} ${when}`),
    ...(needs.length > MAX_NEEDS_NAMED
      ? [`and ${needs.length - MAX_NEEDS_NAMED} more`]
      : []),
    ...(showNew ? [countText(newPurchases)] : []),
  ].join(' · ');

  const others = withMore(
    input.others
      .slice(0, MAX_OTHER_LINES)
      .map((entry) => `${labelOf(entry)} · ${envelopeFigure(entry.cents)}`),
    input.others.length,
  );
  const cards = withMore(
    input.cards
      .slice(0, MAX_OTHER_LINES)
      .map((card) =>
        [
          trimName(card.name),
          short(card.owedCents),
          ...(card.dueOn === null
            ? []
            : [
                `${card.isPastDue ? 'was due' : 'due'} ${formatDateOrdinalUTCAt(card.dueOn, input.now).replace(/\u00a0/g, ' ')}`,
              ]),
        ].join(' · '),
      ),
    input.cards.length,
  );
  const accounts = withMore(
    input.accounts
      .slice(0, MAX_OTHER_LINES)
      .map((account) => `${trimName(account.name)} · ${short(account.cents)}`),
    input.accounts.length,
  );
  const { nextIncome } = input;
  const incomeBody = (income: NonNullable<typeof nextIncome>) =>
    `${dayText(income.on, input.now)} · ${
      income.lowCents === income.highCents
        ? short(income.pickedCents)
        : `${short(income.lowCents)}–${short(income.highCents)}`
    }`;
  const pinned = input.pinned.slice(0, MAX_PINNED);

  return {
    title: TITLE,
    subheader:
      freeToSpend.kind === 'over'
        ? `${WALLET_SUBHEADER} · over`
        : WALLET_SUBHEADER,
    header,
    rows: pinned.map((entry, index) => ({
      id: `env${index + 1}`,
      label: labelOf(entry),
      value: envelopeFigure(entry.cents),
    })),
    detail:
      frontLine === ''
        ? null
        : {
            id: 'newPurchases',
            label: needs.length > 0 ? 'Needs you' : 'Spend',
            value: frontLine,
          },
    footer: `Updated ${timeText(input.now, input.zone)} · Pin envelopes in Runway to change what's shown here.`,
    sections: [
      ...(nextIncome === null
        ? []
        : [
            {
              id: 'nextIncome',
              header: 'Next money in',
              body: incomeBody(nextIncome),
            },
          ]),
      ...(others.length === 0
        ? []
        : [
            {
              id: 'otherEnvelopes',
              header: 'Other envelopes',
              body: others.join('\n'),
            },
          ]),
      ...(cards.length === 0
        ? []
        : [{ id: 'cards', header: 'Cards', body: cards.join('\n') }]),
      ...(accounts.length === 0
        ? []
        : [{ id: 'accounts', header: 'Accounts', body: accounts.join('\n') }]),
      ...(freeToSpend.kind === 'unknown'
        ? []
        : [
            {
              id: 'allMoney',
              header: 'All money',
              body: money(input.moneyOnHandCents),
            },
          ]),
      ...(input.isBacked
        ? [
            {
              id: 'bank',
              header: 'Backed by your bank',
              body: 'These figures follow your bank balances.',
            },
          ]
        : []),
    ],
    links: [
      ...needs.slice(0, MAX_NEEDS_LINKS).map((need) => ({
        id: `need_${need.kind}_${need.id}`,
        label: `Pay ${trimName(need.name)}`,
        path:
          need.kind === 'bill'
            ? `/runway?openBill=${encodeURIComponent(need.id)}`
            : `/runway?openCard=${encodeURIComponent(need.id)}`,
      })),
      ...(isTracking
        ? [
            {
              id: 'recent',
              label: showNew
                ? `See ${countText(newPurchases)}`
                : 'Recent purchases',
              path: SPEND_PATH,
            },
          ]
        : []),
      { id: 'free', label: 'Free to Spend', path: FREE_TO_SPEND_PATH },
      ...pinned.map((entry) => ({
        id: `pin_${entry.id}`,
        label: trimName(entry.name),
        path: `/runway?openEnvelope=${encodeURIComponent(entry.id)}`,
      })),
      { id: 'open', label: 'Open Runway', path: OPEN_PATH },
    ],
  };
}
