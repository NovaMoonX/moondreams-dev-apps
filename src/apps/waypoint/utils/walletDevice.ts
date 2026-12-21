import type { WalletKind } from '@/lib/wallet/walletCard';

/** Which wallet the device has; `null` when it can't be told. */
export function getDeviceWallet(): WalletKind | null {
  if (typeof navigator === 'undefined') return null;
  if (/Android/.test(navigator.userAgent)) return 'GOOGLE';
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const isIPadOS =
    navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return isIOS || isIPadOS ? 'APPLE' : null;
}
