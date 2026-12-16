// Generated from src/apps/runway/engine/walletCardText.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
import { formatDateOrdinalUTCAt } from '../../../vendor/formatUtils.js';

import type { FreeToSpendFigure } from './balances.js';
import type { WalletAccountLine, WalletCardLine } from './walletLines.js';

const TITLE = 'Runway';
export const WALLET_SUBHEADER = 'Free to Spend';
export const MAX_PINNED = 4;
const MAX_BODY = 500;
const MAX_NAME = 24;
const MAX_NEEDS_NAMED = 1;
const MAX_HEADING = 35;
const OPEN_PATH = '/runway';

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

/** One line of a back section: a name on the left, its amount on the right, a quieter note under the name. */
export interface WalletCardRow {
  label: string;
  amount: string | null;
  note: string | null;
  isOver: boolean;
  /** The note says something is due within a few days or was missed, drawn so it stands out. */
  isSoon: boolean;
}

export interface WalletCardSection {
  id: string;
  /** The heading with its total joined, or the bare title when the two would not fit Google's heading. */
  header: string;
  title: string;
  /** The figure the heading carries on its right, such as "$734.64 owed". */
  total: string | null;
  body: string;
  rows: WalletCardRow[];
}

export interface WalletCardText {
  title: string;
  subheader: string;
  header: string;
  rows: { id: string; label: string; value: string }[];
  detail: { id: string; label: string; value: string } | null;
  footer: string;
  sections: WalletCardSection[];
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

/** A heading with its figure, or the bare title when the two would not fit Google's heading. */
const headingOf = (title: string, figure: string) => {
  const named = `${title} · ${figure}`;
  return named.length <= MAX_HEADING ? named : title;
};

/** The text a row has in a section's body: its amount, name and note joined by dots. */
const rowLine = (row: WalletCardRow) =>
  [row.amount, row.label, row.note]
    .filter((part): part is string => part !== null && part !== '')
    .join(' · ');

/** Rows kept whole while their lines fit the body's cap, the rest counted in a last "and N more" row. */
const fitRows = (rows: readonly WalletCardRow[], limit: number) => {
  const withMore = (kept: number): WalletCardRow[] => [
    ...rows.slice(0, kept),
    {
      label: `and ${rows.length - kept} more`,
      amount: null,
      note: null,
      isOver: false,
      isSoon: false,
    },
  ];
  const bodyOf = (list: readonly WalletCardRow[]) =>
    list.map(rowLine).join('\n').length;
  if (bodyOf(rows) <= limit) return [...rows];
  const kept = Array.from({ length: rows.length }, (_, index) => index)
    .reverse()
    .find((count) => bodyOf(withMore(count)) <= limit);
  return withMore(kept ?? 0);
};

/** The names of the empty envelopes in one phrase: one, two, or the first and a count. */
const listEmpty = (names: readonly string[]) => {
  const [first, second] = names.map(trimName);
  if (names.length === 1) return first;
  if (names.length === 2) return `${first} and ${second}`;
  return `${first} and ${names.length - 1} more`;
};

/** Google shows at most 10 text modules on a pass: four front rows, the line under them, the footer and four back sections. */
export const MAX_WALLET_TEXT_MODULES = 10;

/** The back sections in the order the class's details template lists them: with no template Google lists every text module, which repeats the front. */
export const WALLET_BACK_SECTION_IDS = [
  'cards',
  'allMoney',
  'otherEnvelopes',
  'nextIncome',
] as const;

/** Every link id a card can carry: one door into Runway, where everything that needs the person is on Home. */
export const WALLET_LINK_IDS = ['open'];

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

