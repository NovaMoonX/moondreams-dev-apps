export const DEVICE_WRITES: {
  file: string;
  hook: string;
  write: string;
  reason: string;
}[] = [
  {
    file: 'hooks/useBoxes.ts',
    hook: 'useBoxes',
    write: 'setDoc',
    reason: 'first open',
  },
  {
    file: 'hooks/useMemberUpdates.ts',
    hook: 'useMemberUpdates',
    write: 'setDoc',
    reason:
      "known gap: a member's what-changed summary is written when they open the space",
  },
];
