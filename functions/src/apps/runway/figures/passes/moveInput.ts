import { getBankDueDay } from '../../engine/cards.js';
import { getListedDays } from '../../engine/depositDays.js';
import { findEmailTwins } from '../../engine/emailTwins.js';
import {
  getBankOwed,
  mergePurchases,
  toTwinnedEmailIds,
} from '../../engine/figures.js';
import {
  getNextIncomeOn,
  type DayMovesInput,
  type TransferPlan,
} from '../../engine/moveTick.js';
import { getMoveWindow } from '../../engine/moves.js';
import { getOpenRoutes } from '../../engine/routes.js';
import type {
  CardStatementSealed,
  LinkDoc,
  OpenCard,
  OpenCardStatement,
} from '../../runwayTypes.js';
import { openFor, type PassContext } from './passKit.js';

/** What the tick needs from the bank, read only when a transfer is about to be paired. */
export async function readMoveInput(ctx: PassContext): Promise<DayMovesInput> {
  const { input, figures, today } = ctx;
  const [statementDocs, linkDocs] = await Promise.all([
    ctx.firestore
      .collection(`apps/runway/plans/${ctx.uid}/cardStatements`)
      .get(),
    ctx.firestore.collection(`apps/runway/plans/${ctx.uid}/links`).get(),
  ]);
  const cardStatements = statementDocs.docs.map((entry): OpenCardStatement => ({
    ...openFor<CardStatementSealed>(ctx, entry.get('sealed')),
    id: entry.id,
    asOf: entry.get('asOf') as number,
  }));
  const links = linkDocs.docs.map((entry) => ({
    id: entry.id,
    status: (entry.data() as LinkDoc).status,
  }));
  const runway = { cardStatements, links };
  const twinned = toTwinnedEmailIds(
    findEmailTwins(mergePurchases(input.needsHome, input.purchases)),
  );
  const allCards = [...input.cards]
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
    .map((card): OpenCard => {
      const statement =
        card.linkId !== null &&
        links.some(
          (link) => link.id === card.linkId && link.status === 'active',
        )
          ? (cardStatements.find((entry) => entry.id === card.id) ?? null)
          : null;
      const day = getBankDueDay(statement);
      return day === null ? card : { ...card, dueDay: day };
    });
  return {
    listed: getListedDays(input.items, input.versions, today, input.days),
    billPayments: figures.detail.payments,
    accounts: [...input.accounts]
      .filter((account) => account.archivedAt === null)
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)),
    allCards,
    reserveByCard: figures.balances.reserveByCard,
    level: figures.level,
    versions: input.versions,
    moves: input.moves,
    startDate: input.plan.startDate ?? 0,
    bankDue: {
      owed: getBankOwed(
        figures.level,
        input.cards,
        input.accountBalances,
        input.purchases,
        input.needsHome,
        input.startedPayments,
        twinned,
        today,
      ),
      runway,
      started: input.startedPayments,
      purchases: input.purchases,
    },
    today,
    zone: input.zone,
  };
}

export const getPlan = (
  ctx: PassContext,
  moves: DayMovesInput,
): TransferPlan => ({
  routes: getOpenRoutes(
    ctx.transferPlan.routes,
    new Set(moves.accounts.map((entry) => entry.id)),
  ),
  mainAccountId: ctx.transferPlan.mainAccountId,
  records: ctx.input.records,
});

export const getDayWindow = (moves: DayMovesInput, dayKey: string) => {
  const entry = moves.listed.confirmed.find((day) => day.dayKey === dayKey);
  return entry
    ? getMoveWindow(
        entry.arrivedOn ?? entry.on,
        getNextIncomeOn(moves.listed, entry),
      )
    : null;
};

export const getPairState = (ctx: PassContext) => async () => ({
  moves: await readMoveInput(ctx),
  purchases: [...ctx.input.purchases, ...ctx.input.needsHome],
});
