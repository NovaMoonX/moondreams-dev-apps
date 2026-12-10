// Every automatic write this app's pages and hooks start (an effect, a listener, a timer): see docs/conventions/cloud-functions.md.
export const DEVICE_WRITES: {
  file: string;
  hook: string;
  write: string;
  reason: string;
}[] = [
  {
    file: 'components/BillShareView.tsx',
    hook: 'BillShareView',
    write: 'undoPending',
    reason: 'tap: an Undo the person tapped that finishes after its window',
  },
  {
    file: 'components/ItemPayShareView.tsx',
    hook: 'ItemPayShareView',
    write: 'undoPending',
    reason: 'tap: an Undo the person tapped that finishes after its window',
  },
  {
    file: 'hooks/useClosings.ts',
    hook: 'useClosings',
    write: 'rebuildClosings',
    reason: 'server twin: rebuildClosingsOnServer in reworkPlan',
  },
  {
    file: 'hooks/useSyncOnReturn.ts',
    hook: 'useSyncOnReturn',
    write: 'syncLinks',
    reason: 'server twin: syncRunwayAccounts (the device only asks sooner)',
  },
  {
    file: 'useRunwaySync.ts',
    hook: 'useRunwaySync',
    write: 'ensurePlan',
    reason: 'first open',
  },
  {
    file: 'useRunwaySync.ts',
    hook: 'useRunwaySync',
    write: 'setPlanTimeZone',
    reason: "device fact: the time zone of the person's device",
  },
  // TEMPORARY: delete this block once the passes it lists are off the device.
  {
    file: 'hooks/useAutoPay.ts',
    hook: 'useAutoPay',
    write: 'writeAutoMark',
    reason: 'known gap: runs on the device only while the app is open',
  },
  {
    file: 'hooks/useAutoPay.ts',
    hook: 'useAutoPay',
    write: 'writeMatch',
    reason: 'known gap: runs on the device only while the app is open',
  },
  {
    file: 'hooks/useBankMatch.ts',
    hook: 'useMatchAccountPairs',
    write: 'pairRef',
    reason: 'known gap: runs on the device only while the app is open',
  },
  {
    file: 'hooks/useBankMatch.ts',
    hook: 'useMatchBankPurchases',
    write: 'mergeRef',
    reason: 'known gap: runs on the device only while the app is open',
  },
  {
    file: 'hooks/useBankMatch.ts',
    hook: 'useMatchDeposits',
    write: 'linkRef',
    reason: 'known gap: runs on the device only while the app is open',
  },
  {
    file: 'hooks/useBankMatch.ts',
    hook: 'useMatchEmailPurchases',
    write: 'joinRef',
    reason: 'known gap: runs on the device only while the app is open',
  },
  {
    file: 'hooks/useBankMatch.ts',
    hook: 'useMatchEmailPurchases',
    write: 'mergeRef',
    reason: 'known gap: runs on the device only while the app is open',
  },
  {
    file: 'hooks/useBankMatch.ts',
    hook: 'useMatchLinkHistory',
    write: 'mergeRef',
    reason: 'known gap: runs on the device only while the app is open',
  },
  {
    file: 'hooks/useLinkHistory.ts',
    hook: 'useLinkHistory',
    write: 'assignPurchase',
    reason: 'known gap: runs on the device only while the app is open',
  },
  {
    file: 'hooks/useReleasedCharges.ts',
    hook: 'useReleasedCharges',
    write: 'clearReleasedCharge',
    reason: 'known gap: runs on the device only while the app is open',
  },
  {
    file: 'hooks/useReleasedCharges.ts',
    hook: 'useReleasedCharges',
    write: 'removeReceiptImagesOf',
    reason: 'known gap: runs on the device only while the app is open',
  },
  {
    file: 'hooks/useRuleMatch.ts',
    hook: 'usePlaceByRules',
    write: 'assignPurchase',
    reason: 'known gap: runs on the device only while the app is open',
  },
  {
    file: 'hooks/useShareSummary.ts',
    hook: 'useShareSummary',
    write: 'updateDoc',
    reason: 'known gap: runs on the device only while the app is open',
  },
  {
    file: 'hooks/useStoreOrders.ts',
    hook: 'useApplyStoreOrders',
    write: 'applyStoreRefund',
    reason: 'known gap: runs on the device only while the app is open',
  },
  {
    file: 'hooks/useStoreOrders.ts',
    hook: 'useApplyStoreOrders',
    write: 'takeOffOrder',
    reason: 'known gap: runs on the device only while the app is open',
  },
  {
    file: 'useRunwaySync.ts',
    hook: 'useRunwaySync',
    write: 'endItem',
    reason: 'known gap: runs on the device only while the app is open',
  },
  // END TEMPORARY
];
