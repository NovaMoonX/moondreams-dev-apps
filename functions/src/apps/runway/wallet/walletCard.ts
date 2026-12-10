import { formatMoney } from '../../../utils/formatMoney.js';
import { toAppUrl } from '../../../notifications/sendPush.js';
import { formatDateOrdinalUTC } from '../../../vendor/formatUtils.js';
import {
  getFreeToSpendFigure,
  type FreeToSpendFigure,
} from '../engine/balances.js';
import {
  resolveEnvelopes,
  type Figures,
  type FiguresInput,
} from '../engine/figures.js';
import { toItemLooks } from '../engine/itemLooks.js';
import type { NeedsYouItem } from '../engine/needsYou.js';
import { isTrackingLevel } from '../engine/level.js';
import {
  getWalletAccountLines,
  getWalletCardLines,
} from '../engine/walletLines.js';
import { effectiveStance, pick } from '../engine/stance.js';
import { toPurposeEmojis } from '../figures/sortPurchases.js';
import { envelopePath, FREE_TO_SPEND_PATH } from '../notificationText.js';
import type { OpenCardStatement, OpenPlan } from '../runwayTypes.js';
import type { WalletResource } from '../../../googleWallet/googleWallet.js';

const billPath = (billId: string) =>
  `/runway?openBill=${encodeURIComponent(billId)}`;
const cardPath = (cardId: string) =>
  `/runway?openCard=${encodeURIComponent(cardId)}`;

/** The class every Runway card uses; a changed template ships as a new version so cards already saved keep working. */
export const RUNWAY_CARD_CLASS = 'runway_card_v1';

const CARD_COLOR = '#25406f';
const TITLE = 'Runway';
const LANGUAGE = 'en-US';
const MAX_PINNED = 4;
const MAX_OTHER_LINES = 8;
const MAX_NAME = 24;
const MAX_NEEDS_NAMED = 3;
const MAX_NEEDS_LINKS = 5;
const OPEN_PATH = '/runway';
const SPEND_PATH = '/runway?tab=spend';

export interface CardEnvelope {
  id: string;
  name: string;
  emoji: string | null;
  cents: number;
}

/** One thing Home asks of the person: a bill to pay or a card coming due, with when said in words and no amount. */
export interface CardNeed {
  kind: 'bill' | 'card';
  id: string;
  name: string;
  when: string;
}

export interface RunwayCardInput {
  objectId: string;
  classId: string;
  currency: string;
  zone: string;
  now: number;
  isTracking: boolean;
  freeToSpend: FreeToSpendFigure;
  moneyOnHandCents: number;
  isBacked: boolean;
  pinned: CardEnvelope[];
  others: CardEnvelope[];
  newPurchases: number;
  needs: CardNeed[];
  cards: {
    id: string;
    name: string;
    owedCents: number;
    dueOn: number | null;
  }[];
  accounts: { id: string; name: string; cents: number }[];
  nextIncome: {
    on: number;
    lowCents: number;
    highCents: number;
    pickedCents: number;
  } | null;
}

const text = (value: string) => ({
  defaultValue: { language: LANGUAGE, value },
});
const cardTitle = text(TITLE);
const textModule = (id: string, header: string, body: string) => ({
  id,
  header,
  body,
});
const uri = (id: string, path: string, description: string) => {
  const found = toAppUrl(path);
  return found === null ? [] : [{ id, uri: found, description }];
};

const fieldRef = (id: string) => ({
  fieldPath: `object.textModulesData['${id}']`,
});
const row = (start: string, end: string) => ({
  twoItems: {
    startItem: { firstValue: { fields: [fieldRef(start)] } },
    endItem: { firstValue: { fields: [fieldRef(end)] } },
  },
});

