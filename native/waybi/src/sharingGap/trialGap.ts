import { useSyncExternalStore } from 'react';

import type { GapPhase } from './gapModel';

// Pretend states of the sharing cards, for a screens flow through waybi://dev/gap (src/app/dev/gap.tsx): development
// builds only, never saved or sent.

export type TrialGap = GapPhase | { kind: 'saving' };

let trial: TrialGap | null = null;
const listeners = new Set<() => void>();

export function setTrialGap(next: TrialGap | null) {
  trial = next;
  listeners.forEach((listener) => listener());
}

export const useTrialGap = (): TrialGap | null =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => trial,
  );
