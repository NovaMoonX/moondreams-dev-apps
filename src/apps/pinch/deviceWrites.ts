export const DEVICE_WRITES: {
  file: string;
  hook: string;
  write: string;
  reason: string;
}[] = [
  {
    file: 'components/cooking/CookingSubview.tsx',
    hook: 'CookingSession',
    write: 'attachNotesToCook',
    reason:
      'tap: the notes the person typed are saved when the cooking screen closes',
  },
  {
    file: 'hooks/useFreezePastDays.ts',
    hook: 'useFreezePastDays',
    write: 'freezePastMeals',
    reason: 'known gap: past meals are frozen only when the kitchen is opened',
  },
  {
    file: 'hooks/useTimerPush.ts',
    hook: 'useTimerPush',
    write: 'cancelTimerPush',
    reason:
      'tap: a timer the person started or stopped schedules or cancels its own buzz',
  },
  {
    file: 'hooks/useTimerPush.ts',
    hook: 'useTimerPush',
    write: 'scheduleReminder',
    reason:
      'tap: a timer the person started or stopped schedules or cancels its own buzz',
  },
  {
    file: 'hooks/usePinchSync.ts',
    hook: 'usePinchSync',
    write: 'ensurePinchSettings',
    reason: 'first open',
  },
  {
    file: 'hooks/useSourcePictures.ts',
    hook: 'useSourcePictures',
    write: 'saveSourceChannel',
    reason:
      'device fact: a video channel is looked up the first time its source is shown, and the answer is kept on the source',
  },
  {
    file: 'hooks/useSourcePictures.ts',
    hook: 'useSourcePictures',
    write: 'fillAssistantSources',
    reason: 'first open',
  },
];
