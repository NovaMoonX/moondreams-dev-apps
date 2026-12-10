// Every automatic write this app's pages and hooks start (an effect, a listener, a timer): see docs/conventions/cloud-functions.md.
export const DEVICE_WRITES: {
  file: string;
  hook: string;
  write: string;
  reason: string;
}[] = [
  {
    file: 'hooks/useHelmSync.ts',
    hook: 'useConnectionsRefresh',
    write: 'syncConnections',
    reason:
      'server twin: syncConnectionsHourly (the device only asks sooner when the app comes back)',
  },
  {
    file: 'components/home/BringInOfferLine.tsx',
    hook: 'BringInOfferLine',
    write: 'markBringInTold',
    reason: 'device fact: marks what this screen has shown this person',
  },
  {
    file: 'components/home/GroupingFiledLine.tsx',
    hook: 'GroupingFiledLine',
    write: 'markGroupingTold',
    reason: 'device fact: marks what this screen has shown this person',
  },
  {
    file: 'components/outside/OutsideScreen.tsx',
    hook: 'OutsideScreen',
    write: 'setOutsideSeenAt',
    reason: 'device fact: marks what this screen has shown this person',
  },
  {
    file: 'components/projects/AheadOfferCard.tsx',
    hook: 'AheadOfferCard',
    write: 'markAheadShown',
    reason: 'device fact: marks what this screen has shown this person',
  },
  {
    file: 'components/today/LearnCard.tsx',
    hook: 'LearnCard',
    write: 'markLearnOffered',
    reason: 'device fact: marks what this screen has shown this person',
  },
  {
    file: 'hooks/useCaptureOutbox.ts',
    hook: 'useCaptureOutbox',
    write: 'flushOutbox',
    reason:
      "device fact: notes taken offline wait in this device's outbox until it reconnects",
  },
  {
    file: 'hooks/useCaptureSweep.ts',
    hook: 'useCaptureSweep',
    write: 'createSweep',
    reason:
      'known gap: a capture the server did not sort is picked up by an open device only',
  },
  {
    file: 'hooks/useCaptureSweep.ts',
    hook: 'useCaptureSweep',
    write: 'run',
    reason:
      'known gap: a capture the server did not sort is picked up by an open device only',
  },
  {
    file: 'hooks/useDailyPatternCheck.ts',
    hook: 'useDailyPatternCheck',
    write: 'pruneWeekly',
    reason:
      'known gap: the weekly clean-up runs on an open device (sealed data the server cannot read)',
  },
  {
    file: 'hooks/useDailyPatternCheck.ts',
    hook: 'useDailyPatternCheck',
    write: 'runDailyPatternCheck',
    reason:
      'known gap: the daily pattern check runs on the first open of a day (sealed data the server cannot read)',
  },
  {
    file: 'hooks/useHabitJudgement.ts',
    hook: 'useHabitJudgement',
    write: 'judgeHabitsOnOpen',
    reason:
      "known gap: last week's habit stages are judged on the first open of a week (sealed data the server cannot read)",
  },
  {
    file: 'hooks/useHelmSync.ts',
    hook: 'useHelmSync',
    write: 'ensureHelmProfile',
    reason: 'first open',
  },
  {
    file: 'hooks/useHelmSync.ts',
    hook: 'useHelmSync',
    write: 'forgetHelmOnDevice',
    reason: 'device fact: clears what this device kept',
  },
  {
    file: 'hooks/useHelmSync.ts',
    hook: 'useHelmSync',
    write: 'sweepExpiredMedia',
    reason: 'known gap: expired media is removed only when the app is opened',
  },
  {
    file: 'hooks/useHelmSync.ts',
    hook: 'useSelfWho',
    write: 'ensureSelfWho',
    reason: 'first open',
  },
  {
    file: 'hooks/useHelmSync.ts',
    hook: 'useWaitingActionsStamp',
    write: 'stampWaitingScheduledActions',
    reason:
      'known gap: waiting scheduled actions are stamped only when the app is opened',
  },
  {
    file: 'hooks/useHelmVoice.ts',
    hook: 'useHelmVoice',
    write: 'answerHeldAsk',
    reason:
      'tap: a spoken turn the person started that finishes after the words arrive',
  },
  {
    file: 'hooks/useHelmVoice.ts',
    hook: 'useHelmVoice',
    write: 'applyClose',
    reason:
      'tap: a spoken turn the person started that finishes after the words arrive',
  },
  {
    file: 'hooks/useHelmVoice.ts',
    hook: 'useHelmVoice',
    write: 'deliver',
    reason:
      'tap: a spoken turn the person started that finishes after the words arrive',
  },
  {
    file: 'hooks/useKeyDateRepair.ts',
    hook: 'useKeyDateRepair',
    write: 'rebuildKeyDateIndex',
    reason:
      'known gap: a drifted dates index is rebuilt only on an open device (sealed data the server cannot read)',
  },
  {
    file: 'hooks/useNearNow.ts',
    hook: 'useNearNow',
    write: 'setWhoNearNow',
    reason:
      'device fact: who is near the person right now, known only to the device',
  },
  {
    file: 'hooks/useStartCheck.ts',
    hook: 'useStartCheck',
    write: 'runStartCheck',
    reason:
      'known gap: a new record is weighed for a start-time guardrail only on the device that made it',
  },
];
