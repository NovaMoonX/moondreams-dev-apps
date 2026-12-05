import { queryOptions } from '@tanstack/react-query';
import { collection, getDocs } from 'firebase/firestore';

import { ADMIN_EMAIL } from '@lib/app';
import { db } from '@lib/firebase/config';
import type { UserContact, UserProfile } from '@lib/types/appCatalog';

/** Every admin reporting read sits under this key, so one invalidation refreshes them all. */
export const ADMIN_QUERY_KEY = ['admin'] as const;

/** Every member except the admin, by email. A one-shot read: this list doesn't need to be live. */
export function adminUsersQueryOptions() {
  return queryOptions({
    queryKey: [...ADMIN_QUERY_KEY, 'users'] as const,
    queryFn: async () => {
      const [snapshot, contacts] = await Promise.all([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'userContacts')),
      ]);
      const emailsByUid = new Map(
        contacts.docs.map((docSnap) => [docSnap.id, (docSnap.data() as Partial<UserContact>).email ?? null]),
      );
      const result = snapshot.docs
        .map((docSnap) => {
          const data = docSnap.data() as Partial<UserProfile>;
          const email = emailsByUid.get(docSnap.id) ?? data.email ?? null;
          const displayName = data.displayName || (email ? undefined : `Member ${docSnap.id.slice(0, 6)}`);
          return { uid: docSnap.id, ...data, email, displayName, photoURL: data.customPhotoURL || data.photoURL } as UserProfile;
        })
        .filter((profile) => profile.email !== ADMIN_EMAIL)
        .sort((a, b) => (a.email ?? '').localeCompare(b.email ?? ''));
      return result;
    },
    staleTime: 60_000,
  });
}
