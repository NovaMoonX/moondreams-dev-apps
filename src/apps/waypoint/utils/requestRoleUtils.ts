import type { UserRole } from '@apps/waypoint/types';

/** Editor when they were on an earlier trip with the Admin, Viewer otherwise. */
export const getDefaultRequestRole = (
  sharedTripTitle: string | null,
): Exclude<UserRole, 'ADMIN'> =>
  sharedTripTitle === null ? 'VIEWER' : 'EDITOR';
