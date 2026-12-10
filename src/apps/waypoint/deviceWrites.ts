export const DEVICE_WRITES: {
  file: string;
  hook: string;
  write: string;
  reason: string;
}[] = [
  {
    file: 'hooks/useWelcome.ts',
    hook: 'useWelcome',
    write: 'closeWelcome',
    reason:
      'tap: the welcome card closes once the person has finished its last step, a card only the open app shows',
  },
];