/** The shared class: two rows of two envelopes (an empty slot hides, a half row reflows), the new purchases above the card's footer line. */
export const buildRunwayCardClass = (classId: string): WalletResource => ({
  id: classId,
  classTemplateInfo: {
    cardTemplateOverride: {
      cardRowTemplateInfos: [row('env1', 'env2'), row('env3', 'env4')],
    },
    cardBarcodeSectionDetails: {
      firstTopDetail: { fieldSelector: { fields: [fieldRef('newPurchases')] } },
      firstBottomDetail: { fieldSelector: { fields: [fieldRef('footer')] } },
    },
  },
});

const short = (cents: number, currency: string) =>
  formatMoney(cents, currency).replace(/\.00(?=\D*$)/, '');

const trimName = (name: string) =>
  name.trim().length > MAX_NAME
    ? `${name.trim().slice(0, MAX_NAME - 1)}…`
    : name.trim();
const label = ({ emoji, name }: CardEnvelope) =>
  [emoji, trimName(name)]
    .filter((part) => part !== null && part !== '')
    .join(' ');

const freeHeader = (figure: FreeToSpendFigure, currency: string) => {
  if (figure.kind === 'unknown') return 'Not set yet';
  if (figure.kind === 'over')
    return `Over by ${formatMoney(figure.cents, currency)}`;
  return formatMoney(figure.cents, currency);
};

const envelopeFigure = (
  cents: number,
  isTracking: boolean,
  currency: string,
) =>
  isTracking && cents < 0
    ? `−${short(-cents, currency)} over`
    : short(cents, currency);

const timeText = (now: number, zone: string) =>
  new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: zone,
  }).format(now);

const dayText = (on: number) =>
  new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(on);

