// Every automatic write this app's pages and hooks start (an effect, a listener, a timer): see docs/conventions/cloud-functions.md.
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
];
