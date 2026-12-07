import { useEffect, useState } from 'react';
import { shallowEqual } from 'react-redux';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { Mail } from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import SearchInput from '@/components/SearchInput';
import SectionDivider from '@/components/SectionDivider';
import { useUserInfo } from '@/hooks/useUserInfo';
import { useAppSelector } from '@/store';
import UserAvatar from '@/ui/UserAvatar';
import { normalizeEmail } from '@/utils/emailUtils';
import type { PeoplePicks } from '@apps/waypoint/hooks/usePeoplePicks';
import { startSentEmailInvitesListener } from '@apps/waypoint/store/listeners/emailInviteListeners';
import { startSentUidInvitesListener } from '@apps/waypoint/store/listeners/uidInviteListeners';
import type {
  TripEmailInvite,
  TripSpace,
  TripUidInvite,
} from '@apps/waypoint/types';

const SEARCH_FROM = 12;

interface PickerEntry {
  key: string;
  uid: string | null;
  email: string | null;
  /** Trips shared with the signed-in person, most recent first. */
  trips: TripSpace[];
  invitedAt: number;
}

interface PeoplePickerProps {
  uid: string;
  /** The trip people are being added to; null while it is still being started. */
  tripId: string | null;
  picks: PeoplePicks;
}

const byLatestTrip = (first: PickerEntry, second: PickerEntry) => {
  const firstStart = first.trips[0]?.startDate ?? null;
  const secondStart = second.trips[0]?.startDate ?? null;
  if (firstStart !== null && secondStart !== null)
    return secondStart - firstStart;
  if (firstStart !== null) return -1;
  if (secondStart !== null) return 1;
  return second.invitedAt - first.invitedAt;
};

const toEntries = ({
  uid,
  tripId,
  trips,
  sentUid,
  sentEmail,
}: {
  uid: string;
  tripId: string | null;
  trips: TripSpace[];
  sentUid: TripUidInvite[];
  sentEmail: TripEmailInvite[];
}): PickerEntry[] => {
  const target = trips.find((trip) => trip.id === tripId);
  const turnedDownUids = new Set(
    sentUid
      .filter((invite) => invite.declinedAt !== null)
      .map((invite) => invite.uid),
  );
  const turnedDownEmails = new Set(
    sentEmail
      .filter((invite) => invite.declinedAt !== null)
      .map((invite) => normalizeEmail(invite.email)),
  );
  const alreadyOnTarget = new Set([
    ...Object.keys(target?.members ?? {}),
    ...sentUid
      .filter((invite) => invite.tripId === tripId)
      .map((invite) => invite.uid),
  ]);
  const emailsOnTarget = new Set(
    sentEmail
      .filter((invite) => invite.tripId === tripId)
      .map((invite) => normalizeEmail(invite.email)),
  );
  const isListed = (person: string) =>
    person !== uid &&
    !alreadyOnTarget.has(person) &&
    !turnedDownUids.has(person);

  const sharedUids = trips
    .filter((trip) => trip.members[uid] !== undefined)
    .flatMap((trip) =>
      Object.keys(trip.members).map((member) => [member, trip] as const),
    )
    .filter(([member]) => isListed(member))
    .reduce<Record<string, TripSpace[]>>(
      (byUid, [member, trip]) => ({
        ...byUid,
        [member]: [...(byUid[member] ?? []), trip],
      }),
      {},
    );
  const invitedUids = sentUid
    .filter((invite) => invite.declinedAt === null && isListed(invite.uid))
    .reduce<Record<string, number>>(
      (byUid, invite) => ({
        ...byUid,
        [invite.uid]: Math.max(byUid[invite.uid] ?? 0, invite.invitedAt),
      }),
      {},
    );
  const uidEntries = Array.from(
    new Set([...Object.keys(sharedUids), ...Object.keys(invitedUids)]),
  ).map((person): PickerEntry => ({
    key: `u:${person}`,
    uid: person,
    email: null,
    trips: (sharedUids[person] ?? []).sort(
      (first, second) => second.startDate - first.startDate,
    ),
    invitedAt: invitedUids[person] ?? 0,
  }));

  const invitedEmails = sentEmail
    .filter((invite) => invite.declinedAt === null)
    .map((invite) => ({ ...invite, email: normalizeEmail(invite.email) }))
    .filter(
      (invite) =>
        !turnedDownEmails.has(invite.email) &&
        !emailsOnTarget.has(invite.email),
    )
    .reduce<Record<string, number>>(
      (byEmail, invite) => ({
        ...byEmail,
        [invite.email]: Math.max(byEmail[invite.email] ?? 0, invite.invitedAt),
      }),
      {},
    );
  const emailEntries = Object.entries(invitedEmails).map(
    ([email, invitedAt]): PickerEntry => ({
      key: `e:${email}`,
      uid: null,
      email,
      trips: [],
      invitedAt,
    }),
  );

  return [...uidEntries, ...emailEntries].sort(byLatestTrip);
};