/** "due today", "due tomorrow", "was due Dec 1st" or "due Fri, Dec 12th". */
export const describeNeedWhen = (
  dueOn: number,
  today: number,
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

const countText = (count: number) =>
  count === 1 ? '1 new purchase' : `${count} new purchases`;

const needText = ({ name, when }: CardNeed) => `${trimName(name)} ${when}`;

/** The one front line: what needs the person (three names, then "and N more"), then the new purchases, since the template has one slot for both. */
const needsLine = (needs: readonly CardNeed[], newPurchases: number) =>
  [
    ...needs.slice(0, MAX_NEEDS_NAMED).map(needText),
    ...(needs.length > MAX_NEEDS_NAMED
      ? [`and ${needs.length - MAX_NEEDS_NAMED} more`]
      : []),
    ...(newPurchases > 0 ? [countText(newPurchases)] : []),
  ].join(' · ');

const incomeText = (
  income: NonNullable<RunwayCardInput['nextIncome']>,
  currency: string,
) =>
  `${dayText(income.on)} · ${
    income.lowCents === income.highCents
      ? short(income.pickedCents, currency)
      : `${short(income.lowCents, currency)}–${short(income.highCents, currency)}`
  }`;

const otherLines = (
  others: readonly CardEnvelope[],
  isTracking: boolean,
  currency: string,
) => {
  const lines = others
    .slice(0, MAX_OTHER_LINES)
    .map(
      (entry) =>
        `${label(entry)} · ${envelopeFigure(entry.cents, isTracking, currency)}`,
    );
  return others.length > MAX_OTHER_LINES
    ? [...lines, `and ${others.length - MAX_OTHER_LINES} more`]
    : lines;
};

const withMore = (lines: string[], total: number) =>
  total > MAX_OTHER_LINES
    ? [...lines, `and ${total - MAX_OTHER_LINES} more`]
    : lines;

const cardLines = (cards: RunwayCardInput['cards'], currency: string) =>
  withMore(
    cards
      .slice(0, MAX_OTHER_LINES)
      .map((card) =>
        [
          trimName(card.name),
          short(card.owedCents, currency),
          ...(card.dueOn === null
            ? []
            : [
                `due ${formatDateOrdinalUTC(card.dueOn).replace(/\u00a0/g, ' ')}`,
              ]),
        ].join(' · '),
      ),
    cards.length,
  );

const accountLines = (
  accounts: RunwayCardInput['accounts'],
  currency: string,
) =>
  withMore(
    accounts
      .slice(0, MAX_OTHER_LINES)
      .map(
        (account) =>
          `${trimName(account.name)} · ${short(account.cents, currency)}`,
      ),
    accounts.length,
  );

/** The pass object for the figures: what a glance needs. The front is amounts and the person's own names for envelopes, cards and accounts, never a bank, store, merchant, account number or note. */
export function buildRunwayCard(input: RunwayCardInput): WalletResource {
  const { currency, isTracking, pinned, newPurchases } = input;
  const isUnknown = input.freeToSpend.kind === 'unknown';
  const showNew = isTracking && newPurchases > 0;
  const { needs } = input;
  const frontLine = needsLine(needs, showNew ? newPurchases : 0);
  const others = otherLines(input.others, isTracking, currency);
  const cards = cardLines(input.cards, currency);
  const accounts = accountLines(input.accounts, currency);
  const modules = [
    ...pinned
      .slice(0, MAX_PINNED)
      .map((entry, index) =>
        textModule(
          `env${index + 1}`,
          label(entry),
          envelopeFigure(entry.cents, isTracking, currency),
        ),
      ),
    ...(frontLine === ''
      ? []
      : [
          textModule(
            'newPurchases',
            needs.length > 0 ? 'Needs you' : 'Spend',
            frontLine,
          ),
        ]),
    ...(input.nextIncome === null
      ? []
      : [
          textModule(
            'nextIncome',
            'Next money in',
            incomeText(input.nextIncome, currency),
          ),
        ]),
    ...(others.length === 0
      ? []
      : [textModule('otherEnvelopes', 'Other envelopes', others.join('\n'))]),
    ...(cards.length === 0
      ? []
      : [textModule('cards', 'Cards', cards.join('\n'))]),
    ...(accounts.length === 0
      ? []
      : [textModule('accounts', 'Accounts', accounts.join('\n'))]),
    ...(isUnknown
      ? []
      : [
          textModule(
            'allMoney',
            'All money',
            formatMoney(input.moneyOnHandCents, currency),
          ),
        ]),
    ...(input.isBacked
      ? [
          textModule(
            'bank',
            'Backed by your bank',
            'These figures follow your bank balances.',
          ),
        ]
      : []),
    textModule(
      'footer',
      '',
      `Updated ${timeText(input.now, input.zone)} · Pin envelopes in Runway to change what's shown here.`,
    ),
  ];
  return {
    id: input.objectId,
    classId: input.classId,
    state: 'ACTIVE',
    cardTitle,
    subheader: text('Free to Spend'),
    header: text(freeHeader(input.freeToSpend, currency)),
    hexBackgroundColor: CARD_COLOR,
    textModulesData: modules,
    linksModuleData: {
      uris: [
        ...needs
          .slice(0, MAX_NEEDS_LINKS)
          .flatMap((need) =>
            uri(
              `need_${need.kind}_${need.id}`,
              need.kind === 'bill' ? billPath(need.id) : cardPath(need.id),
              `Pay ${trimName(need.name)}`,
            ),
          ),
        ...(isTracking
          ? uri(
              'recent',
              SPEND_PATH,
              showNew ? `See ${countText(newPurchases)}` : 'Recent purchases',
            )
          : []),
        ...uri('free', FREE_TO_SPEND_PATH, 'Free to Spend'),
        ...pinned
          .slice(0, MAX_PINNED)
          .flatMap((entry) =>
            uri(
              `pin_${entry.id}`,
              envelopePath(entry.id),
              trimName(entry.name),
            ),
          ),
        ...uri('open', OPEN_PATH, 'Open Runway'),
      ],
    },
  };
}

/** The card while its first figures are still being worked out. */
export const buildRunwayCardWaiting = (
  objectId: string,
  classId: string,
): WalletResource => ({
  id: objectId,
  classId,
  state: 'ACTIVE',
  cardTitle,
  subheader: text('Free to Spend'),
  header: text('Updating…'),
  hexBackgroundColor: CARD_COLOR,
  textModulesData: [
    textModule('footer', '', 'Your figures arrive in about a minute.'),
  ],
  linksModuleData: { uris: uri('open', OPEN_PATH, 'Open Runway') },
});

/** The card after the person turns it off: Google keeps an object forever, so it goes inactive and says how to bring it back. */
export const buildRunwayCardOff = (
  objectId: string,
  classId: string,
): WalletResource => ({
  id: objectId,
  classId,
  state: 'INACTIVE',
  cardTitle,
  subheader: text('Wallet card'),
  header: text('Card turned off'),
  hexBackgroundColor: CARD_COLOR,
  textModulesData: [
    textModule('footer', '', 'Turn it back on in Runway settings.'),
  ],
  linksModuleData: { uris: uri('open', OPEN_PATH, 'Open Runway') },
});

/** The card's input from the figures a rework just worked out; pinned envelopes keep the person's order, the rest follow the plan's. */
export function toRunwayCardInput(args: {
  objectId: string;
  classId: string;
  figures: Figures;
  input: FiguresInput;
  plan: Pick<OpenPlan, 'homePins' | 'spendSeenAt' | 'currencyCode'>;
  now: number;
  zone: string;
  needs: readonly NeedsYouItem[];
  statements: readonly OpenCardStatement[];
  links: readonly { id: string; status: string }[];
}): RunwayCardInput {
  const { figures, input, plan, now, zone } = args;
  const listed = resolveEnvelopes(input.items, input.versions, input.today);
  const looks = toItemLooks(input.versions, toPurposeEmojis(input.versions));
  const byId = new Map(
    listed.map(({ item, version }): [string, CardEnvelope] => [
      item.id,
      {
        id: item.id,
        name: version.payload.name,
        emoji: looks.get(item.id)?.emoji ?? null,
        cents: figures.balances.assignedByItem[item.id] ?? 0,
      },
    ]),
  );
  const pinIds = [...new Set(plan.homePins ?? [])]
    .filter((id) => byId.has(id))
    .slice(0, MAX_PINNED);
  const pinned = pinIds.map((id) => byId.get(id)!);
  const others = [...byId.values()].filter(({ id }) => !pinIds.includes(id));
  const isTracking = isTrackingLevel(figures.level);
  const purchases = [
    ...new Map(
      [...input.purchases, ...input.needsHome].map((purchase) => [
        purchase.id,
        purchase,
      ]),
    ).values(),
  ];
  const seenAt = plan.spendSeenAt;
  const newPurchases =
    seenAt === null
      ? 0
      : purchases.filter(
          (purchase) =>
            purchase.lines.length > 0 &&
            purchase.amountCents > 0 &&
            purchase.createdAt > seenAt,
        ).length;
  const [next] = figures.detail.comingDays.filter(
    ({ on }) => on >= input.today,
  );
  return {
    objectId: args.objectId,
    classId: args.classId,
    currency: plan.currencyCode,
    zone,
    now,
    isTracking,
    freeToSpend: getFreeToSpendFigure(figures.balances),
    moneyOnHandCents: figures.balances.moneyOnHandCents,
    isBacked: figures.bankBacking.isBacked,
    pinned,
    others,
    newPurchases,
    needs: args.needs.map(({ kind, id, name, dueOn, isOverdue }): CardNeed => ({
      kind,
      id,
      name,
      when: describeNeedWhen(dueOn, input.today, isOverdue),
    })),
    cards: isTracking
      ? getWalletCardLines({
          cards: input.cards,
          reserveByCard: figures.balances.reserveByCard,
          runway: { cardStatements: args.statements, links: args.links },
          today: input.today,
        })
      : [],
    accounts: getWalletAccountLines(input.accounts),
    nextIncome: next
      ? {
          on: next.on,
          lowCents: next.amount.lowCents,
          highCents: next.amount.highCents,
          pickedCents: pick(
            effectiveStance(figures.detail.stance, next.stanceOverride),
            next.amount,
            'income',
          ),
        }
      : null,
  };
}
