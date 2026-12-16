import { logger } from 'firebase-functions';

import { runEndedItems } from './endedItems.js';
import { runEmailJoins, runEmailTwins } from './emailPurchases.js';
import { runAutoMarks, runChargeMatches } from './autoPay.js';
import { runBrandKeeps } from './brandKeep.js';
import { runNoticePaid } from './noticePaid.js';
import { runAccountPairs } from './accountPairs.js';
import { runDepositDays } from './depositDays.js';
import { runLinkHistorySweep } from './linkHistorySweep.js';
import { runBankMerges, runLinkHistoryMerges } from './mergePurchases.js';
import { isPastDeadline, logPassFailure, type PassContext } from './passKit.js';
import { runReleasedCharges } from './releasedCharges.js';
import { runStoreOrders } from './storeOrders.js';

/** A pass writes at most this many in one run, so one plan never holds the lease long; the next run takes the rest. */
export const MAX_PASS_WRITES = 25;

type Pass = (ctx: PassContext, limit: number) => Promise<number>;

/** In the order the phone's passes effectively settle a charge: a charge is matched before a rule could place it. */
const PASSES: readonly { name: string; run: Pass }[] = [
  { name: 'releasedCharge', run: runReleasedCharges },
  { name: 'emailJoin', run: runEmailJoins },
  { name: 'emailTwin', run: runEmailTwins },
  { name: 'bankMerge', run: runBankMerges },
  { name: 'linkHistoryMerge', run: runLinkHistoryMerges },
  { name: 'deposit', run: runDepositDays },
  { name: 'accountPair', run: runAccountPairs },
  { name: 'linkHistory', run: runLinkHistorySweep },
  { name: 'storeOrder', run: runStoreOrders },
  { name: 'autoMark', run: runAutoMarks },
  { name: 'noticePaid', run: runNoticePaid },
  { name: 'chargeMatch', run: runChargeMatches },
  { name: 'brandKeep', run: runBrandKeeps },
  { name: 'endedItem', run: runEndedItems },
];

/** Runs the automatic passes the phone runs on open, each recorded in Done for you with the entry the phone would write. A pass that fails is logged and the rest still run; resolves with how many records were written. */
export async function runPasses(ctx: PassContext): Promise<number> {
  const written = await PASSES.reduce<Promise<number>>(
    async (previous, { name, run }) => {
      const total = await previous;
      if (isPastDeadline(ctx)) return total;
      const count = await run(ctx, MAX_PASS_WRITES).catch((error: unknown) => {
        logPassFailure(name, ctx, error);
        return 0;
      });
      return total + count;
    },
    Promise.resolve(0),
  );
  const skipped = ctx.lists.skipped();
  if (written > 0 || skipped > 0) {
    logger.info('runway.passes.done', { written, skipped });
  }
  return written;
}
