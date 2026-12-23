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
    file: 'hooks/useHomeSections.ts',
    hook: 'useNewHomeSections',
    write: 'markHomeSectionsSeen',
    reason: 'first open',
  },
  {
    file: 'hooks/useKeepRefillMarks.ts',
    hook: 'useKeepRefillMarks',
    write: 'keepRefillMarks',
    reason:
      'device fact: the last day an envelope was seen at its limit, which only a device that loaded those days can see',
  },
  {
    file: 'hooks/useSpendSeen.ts',
    hook: 'useSpendSeen',
    write: 'setSpendSeen',
    reason:
      'device fact: when the person last looked at Spend, for the Wallet card',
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
  {
    file: 'utils/setupStore.ts',
    hook: 'useSetupAnswers',
    write: 'flush',
    reason: 'tap: answers the person typed offline, sent once back online',
  },
  {
    file: 'utils/setupStore.ts',
    hook: 'useSetupAnswers',
    write: 'saveSignedInSetup',
    reason: 'tap: the person signed in from setup to keep what they had typed',
  },
  {
    file: 'components/recap/RecapHost.tsx',
    hook: 'RecapHost',
    write: 'keepRecap',
    reason:
      'device fact: the figures as the person saw them on this open and that the recap showed',
  },
];
