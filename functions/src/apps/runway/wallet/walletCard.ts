import { toAppUrl } from '../../../notifications/sendPush.js';
import { getFreeToSpendFigure } from '../engine/balances.js';
import {
  resolveEnvelopes,
  type Figures,
  type FiguresInput,
} from '../engine/figures.js';
import type { NeedsYouItem } from '../engine/needsYou.js';
import { isTrackingLevel } from '../engine/level.js';
import {
  countNewPurchases,
  describeWalletCard,
  pickWalletFront,
  WALLET_BACK_SECTION_IDS,
  WALLET_LINK_IDS,
  type WalletCardEnvelope,
  type WalletCardInput,
  type WalletCardNeed,
} from '../engine/walletCardText.js';
import {
  describeNeedWhen,
  getWalletAccountLines,
  getWalletCardLines,
} from '../engine/walletLines.js';
import { effectiveStance, pick } from '../engine/stance.js';
import type { OpenCardStatement, OpenPlan } from '../runwayTypes.js';
import type { WalletResource } from '../../../googleWallet/googleWallet.js';
import { walletBackText } from './walletBackImage.js';

export { describeNeedWhen };

/** The class every Runway card uses; a changed template is patched onto it on the next Add or the first sync each server instance runs, so cards already saved pick it up. */
export const RUNWAY_CARD_CLASS = 'runway_card_v1';

const CARD_COLOR = '#25406f';
const TITLE = 'Runway';
const LANGUAGE = 'en-US';
const OPEN_PATH = '/runway';

export type CardEnvelope = WalletCardEnvelope;
export type CardNeed = WalletCardNeed;

export type RunwayCardInput = WalletCardInput & {
  objectId: string;
  classId: string;
};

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
const imageRef = (id: string) => ({
  fieldPath: `object.imageModulesData['${id}']`,
});
const linkRef = (id: string) => ({
  fieldPath: `object.linksModuleData.uris['${id}']`,
});
const detailItem = (fieldPath: { fieldPath: string }) => ({
  item: { firstValue: { fields: [fieldPath] } },
});
const row = (start: string, end: string) => ({
  twoItems: {
    startItem: { firstValue: { fields: [fieldRef(start)] } },
    endItem: { firstValue: { fields: [fieldRef(end)] } },
  },
});

/** The id of the image module that is the back's picture. */
export const BACK_IMAGE_ID = 'back';

/** The shared class: two rows of two envelopes (an empty slot hides, a half row reflows), the new purchases above the card's footer line, and a back that lists the picture of the back, then the text sections for a card with no picture yet (an absent field hides), then the links, since Google lists every text module otherwise and would repeat the front. */
export const buildRunwayCardClass = (classId: string): WalletResource => ({
  id: classId,
  classTemplateInfo: {
    cardTemplateOverride: {
      cardRowTemplateInfos: [row('env1', 'env2'), row('env3', 'env4')],
    },
    detailsTemplateOverride: {
      detailsItemInfos: [
        detailItem(imageRef(BACK_IMAGE_ID)),
        ...WALLET_BACK_SECTION_IDS.map((id) => detailItem(fieldRef(id))),
        ...WALLET_LINK_IDS.map((id) => detailItem(linkRef(id))),
      ],
    },
    cardBarcodeSectionDetails: {
      firstTopDetail: { fieldSelector: { fields: [fieldRef('newPurchases')] } },
      firstBottomDetail: { fieldSelector: { fields: [fieldRef('footer')] } },
    },
  },
});

/** The back's picture as the pass's one image module, read aloud as `description`. */
export const backImageModule = (uri: string, description: string) => ({
  id: BACK_IMAGE_ID,
  mainImage: {
    sourceUri: { uri },
    contentDescription: text(description),
  },
});

/** The pass object for the figures: what a glance needs. The front is amounts and the person's own names for envelopes, cards and accounts, never a bank, store, merchant, account number or note. */
export function buildRunwayCard(
  input: RunwayCardInput,
  image: { uri: string } | null = null,
): WalletResource {
  const card = describeWalletCard(input);
  const backSections = image === null ? card.sections : [];
  return {
    id: input.objectId,
    classId: input.classId,
    state: 'ACTIVE',
    cardTitle,
    subheader: text(card.subheader),
    header: text(card.header),
    hexBackgroundColor: CARD_COLOR,
    textModulesData: [
      ...card.rows.map(({ id, label, value }) => textModule(id, label, value)),
      ...(card.detail === null
        ? []
        : [textModule(card.detail.id, card.detail.label, card.detail.value)]),
      ...backSections.map(({ id, header, body }) =>
        textModule(id, header, body),
      ),
      textModule('footer', '', card.footer),
    ],
    imageModulesData:
      image === null
        ? []
        : [backImageModule(image.uri, walletBackText(card.sections))],
    linksModuleData: {
      uris: card.links.flatMap(({ id, path, label }) => uri(id, path, label)),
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
  imageModulesData: [],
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
  imageModulesData: [],
  linksModuleData: { uris: uri('open', OPEN_PATH, 'Open Runway') },
});

/** The card's input from the figures a rework just worked out; the front is the person's pins, filled to four from the plan's own order, with no emoji so every label starts on one edge. */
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
  const byId = new Map(
    listed.map(({ item, version }): [string, CardEnvelope] => [
      item.id,
      {
        id: item.id,
        name: version.payload.name,
        cents: figures.balances.assignedByItem[item.id] ?? 0,
      },
    ]),
  );
  const { pinned, others } = pickWalletFront(
    [...byId.values()],
    plan.homePins ?? [],
  );
  const isTracking = isTrackingLevel(figures.level);
  const newPurchases = countNewPurchases(
    [...input.purchases, ...input.needsHome],
    plan.spendSeenAt,
  );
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
          dueOnByCard: Object.fromEntries(
            args.needs
              .filter((need) => need.kind === 'card')
              .map((need) => [need.id, need.dueOn]),
          ),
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
