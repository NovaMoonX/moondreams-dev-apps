import { useSyncExternalStore } from 'react';

import type { DateOnly } from '@apps/runway/types';

const STORAGE_KEY = 'runway.cardMoveTicks';
const MAX_KEPT = 80;
const listeners = new Set<() => void>();

const readStored = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
};

export const getCardMoveTickKey = (
  cardId: string,
  dueOn: DateOnly,
  fromAccountId: string,
  toAccountId: string,
  cents: number,
) => [cardId, dueOn, fromAccountId, toAccountId, cents].join('|');

/** The card moves this device has ticked, by card, due day, both accounts and the amount, so a changed need asks again; a tick hides the move only where the bank's own paired transfer has not already dropped it. */
export function useCardMoveTicks() {
  const stored = useSyncExternalStore(subscribe, readStored, () => '');
  const keys = stored === '' ? [] : stored.split('\n');
  const setTick = (key: string, isDone: boolean) => {
    const next = [
      ...keys.filter((entry) => entry !== key),
      ...(isDone ? [key] : []),
    ]
      .slice(-MAX_KEPT)
      .join('\n');
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // The tick is only a convenience on this device.
    }
    listeners.forEach((listener) => listener());
  };
  return { isTicked: (key: string) => keys.includes(key), setTick };
}
