import { runHeldTransaction } from '@apps/runway/store/actions/heldTransaction';
import { doc, updateDoc, type Transaction } from 'firebase/firestore';

import { db } from '@lib/firebase/config';

import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { AUTO_PAY_WORDS } from '@apps/runway/constants';
import {
  getChargeSourceKey,
  getMerchantKeys,
} from '@apps/runway/engine/autoPay';
import {
  describeChargeMatch,
  getMarkIndex,
  mergeKeys,
  toMatchedMark,
  toPaidPayload,
  toReplacement,
} from '@apps/runway/engine/autoPayWrite';
import { getUndoMoveId } from '@apps/runway/engine/progress';
import { openJson, sealJson } from '@apps/runway/security';
import {
  setBillDocs,
  type NewBillDocs,
} from '@apps/runway/store/actions/itemActions';
import { toMatchBrand } from '@apps/runway/engine/openDocs';
import { markLedgerWrite } from '@apps/runway/store/actions/closingActions';
import {
  changeRef,
  findOpenMarkId,
  getPaymentChange,
  moveRef,
} from '@apps/runway/store/actions/moveActions';
import { getWaitingLines } from '@apps/runway/store/actions/purchaseActions';
import type {
  ChangeDoc,
  ChangeSealed,
  ChargeMatchResult,
  Cents,
  DateOnly,
  MatchBrand,
  MatchSealed,
  MoveDoc,
  OpenPurchase,
  PlanDoc,
  PlanItemDoc,
  PurchaseDoc,
  PurchaseSealed,
  RunwayEncryption,
  WrittenPaidMark,
} from '@apps/runway/types';
import { generateUuid } from '@/utils/idUtils';
import { toSealedPayload } from '@apps/runway/engine/purchases';

const planRef = (uid: string) => doc(db, 'apps', 'runway', 'plans', uid);
const itemRef = (uid: string, itemId: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'items', itemId);
const purchaseRef = (uid: string, id: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, 'purchases', id);

interface MarkSlot {
  replace: WrittenPaidMark | null;
  nextId: string;
}

/** Refuses when the mark to replace is gone or already taken back, or a live mark is in the way. */
async function readMarkSlot(
  transaction: Transaction,
  uid: string,
  billId: string,
  dueOn: DateOnly,
  replace: WrittenPaidMark | null,
  marks: number,
): Promise<MarkSlot> {
  const [oldMove, oldUndone] = await Promise.all(
    replace
      ? [
          transaction.get(moveRef(uid, replace.moveId)),
          transaction.get(moveRef(uid, getUndoMoveId(replace.moveId))),
        ]
      : [null, null],
  );
  if (replace && (!oldMove?.exists() || oldUndone?.exists())) {
    throw new Error(AUTO_PAY_WORDS.changedElsewhere);
  }
  const start = replace ? getMarkIndex(replace) + 1 : marks;
  const nextId = await findOpenMarkId(transaction, uid, billId, dueOn, start);
  if (nextId === null) throw new Error(AUTO_PAY_WORDS.changedElsewhere);
  return { replace, nextId };
}

/** Takes back `slot.replace` and writes `next` in its place, with one History entry. */
async function writeMarks(
  transaction: Transaction,
  uid: string,
  encryption: RunwayEncryption,
  slot: MarkSlot,
  next: Omit<WrittenPaidMark, 'moveId'> | null,
  billName: string,
  summary: string,
): Promise<WrittenPaidMark | null> {
  if (slot.replace) {
    const id = getUndoMoveId(slot.replace.moveId);
    transaction.set(moveRef(uid, id), {
      id,
      kind: 'billPaid',
      date: slot.replace.dueOn,
      refId: slot.replace.billId,
      reversesMoveId: slot.replace.moveId,
      createdAt: Date.now(),
      sealed: await sealJson(toPaidPayload(slot.replace), encryption),
    } satisfies MoveDoc);
  }
  const written: WrittenPaidMark | null = next
    ? { ...next, moveId: slot.nextId }
    : null;
  if (written) {
    transaction.set(moveRef(uid, slot.nextId), {
      id: slot.nextId,
      kind: 'billPaid',
      date: written.dueOn,
      refId: written.billId,
      reversesMoveId: null,
      createdAt: Date.now(),
      sealed: await sealJson(toPaidPayload(written), encryption),
    } satisfies MoveDoc);
  }
  const entry = written ?? slot.replace;
  if (entry) {
    const change = await getPaymentChange(
      encryption,
      entry,
      billName,
      written === null,
      written ? summary : null,
    );
    transaction.set(changeRef(uid, change.id), change);
  }
  return written;
}

