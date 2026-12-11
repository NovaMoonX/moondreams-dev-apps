/** Proves a Wallet service-account key can write passes for an issuer by making sure Runway's card class exists; writes the secret's JSON only on success. Never prints the key. */
import { readFileSync, writeFileSync } from 'node:fs';

import {
  ensureGenericClass,
  walletId,
  WalletApiError,
} from '../../functions/src/googleWallet/googleWallet';
import {
  buildRunwayCardClass,
  RUNWAY_CARD_CLASS,
} from '../../functions/src/apps/runway/wallet/walletCard';

const ATTEMPTS = 6;
const WAIT_MS = 5_000;

const explain = (status: number | null) => {
  if (status === 403 || status === 401) {
    return 'Google refused the key. Usually the Developer invite (step 5) is not done yet or not accepted, the Wallet API (step 3) is not enabled, or the Issuer ID belongs to another account.';
  }
  if (status === 400) {
    return 'Google did not accept the key itself: it may have been deleted, or belong to another project. Make a new JSON key and run: npm run wallet:setup -- --from 6';
  }
  if (status === 404)
    return 'Google does not know that Issuer ID. Check it on the Wallet API page and run: npm run wallet:setup -- --from 1';
  if (status === null)
    return 'Google did not answer. Check your connection and run the step again.';
  return 'Run the step again; if it keeps failing, the message above is Google’s own.';
};

async function main() {
  const key = JSON.parse(readFileSync(process.env.KEY_PATH ?? '', 'utf8')) as {
    client_email?: string;
    private_key?: string;
  };
  if (!key.client_email || !key.private_key) {
    console.error(
      '✗ That file is not a service-account key: it has no client_email or private_key. Download a JSON key (not P12) from the service account’s Keys tab.',
    );
    process.exit(1);
  }
  const config = {
    issuerId: process.env.ISSUER_ID ?? '',
    clientEmail: key.client_email,
    privateKey: key.private_key,
  };
  const classId = walletId(config, RUNWAY_CARD_CLASS);
  const tryOnce = async (attempt: number): Promise<void> => {
    try {
      await ensureGenericClass(config, buildRunwayCardClass(classId));
    } catch (error) {
      const status = error instanceof WalletApiError ? error.status : null;
      if (attempt < ATTEMPTS && status !== 404) {
        // A new key or invite takes a few seconds to be known everywhere.
        await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
        return tryOnce(attempt + 1);
      }
      const message = error instanceof Error ? error.message : '';
      console.error(
        `✗ Google answered ${status ?? 'nothing'}${message ? `: ${message}` : ''}.`,
      );
      console.error(`  ${explain(status)}`);
      process.exit(1);
    }
  };
  await tryOnce(1);
  writeFileSync(process.env.CONFIG_PATH ?? '', JSON.stringify(config));
  console.log(
    `✓ Google accepted the key, and Runway’s card class (${classId}) is in place, which publishing access needs.`,
  );
}

void main();
