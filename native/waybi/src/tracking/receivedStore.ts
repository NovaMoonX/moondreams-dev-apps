import AsyncStorage from '@react-native-async-storage/async-storage';

import { MAX_RECEIVED, type ReceivedEntry } from './receivedLog';

// The received log kept on the phone (src/tracking/receivedLog.ts). Entries wait in memory and are written every few
// seconds, so a fast Live stream never writes storage on every update. Clear the test data empties it.

const KEY = 'waybi:tracking-received';
const FLUSH_MS = 5_000;

let pending: ReceivedEntry[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  timer = null;
  if (pending.length === 0) return;
  const adding = pending;
  pending = [];
  try {
    const saved = await read();
    await AsyncStorage.setItem(KEY, JSON.stringify([...saved, ...adding].slice(-MAX_RECEIVED)));
  } catch (error) {
    console.warn('Could not save the received log', error);
  }
}

async function read(): Promise<ReceivedEntry[]> {
  const text = await AsyncStorage.getItem(KEY);
  if (!text) return [];
  const parsed: unknown = JSON.parse(text);
  return Array.isArray(parsed) ? (parsed as ReceivedEntry[]) : [];
}

export function addReceived(entry: ReceivedEntry) {
  pending.push(entry);
  if (timer === null) timer = setTimeout(() => void flush(), FLUSH_MS);
}

/** Everything kept, including what hasn't been written yet. */
export async function loadReceived(): Promise<ReceivedEntry[]> {
  return [...(await read()), ...pending].slice(-MAX_RECEIVED);
}

export async function clearReceived() {
  pending = [];
  await AsyncStorage.removeItem(KEY);
}
