/**
 * One person's presence entry at `status/{uid}` in the Realtime Database.
 * The site writes it while a person is signed in; the mobile apps read the same shape.
 */
export type PresenceStatus = {
  state: 'online' | 'offline';
  currentLocation: string | null;
  lastChanges: number | null;
};