export interface CorrectPaidAmountInput {
  billId: string;
  billName: string;
  mark: WrittenPaidMark;
  amountCents: Cents;
  purchaseId: string | null;
}

export interface CorrectedPaidAmount {
  replaced: WrittenPaidMark;
  written: WrittenPaidMark;
}

/** Replaces a payment's mark with one at the real amount. */
export async function correctPaidAmount(
  uid: string,
  encryption: RunwayEncryption,
  input: CorrectPaidAmountInput,
): Promise<CorrectedPaidAmount> {
  const { mark } = input;
  const result = await runHeldTransaction(uid, async (transaction) => {
    const plan = await transaction.get(planRef(uid));
    const slot = await readMarkSlot(
      transaction,
      uid,
      mark.billId,
      mark.dueOn,
      mark,
      0,
    );
    markLedgerWrite(transaction, uid, plan.data(), [mark.dueOn]);
    const written = await writeMarks(
      transaction,
      uid,
      encryption,
      slot,
      toReplacement(mark, input.amountCents, {
        isEstimate: false,
        purchaseId: input.purchaseId,
      }),
      input.billName,
      AUTO_PAY_WORDS.correctedSummary(
        input.billName,
        formatDateOrdinalUTC(mark.dueOn),
        formatCents(input.amountCents),
      ),
    );
    if (!written) throw new Error(AUTO_PAY_WORDS.changedElsewhere);
    return { replaced: mark, written };
  });
  return result;
}

export interface MatchChargeInput {
  /** The charge as the store holds it; the write is refused when it has changed since. */
  purchase: OpenPurchase;
  bill: { id: string; name: string };
  payment: {
    dueOn: DateOnly;
    paid: WrittenPaidMark | null;
    /** Undone marks included. */
    marks: number;
    fundedCents: Cents;
  };
  cardId: string | null;
  learn: boolean;
  /** False when the app matched it: no pass changes a charge the person picked. */
  isPicked: boolean;
  /** A bill that does not exist yet, written by the same transaction. */
  created?: NewBillDocs;
}

const NO_BRAND: MatchBrand = { logo: null, domain: null };

const toMatchSealed = (
  keys: readonly string[],
  sources: readonly string[],
  brand: MatchBrand,
) =>
  ({
    merchantKeys: [...keys],
    sourceKeys: [...sources],
    logo: brand.logo,
    domain: brand.domain,
  }) satisfies MatchSealed;

/** What a charge adds to a bill's kept brand: its own logo and website, the kept ones standing where it has none (a kept logo only while the charge names no other website than the kept one). */
const mergeBrand = (kept: MatchBrand, purchase: OpenPurchase): MatchBrand => {
  const domain = purchase.merchantDomain ?? null;
  const isSameSite =
    domain === null || kept.domain === null || domain === kept.domain;
  return {
    logo: purchase.merchantLogo?.startsWith('https://')
      ? purchase.merchantLogo
      : isSameSite
        ? kept.logo
        : null,
    domain: domain ?? kept.domain,
  };
};

const isSameBrand = (a: MatchBrand, b: MatchBrand) =>
  a.logo === b.logo && a.domain === b.domain;

async function readKeys(
  header: Partial<PlanItemDoc> | undefined,
  encryption: RunwayEncryption,
): Promise<{ keys: string[]; sources: string[]; brand: MatchBrand }> {
  if (!header?.matchSealed) return { keys: [], sources: [], brand: NO_BRAND };
  try {
    const payload = await openJson<MatchSealed>(header.matchSealed, encryption);
    return {
      keys: Array.isArray(payload.merchantKeys) ? payload.merchantKeys : [],
      sources: Array.isArray(payload.sourceKeys) ? payload.sourceKeys : [],
      brand: toMatchBrand(payload),
    };
  } catch {
    return { keys: [], sources: [], brand: NO_BRAND };
  }
}

const isSame = (a: readonly string[], b: readonly string[]) =>
  a.join('|') === b.join('|');

