export type AppId =
  | 'worth-the-wait'
  | 'nine-lives'
  | 'waypoint'
  | 'a-list'
  | 'pinch'
  | 'runway'
  | 'going-once'
  | 'helm'
  | 'waybi'
  | (string & {});

/** Where an app runs: the site (`src/apps/<id>/`) or a phone app (`native/<id>/`). */
export type AppPlatform = 'web' | 'mobile';

export type AppStatus = 'draft' | 'public' | 'removed';

export const APP_STATUS_OPTIONS: AppStatus[] = ['draft', 'public', 'removed'];

export function normalizeAppStatus(
  value: unknown,
  fallback: AppStatus = 'draft',
): AppStatus {
  if (value === 'draft' || value === 'public' || value === 'removed') {
    return value;
  }

  return fallback;
}

export interface AppMetadata {
  id: AppId;
  name: string;
  path: string;
  description: string;
  status: AppStatus;
  isRestricted: boolean;
  /** A restricted app people without access can see on Home and ask for. Stored `boolean | null`; missing reads as false. */
  isRequestable: boolean;
  allowedUsers: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface UserProfile {
  uid: string;
  /** @deprecated Kept in `userContacts/{uid}`; written as null. */
  email: string | null;
  displayName?: string;
  photoURL?: string;
  customPhotoURL?: string | null;
  isAdmin?: boolean;
  /** @deprecated Kept in `userDevices/{uid}`. */
  fcmTokens?: string[];
}

/** A member's contact details at `userContacts/{uid}`; only they and the admin read it. */
export interface UserContact {
  uid: string;
  email: string | null;
  updatedAt: number;
}

/** A member's push device tokens at `userDevices/{uid}`; only they read it. */
export interface UserDevices {
  uid: string;
  fcmTokens: string[];
  updatedAt: number;
}

/** A member's private site settings at `userPrefs/{uid}`; only they and the admin read it. */
export interface UserPrefs {
  uid: string;
  /** Oldest star first, so a new star joins the end of the starred group. */
  starredAppIds: string[];
  updatedAt: number;
}

/** The public face of an app open to requests at `appListings/{appId}`: readable by every member, so it carries no access list. */
export interface AppListing {
  id: AppId;
  name: string;
  description: string;
  path: string;
}
