import { doc, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';

import { db, functions } from '@lib/firebase/config';

const addWalletCardCallable = httpsCallable<
  Record<string, never>,
  { saveUrl: string }
>(functions, 'addRunwayWalletCard');

const removeWalletCardCallable = httpsCallable<
  Record<string, never>,
  { removed: boolean }
>(functions, 'removeRunwayWalletCard');

/** The link that adds the card to Google Wallet, turning the card on first when it is off. */
export async function addWalletCard() {
  const response = await addWalletCardCallable({});
  return response.data.saveUrl;
}

export async function removeWalletCard() {
  await removeWalletCardCallable({});
}

/** Stamps the plan with when the person last opened Spend, touching no other plan field. */
export async function setSpendSeen(uid: string) {
  await updateDoc(doc(db, 'apps', 'runway', 'plans', uid), {
    spendSeenAt: Date.now(),
  });
}