/** Settles a payment with a bank charge: the charge loses its lines, the mark is settled, the bill learns the names. */
export async function matchChargeToBill(
  uid: string,
  encryption: RunwayEncryption,
  input: MatchChargeInput,
): Promise<ChargeMatchResult> {
  const { purchase, bill, payment } = input;
  const result = await runHeldTransaction(uid, async (transaction) => {
    const [plan, stored, header] = await Promise.all([
      transaction.get(planRef(uid)),
      transaction.get(purchaseRef(uid, purchase.id)),
      transaction.get(itemRef(uid, bill.id)),
    ]);
    if (
      !stored.exists() ||
      (stored.data() as PurchaseDoc).updatedAt !== purchase.updatedAt
    ) {
      throw new Error(AUTO_PAY_WORDS.changedElsewhere);
    }
    const slot = await readMarkSlot(
      transaction,
      uid,
      bill.id,
      payment.dueOn,
      payment.paid,
      payment.marks,
    );
    const {
      keys: before,
      sources: sourcesBefore,
      brand: brandBefore,
    } = await readKeys(
      header.data() as Partial<PlanItemDoc> | undefined,
      encryption,
    );
    const source = getChargeSourceKey(purchase);
    const learned = input.learn
      ? mergeKeys(getMerchantKeys(purchase), before)
      : before;
    const learnedSources =
      input.learn && source !== null
        ? mergeKeys([source], sourcesBefore)
        : sourcesBefore;
    const learnedBrand = input.learn
      ? mergeBrand(brandBefore, purchase)
      : brandBefore;
    const isLearned = !isSame(learned, before);
    const isSourceLearned = !isSame(learnedSources, sourcesBefore);
    const isBrandLearned = !isSameBrand(learnedBrand, brandBefore);
    markLedgerWrite(transaction, uid, plan.data(), [
      purchase.date,
      payment.dueOn,
    ]);
    const written = await writeMarks(
      transaction,
      uid,
      encryption,
      slot,
      payment.paid
        ? toReplacement(payment.paid, purchase.amountCents, {
            isEstimate: false,
            purchaseId: purchase.id,
          })
        : toMatchedMark(
            purchase,
            bill.id,
            payment.dueOn,
            payment.fundedCents,
            input.cardId,
          ),
      bill.name,
      describeChargeMatch(
        bill.name,
        payment.dueOn,
        formatCents(purchase.amountCents),
        purchase.label?.trim() || purchase.merchant,
      ),
    );
    const now = Math.max(Date.now(), purchase.updatedAt + 1);
    transaction.update(purchaseRef(uid, purchase.id), {
      needsHome: false,
      updatedAt: now,
      sealed: await sealJson(
        {
          ...toSealedPayload(purchase),
          lines: [],
          ruleId: null,
          assignedBy: input.isPicked ? 'person' : 'auto',
          billRef: {
            billId: bill.id,
            dueOn: payment.dueOn,
            moveId: written?.moveId ?? '',
          },
        } satisfies PurchaseSealed,
        encryption,
      ),
    });
    const matchSealed =
      isLearned || isSourceLearned || isBrandLearned
        ? await sealJson(
            toMatchSealed(learned, learnedSources, learnedBrand),
            encryption,
          )
        : null;
    if (input.created) {
      setBillDocs(transaction, uid, input.created, matchSealed);
    } else if (matchSealed !== null) {
      transaction.update(itemRef(uid, bill.id), { matchSealed });
    }
    return {
      purchase,
      billId: bill.id,
      billName: bill.name,
      dueOn: payment.dueOn,
      updatedAt: now,
      written,
      replaced: slot.replace,
      keysBefore: before.length > 0 ? before : null,
      keysAfter: isLearned ? learned : null,
      sourcesBefore: sourcesBefore.length > 0 ? sourcesBefore : null,
      sourcesAfter: isSourceLearned ? learnedSources : null,
      brandBefore,
      brandAfter: isBrandLearned ? learnedBrand : null,
    } satisfies ChargeMatchResult;
  });
  return result;
}

export interface MadeForMatch {
  itemIds: string[];
  archivedAt: DateOnly;
  summary: string;
}

