import AsyncStorage from '@react-native-async-storage/async-storage';

// What the cards about sharing stopping remember, on this phone only and never sent anywhere: when Waybi was last
// opened, when the last stop it told ended, and which cards were closed. A closed card doesn't come back (Nova, Dec 29: inform, never press or nag).
// Signing out and deleting the account clear it, and so does deleting the app.

const KEY = 'waybi:sharing-gap';
export type GapMemory = {
  openedAtMs: number | null;
  /** When the last stop they were told about ended, so each stop is told once. */
  toldToMs: number | null;
  gapClosed: boolean;
  savingClosed: boolean;
};
const EMPTY: GapMemory = { openedAtMs: null, toldToMs: null, gapClosed: false, savingClosed: false };

let memory: GapMemory | null = null;

export async function loadGapMemory(): Promise<GapMemory> {
  if (memory) return memory;
  try {
    const kept = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '{}') as Partial<GapMemory>;
    memory ??= {
      openedAtMs: typeof kept.openedAtMs === 'number' ? kept.openedAtMs : null,
      toldToMs: typeof kept.toldToMs === 'number' ? kept.toldToMs : null,
      gapClosed: kept.gapClosed === true,
      savingClosed: kept.savingClosed === true,
    };
  } catch (error) {
    // Unreadable: a card may show once more, and nothing else depends on it.
    console.warn('Waybi could not read which sharing cards were closed', error);
    memory ??= EMPTY;
  }
  return memory;
}

export async function keepGapMemory(change: Partial<GapMemory>): Promise<void> {
  memory = { ...(await loadGapMemory()), ...change };
  await AsyncStorage.setItem(KEY, JSON.stringify(memory)).catch((error: unknown) =>
    console.warn('Waybi could not remember a closed sharing card', error),
  );
}

/** When the last stop they were told about ended. Shared, so two maps open at once never tell the same stop twice. */
export const toldToMs = (): number | null => memory?.toldToMs ?? null;

/** Notes at once that a stop was told, then keeps it. Every stop is found after the memory was read. */
export function markTold(endedMs: number): void {
  memory = { ...(memory ?? EMPTY), toldToMs: endedMs };
  void keepGapMemory({ toldToMs: endedMs });
}

export async function forgetGapMemory(): Promise<void> {
  memory = EMPTY;
  await AsyncStorage.removeItem(KEY).catch(() => undefined);
}
