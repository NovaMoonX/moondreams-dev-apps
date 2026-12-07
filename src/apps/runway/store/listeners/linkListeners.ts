import { collection, onSnapshot, type Unsubscribe } from 'firebase/firestore';

import { db } from '@lib/firebase/config';

import { createSealedReader } from '@lib/security';
import {
  openAccountBalance,
  openStartedPayment,
} from '@apps/runway/engine/openDocs';
import { openJson } from '@apps/runway/security';
import type {
  AccountBalanceDoc,
  BankSharingDoc,
  CardDetailsAnswer,
  CardStatementDoc,
  CardStatementSealed,
  LinkDoc,
  LinkSealed,
  OpenAccountBalance,
  OpenCardStatement,
  OpenLink,
  OpenReleasedCharge,
  ReleasedChargeDoc,
  ReleasedChargeSealed,
  RunwayEncryption,
  OpenStartedPayment,
  StartedPaymentDoc,
} from '@apps/runway/types';
import { noteLocalWrite } from '@apps/runway/store/listeners/localWriteMark';

const toError = (error: unknown) =>
  error instanceof Error ? error : new Error('The plan did not open.');

/** Opens every document of one collection under the plan, keeping the newest snapshot and dropping a slow one that lands late. */
function startOpenedListener<TDoc extends { id: string }, TOpen>(
  uid: string,
  collectionName: string,
  open: (data: TDoc) => Promise<TOpen>,
  onChange: (opened: TOpen[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const sequence = { latest: 0 };
  const run = { isStopped: false };

  const stop = onSnapshot(
    collection(db, 'apps', 'runway', 'plans', uid, collectionName),
    async (snapshot) => {
      noteLocalWrite(uid, snapshot);
      sequence.latest += 1;
      const current = sequence.latest;
      /* Bank data is optional: a document that won't open is left out rather than closing the plan. */
      const opened = await Promise.all(
        snapshot.docs.map((entry) =>
          open(entry.data() as TDoc).catch((error: unknown) => {
            console.error(`An unreadable ${collectionName} document`, error);
            return null;
          }),
        ),
      );
      if (current !== sequence.latest || run.isStopped) return;
      onChange(
        opened.filter((entry): entry is Awaited<TOpen> => entry !== null),
      );
    },
    (error) => onError(toError(error)),
  );

  return () => {
    run.isStopped = true;
    stop();
  };
}

/** Every link the bank sign-ins made; Functions write them, this only reads. */
const DOMAIN_PATTERN = /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/;

const toDomain = (value: unknown) =>
  typeof value === 'string' && DOMAIN_PATTERN.test(value) ? value : null;

const toCardDetails = (
  data: Pick<LinkDoc, 'cardDetails' | 'needsCardConsent'>,
): CardDetailsAnswer | null => {
  const value: unknown = data.cardDetails;
  if (value === 'shared' || value === 'needsConsent' || value === 'unsupported')
    return value;
  return data.needsCardConsent === true ? 'needsConsent' : null;
};

export function startLinksListener(
  uid: string,
  encryption: RunwayEncryption,
  onChange: (links: OpenLink[]) => void,
  onError: (error: Error) => void,
) {
  const read = createSealedReader(encryption, openJson);
  return startOpenedListener<LinkDoc, OpenLink>(
    uid,
    'links',
    async (data) => {
      const payload = await read<Partial<LinkSealed>>(data.sealed);
      return {
        id: data.id,
        status: data.status,
        lastSyncAt: data.lastSyncAt ?? null,
        needsCardConsent: data.needsCardConsent === true,
        cardDetails: toCardDetails(data),
        createdAt: data.createdAt,
        reconnectedAt: data.reconnectedAt ?? null,
        institutionName: payload.institutionName ?? '',
        institutionLogo: payload.institutionLogo?.startsWith(
          'data:image/png;base64,',
        )
          ? payload.institutionLogo
          : null,
        institutionDomain: toDomain(payload.institutionDomain),
        institutionCheckedAt: payload.institutionCheckedAt ?? null,
        providerAccounts: (payload.providerAccounts ?? []).map((entry) => ({
          ...entry,
          mask: entry.mask ?? null,
          balanceCents: entry.balanceCents ?? null,
          accountId: entry.accountId ?? null,
          cardId: entry.cardId ?? null,
          isSkipped: entry.isSkipped ?? false,
        })),
      };
    },
    onChange,
    onError,
  );
}

/** Whether the bank still shares each linked account or card, keyed by its id; plain documents Functions write. */
export function startBankSharingListener(
  uid: string,
  onChange: (sharing: BankSharingDoc[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, 'apps', 'runway', 'plans', uid, 'bankSharing'),
    (snapshot) =>
      onChange(
        snapshot.docs.map((entry) => ({
          ...(entry.data() as BankSharingDoc),
          id: entry.id,
        })),
      ),
    (error) => onError(toError(error)),
  );
}

/** What the bank last said each linked account or card holds, keyed by the account or card id. */
export function startAccountBalancesListener(
  uid: string,
  encryption: RunwayEncryption,
  onChange: (balances: OpenAccountBalance[]) => void,
  onError: (error: Error) => void,
) {
  const read = createSealedReader(encryption, openJson);
  return startOpenedListener<AccountBalanceDoc, OpenAccountBalance>(
    uid,
    'accountBalances',
    (data) => openAccountBalance(data, read),
    onChange,
    onError,
  );
}

/** What the bank's latest statement says about each linked card (minimum, balance, due date), keyed by the card id. */
export function startCardStatementsListener(
  uid: string,
  encryption: RunwayEncryption,
  onChange: (statements: OpenCardStatement[]) => void,
  onError: (error: Error) => void,
) {
  const read = createSealedReader(encryption, openJson);
  return startOpenedListener<CardStatementDoc, OpenCardStatement>(
    uid,
    'cardStatements',
    async (data) => {
      const payload = await read<Partial<CardStatementSealed>>(data.sealed);
      return {
        id: data.id,
        asOf: data.asOf,
        minimumCents: payload.minimumCents ?? null,
        statementCents: payload.statementCents ?? null,
        statementOn: payload.statementOn ?? null,
        dueOn: payload.dueOn ?? null,
        lastPaymentCents: payload.lastPaymentCents ?? null,
        lastPaymentOn: payload.lastPaymentOn ?? null,
      };
    },
    onChange,
    onError,
  );
}

/** Notes Functions leave when the bank drops a pending charge the person had placed; read once and deleted by the app. */
export function startReleasedChargesListener(
  uid: string,
  encryption: RunwayEncryption,
  onChange: (charges: OpenReleasedCharge[]) => void,
  onError: (error: Error) => void,
) {
  const read = createSealedReader(encryption, openJson);
  return startOpenedListener<ReleasedChargeDoc, OpenReleasedCharge>(
    uid,
    'releasedCharges',
    async (data) => {
      const payload = await read<ReleasedChargeSealed>(data.sealed);
      return {
        id: data.id,
        date: data.date,
        title: payload.title ?? null,
        amountCents: payload.amountCents,
        lines: payload.lines ?? [],
      };
    },
    onChange,
    onError,
  );
}

/** Card payments the person said they started at their bank. */
export function startStartedPaymentsListener(
  uid: string,
  encryption: RunwayEncryption,
  onChange: (payments: OpenStartedPayment[]) => void,
  onError: (error: Error) => void,
) {
  const read = createSealedReader(encryption, openJson);
  return startOpenedListener<StartedPaymentDoc, OpenStartedPayment>(
    uid,
    'startedPayments',
    (data) => openStartedPayment(data, read),
    onChange,
    onError,
  );
}