/** People from earlier trips, picked by name: an invitation goes by uid, so no email is ever drawn for them. */
function PeoplePicker({ uid, tripId, picks }: PeoplePickerProps) {
  const trips = useAppSelector(
    (state) => state.waypoint.trip.items,
    shallowEqual,
  );
  const [sentUid, setSentUid] = useState<TripUidInvite[]>([]);
  const [sentEmail, setSentEmail] = useState<TripEmailInvite[]>([]);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const stopUid = startSentUidInvitesListener(uid, setSentUid);
    const stopEmail = startSentEmailInvitesListener(uid, setSentEmail);
    return () => {
      stopUid();
      stopEmail();
    };
  }, [uid]);

  const entries = toEntries({ uid, tripId, trips, sentUid, sentEmail });
  const people =
    useUserInfo(entries.flatMap((entry) => (entry.uid ? [entry.uid] : [])))
      ?.map ?? {};

  const getName = (entry: PickerEntry) => {
    if (entry.email) return entry.email;
    const name = entry.uid ? people[entry.uid]?.displayName?.trim() : undefined;
    if (name && !name.includes('@')) return name;
    return entry.trips[0]
      ? `Someone from ${entry.trips[0].title}`
      : 'Someone you invited';
  };
  const getMeta = (entry: PickerEntry) => {
    if (entry.email) return 'Invited by email';
    return entry.trips.length > 0
      ? entry.trips.map((trip) => trip.title).join(', ')
      : 'Invited before';
  };
  const isPicked = (entry: PickerEntry) =>
    entry.uid
      ? picks.uids.includes(entry.uid)
      : picks.emails.includes(entry.email ?? '');

  if (entries.length === 0) return null;

  const needle = entries.length > SEARCH_FROM ? query.trim().toLowerCase() : '';
  const shown = entries.filter(
    (entry) => needle === '' || getName(entry).toLowerCase().includes(needle),
  );

  return (
    <section className='space-y-1'>
      <SectionDivider label='From your trips' />
      {entries.length > SEARCH_FROM && (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder='Search your trips’ people'
          className='my-2'
        />
      )}
      {needle !== '' && shown.length === 0 && (
        <p className='text-muted-foreground text-sm'>
          No one matches &ldquo;{query.trim()}&rdquo;.
        </p>
      )}
      <ul>
        {shown.map((entry) => {
          const picked = isPicked(entry);
          const name = getName(entry);
          return (
            <li key={entry.key}>
              <Button
                type='button'
                variant='tertiary'
                aria-pressed={picked}
                className='h-16 w-full justify-start gap-3 px-0! text-left'
                onClick={() =>
                  entry.uid
                    ? picks.toggleUid(entry.uid)
                    : picks.toggleEmail(entry.email ?? '')
                }
              >
                <AppCheckbox checked={picked} isDisplayOnly />
                {entry.uid ? (
                  <UserAvatar
                    user={{
                      uid: entry.uid,
                      displayName: name,
                      photoURL: people[entry.uid]?.photoURL ?? null,
                    }}
                    size='md'
                  />
                ) : (
                  <span
                    aria-hidden
                    className='bg-secondary text-secondary-foreground flex size-10 shrink-0 items-center justify-center rounded-full'
                  >
                    <Mail className='size-4' />
                  </span>
                )}
                <span className='min-w-0 flex-1'>
                  <span className='block truncate font-medium'>{name}</span>
                  <span className='text-muted-foreground block truncate text-xs font-normal'>
                    {getMeta(entry)}
                  </span>
                </span>
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default PeoplePicker;