  const held = [
    ...input.others
      .filter(({ cents }) => cents < 0)
      .sort((a, b) => a.cents - b.cents),
    ...input.others
      .filter(({ cents }) => cents > 0)
      .sort((a, b) => b.cents - a.cents),
  ];
  const empty = input.others.filter(({ cents }) => cents === 0);
  const plainRow = (label: string): WalletCardRow => ({
    label,
    amount: null,
    note: null,
    isOver: false,
    isSoon: false,
  });
  const emptyRows: WalletCardRow[] =
    empty.length === 0
      ? []
      : [
          {
            ...plainRow(listEmpty(empty.map(({ name }) => name))),
            amount: short(0),
          },
        ];
  const emptyLength = emptyRows.map(rowLine).join('\n').length;
  const heldRows = fitRows(
    held.map((entry) => ({
      label: trimName(entry.name),
      amount: `${entry.cents < 0 ? '−' : ''}${short(Math.abs(entry.cents))}`,
      note: null,
      isOver: entry.cents < 0,
      isSoon: false,
    })),
    MAX_BODY - emptyLength - (emptyRows.length > 0 ? 1 : 0),
  );
  const otherRows = [...heldRows, ...emptyRows];
  const dueNote = (card: WalletCardLine) =>
    card.dueOn === null
      ? null
      : card.isPastDue
        ? (card.agoText ??
          `was due ${formatDateOrdinalUTCAt(card.dueOn, input.now).replace(/\u00a0/g, ' ')}`)
        : (card.soonText ??
          `due ${formatDateOrdinalUTCAt(card.dueOn, input.now).replace(/\u00a0/g, ' ')}`);
  const cardNeeds = needs.filter((need) => need.kind === 'card');
  const dueRow = (need: WalletCardNeed): WalletCardRow => {
    const card = input.cards.find(({ id }) => id === need.id);
    if (card === undefined) {
      return plainRow(`${trimName(need.name)} ${need.when}`);
    }
    return {
      label: trimName(card.name),
      amount: short(card.owedCents),
      note: dueNote(card),
      isOver: false,
      isSoon: card.isPastDue || card.soonText !== null,
    };
  };
  const cardRows =
    cardNeeds.length === 0
      ? [plainRow('Nothing due right now')]
      : fitRows(cardNeeds.map(dueRow), MAX_BODY);
  const owedCents = input.cards.reduce((sum, card) => sum + card.owedCents, 0);
  const { nextIncome } = input;
  const incomeRow = (
    income: NonNullable<typeof nextIncome>,
  ): WalletCardRow => ({
    label: dayText(income.on, input.now),
    amount:
      income.lowCents === income.highCents
        ? short(income.pickedCents)
        : `${short(income.lowCents)} to ${short(income.highCents)}`,
    note: null,
    isOver: false,
    isSoon: false,
  });
  const accountCount = input.accounts.length;
  const accountsText = `${accountCount} ${accountCount === 1 ? 'account' : 'accounts'}`;
  const allMoneyRow = (): WalletCardRow => {
    if (freeToSpend.kind === 'unknown') return plainRow(accountsText);
    return {
      label: accountCount === 0 ? '' : accountsText,
      amount: money(input.moneyOnHandCents),
      note: null,
      isOver: input.moneyOnHandCents < 0,
      isSoon: false,
    };
  };
  const allMoneyBody = (row: WalletCardRow) =>
    row.amount !== null && row.label !== ''
      ? `${row.amount} across ${row.label}`
      : rowLine(row);
  const section = (
    id: string,
    title: string,
    total: string | null,
    rows: WalletCardRow[],
    body: string = rows.map(rowLine).join('\n'),
  ): WalletCardSection => ({
    id,
    title,
    total,
    header: total === null ? title : headingOf(title, total),
    body,
    rows,
  });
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
      ...(input.cards.length === 0 && cardNeeds.length === 0
        ? []
        : [section('cards', 'Cards', `${short(owedCents)} owed`, cardRows)]),
      ...(freeToSpend.kind === 'unknown' && accountCount === 0
        ? []
        : [
            section(
              'allMoney',
              'All money',
              null,
              [allMoneyRow()],
              allMoneyBody(allMoneyRow()),
            ),
          ]),
      ...(otherRows.length === 0
        ? []
        : [section('otherEnvelopes', 'Other envelopes', null, otherRows)]),
      ...(nextIncome === null
        ? []
        : [
            section('nextIncome', 'Next money in', null, [
              incomeRow(nextIncome),
            ]),
          ]),
    ],
    links: [{ id: 'open', label: 'Open Runway', path: OPEN_PATH }],
  };
}
