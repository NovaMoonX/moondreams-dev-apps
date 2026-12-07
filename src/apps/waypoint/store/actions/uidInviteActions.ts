import { createAsyncThunk } from '@reduxjs/toolkit';
import {
  deleteDoc,
  doc,
  FieldPath,
  getDoc,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import { getErrorMessage } from '@/utils/errorUtils';
import { emailInviteRef } from '@apps/waypoint/store/actions/emailInviteActions';
import { removeMyPendingRequest } from '@apps/waypoint/store/slices/pendingRequestsSlice';
import type {
  TripEmailInvite,
  TripSpace,
  TripUidInvite,
} from '@apps/waypoint/types';
import { isTripAdmin } from '@apps/waypoint/utils/roleGuards';

function inviteRef(tripId: string, uid: string) {
  return doc(db, 'apps', 'waypoint', 'uidInvites', `${tripId}_${uid}`);
}

/** Invites someone from an earlier trip by uid, so their email is never needed. */
export const addMemberByUid = createAsyncThunk<
  TripUidInvite,
  { trip: TripSpace; uid: string; inviteeUid: string },
  { rejectValue: string }
>(
  'waypoint/uidInvites/add',
  async ({ trip, uid, inviteeUid }, { rejectWithValue }) => {
    if (!isTripAdmin(trip, uid)) {
      return rejectWithValue('Only an Admin can invite people.');
    }

    const invite: TripUidInvite = {
      tripId: trip.id,
      uid: inviteeUid,
      role: 'EDITOR',
      invitedBy: uid,
      invitedAt: Date.now(),
      declinedAt: null,
    };

    try {
      await setDoc(inviteRef(trip.id, inviteeUid), invite);
      return invite;
    } catch (error) {
      return rejectWithValue(
        getErrorMessage(error, 'Unable to invite this person.'),
      );
    }
  },
);

/** Takes an invitation back (an Admin). */
export const removeUidInvite = createAsyncThunk<
  void,
  { tripId: string; uid: string },
  { rejectValue: string }
>(
  'waypoint/uidInvites/remove',
  async ({ tripId, uid }, { rejectWithValue }) => {
    try {
      await deleteDoc(inviteRef(tripId, uid));
    } catch (error) {
      return rejectWithValue(
        getErrorMessage(error, 'Unable to remove this invitation.'),
      );
    }
  },
);

/** "Not for me": the invitation stays, marked, so the inviter is never offered this person again. */
export const declineUidInvite = createAsyncThunk<
  void,
  { tripId: string; uid: string },
  { rejectValue: string }
>(
  'waypoint/uidInvites/decline',
  async ({ tripId, uid }, { rejectWithValue }) => {
    try {
      await updateDoc(inviteRef(tripId, uid), { declinedAt: Date.now() });
    } catch (error) {
      return rejectWithValue(
        getErrorMessage(error, 'Unable to turn this down.'),
      );
    }
  },
);

/** The invited person joins as an Editor and the invitation is used up in the same commit; an email invitation for the same trip goes with it.
 * They can't read the trip yet, so the member is written by path rather than read-modify-write. */
export const acceptUidInvite = createAsyncThunk<
  string,
  { uid: string; invite: TripUidInvite; emailInvite?: TripEmailInvite | null },
  { rejectValue: string }
>(
  'waypoint/uidInvites/accept',
  async (
    { uid, invite, emailInvite = null },
    { dispatch, rejectWithValue },
  ) => {
    const now = Date.now();
    const batch = writeBatch(db);
    batch.update(
      doc(db, 'apps', 'waypoint', 'trips', invite.tripId),
      new FieldPath('members', uid),
      { uid, role: invite.role, joinedAt: now },
      'lastEditedAt',
      now,
    );
    batch.delete(inviteRef(invite.tripId, uid));
    if (emailInvite) {
      batch.delete(emailInviteRef(emailInvite.tripId, emailInvite.email));
    }

    try {
      await batch.commit();
    } catch (error) {
      console.error('Joining from an invitation failed', error);
      const isDenied =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'permission-denied';
      return rejectWithValue(
        isDenied
          ? "We couldn't add you to this trip. You may already be on it, or an Admin may have changed your invitation."
          : getErrorMessage(
              error,
              'Unable to join this trip. Check your connection and try again.',
            ),
      );
    }

    const pendingRef = doc(
      db,
      'apps',
      'waypoint',
      'pendingRequests',
      `${uid}_${invite.tripId}`,
    );
    await getDoc(pendingRef)
      .then((snapshot) =>
        snapshot.exists() ? deleteDoc(pendingRef) : undefined,
      )
      .then(() =>
        dispatch(removeMyPendingRequest({ uid, tripId: invite.tripId })),
      )
      .catch(() => undefined);

    return invite.tripId;
  },
);
