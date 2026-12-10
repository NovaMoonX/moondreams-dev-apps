// Generated from src/apps/runway/engine/walletCardText.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { formatDateOrdinalUTCAt } from '../../../vendor/formatUtils.js';

import type { FreeToSpendFigure } from './balances.js';
import type { WalletAccountLine, WalletCardLine } from './walletLines.js';

const TITLE = 'Runway';
export const WALLET_SUBHEADER = 'Free to Spend';
export const MAX_PINNED = 4;
const MAX_OTHER_LINES = 8;
const MAX_NAME = 24;
const MAX_NEEDS_NAMED = 1;
const MAX_NEEDS_LINKS = 5;
const OPEN_PATH = '/runway';
const SPEND_PATH = '/runway?tab=spend';
const FREE_TO_SPEND_PATH = '/runway?view=freeToSpend';

export interface WalletCardEnvelope {
  id: string;
  name: string;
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

/** A long name is cut at a word, so it never ends mid-word before a separator. */
const trimName = (name: string) => {
  const whole = name.trim();
  if (whole.length <= MAX_NAME) return whole;
  const cut = whole.slice(0, MAX_NAME - 1);
  const space = cut.lastIndexOf(' ');
  const kept = space > MAX_NAME / 2 ? cut.slice(0, space) : cut;
  return `${kept.replace(/[\s,;:&·-]+$/, '')}…`;
};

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

/** Google draws a back section as plain text, so a count of what is left out sits in its heading, never as a line that reads like one more item. */
const headingOf = (title: string, total: number, noun = '') =>
  total > MAX_OTHER_LINES
    ? `${title} · ${MAX_OTHER_LINES} of ${total}${noun}`
    : title;

/** Google shows at most 10 text modules on a pass: four front rows, the line under them, the footer and four back sections. */
export const MAX_WALLET_TEXT_MODULES = 10;

/** The back sections in the order the class's details template lists them: with no template Google lists every text module, which repeats the front. */
export const WALLET_BACK_SECTION_IDS = [
  'nextIncome',
  'otherEnvelopes',
  'cards',
  'allMoney',
] as const;

const slotIds = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, index) => `${prefix}${index + 1}`);

/** Every link id a card can carry, in the order the back lists them; ids are slots, so one template serves every card. The front's envelopes get no link, since the back would repeat names the person just read. */
export const WALLET_LINK_IDS = [
  ...slotIds('need', MAX_NEEDS_LINKS),
  'recent',
  'free',
  'open',
];

/** The four front envelopes: the person's pins in their order, then the first envelopes of the plan's own order that aren't pinned; the rest are the back's. */
export const pickWalletFront = (
  envelopes: readonly WalletCardEnvelope[],
  pinIds: readonly string[],
) => {
  const byId = new Map(envelopes.map((entry) => [entry.id, entry]));
  const pinned = [...new Set(pinIds)]
    .flatMap((id) => byId.get(id) ?? [])
    .slice(0, MAX_PINNED);
  const taken = new Set(pinned.map(({ id }) => id));
  const rest = envelopes.filter(({ id }) => !taken.has(id));
  const filler = rest.slice(0, MAX_PINNED - pinned.length);
  const front = [...pinned, ...filler];
  return { pinned: front, others: rest.slice(filler.length) };
};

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
      ? [`${needs.length - MAX_NEEDS_NAMED} more`]
      : []),
    ...(showNew ? [countText(newPurchases)] : []),
  ].join(' · ');

  const others = input.others
    .slice(0, MAX_OTHER_LINES)
    .map((entry) => `${trimName(entry.name)} · ${envelopeFigure(entry.cents)}`);
  const cards = input.cards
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
    );
  const accounts = input.accounts
    .slice(0, MAX_OTHER_LINES)
    .map((account) => `${trimName(account.name)} · ${short(account.cents)}`);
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
      label: trimName(entry.name),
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
    footer: `Updated ${timeText(input.now, input.zone)}`,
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
              header: headingOf('Other envelopes', input.others.length),
              body: others.join('\n'),
            },
          ]),
      ...(cards.length === 0
        ? []
        : [
            {
              id: 'cards',
              header: headingOf('Cards', input.cards.length),
              body: cards.join('\n'),
            },
          ]),
      ...(freeToSpend.kind === 'unknown' && accounts.length === 0
        ? []
        : [
            {
              id: 'allMoney',
              header:
                freeToSpend.kind === 'unknown'
                  ? headingOf('Accounts', input.accounts.length)
                  : headingOf('All money', input.accounts.length, ' accounts'),
              body: [
                ...(freeToSpend.kind === 'unknown'
                  ? []
                  : [
                      [
                        'Total',
                        money(input.moneyOnHandCents),
                        ...(input.isBacked ? ['from your bank'] : []),
                      ].join(' · '),
                    ]),
                ...accounts,
              ].join('\n'),
            },
          ]),
    ],
    links: [
      ...needs.slice(0, MAX_NEEDS_LINKS).map((need, index) => ({
        id: `need${index + 1}`,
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
      { id: 'open', label: 'Open Runway', path: OPEN_PATH },
    ],
  };
}
