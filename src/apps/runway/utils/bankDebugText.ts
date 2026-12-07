import { formatCents } from '@/utils/moneyUtils';
import { BANK_DEBUG_WORDS as WORDS } from '@apps/runway/constants';
import type { OpenBankEvent, SyncRunDoc } from '@apps/runway/types';

const toText = (value: unknown) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

/** The name the bank gave a charge, from its raw answer. */
export const getEventName = (event: Pick<OpenBankEvent, 'raw'>) =>
  toText(event.raw?.merchant_name) ?? toText(event.raw?.name) ?? WORDS.unnamed;

/** What the bank did with a charge: "Added as pending", "Changed by the bank (now posted)". */
export function describeBankEvent(
  event: Pick<OpenBankEvent, 'kind' | 'isPending'>,
) {
  if (event.kind === 'removed') return WORDS.removed;
  if (event.kind === 'added') {
    return event.isPending === true ? WORDS.addedPending : WORDS.addedPosted;
  }
  return event.isPending === true ? WORDS.changedPending : WORDS.changedPosted;
}

/** "Whole Foods · $54.20 · Posted" for a card's history: the charge as the bank sent it. */
export function describeBankCharge(event: OpenBankEvent) {
  if (event.kind === 'removed') {
    return `${WORDS.removed} · ${event.purchaseId}`;
  }
  return [
    getEventName(event),
    event.amountCents === null ? null : formatCents(event.amountCents),
    event.isPending === true ? WORDS.pending : WORDS.posted,
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

/** The record of one event as JSON: when, what, whether pending, which purchase and the bank's raw answer. */
export const toEventRecord = (event: OpenBankEvent) => ({
  at: event.at,
  kind: event.kind,
  isPending: event.isPending,
  purchaseId: event.purchaseId,
  raw: event.raw,
});

/** "Sync ok · 2 new, 1 changed", "Needs sign-in" or "Failed · ITEM_LOGIN_REQUIRED". */
export function describeSyncRun(run: SyncRunDoc) {
  if (run.state === 'needsAttention') return WORDS.runNeedsSignIn;
  if (run.state === 'failed') return WORDS.runFailed(run.errorCode);
  return WORDS.runOk(
    [
      run.created > 0 ? WORDS.runNew(run.created) : null,
      run.updated > 0 ? WORDS.runChanged(run.updated) : null,
      run.removed > 0 ? WORDS.runRemoved(run.removed) : null,
      run.dropped > 0 ? WORDS.runDropped(run.dropped) : null,
    ].filter((part) => part !== null),
  );
}