/** Undoes a match; refused when the charge changed since, or what was made for it did. */
export async function undoChargeMatch(
  uid: string,
  encryption: RunwayEncryption,
  match: ChargeMatchResult,
  made: MadeForMatch | null = null,
): Promise<void> {
  await runHeldTransaction(uid, async (transaction) => {
    const [plan, stored, header] = await Promise.all([
      transaction.get(planRef(uid)),
      transaction.get(purchaseRef(uid, match.purchase.id)),
      transaction.get(itemRef(uid, match.billId)),
    ]);
    if (
      !stored.exists() ||
      (stored.data() as PurchaseDoc).updatedAt !== match.updatedAt
    ) {
      throw new Error(AUTO_PAY_WORDS.changedElsewhere);
    }
    const madeHeader = header.data() as Partial<PlanItemDoc> | undefined;
    if (
      made !== null &&
      (madeHeader === undefined ||
        (madeHeader.archivedAt ?? null) !== null ||
        (madeHeader.endedAt ?? null) !== null ||
        (madeHeader.becameItemId ?? null) !== null)
    ) {
      throw new Error(AUTO_PAY_WORDS.newBillChanged);
    }
    const slot = match.written
      ? await readMarkSlot(
          transaction,
          uid,
          match.billId,
          match.dueOn,
          match.written,
          0,
        )
      : null;
    const {
      keys: current,
      sources: currentSources,
      brand,
    } = await readKeys(
      header.data() as Partial<PlanItemDoc> | undefined,
      encryption,
    );
    markLedgerWrite(transaction, uid, plan.data() as Partial<PlanDoc>, [
      match.purchase.date,
      match.dueOn,
    ]);
    if (slot) {
      await writeMarks(
        transaction,
        uid,
        encryption,
        slot,
        match.replaced
          ? toReplacement(
              match.replaced,
              match.replaced.amountCents,
              match.replaced.auto ?? null,
            )
          : null,
        match.billName,
        AUTO_PAY_WORDS.matchUndoneSummary(
          match.billName,
          formatDateOrdinalUTC(match.dueOn),
        ),
      );
    }
    transaction.update(purchaseRef(uid, match.purchase.id), {
      needsHome: match.purchase.needsHome,
      updatedAt: Math.max(Date.now(), match.updatedAt + 1),
      sealed: await sealJson(
        {
          ...toSealedPayload(match.purchase),
          ruleId: null,
          assignedBy: 'person',
          billRef: null,
        } satisfies PurchaseSealed,
        encryption,
      ),
    });
    const restoresKeys =
      match.keysAfter !== null && isSame(current, match.keysAfter);
    const restoresSources =
      match.sourcesAfter != null && isSame(currentSources, match.sourcesAfter);
    const restoresBrand =
      match.brandAfter != null &&
      match.brandBefore != null &&
      isSameBrand(brand, match.brandAfter);
    if (restoresKeys || restoresSources || restoresBrand) {
      const keys = restoresKeys ? (match.keysBefore ?? []) : current;
      const sources = restoresSources
        ? (match.sourcesBefore ?? [])
        : currentSources;
      const kept =
        restoresBrand && match.brandBefore ? match.brandBefore : brand;
      transaction.update(itemRef(uid, match.billId), {
        matchSealed:
          keys.length === 0 &&
          sources.length === 0 &&
          kept.logo === null &&
          kept.domain === null
            ? null
            : await sealJson(toMatchSealed(keys, sources, kept), encryption),
      });
    }
    if (made !== null) {
      const entry: ChangeDoc = {
        id: generateUuid(),
        kind: 'planChange',
        createdAt: Date.now(),
        effectiveFrom: made.archivedAt,
        itemIds: made.itemIds,
        sealed: await sealJson<ChangeSealed>(
          { summary: made.summary, note: null },
          encryption,
        ),
      };
      made.itemIds.forEach((id) =>
        transaction.update(itemRef(uid, id), { archivedAt: made.archivedAt }),
      );
      transaction.set(changeRef(uid, entry.id), entry);
    }
  });
}

export interface UnmatchChargeInput {
  purchase: OpenPurchase;
  billName: string;
  mark: WrittenPaidMark | null;
  restore: { amountCents: Cents; isEstimate: boolean } | null;
}

/** Takes a matched charge off its bill; the mark goes back to an estimate when `restore` says so. */
export async function unmatchBillCharge(
  uid: string,
  encryption: RunwayEncryption,
  input: UnmatchChargeInput,
): Promise<void> {
  const { purchase, mark, restore } = input;
  const ref = purchase.billRef;
  if (!ref) throw new Error(AUTO_PAY_WORDS.changedElsewhere);
  const isOwnMark = mark !== null && mark.auto?.purchaseId === purchase.id;
  await undoChargeMatch(uid, encryption, {
    purchase: {
      ...purchase,
      lines: getWaitingLines(purchase.amountCents),
      needsHome: true,
      billRef: null,
    },
    billId: ref.billId,
    billName: input.billName,
    dueOn: ref.dueOn,
    updatedAt: purchase.updatedAt,
    written: isOwnMark ? mark : null,
    replaced:
      isOwnMark && restore
        ? {
            ...mark,
            amountCents: restore.amountCents,
            fromFreeCents: Math.max(
              0,
              restore.amountCents - (mark.amountCents - mark.fromFreeCents),
            ),
            auto: { isEstimate: restore.isEstimate, purchaseId: null },
          }
        : null,
    keysBefore: null,
    keysAfter: null,
    sourcesBefore: null,
    sourcesAfter: null,
  });
}

/** Makes a bill forget the store names, cards and accounts it learned; only autopay then falls back to matching by the bill's name. */
export async function forgetBillMatch(
  uid: string,
  billId: string,
): Promise<void> {
  await updateDoc(itemRef(uid, billId), { matchSealed: null });
}
