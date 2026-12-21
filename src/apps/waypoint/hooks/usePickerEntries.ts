import { useEffect, useMemo, useState } from 'react';
import { shallowEqual } from 'react-redux';

import { useAppSelector } from '@/store';
import { normalizeEmail } from '@/utils/emailUtils';
import { startSentEmailInvitesListener } from '@apps/waypoint/store/listeners/emailInviteListeners';
import { startSentUidInvitesListener } from '@apps/waypoint/store/listeners/uidInviteListeners';
import type {
  TripEmailInvite,
  TripSpace,
  TripUidInvite,
} from '@apps/waypoint/types';

export interface PickerEntry {
  key: string;
  uid: string | null;
  email: string | null;
  /** Trips shared with the signed-in person, most recent first. */
  trips: TripSpace[];
  invitedAt: number;
}

const byTripsTogether = (first: PickerEntry, second: PickerEntry) => {
  if (first.trips.length !== second.trips.length)
    return second.trips.length - first.trips.length;
  const firstStart = first.trips[0]?.startDate ?? null;
  const secondStart = second.trips[0]?.startDate ?? null;
  if (firstStart !== null && secondStart !== null)
    return secondStart - firstStart;
  if (firstStart !== null) return -1;
  if (secondStart !== null) return 1;
  return second.invitedAt - first.invitedAt;
};

const latestByKey = (pairs: Array<readonly [string, number]>) =>
  pairs.reduce((byKey, [key, invitedAt]) => {
    byKey.set(key, Math.max(byKey.get(key) ?? 0, invitedAt));
    return byKey;
  }, new Map<string, number>());

const toEntries = ({
  uid,
  tripId,
  trips,
  sentUid,
  sentEmail,
  tripInvitedUids,
  tripInvitedEmails,
}: {
  uid: string;
  tripId: string | null;
  trips: TripSpace[];
  sentUid: TripUidInvite[];
  sentEmail: TripEmailInvite[];
  tripInvitedUids: string[];
  tripInvitedEmails: string[];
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
    ...tripInvitedUids,
    ...sentUid
      .filter((invite) => invite.tripId === tripId)
      .map((invite) => invite.uid),
  ]);
  const emailsOnTarget = new Set([
    ...tripInvitedEmails.map(normalizeEmail),
    ...sentEmail
      .filter((invite) => invite.tripId === tripId)
      .map((invite) => normalizeEmail(invite.email)),
  ]);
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
    .reduce((byUid, [member, trip]) => {
      byUid.set(member, [...(byUid.get(member) ?? []), trip]);
      return byUid;
    }, new Map<string, TripSpace[]>());
  const invitedUids = latestByKey(
    sentUid
      .filter((invite) => invite.declinedAt === null && isListed(invite.uid))
      .map((invite) => [invite.uid, invite.invitedAt] as const),
  );
  const uidEntries = Array.from(
    new Set([...sharedUids.keys(), ...invitedUids.keys()]),
  ).map((person): PickerEntry => ({
    key: `u:${person}`,
    uid: person,
    email: null,
    trips: (sharedUids.get(person) ?? []).sort(
      (first, second) => second.startDate - first.startDate,
    ),
    invitedAt: invitedUids.get(person) ?? 0,
  }));

  const invitedEmails = latestByKey(
    sentEmail
      .filter((invite) => invite.declinedAt === null)
      .map(
        (invite) => [normalizeEmail(invite.email), invite.invitedAt] as const,
      )
      .filter(
        ([email]) => !turnedDownEmails.has(email) && !emailsOnTarget.has(email),
      ),
  );
  const emailEntries = Array.from(invitedEmails).map(
    ([email, invitedAt]): PickerEntry => ({
      key: `e:${email}`,
      uid: null,
      email,
      trips: [],
      invitedAt,
    }),
  );

  return [...uidEntries, ...emailEntries].sort(byTripsTogether);
};

/** The people the picker offers: null while closed, until both of this person's sent-invitation lists have answered, and `failure` holds the raw error when one could not be read. `invitedUids` and `invitedEmails` are people already invited to the target trip by anyone. */
export function usePickerEntries(
  uid: string,
  tripId: string | null,
  isEnabled: boolean,
  invitedUids: string[] = [],
  invitedEmails: string[] = [],
) {
  const trips = useAppSelector(
    (state) => state.waypoint.trip.items,
    shallowEqual,
  );
  const [sentUid, setSentUid] = useState<TripUidInvite[] | null>(null);
  const [sentEmail, setSentEmail] = useState<TripEmailInvite[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!isEnabled) return undefined;
    const fail = (error: Error) => setFailure(error.message);
    const stopUid = startSentUidInvitesListener(uid, setSentUid, fail);
    const stopEmail = startSentEmailInvitesListener(uid, setSentEmail, fail);
    return () => {
      stopUid();
      stopEmail();
      setSentUid(null);
      setSentEmail(null);
      setFailure(null);
    };
  }, [uid, isEnabled]);

  const entries = useMemo(
    () =>
      isEnabled && sentUid && sentEmail && failure === null
        ? toEntries({
            uid,
            tripId,
            trips,
            sentUid,
            sentEmail,
            tripInvitedUids: invitedUids,
            tripInvitedEmails: invitedEmails,
          })
        : null,
    [
      isEnabled,
      uid,
      tripId,
      trips,
      sentUid,
      sentEmail,
      failure,
      invitedUids,
      invitedEmails,
    ],
  );

  return { entries, failure };
}
